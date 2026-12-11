// breaking-check — 속보 판정 Edge Function (SI 5.3).
// 기본 10분마다 핵심 소스 신호를 보고, 속보 3개 기준 중 하나라도 충족하고
// 사실 확인이 된 경우에만 긴급도 S로 판정하고 속보 발행 작업을 만든다.
// 제외·보류: 미확인 루머, 사망·재난·미성년 관련 미확인 이슈, 단일 출처만 있는 경우.
// 충족해도 발행은 publish_job 큐 등록까지만 한다. 실제 발행은 어사이드 Routine이 한다.
import { createServiceClient, jsonResponse } from '../_shared/supabase.ts';

// TODO: 기준별 실제 판정 로직은 소스 커넥터가 채워지면 연결한다.
// - (1) 네이버 뉴스 속보·긴급 표시: naver_news_mostread 신호의 breaking 플래그
// - (2) 구글 트렌드 1시간 내 급상승·상위권 진입
// - (3) 30분 안에 주요 매체 3곳 이상 동시 보도 (신호 source_count >= 3, 동일 키워드)
// 사실 확인: 2개 이상 소스에서 확인되거나, 공식·주요 매체 원본이 있어야 한다.
Deno.serve(async (_req) => {
  const supabase = createServiceClient();
  const thirtyMinAgo = new Date(Date.now() - 30 * 60_000).toISOString();

  const { data: candidates, error } = await supabase
    .from('issue_candidate')
    .select('*')
    .in('status', ['NEW', 'RANKED'])
    .eq('sensitive_flag', false)
    .gte('first_seen_at', thirtyMinAgo);
  if (error) return jsonResponse({ ok: false, error: error.message }, 500);

  const flagged: number[] = [];
  for (const c of candidates ?? []) {
    const multiSource = (c.source_count ?? 0) >= 2;
    const breakingMarked = c.breaking_reason !== null && c.breaking_reason !== '';
    // 기준 (3) 대용: 30분 내 3개 이상 소스에서 확인된 후보를 속보 후보로 본다.
    // 기준 (1)(2)는 소스 신호에 breaking 플래그·급상승 지표가 들어오면 연결한다 (TODO).
    const meetsCriterion =
      (multiSource && (c.source_count ?? 0) >= 3) || breakingMarked;
    if (!meetsCriterion) continue;
    // 단일 출처만 있는 경우는 속보에서 제외한다.
    if ((c.source_count ?? 0) < 2) continue;

    await supabase
      .from('issue_candidate')
      .update({
        is_breaking: true,
        urgency: 'S',
        breaking_reason: c.breaking_reason ?? '30분 내 3곳 이상 소스 동시 확인',
      })
      .eq('candidate_id', c.candidate_id);

    // 이미 속보 작업이 있으면 중복 생성하지 않는다.
    const { data: existing } = await supabase
      .from('publish_job')
      .select('job_id')
      .eq('candidate_id', c.candidate_id)
      .eq('job_type', 'BREAKING')
      .in('status', ['QUEUED', 'WRITING', 'PUBLISHING'])
      .limit(1);
    if (!existing || existing.length === 0) {
      await supabase.from('publish_job').insert({
        candidate_id: c.candidate_id,
        job_type: 'BREAKING',
        status: 'QUEUED',
        draft_title: c.keyword,
        draft_body: `속보 초안 뼈대\n\n핵심 팩트: ${c.reason ?? c.keyword}\n\n※ 본문은 9.3 작성 규칙(팩트 → 배경 → 해석, 자연스러운 문체)으로 다듬어야 한다.`,
      });
    }
    flagged.push(c.candidate_id);
  }

  return jsonResponse({ ok: true, breaking: flagged });
});
