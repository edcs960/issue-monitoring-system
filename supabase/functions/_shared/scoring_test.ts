// 스코어링 식 검증 — SI v1.7 5.2 (TC-11).
import { assertEquals } from '@std/assert';
import {
  applyScoreWeights,
  DEFAULT_SCORE_WEIGHTS,
  freshnessScore,
  resolveScoreWeights,
  riseScore,
  fitScore,
  saturationScore,
  totalScore,
  weightedTotalScore,
} from './scoring.ts';

Deno.test('freshness: 0-2h 30점, 2-6h 선형 감소, 6h 초과 추가 감소', () => {
  assertEquals(freshnessScore(0), 30);
  assertEquals(freshnessScore(2), 30);
  assertEquals(freshnessScore(4), 24); // 30-3*(4-2)
  assertEquals(freshnessScore(6), 18);
  assertEquals(freshnessScore(7), 12); // 18-6*1
  assertEquals(freshnessScore(9), 0);
  assertEquals(freshnessScore(100), 0);
});

Deno.test('rise: 소스 수 12 + 상승 9 + 증가율 9 = 30점 만점', () => {
  assertEquals(riseScore({ sourceCount: 4, rankRise: 10, searchGrowthPct: 150 }), 30);
  assertEquals(riseScore({ sourceCount: 1, rankRise: 0, searchGrowthPct: 0 }), 4);
  assertEquals(riseScore({ sourceCount: 2, rankRise: 3, searchGrowthPct: 50 }), 8 + 3 + 6);
  assertEquals(riseScore({ sourceCount: 3, rankRise: 6, searchGrowthPct: 10 }), 11 + 6 + 3);
});

Deno.test('rise: 1개 소스만 있으면 상한 15점', () => {
  assertEquals(riseScore({ sourceCount: 1, rankRise: 10, searchGrowthPct: 200 }), 15);
  // 검색량 측정 불가 시 비례 환산 후에도 상한 15점
  assertEquals(riseScore({ sourceCount: 1, rankRise: 10, searchGrowthPct: null }), 15);
});

Deno.test('rise: 검색량 측정 불가 시 나머지 두 항목을 30점 만점으로 비례 환산', () => {
  // (12 + 9) / 21 * 30 = 30
  assertEquals(riseScore({ sourceCount: 4, rankRise: 10, searchGrowthPct: null }), 30);
  // (4 + 0) / 21 * 30 = 5.7
  assertEquals(riseScore({ sourceCount: 1, rankRise: 0, searchGrowthPct: null }), 5.7);
});

Deno.test('fit: 키워드 12 + 소스 분야 8, 수동 지정 시 만점', () => {
  assertEquals(fitScore(2, 'match'), 20);
  assertEquals(fitScore(1, 'unknown'), 12);
  assertEquals(fitScore(0, 'mismatch'), 0);
  assertEquals(fitScore(0, 'unknown', true), 20);
});

Deno.test('saturation: 우리 발행 10 + 경쟁 밀도 10', () => {
  assertEquals(saturationScore(0, 0), 20);
  assertEquals(saturationScore(1, 10), 4 + 7);
  assertEquals(saturationScore(2, 100), 0);
});

Deno.test('total: 100점 상한', () => {
  assertEquals(totalScore({ freshness: 30, rise: 30, fit: 20, saturation: 20 }), 100);
  assertEquals(totalScore({ freshness: 30, rise: 15, fit: 12, saturation: 14 }), 71);
});

Deno.test('가중치: 기본값이면 그대로', () => {
  assertEquals(
    applyScoreWeights({ freshness: 27, rise: 24, fit: 20, saturation: 17 }, DEFAULT_SCORE_WEIGHTS),
    { freshness: 27, rise: 24, fit: 20, saturation: 17 },
  );
  assertEquals(
    weightedTotalScore({ freshness: 27, rise: 24, fit: 20, saturation: 17 }, DEFAULT_SCORE_WEIGHTS),
    88,
  );
});

Deno.test('가중치: 요소별로 비율 환산한다', () => {
  // 만점 구성(30·30·20·20)을 40·30·20·10으로 바꾸면 그대로 40·30·20·10.
  assertEquals(
    applyScoreWeights(
      { freshness: 30, rise: 30, fit: 20, saturation: 20 },
      { freshness: 40, rise: 30, fit: 20, saturation: 10 },
    ),
    { freshness: 40, rise: 30, fit: 20, saturation: 10 },
  );
  // 절반 점수는 절반으로 환산된다.
  assertEquals(
    applyScoreWeights(
      { freshness: 15, rise: 15, fit: 10, saturation: 10 },
      { freshness: 40, rise: 30, fit: 20, saturation: 10 },
    ),
    { freshness: 20, rise: 15, fit: 10, saturation: 5 },
  );
  // 1개 소스 상한(상승세 15점)도 비율대로 환산된다: 15 * (20/30) = 10.
  assertEquals(
    applyScoreWeights(
      { freshness: 30, rise: 15, fit: 20, saturation: 20 },
      { freshness: 30, rise: 20, fit: 20, saturation: 30 },
    ),
    { freshness: 30, rise: 10, fit: 20, saturation: 30 },
  );
});

Deno.test('가중치: 카테고리별 가중치가 기본 가중치보다 우선한다', () => {
  const base = { freshness: 30, rise: 30, fit: 20, saturation: 20 };
  const perCategory = {
    LIFE: { freshness: 40, rise: 30, fit: 20, saturation: 10 },
  };
  assertEquals(resolveScoreWeights(base, perCategory, 'LIFE'), perCategory.LIFE);
  assertEquals(resolveScoreWeights(base, perCategory, 'SPORTS'), base);
});

Deno.test('가중치: 형태가 잘못된 값은 기본값으로 돌린다', () => {
  assertEquals(resolveScoreWeights({ freshness: 50, rise: 50 }, {}, 'SPORTS'), DEFAULT_SCORE_WEIGHTS);
  assertEquals(
    resolveScoreWeights(DEFAULT_SCORE_WEIGHTS, { LIFE: { freshness: 10 } }, 'LIFE'),
    DEFAULT_SCORE_WEIGHTS,
  );
  assertEquals(resolveScoreWeights(null, null, 'SPORTS'), DEFAULT_SCORE_WEIGHTS);
});
