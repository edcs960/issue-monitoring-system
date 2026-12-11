// publish-decide — 발행 판정 Edge Function (SI 9.1·9.2).
// 기본 1시간마다 카테고리별 1위이면서 최소 점수(기본 60점) 이상인 후보만
// 발행 작업으로 만든다 (시간당 최대 5개). 60점 미만이면 보류하고 빈 슬롯으로 둔다.
// 중복 제외: 기본 최근 6시간 내 동일 내용(토큰 자카드 유사도 0.7 이상) 재발행 금지.
// 운영 시간(기본 07:00~23:00) 밖이면 판정하지 않고, 킬 스위치가 켜져 있으면 멈춘다.
//
// 이 함수는 발행 "판정 + 큐 등록 + 초안 뼈대 준비"까지만 한다.
// 실제 발행은 어사이드 Routine이 큐 API를 읽어 수행하고,
// 결과는 POST /api/publish-jobs/{id}/complete (API-13)로 되돌려받는다.
// 브라우저 자동화 코드는 이 시스템에 없다.
import {
  createServiceClient,
  getConfig,
  nowKstHHMM,
  withinOperatingHours,
  jsonResponse,
} from '../_shared/supabase.ts';
import { isDuplicate } from '../_shared/dedup.ts';

const CATEGORIES = ['SPORTS', 'ENTERTAINMENT', 'SOCIETY', 'LIFE', 'AI_TECH'];

Deno.serve(async (_req) => {
  const supabase = createServiceClient();
  const config = await getConfig(supabase);

  if (config.publish_paused === true) {
    return jsonResponse({ ok: true, skipped: 'publish paused (kill switch)' });
  }
  const start = String(config.operating_start ?? '07:00');
  const end = String(config.operating_end ?? '23:00');
  if (!withinOperatingHours(start, end, nowKstHHMM())) {
    return jsonResponse({ ok: true, skipped: 'outside operating hours' });
  }

  const minScore = Number(config.min_score ?? 60);
  const hourlyCap = Number(config.hourly_cap ?? 5);
  const duplicateHours = Number(config.duplicate_window_hours ?? 6);
  const windowStart = new Date(Date.now() - duplicateHours * 3_600_000).toISOString();

  // 최근 중복 체크 창 안에서 발행된 후보 키워드 (중복 제외용).
  const { data: recentPosts } = await supabase
    .from('issue_candidate')
    .select('keyword')
    .not('last_published_at', 'is', null)
    .gte('last_published_at', windowStart);

  const created: number[] = [];
  let publishedCount = 0;

  for (const category of CATEGORIES) {
    if (publishedCount >= hourlyCap) break;
    const { data: top } = await supabase
      .from('issue_candidate')
      .select('*')
      .eq('category', category)
      .in('status', ['RANKED'])
      .eq('sensitive_flag', false)
      .order('category_rank', { ascending: true })
      .limit(1)
      .single();
    if (!top) continue;
    if ((top.score ?? 0) < minScore) continue; // 60점 미만이면 보류·빈 슬롯 (2위를 대신 올리지 않는다)

    const duplicate = (recentPosts ?? []).some((p) =>
      isDuplicate(top.keyword, p.keyword as string),
    );
    if (duplicate) {
      await supabase
        .from('issue_candidate')
        .update({ status: 'SKIPPED_DUPLICATE' })
        .eq('candidate_id', top.candidate_id);
      continue;
    }

    // 이미 대기 중인 작업이 있으면 중복 생성하지 않는다.
    const { data: existing } = await supabase
      .from('publish_job')
      .select('job_id')
      .eq('candidate_id', top.candidate_id)
      .in('status', ['QUEUED', 'WRITING', 'PUBLISHING'])
      .limit(1);
    if (existing && existing.length > 0) continue;

    const draftBody = [
      '초안 뼈대 (본문은 9.3 작성 규칙으로 다듬어야 한다)',
      '',
      `핵심 팩트: ${top.reason ?? top.keyword}`,
      `점수: ${top.score}점 (카테고리 ${category} 1위)`,
      '',
      '배경·타임라인: (출처 신호에서 확인된 사실만으로 채울 것)',
      '해석: (운영자 관점의 해석을 붙일 것)',
      '',
      '출처: 후보 상세의 출처 링크 참조 (candidate_signal)',
    ].join('\n');

    const { data: job } = await supabase
      .from('publish_job')
      .insert({
        candidate_id: top.candidate_id,
        job_type: 'REGULAR',
        status: 'QUEUED',
        draft_title: top.keyword,
        draft_body: draftBody,
      })
      .select()
      .single();
    if (job) {
      await supabase
        .from('issue_candidate')
        .update({ status: 'QUEUED' })
        .eq('candidate_id', top.candidate_id);
      created.push(job.job_id);
      publishedCount++;
    }
  }

  return jsonResponse({ ok: true, jobsCreated: created });
});
