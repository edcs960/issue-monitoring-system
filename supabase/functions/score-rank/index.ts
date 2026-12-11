// score-rank — 스코어링·순위 산정 Edge Function (SI 5장).
// NEW/RANKED 후보의 점수를 다시 계산하고(신선도·상승세·적합도·포화도),
// 카테고리별 순위를 매긴 뒤 ranking_snapshot에 저장한다.
// 호출: pg_cron 'score-rank-hourly' (매시간 5분) + 신호 수신 시 재계산.
import { createServiceClient, jsonResponse } from '../_shared/supabase.ts';
import {
  freshnessScore,
  riseScore,
  fitScore,
  saturationScore,
  totalScore,
} from '../_shared/scoring.ts';

// TODO: 키워드 사전(카테고리별 핵심 키워드)을 별도 설정으로 분리한다.
// 지금은 간이 사전으로 뼈대만 둔다.
const KEYWORD_DICT: Record<string, string[]> = {
  SPORTS: ['경기', '이적', '선수', '우승', '골', 'FA'],
  ENTERTAINMENT: ['컴백', '드라마', '영화', '아이돌', '배우', '가수'],
  SOCIETY: ['사건', '정책', '교통', '날씨', '지진', '화재'],
  LIFE: ['꿀팁', '맛집', '레시피', '생활', '할인', '여행'],
  AI_TECH: ['모델', 'MCP', '플러그인', '스킬', '에이전트', 'API', 'LLM', 'GPT', 'Claude'],
};

Deno.serve(async (_req) => {
  const supabase = createServiceClient();

  const { data: candidates, error } = await supabase
    .from('issue_candidate')
    .select('*')
    .in('status', ['NEW', 'RANKED'])
    .eq('sensitive_flag', false);
  if (error) return jsonResponse({ ok: false, error: error.message }, 500);

  const now = Date.now();
  const updated: { candidate_id: number; category: string; score: number }[] = [];

  for (const c of candidates ?? []) {
    const hours = (now - new Date(c.first_seen_at).getTime()) / 3_600_000;
    const freshness = freshnessScore(hours);

    // 상승세: 소스 수 + 직전 스냅샷 대비 순위 상승폭. 검색량 증가율은
    // 소스가 제공하지 않으면 null로 두고 비례 환산한다.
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
    const rise = riseScore({
      sourceCount: c.source_count ?? 0,
      rankRise,
      searchGrowthPct: null,
    });

    // 적합도: 키워드 사전 일치 수 + 소스 분야 정보(스캐폴드에서는 키워드만 본다).
    const dict = KEYWORD_DICT[c.category as string] ?? [];
    const keywordMatches = dict.filter((k) => c.keyword.includes(k)).length;
    const fit = fitScore(keywordMatches, 'unknown');

    // 포화도: 최근 6시간 우리 블로그 동일 주제 발행 수 + 경쟁 글 밀도(스캐폴드: 발행 이력만 본다).
    const sixHoursAgo = new Date(now - 6 * 3_600_000).toISOString();
    const { count: ownCount } = await supabase
      .from('post')
      .select('*', { count: 'exact', head: true })
      .eq('candidate_id', c.candidate_id)
      .gte('published_at', sixHoursAgo);
    const saturation = saturationScore(ownCount ?? 0, 0);

    const score = totalScore({ freshness, rise, fit, saturation });
    const scoreDetail = {
      freshness,
      rise,
      fit,
      saturation,
      inputs: { hoursSinceFirstSeen: Math.round(hours * 10) / 10, sourceCount: c.source_count ?? 0 },
    };
    await supabase
      .from('issue_candidate')
      .update({ score, score_detail: scoreDetail, status: 'RANKED' })
      .eq('candidate_id', c.candidate_id);
    updated.push({ candidate_id: c.candidate_id, category: c.category, score });
  }

  // 카테고리별 순위 매기기 + 스냅샷 저장 (동점 시 신선도 높은 것, 복수 소스 확인된 것 우선).
  const categories = ['SPORTS', 'ENTERTAINMENT', 'SOCIETY', 'LIFE', 'AI_TECH'];
  for (const category of categories) {
    const { data: ranked } = await supabase
      .from('issue_candidate')
      .select('candidate_id, score, score_detail')
      .eq('category', category)
      .in('status', ['NEW', 'RANKED'])
      .order('score', { ascending: false })
      .limit(20);
    let rank = 0;
    for (const row of ranked ?? []) {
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
