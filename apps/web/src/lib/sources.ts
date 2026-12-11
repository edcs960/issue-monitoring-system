// 소스 상태 분류 (목업 UI-01·UI-05 기준, 실데이터 기준).
// 키 미설정: 오류 문구에 KEY/TOKEN/미설정 관련 표현이 있는 경우.
// 제한·차단: 그 외 오류가 있는 경우 (404·403 등).
// 정상: 오류가 없는 경우.

export type SourceHealth = 'healthy' | 'restricted' | 'key-missing';

export function classifySourceError(lastError: string | null): {
  kind: SourceHealth;
  /** 오류 문구에서 찾은 HTTP 상태 코드 (없으면 null). */
  code: string | null;
} {
  const err = lastError ?? '';
  if (!err) return { kind: 'healthy', code: null };
  if (/key|token|not configured|미설정/i.test(err)) {
    return { kind: 'key-missing', code: null };
  }
  const m = /\b(404|403|429|500|502|503)\b/.exec(err);
  return { kind: 'restricted', code: m ? m[1] : null };
}

/** 상태 라벨 (목업 표기). */
export function sourceStatusLabel(
  health: SourceHealth,
  code: string | null,
): string {
  if (health === 'healthy') return '정상';
  if (health === 'key-missing') return '키 미설정';
  if (code === '404') return '404 · 수집 불가';
  if (code === '403') return '403 · 차단';
  if (code) return `${code} · 오류`;
  return '오류';
}

/** 수집 주기(분)를 목업 표기로 바꾼다. 60 → '1시간', 1440 → '1일'. */
export function formatIntervalMinutes(minutes: number): string {
  if (minutes <= 0) return '—';
  if (minutes < 60) return `${minutes}분`;
  if (minutes % 1440 === 0) return `${minutes / 1440}일`;
  if (minutes % 60 === 0) return `${minutes / 60}시간`;
  return `${minutes}분`;
}
