// collect — 소스별 수집 Edge Function (SI 4장).
// 활성화된 소스를 돌아가며 신호를 수집해 signal 테이블에 넣고,
// collect_log에 실행 결과를 남긴다. 일시 오류는 최대 3회 재시도한다.
// 호출: pg_cron 'collect-hourly' (매시간) + 속보 체크 시 핵심 소스만.
//
// TODO(소스별 구현, SI 4장 준수): 각 collector는 해당 소스의 이용약관·robots를
// 지키고, 제목·링크만 수집하며 본문 복제를 하지 않는다. 우회 수집 금지.
// - google_trends: 공식 API가 없어 수집 방식 약관 검토 후 구현
// - naver_shorts: AI 선정 주제 목록 (단독 근거 금지, 교차 확인용)
// - naver_news_mostread: 속보·긴급 표시 확인
// - naver_datalab: 일 단위 추이 검증 (실시간 감지 아님)
// - youtube_trending: 공식 API 쿼터 관리 (YOUTUBE_API_KEY 시크릿 필요)
// - dima_tools: 교차 검증 보조 신호
// - github_trending / mcp_directory / model_release_notes / tech_blogs / product_hunt:
//   AI·기술 전용 소스 (기본 1시간). 공식 출처 우선, 보안 경고는 사실 확인 전 발행 보류.
import { createServiceClient, getConfig, jsonResponse } from '../_shared/supabase.ts';
import type { RawSignal, CollectResult } from '../_shared/types.ts';

const MAX_RETRIES = 3;

async function fetchText(url: string, timeoutMs = 10_000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'issue-monitoring-system/0.1 (+https://github.com/edcs960/issue-monitoring-system)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// --- Source collectors: 각 소스의 파싱은 TODO로 남기고, 공통 뼈대만 둔다. ---
type Collector = (sourceId: string) => Promise<RawSignal[]>;

const collectors: Record<string, Collector> = {
  google_trends: async (_id) => {
    // TODO: 약관 검토 후 구현. 급상승 키워드 + 순위.
    return [];
  },
  naver_shorts: async (_id) => {
    // TODO: 숏텐츠 주제 목록 파싱. 단독 근거 금지.
    return [];
  },
  naver_news_mostread: async (_id) => {
    // TODO: 많이 본 뉴스 목록 + 속보·긴급 표시 확인.
    return [];
  },
  naver_datalab: async (_id) => {
    // TODO: 일 단위 추이 검증용. 실시간 감지 아님.
    return [];
  },
  youtube_trending: async (_id) => {
    // TODO: YouTube Data API videos.list(chart=mostPopular). API 키는 시크릿으로 주입.
    return [];
  },
  dima_tools: async (_id) => {
    // TODO: 교차 검증 보조 신호.
    return [];
  },
  github_trending: async (_id) => {
    // TODO: GitHub Trending 파싱. 스타 수만으로 판단 금지.
    return [];
  },
  mcp_directory: async (_id) => {
    // TODO: MCP 서버 디렉터리 목록 파싱.
    return [];
  },
  model_release_notes: async (_id) => {
    // TODO: 모델·API 공식 릴리스 노트 RSS 파싱.
    return [];
  },
  tech_blogs: async (_id) => {
    // TODO: 기술 블로그·커뮤니티 RSS 파싱 (보안 경고 포함).
    return [];
  },
  product_hunt: async (_id) => {
    // TODO: Product Hunt 신규 AI 도구 목록.
    return [];
  },
};

async function collectOne(
  supabase: ReturnType<typeof createServiceClient>,
  sourceId: string,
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
      const collector = collectors[sourceId];
      if (!collector) throw new Error(`no collector for source: ${sourceId}`);
      signals = await collector(sourceId);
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
  const targets = only ? enabled.filter((id) => only.includes(id)) : enabled;
  void config; // 주기·on/off는 config.source_enabled으로도 조절 가능 (향후 확장)
  const results: CollectResult[] = [];
  for (const sourceId of targets) {
    results.push(await collectOne(supabase, sourceId));
  }
  return jsonResponse({ ok: true, results });
});

export { fetchText };
