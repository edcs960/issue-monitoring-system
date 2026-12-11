// score-rank — 스코어링·순위 산정 Edge Function (SI v1.7 5장).
// NEW/RANKED 후보의 점수를 다시 계산하고(신선도·상승세·적합도·포화도),
// 카테고리별 순위를 매긴 뒤 ranking_snapshot에 저장한다.
// 호출: pg_cron 'score-rank-hourly' (매시간 5분) + 신호 수신 시 재계산.
//
// 점수식 (5.2, 100점 만점):
// - 신선도 30: 0~2h 30점, 2~6h 30-3(t-2), 6h 초과 max(0, 18-6(t-6))
// - 상승세 30: 소스 수 12 + 순위 상승 9 + 검색량 증가 9 (1개 소스만 있으면 상한 15,
//   검색량 측정 불가 시 나머지 두 항목을 30점 만점으로 비례 환산)
// - 적합도 20: 키워드 사전 12 + 소스 분야 8 (수동 지정 시 만점)
// - 포화도 20: 우리 발행 글 10 + 경쟁 글 밀도 10
// 동점 시 신선도 높은 것, 복수 소스 확인된 것 우선. 순위는 카테고리 안에서만 비교한다.
import {
  createServiceClient,
  getConfig,
  jsonResponse,
  linkedSignals,
} from '../_shared/supabase.ts';
import {
  applyScoreWeights,
  freshnessScore,
  resolveScoreWeights,
  riseScore,
  fitScore,
  saturationScore,
  totalScore,
} from '../_shared/scoring.ts';
import { classifyKeyword, fieldFromSources } from '../_shared/classify.ts';
import { isDuplicate } from '../_shared/dedup.ts';

const CATEGORIES = ['SPORTS', 'ENTERTAINMENT', 'SOCIETY', 'LIFE', 'AI_TECH'];

Deno.serve(async (_req) => {
  const supabase = createServiceClient();

  // 관리자 설정의 점수 가중치를 읽는다. 없으면 기본 배점(30·30·20·20).
  // 카테고리별 가중치가 있으면 그 카테고리에만 적용한다.
  const config = await getConfig(supabase);

  const { data: candidates, error } = await supabase
    .from('issue_candidate')
    .select('*')
    .in('status', ['NEW', 'RANKED'])
    .eq('sensitive_flag', false);
  if (error) return jsonResponse({ ok: false, error: error.message }, 500);

  const now = Date.now();
  const updated: { candidate_id: number; category: string; score: number }[] = [];

  // 포화도 경쟁 밀도용: 최근 6시간 신호 (최대 500건, 메모리에서 비교).
  const sixHoursAgo = new Date(now - 6 * 3_600_000).toISOString();
  const { data: recentSignals } = await supabase
    .from('signal')
    .select('keyword')
    .gte('discovered_at', sixHoursAgo)
    .limit(500);
  const recentKeywords = (recentSignals ?? []).map((s) => s.keyword as string);

  for (const c of candidates ?? []) {
    const hours = (now - new Date(c.first_seen_at).getTime()) / 3_600_000;
    const freshness = freshnessScore(hours);

    // 상승세: 소스 수 + 직전 스냅샷 대비 순위 상승폭 + 검색량 증가율.
    // 검색량 증가율은 네이버 데이터랩 신호의 전일 대비 증감률(changePct)로
    // 채운다 (v1.9 — 구글 트렌드 트래픽 입력은 없어졌다). 데이터랩 신호가
    // 없으면 null로 두고 나머지 두 항목을 30점 만점으로 비례 환산한다.
    const { data: prev } = await supabase
      .from('ranking_snapshot')
      .select('rank')
      .eq('candidate_id', c.candidate_id)
      .order('snapshot_at', { ascending: false })
      .limit(1)
      .single();
    const rankRise = prev?.rank != null && c.category_rank != null
      ? prev.rank - c.category_rank
      : 0;
    const { data: linked } = await supabase
      .from('candidate_signal')
      .select('signal!inner(source_id, raw_payload, discovered_at)')
      .eq('candidate_id', c.candidate_id)
      .limit(20);
    const linkedRows = linkedSignals<{
      source_id: string;
      raw_payload: Record<string, unknown> | null;
      discovered_at: string;
    }>(linked);
    const linkedSources = linkedRows.map((s) => s.source_id);
    const datalabRows = linkedRows
      .filter((s) => s.source_id === 'naver_datalab')
      .sort((a, b) => b.discovered_at.localeCompare(a.discovered_at));
    const datalabChange = datalabRows[0]?.raw_payload?.changePct;
    const searchGrowthPct = typeof datalabChange === 'number' ? datalabChange : null;
    const rise = riseScore({
      sourceCount: c.source_count ?? 0,
      rankRise,
      searchGrowthPct,
    });

    // 적합도: 키워드 사전 일치 수 + 연결된 소스의 분야 정보.
    const cls = classifyKeyword(c.keyword);
    const field = fieldFromSources(linkedSources, c.category);
    // 카테고리가 수동 지정된 후보는 score_detail.manual_category를 본다.
    const manualCategory = (c.score_detail as { manual_category?: boolean } | null)
      ?.manual_category === true;
    const fit = fitScore(cls.keywordMatches, field, manualCategory);

    // 포화도: 최근 6시간 우리 블로그 동일 주제 발행 수 + 경쟁 글 밀도.
    const { count: ownCount } = await supabase
      .from('post')
      .select('*', { count: 'exact', head: true })
      .eq('candidate_id', c.candidate_id)
      .gte('published_at', sixHoursAgo);
    const competingCount = recentKeywords.filter((k) => isDuplicate(k, c.keyword)).length;
    const saturation = saturationScore(ownCount ?? 0, competingCount);

    // 점수 가중치 적용 (기본 30·30·20·20이면 그대로).
    const weights = resolveScoreWeights(
      config.score_weights,
      config.category_score_weights,
      c.category as string,
    );
    const weighted = applyScoreWeights(
      { freshness, rise, fit, saturation },
      weights,
    );
    const score = totalScore(weighted);
    const scoreDetail = {
      freshness: weighted.freshness,
      rise: weighted.rise,
      fit: weighted.fit,
      saturation: weighted.saturation,
      inputs: {
        hoursSinceFirstSeen: Math.round(hours * 10) / 10,
        sourceCount: c.source_count ?? 0,
        searchGrowthPct,
        keywordMatches: cls.keywordMatches,
        sourceField: field,
        ownPostsLast6h: ownCount ?? 0,
        competingItemsLast6h: competingCount,
        scoreWeights: weights,
      },
    };
    await supabase
      .from('issue_candidate')
      .update({ score, score_detail: scoreDetail, status: 'RANKED' })
      .eq('candidate_id', c.candidate_id);
    updated.push({ candidate_id: c.candidate_id, category: c.category, score });
  }

  // 카테고리별 순위 매기기 + 스냅샷 저장 (동점 시 신선도 높은 것, 복수 소스 확인된 것 우선).
  for (const category of CATEGORIES) {
    const { data: ranked } = await supabase
      .from('issue_candidate')
      .select('candidate_id, score, score_detail, first_seen_at, source_count')
      .eq('category', category)
      .in('status', ['NEW', 'RANKED'])
      .order('score', { ascending: false })
      .limit(50);
    const sorted = (ranked ?? []).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const fa = new Date(a.first_seen_at).getTime();
      const fb = new Date(b.first_seen_at).getTime();
      if (fb !== fa) return fb - fa; // 신선도 높은 것 우선
      return (b.source_count ?? 0) - (a.source_count ?? 0); // 복수 소스 확인 우선
    });
    let rank = 0;
    for (const row of sorted.slice(0, 20)) {
      rank++;
      const { data: prevSnap } = await supabase
        .from('ranking_snapshot')
        .select('rank')
        .eq('candidate_id', row.candidate_id)
        .order('snapshot_at', { ascending: false })
        .limit(1)
        .single();
      const rankDelta = prevSnap?.rank != null ? prevSnap.rank - rank : null;
      await supabase.from('issue_candidate').update({
        category_rank: rank,
        rank_delta: rankDelta,
      }).eq('candidate_id', row.candidate_id);
      await supabase.from('ranking_snapshot').insert({
        category,
        candidate_id: row.candidate_id,
        rank,
        score: row.score,
        rank_delta: rankDelta,
      });
    }
  }

  return jsonResponse({ ok: true, rescored: updated.length });
});
