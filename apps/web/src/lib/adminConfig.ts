// 관리자 설정 키의 허용 범위·기본값·검증 (API-11 저장 경로와
// API-16 복원 경로가 공유한다. 한쪽만 바꾸면 다른 쪽과 어긋나므로
// 범위를 여기에만 둔다).
export const CONFIG_RANGES: Record<string, [number, number]> = {
  publish_interval_minutes: [30, 120],
  per_category_count: [1, 3],
  hourly_cap: [1, 15],
  min_score: [0, 100],
  breaking_check_minutes: [5, 30],
  duplicate_window_hours: [1, 24],
};

/** 점수 가중치 4개 요소 (SI 5.2 배점). 합계는 100이어야 한다. */
export interface ScoreWeights {
  freshness: number;
  rise: number;
  fit: number;
  saturation: number;
}

export const SCORE_WEIGHT_KEYS: (keyof ScoreWeights)[] = [
  'freshness',
  'rise',
  'fit',
  'saturation',
];

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  freshness: 30,
  rise: 30,
  fit: 20,
  saturation: 20,
};

/** 카테고리별 점수 가중치 (기본값은 전 카테고리 30·30·20·20). */
export type CategoryScoreWeights = Record<string, ScoreWeights>;

export const DEFAULT_CATEGORY_SCORE_WEIGHTS: CategoryScoreWeights = {
  SPORTS: { ...DEFAULT_SCORE_WEIGHTS },
  ENTERTAINMENT: { ...DEFAULT_SCORE_WEIGHTS },
  SOCIETY: { ...DEFAULT_SCORE_WEIGHTS },
  LIFE: { ...DEFAULT_SCORE_WEIGHTS },
  AI_TECH: { ...DEFAULT_SCORE_WEIGHTS },
};

export const CONFIG_DEFAULTS: Record<string, unknown> = {
  publish_interval_minutes: 60,
  per_category_count: 1,
  hourly_cap: 5,
  min_score: 60,
  breaking_check_minutes: 10,
  duplicate_window_hours: 6,
  operating_start: '07:00',
  operating_end: '23:00',
  publish_paused: false,
  score_weights: { ...DEFAULT_SCORE_WEIGHTS },
  category_score_weights: JSON.parse(
    JSON.stringify(DEFAULT_CATEGORY_SCORE_WEIGHTS),
  ) as CategoryScoreWeights,
};

const CATEGORIES = ['SPORTS', 'ENTERTAINMENT', 'SOCIETY', 'LIFE', 'AI_TECH'];

function isOperatingTime(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

function isCategoryWeights(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.entries(value as Record<string, unknown>).every(
    ([k, v]) =>
      CATEGORIES.includes(k) && typeof v === 'number' && v >= 0 && v <= 3,
  );
}

function isScoreWeights(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const v = value as Record<string, unknown>;
  if (!SCORE_WEIGHT_KEYS.every((k) => typeof v[k] === 'number')) return false;
  const sum = SCORE_WEIGHT_KEYS.reduce((a, k) => a + (v[k] as number), 0);
  return (
    SCORE_WEIGHT_KEYS.every(
      (k) => (v[k] as number) >= 0 && (v[k] as number) <= 100,
    ) && sum === 100
  );
}

function isCategoryScoreWeights(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return false;
  return entries.every(
    ([k, v]) => CATEGORIES.includes(k) && isScoreWeights(v),
  );
}

function isSourceEnabled(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).every(
    (v) => typeof v === 'boolean',
  );
}

/**
 * 설정값이 해당 키에 유효한지 검사한다. 유효하지 않으면 이유 문자열을,
 * 유효하면 null을 반환한다. 알 수 없는 키는 거부한다.
 */
export function validateConfigValue(
  key: string,
  value: unknown,
): string | null {
  const range = CONFIG_RANGES[key];
  if (range) {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return `${key}는 숫자여야 합니다`;
    }
    if (value < range[0] || value > range[1]) {
      return `${key}는 ${range[0]}~${range[1]} 범위여야 합니다`;
    }
    return null;
  }
  if (key === 'operating_start' || key === 'operating_end') {
    return isOperatingTime(value)
      ? null
      : `${key}는 HH:MM 형식이어야 합니다`;
  }
  if (key === 'publish_paused') {
    return typeof value === 'boolean' ? null : `${key}는 true/false여야 합니다`;
  }
  if (key === 'category_weights') {
    return isCategoryWeights(value)
      ? null
      : 'category_weights는 카테고리별 0~3 숫자여야 합니다';
  }
  if (key === 'score_weights') {
    return isScoreWeights(value)
      ? null
      : 'score_weights는 신선도·상승세·적합도·포화도 4개 값(합계 100)이어야 합니다';
  }
  if (key === 'category_score_weights') {
    return isCategoryScoreWeights(value)
      ? null
      : 'category_score_weights는 카테고리별 4개 값(각 합계 100)이어야 합니다';
  }
  if (key === 'source_enabled') {
    return isSourceEnabled(value)
      ? null
      : 'source_enabled는 소스별 true/false여야 합니다';
  }
  return `알 수 없는 설정 키입니다: ${key}`;
}
