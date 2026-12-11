// 스코어링 계산식 — SI 설계문서 v1.6 5.2절 (100점 만점).
// apps/web/src/lib/scoring.ts 와 같은 식이다. Edge Function 쪽이 판정의 기준이다.

/** 신선도 30점: 0~2시간 30점, 2~6시간 30-3(t-2)점, 6시간 초과 max(0, 18-6(t-6))점 */
export function freshnessScore(hoursSinceFirstSeen: number): number {
  const t = hoursSinceFirstSeen;
  if (t <= 2) return 30;
  if (t <= 6) return 30 - 3 * (t - 2);
  return Math.max(0, 18 - 6 * (t - 6));
}

export interface RiseInput {
  sourceCount: number;
  rankRise: number;
  searchGrowthPct: number | null;
}

/** 상승세 30점 = 소스 수 12점 + 순위 상승폭 9점 + 검색량 증가율 9점. 1개 소스만 있으면 상한 15점. */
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

/** 카테고리 적합도 20점 = 키워드 사전 12점 + 소스 분야 8점 */
export function fitScore(
  keywordMatches: number,
  sourceField: 'match' | 'unknown' | 'mismatch',
  manualCategory = false,
): number {
  if (manualCategory) return 20;
  const keywordPoints =
    keywordMatches >= 2 ? 12 : keywordMatches === 1 ? 8 : 0;
  const fieldPoints =
    sourceField === 'match' ? 8 : sourceField === 'unknown' ? 4 : 0;
  return keywordPoints + fieldPoints;
}

/** 포화도 역점수 20점 = 우리 발행 글 10점 + 경쟁 글 밀도 10점 */
export function saturationScore(ownPostsLast6h: number, competingItemsLast6h: number): number {
  const ownPoints =
    ownPostsLast6h <= 0 ? 10 : ownPostsLast6h === 1 ? 4 : 0;
  const competingPoints =
    competingItemsLast6h <= 5
      ? 10
      : competingItemsLast6h <= 20
        ? 7
        : competingItemsLast6h <= 50
          ? 4
          : 0;
  return ownPoints + competingPoints;
}

export function totalScore(parts: {
  freshness: number;
  rise: number;
  fit: number;
  saturation: number;
}): number {
  return Math.min(
    100,
    Math.round(
      (parts.freshness + parts.rise + parts.fit + parts.saturation) * 10,
    ) / 10,
  );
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

const WEIGHT_KEYS = ['freshness', 'rise', 'fit', 'saturation'] as const;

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
    WEIGHT_KEYS.every(
      (k) =>
        typeof (v as Record<string, unknown>)[k] === 'number' &&
        ((v as Record<string, number>)[k] as number) >= 0,
    ) &&
    WEIGHT_KEYS.reduce(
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
