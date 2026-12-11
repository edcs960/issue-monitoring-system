// collect — 소스별 수집 Edge Function (SI v1.7 4장).
// 활성화된 소스를 돌아가며 신호를 수집해 signal 테이블에 넣고,
// collect_log에 실행 결과를 남긴다. 일시 오류는 최대 3회 재시도한다.
// 수집이 끝나면 정규화·병합(mergeSignals)으로 후보를 만든다.
// 호출: pg_cron 'collect-hourly' (매시간) + 속보 체크 시 핵심 소스만.
//
// 수집 원칙 (SI 4장·10.2): 제목·링크·순위만 수집하고 본문은 복제하지 않는다.
// 각 소스의 이용약관·robots를 지키고, 우회 수집은 하지 않는다.
// 키가 필요한 소스(YouTube·DataLab·Product Hunt·네이버 뉴스 검색·다음 검색)는
// Edge Function 시크릿에서 읽는다. 키가 없으면 해당 소스만 실패로 기록하고
// 나머지는 계속 돈다. 네이트 실시간 검색어는 키가 필요 없다.
import { createServiceClient, getConfig, jsonResponse } from '../_shared/supabase.ts';
import { COLLECTORS, type CollectorContext } from '../_shared/collectors.ts';
import { mergeSignals } from '../_shared/normalize.ts';
import type { RawSignal, CollectResult } from '../_shared/types.ts';

const MAX_RETRIES = 3;

async function collectOne(
  supabase: ReturnType<typeof createServiceClient>,
  sourceId: string,
  ctx: CollectorContext,
): Promise<CollectResult> {
  const startedAt = new Date().toISOString();
  const { data: log } = await supabase
    .from('collect_log')
    .insert({ source_id: sourceId, started_at: startedAt, status: 'RUNNING' })
    .select()
    .single();

  let lastError: string | undefined;
  let signals: RawSignal[] = [];
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const collector = COLLECTORS[sourceId];
      if (!collector) throw new Error(`no collector for source: ${sourceId}`);
      signals = await collector(ctx);
      lastError = undefined;
      break;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt < MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, 2 ** attempt * 1000));
      }
    }
  }

  if (lastError) {
    if (log) {
      await supabase.from('collect_log').update({
        finished_at: new Date().toISOString(),
        status: 'FAILED',
        error_message: lastError,
      }).eq('log_id', log.log_id);
    }
    await supabase.from('source').update({ last_error: lastError }).eq('source_id', sourceId);
    return { sourceId, status: 'FAILED', itemsCollected: 0, error: lastError };
  }

  if (signals.length > 0) {
    await supabase.from('signal').insert(
      signals.map((s) => ({
        source_id: s.sourceId,
        keyword: s.keyword,
        rank_value: s.rankValue ?? null,
        metric_value: s.metricValue ?? null,
        source_url: s.sourceUrl ?? null,
        raw_payload: s.rawPayload ?? null,
      })),
    );
  }
  if (log) {
    await supabase.from('collect_log').update({
      finished_at: new Date().toISOString(),
      status: 'OK',
      items_collected: signals.length,
    }).eq('log_id', log.log_id);
  }
  await supabase.from('source').update({
    last_collected_at: new Date().toISOString(),
    last_error: null,
  }).eq('source_id', sourceId);
  return { sourceId, status: 'OK', itemsCollected: signals.length };
}

Deno.serve(async (req) => {
  const supabase = createServiceClient();
  const config = await getConfig(supabase);
  const body = await req.json().catch(() => ({}));
  const only: string[] | undefined = body.only; // 속보 체크용 핵심 소스만 수집할 때
  const { data: sources } = await supabase
    .from('source')
    .select('source_id')
    .eq('enabled', true);
  const enabled = (sources ?? []).map((s) => s.source_id as string);
  const sourceEnabled = (config.source_enabled ?? {}) as Record<string, boolean>;
  const targets = (only ? enabled.filter((id) => only.includes(id)) : enabled)
    .filter((id) => sourceEnabled[id] !== false);

  // DataLab 검증용: 현재 상위 후보 키워드 (최근 24시간, 점수 순 10개).
  const dayAgo = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const { data: topCandidates } = await supabase
    .from('issue_candidate')
    .select('keyword')
    .gte('first_seen_at', dayAgo)
    .order('score', { ascending: false })
    .limit(10);
  const topKeywords = (topCandidates ?? []).map((c) => c.keyword as string);

  const ctx: CollectorContext = {
    getSecret: (name) => Deno.env.get(name),
    topKeywords,
  };

  const results: CollectResult[] = [];
  for (const sourceId of targets) {
    results.push(await collectOne(supabase, sourceId, ctx));
  }

  // 수집 → 정규화·병합 → 후보 생성 (SI 4.2).
  let merge: Awaited<ReturnType<typeof mergeSignals>> | null = null;
  try {
    merge = await mergeSignals(supabase, 3);
  } catch (e) {
    console.error('mergeSignals failed:', e instanceof Error ? e.message : String(e));
  }

  return jsonResponse({ ok: true, results, merge });
});
