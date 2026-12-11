// 스코어링 계산식 — SI 설계문서 v1.6 5.2절 (100점 만점).
// 구간·임계값은 초기값이며, 세부 점수와 계산 입력값은 score_detail에 기록해
// 주간 분석(9.4)으로 보정한다. Edge Functions 쪽 _shared/scoring.ts와 같은 식이다.

export interface FreshnessInput {
  /** 발견 후 경과 시간 (시간 단위) */
  hoursSinceFirstSeen: number;
}

/** 신선도 30점: 0~2시간 30점, 2~6시간 30-3(t-2)점, 6시간 초과 max(0, 18-6(t-6))점 */
export function freshnessScore(t: number): number {
  if (t <= 2) return 30;
  if (t <= 6) return 30 - 3 * (t - 2);
  return Math.max(0, 18 - 6 * (t - 6));
}

export interface RiseInput {
  sourceCount: number;
  /** 직전 스냅샷 대비 순위 상승 폭 (계단 수). 신규 상위권 진입이면 10 이상으로 취급 */
  rankRise: number;
  /** 최근 1시간 검색량 vs 직전 1시간 증가율 (%). 측정 불가 시 null */
  searchGrowthPct: number | null;
}

/**
 * 상승세 30점 = 소스 수 12점 + 순위 상승폭 9점 + 검색량 증가율 9점.
 * 1개 소스만 있으면 총점 상한 15점. 검색량을 측정할 수 없으면 나머지 두 항목을
 * 30점 만점으로 비례 환산한다.
 */
export function riseScore(input: RiseInput): number {
  const sourcePoints =
    input.sourceCount <= 0
      ? 0
      : input.sourceCount === 1
        ? 4
        : input.sourceCount === 2
          ? 8
          : input.sourceCount === 3
            ? 11
            : 12;
  const risePoints =
    input.rankRise <= 0 ? 0 : input.rankRise <= 4 ? 3 : input.rankRise <= 9 ? 6 : 9;
  let total: number;
  if (input.searchGrowthPct === null) {
    total = ((sourcePoints + risePoints) / 21) * 30;
  } else {
    const growthPoints =
      input.searchGrowthPct <= 0
        ? 0
        : input.searchGrowthPct <= 20
          ? 3
          : input.searchGrowthPct <= 100
            ? 6
            : 9;
    total = sourcePoints + risePoints + growthPoints;
  }
  if (input.sourceCount <= 1) total = Math.min(total, 15);
  return Math.round(total * 10) / 10;
}

export interface FitInput {
  /** 핵심 키워드 일치 수 */
  keywordMatches: number;
  /** 소스 분야 정보: 'match' | 'unknown' | 'mismatch' */
  sourceField: 'match' | 'unknown' | 'mismatch';
  /** 운영자가 카테고리를 수동 지정했으면 만점 처리 */
  manualCategory?: boolean;
}

/** 카테고리 적합도 20점 = 키워드 사전 12점 + 소스 분야 8점 */
export function fitScore(input: FitInput): number {
  if (input.manualCategory) return 20;
  const keywordPoints =
    input.keywordMatches >= 2 ? 12 : input.keywordMatches === 1 ? 8 : 0;
  const fieldPoints =
    input.sourceField === 'match' ? 8 : input.sourceField === 'unknown' ? 4 : 0;
  return keywordPoints + fieldPoints;
}

export interface SaturationInput {
  /** 최근 6시간 우리 블로그 동일·유사 주제 발행 글 수 */
  ownPostsLast6h: number;
  /** 최근 6시간 소스에서 확인된 동일 주제 기사·글 수 */
  competingItemsLast6h: number;
}

/** 포화도 역점수 20점 = 우리 발행 글 10점 + 경쟁 글 밀도 10점 */
export function saturationScore(input: SaturationInput): number {
  const ownPoints =
    input.ownPostsLast6h <= 0 ? 10 : input.ownPostsLast6h === 1 ? 4 : 0;
  const competing = input.competingItemsLast6h;
  const competingPoints =
    competing <= 5 ? 10 : competing <= 20 ? 7 : competing <= 50 ? 4 : 0;
  return ownPoints + competingPoints;
}

/** 점수 가중치 4개 요소. 기본값은 SI 5.2 배점(30·30·20·20)이며 합계 100이다. */
export interface ScoreWeights {
  freshness: number;
  rise: number;
  fit: number;
  saturation: number;
}

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  freshness: 30,
  rise: 30,
  fit: 20,
  saturation: 20,
};

/** 각 요소의 기본 만점 (가중치를 바꾸기 전 기준). */
const DEFAULT_MAX: ScoreWeights = { ...DEFAULT_SCORE_WEIGHTS };

/**
 * 가중치를 세부 점수에 적용한다. 각 요소 점수를
 * (가중치 / 기본 만점) 비율로 환산한다 — 가중치가 기본값이면 그대로다.
 * 상승세의 1개 소스 상한(기본 15점)도 같은 비율로 환산된다.
 */
export function applyScoreWeights(
  parts: ScoreWeights,
  weights: ScoreWeights,
): ScoreWeights {
  const scale = (key: keyof ScoreWeights) => weights[key] / DEFAULT_MAX[key];
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    freshness: round1(parts.freshness * scale('freshness')),
    rise: round1(parts.rise * scale('rise')),
    fit: round1(parts.fit * scale('fit')),
    saturation: round1(parts.saturation * scale('saturation')),
  };
}

/** 가중치가 적용된 총점 (100점 상한). */
export function weightedTotalScore(
  parts: ScoreWeights,
  weights: ScoreWeights,
): number {
  const w = applyScoreWeights(parts, weights);
  return Math.min(
    100,
    Math.round((w.freshness + w.rise + w.fit + w.saturation) * 10) / 10,
  );
}

/**
 * 카테고리의 유효 가중치를 정한다. 카테고리별 가중치가 있으면 그걸,
 * 없으면 기본 가중치를 쓴다. 형태가 잘못된 값은 기본값으로 돌린다.
 */
export function resolveScoreWeights(
  base: unknown,
  perCategory: unknown,
  category: string,
): ScoreWeights {
  const valid = (v: unknown): v is ScoreWeights =>
    typeof v === 'object' &&
    v !== null &&
    ['freshness', 'rise', 'fit', 'saturation'].every(
      (k) =>
        typeof (v as Record<string, unknown>)[k] === 'number' &&
        ((v as Record<string, number>)[k] as number) >= 0,
    ) &&
    (['freshness', 'rise', 'fit', 'saturation'] as const).reduce(
      (a, k) => a + ((v as Record<string, number>)[k] as number),
      0,
    ) === 100;
  if (
    typeof perCategory === 'object' &&
    perCategory !== null &&
    valid((perCategory as Record<string, unknown>)[category])
  ) {
    return (perCategory as Record<string, ScoreWeights>)[category];
  }
  if (valid(base)) return base as ScoreWeights;
  return { ...DEFAULT_SCORE_WEIGHTS };
}

export interface TotalScoreInput {
  freshness: number;
  rise: number;
  fit: number;
  saturation: number;
  /** 카테고리 가중치 (관리자 설정, 기본 1.0). 가중치는 총점에 곱하지 않고
   *  동점 처리·정렬 보조로만 쓴다 — 카테고리 간 직접 비교를 하지 않기 때문. */
  weight?: number;
}

export function totalScore(input: TotalScoreInput): number {
  const sum = input.freshness + input.rise + input.fit + input.saturation;
  return Math.min(100, Math.round(sum * 10) / 10);
}

/** 토큰 자카드 유사도. 0.7 이상이면 동일 내용으로 판정한다 (v1.6 5.3). */
export function jaccardSimilarity(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection++;
  const union = a.size + b.size - intersection;
  return union > 0 && intersection / union >= 0.7;
}

/** 키워드 정규화: 소문자화, 공백 정리, 조사·특수문자 제거(간이). */
export function normalizeTokens(keyword: string): Set<string> {
  return new Set(
    keyword
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0),
  );
}
