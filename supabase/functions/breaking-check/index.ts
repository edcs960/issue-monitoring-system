// breaking-check — 속보 판정 Edge Function (SI v1.9 5.3).
// 기본 10분마다 핵심 소스 신호를 보고, 속보 3개 기준 중 하나라도 충족하고
// 사실 확인이 된 경우에만 긴급도 S로 판정하고 속보 발행 작업을 만든다.
//
// 속보 기준 (하나라도 충족 + 사실 확인):
// (1) 네이버 뉴스 속보·긴급 표시 — naver_news_mostread 신호의 breaking 플래그
// (2) 키워드 급상승 — (2a) 네이트 실시간 검색어 신규 진입·3계단 이상 상승,
//     또는 (2b) 네이버 데이터랩 검색량 급등 (전일 대비 +50% 이상).
//     구글 트렌드 급상승 기준은 v1.9에서 빠졌다 (비공식 API 404, 우회 수집 제외).
// (3) 30분 안에 주요 매체 3곳 이상 동시 보도 — source_count >= 3
// 사실 확인: 2개 이상 소스에서 확인되거나, 속보 플래시가 있는 주요 매체 원본.
// 제외·보류: 미확인 루머, 사망·재난·미성년 관련 미확인 이슈, 단일 출처만 있는 경우.
// 충족해도 발행은 publish_job 큐 등록까지만 한다. 실제 발행은 어사이드 Routine이 한다.
// 운영 시간(07:00~23:00) 밖이거나 킬 스위치가 켜져 있으면 큐 등록은 다음 주기로 미룬다.
import {
  createServiceClient,
  getConfig,
  nowKstHHMM,
  withinOperatingHours,
  jsonResponse,
  linkedSignals,
} from '../_shared/supabase.ts';
import { buildDraft, type DraftSource } from '../_shared/draft.ts';
import { RUMOR_KEYWORDS } from '../_shared/classify.ts';
import { detectBreakingCriterion } from '../_shared/breaking.ts';

Deno.serve(async (_req) => {
  const supabase = createServiceClient();
  const config = await getConfig(supabase);
  const paused = config.publish_paused === true;
  const start = String(config.operating_start ?? '07:00');
  const end = String(config.operating_end ?? '23:00');
  const inHours = withinOperatingHours(start, end, nowKstHHMM());

  const thirtyMinAgo = new Date(Date.now() - 30 * 60_000).toISOString();
  const oneHourAgo = new Date(Date.now() - 60 * 60_000).toISOString();

  const { data: candidates, error } = await supabase
    .from('issue_candidate')
    .select('*')
    .in('status', ['NEW', 'RANKED'])
    .eq('sensitive_flag', false)
    .gte('first_seen_at', thirtyMinAgo);
  if (error) return jsonResponse({ ok: false, error: error.message }, 500);

  const flagged: number[] = [];
  const held: Array<{ candidate_id: number; reason: string }> = [];

  for (const c of candidates ?? []) {
    // 연결된 최근 신호 (기준 판정 재료).
    const { data: linked } = await supabase
      .from('candidate_signal')
      .select('signal!inner(source_id, keyword, discovered_at, raw_payload, source_url)')
      .eq('candidate_id', c.candidate_id)
      .gte('signal.discovered_at', oneHourAgo)
      .limit(20);
    const signals = linkedSignals<{
      source_id: string;
      keyword: string;
      discovered_at: string;
      raw_payload: Record<string, unknown> | null;
      source_url: string | null;
    }>(linked);

    const hasBreakingFlag = signals.some(
      (s) => s.source_id === 'naver_news_mostread' && s.raw_payload?.breaking === true,
    );
    const multiSource3 = (c.source_count ?? 0) >= 3;

    // 기준 (1)·(2)는 _shared/breaking.ts에서, (3)은 source_count로 판정한다.
    let criterion: string | null = detectBreakingCriterion(signals);
    if (!criterion && multiSource3) criterion = '30분 내 3곳 이상 소스 동시 확인';
    if (!criterion) continue;

    // 사실 확인: 2개 이상 소스 확인 또는 속보 플래시가 있는 주요 매체 원본.
    const verified = (c.source_count ?? 0) >= 2 || hasBreakingFlag;
    if (!verified) {
      held.push({ candidate_id: c.candidate_id, reason: '단일 출처만 있어 사실 확인 불가' });
      continue;
    }
    // 미확인 루머 표현은 속보에서 제외한다.
    if (RUMOR_KEYWORDS.some((k) => c.keyword.includes(k))) {
      held.push({ candidate_id: c.candidate_id, reason: '미확인 루머 표현 포함' });
      continue;
    }

    await supabase
      .from('issue_candidate')
      .update({
        is_breaking: true,
        urgency: 'S',
        breaking_reason: criterion,
      })
      .eq('candidate_id', c.candidate_id);
    flagged.push(c.candidate_id);

    // 운영 시간 밖·킬 스위치면 큐 등록은 미룬다 (판정만 남긴다).
    if (paused || !inHours) continue;

    // 이미 속보 작업이 있으면 중복 생성하지 않는다.
    const { data: existing } = await supabase
      .from('publish_job')
      .select('job_id')
      .eq('candidate_id', c.candidate_id)
      .eq('job_type', 'BREAKING')
      .in('status', ['QUEUED', 'WRITING', 'PUBLISHING'])
      .limit(1);
    if (existing && existing.length > 0) continue;

    const draftSources: DraftSource[] = signals
      .filter((s) => s.source_url)
      .slice(0, 5)
      .map((s) => ({
        title: s.keyword,
        url: s.source_url,
        sourceId: s.source_id,
        breaking: s.raw_payload?.breaking === true,
      }));
    const draft = buildDraft({
      keyword: c.keyword,
      category: c.category,
      score: c.score ?? undefined,
      isBreaking: true,
      breakingReason: criterion,
      firstSeenAt: c.first_seen_at,
      sourceCount: c.source_count ?? 0,
      sources: draftSources,
    }, `breaking-${c.candidate_id}`);

    await supabase.from('publish_job').insert({
      candidate_id: c.candidate_id,
      job_type: 'BREAKING',
      status: 'QUEUED',
      draft_title: draft.title,
      draft_body: draft.body,
    });
  }

  return jsonResponse({ ok: true, breaking: flagged, held });
});
