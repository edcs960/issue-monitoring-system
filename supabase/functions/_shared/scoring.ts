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
