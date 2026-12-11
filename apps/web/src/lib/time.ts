// KST(UTC+9) 시각 헬퍼 — 서버 컴포넌트에서 목업의 HH:MM 표시를 만든다.
// KST의 '시' 경계는 UTC의 '시' 경계와 같은 순간이다 (9시간 차이이므로
// 시 경계가 어긋나지 않는다). 그래서 '이번 시간' 필터는 UTC 시 단위로도 된다.

/** 현재 KST 시각을 Date로 (UTC 게터로 읽는다). */
export function kstNow(): Date {
  return new Date(Date.now() + 9 * 60 * 60 * 1000);
}

/** ISO 시각을 KST 'HH:MM'으로 바꾼다. */
export function formatKstHHMM(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const hh = String(kst.getUTCHours()).padStart(2, '0');
  const mm = String(kst.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** 현재 KST 'HH:MM'. */
export function nowKstHHMM(): string {
  const n = kstNow();
  return `${String(n.getUTCHours()).padStart(2, '0')}:${String(n.getUTCMinutes()).padStart(2, '0')}`;
}

/** 현재 KST 날짜 'YYYY-MM-DD'. */
export function todayKst(): string {
  const n = kstNow();
  return n.toISOString().slice(0, 10);
}

/** 현재 시간(시 단위) 시작 순간의 ISO 문자열 — '이번 시간' 필터용. */
export function currentHourStartIso(): string {
  const now = new Date();
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
    ),
  ).toISOString();
}

/** 다음 순위 산정(매시 5분) 시각을 KST 'HH:MM'으로. */
export function nextScoreRankHHMM(): string {
  const now = new Date();
  const target = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
      5,
    ),
  );
  if (target.getTime() <= now.getTime()) {
    target.setUTCHours(target.getUTCHours() + 1);
  }
  const kst = new Date(target.getTime() + 9 * 60 * 60 * 1000);
  return `${String(kst.getUTCHours()).padStart(2, '0')}:${String(kst.getUTCMinutes()).padStart(2, '0')}`;
}

/** 주 시작일(YYYY-MM-DD)에서 ISO 주차와 날짜 범위를 구한다. */
export function weekInfo(weekStart: string): {
  year: number;
  week: number;
  startLabel: string;
  endLabel: string;
} {
  const d = new Date(`${weekStart}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // 월요일=0
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() - day + 3);
  const year = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4day = (jan4.getUTCDay() + 6) % 7;
  const week1 = new Date(jan4);
  week1.setUTCDate(jan4.getUTCDate() - jan4day);
  const week =
    Math.round((thursday.getTime() - week1.getTime()) / (7 * 86400000)) + 1;
  const end = new Date(d);
  end.setUTCDate(d.getUTCDate() + 6);
  const fmt = (x: Date) =>
    `${String(x.getUTCMonth() + 1).padStart(2, '0')}.${String(x.getUTCDate()).padStart(2, '0')}`;
  return { year, week, startLabel: fmt(d), endLabel: fmt(end) };
}

/** ISO 날짜를 KST 'MM.DD'로 바꾼다. */
export function formatKstMMDD(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  return `${String(kst.getUTCMonth() + 1).padStart(2, '0')}.${String(kst.getUTCDate()).padStart(2, '0')}`;
}
