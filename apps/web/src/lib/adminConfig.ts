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
  if (key === 'source_enabled') {
    return isSourceEnabled(value)
      ? null
      : 'source_enabled는 소스별 true/false여야 합니다';
  }
  return `알 수 없는 설정 키입니다: ${key}`;
}
