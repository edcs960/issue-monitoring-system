// publish-decide — 발행 판정 Edge Function (SI v1.7 9.1·9.2).
// 기본 1시간마다 카테고리별 1위이면서 최소 점수(기본 60점) 이상인 후보만
// 발행 작업으로 만든다 (카테고리별 발행 수 기본 1개, 시간당 최대 5개).
// 60점 미만이면 보류하고 빈 슬롯으로 둔다 (2위를 대신 올리지 않는다).
// 중복 제외: 기본 최근 6시간 내 동일 내용(토큰 자카드 유사도 0.7 이상) 재발행 금지.
// 운영 시간(기본 07:00~23:00) 밖이면 판정하지 않고, 킬 스위치가 켜져 있으면 멈춘다.
//
// 이 함수는 발행 "판정 + 큐 등록 + 초안 준비"까지만 한다.
// 실제 발행은 어사이드 Routine이 큐 API를 읽어 수행하고,
// 결과는 POST /api/publish-jobs/{id}/complete (API-13)로 되돌려받는다.
// 브라우저 자동화 코드는 이 시스템에 없다.
import {
  createServiceClient,
  getConfig,
  nowKstHHMM,
  withinOperatingHours,
  jsonResponse,
  linkedSignals,
} from '../_shared/supabase.ts';
import { isDuplicate } from '../_shared/dedup.ts';
import { buildDraft, type DraftSource } from '../_shared/draft.ts';

const CATEGORIES = ['SPORTS', 'ENTERTAINMENT', 'SOCIETY', 'LIFE', 'AI_TECH'];

async function candidateSources(
  supabase: ReturnType<typeof createServiceClient>,
  candidateId: number,
): Promise<DraftSource[]> {
  const { data: linked } = await supabase
    .from('candidate_signal')
    .select('signal!inner(source_id, keyword, source_url, raw_payload)')
    .eq('candidate_id', candidateId)
    .limit(10);
  return linkedSignals<{
    source_id: string;
    keyword: string;
    source_url: string | null;
    raw_payload: Record<string, unknown> | null;
  }>(linked)
    .filter((s) => s.source_url)
    .map((s) => ({
      title: s.keyword,
      url: s.source_url,
      sourceId: s.source_id,
      breaking: s.raw_payload?.breaking === true,
    }));
}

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
  const perCategory = Math.max(1, Math.min(3, Number(config.per_category_count ?? 1)));
  const duplicateHours = Number(config.duplicate_window_hours ?? 6);
  const windowStart = new Date(Date.now() - duplicateHours * 3_600_000).toISOString();

  // 최근 중복 체크 창 안에서 발행된 후보 키워드 (중복 제외용).
  const { data: recentPosts } = await supabase
    .from('issue_candidate')
    .select('keyword')
    .not('last_published_at', 'is', null)
    .gte('last_published_at', windowStart);

  const created: number[] = [];
  const held: Array<{ candidate_id: number; category: string; score: number; reason: string }> = [];
  let publishedCount = 0;

  for (const category of CATEGORIES) {
    if (publishedCount >= hourlyCap) break;
    const { data: tops } = await supabase
      .from('issue_candidate')
      .select('*')
      .eq('category', category)
      .in('status', ['RANKED'])
      .eq('sensitive_flag', false)
      .order('category_rank', { ascending: true })
      .limit(perCategory);
    if (!tops || tops.length === 0) continue;

    for (const top of tops) {
      if (publishedCount >= hourlyCap) break;
      if ((top.score ?? 0) < minScore) {
        // 60점 미만이면 보류·빈 슬롯 (2위를 대신 올리지 않는다).
        // 보류 사유를 UI-03에서 볼 수 있게 HOLD 작업을 남긴다 (같은 후보·1시간 내 중복 방지).
        const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
        const { data: existingHold } = await supabase
          .from('publish_job')
          .select('job_id')
          .eq('candidate_id', top.candidate_id)
          .eq('status', 'HOLD')
          .gte('created_at', hourAgo)
          .limit(1);
        if (!existingHold || existingHold.length === 0) {
          await supabase.from('publish_job').insert({
            candidate_id: top.candidate_id,
            job_type: 'REGULAR',
            status: 'HOLD',
            draft_title: top.keyword,
            draft_body: null,
            error_message: `최소 점수 미달로 보류: ${top.score}점 (기준 ${minScore}점 이상)`,
          });
        }
        held.push({
          candidate_id: top.candidate_id,
          category,
          score: top.score ?? 0,
          reason: `below min score (${top.score} < ${minScore})`,
        });
        continue;
      }

      const duplicate = (recentPosts ?? []).some((p) =>
        isDuplicate(top.keyword, p.keyword as string),
      );
      if (duplicate) {
        await supabase
          .from('issue_candidate')
          .update({ status: 'SKIPPED_DUPLICATE' })
          .eq('candidate_id', top.candidate_id);
        held.push({
          candidate_id: top.candidate_id,
          category,
          score: top.score ?? 0,
          reason: `duplicate within ${duplicateHours}h`,
        });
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

      const sources = await candidateSources(supabase, top.candidate_id);
      const draft = buildDraft({
        keyword: top.keyword,
        category,
        score: top.score ?? undefined,
        isBreaking: false,
        firstSeenAt: top.first_seen_at,
        sourceCount: top.source_count ?? 0,
        sources,
      }, `regular-${top.candidate_id}`);

      const { data: job } = await supabase
        .from('publish_job')
        .insert({
          candidate_id: top.candidate_id,
          job_type: 'REGULAR',
          status: 'QUEUED',
          draft_title: draft.title,
          draft_body: draft.body,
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
  }

  return jsonResponse({ ok: true, jobsCreated: created, held });
});
