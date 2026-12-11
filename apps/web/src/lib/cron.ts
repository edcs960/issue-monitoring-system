// cron 표현식(5필드) 검증·한국어 설명·KST 변환 — 관리자 스케줄 관리(UI-06) 공용.
// SQL 마이그레이션 0005의 validate_cron_expression과 같은 규칙을 따른다.
// (숫자·*·범위·목록·스텝만 허용, 요일/월 이름은 거부한다.)

export const MANAGED_JOBS = [
  'breaking-check-10min',
  'collect-hourly',
  'score-rank-hourly',
  'publish-decide-hourly',
  'weekly-analyze',
  'expire-stale-daily',
  'archive-signals-weekly',
] as const;

export type ManagedJobName = (typeof MANAGED_JOBS)[number];

export function isManagedJob(name: string): name is ManagedJobName {
  return (MANAGED_JOBS as readonly string[]).includes(name);
}

export const JOB_LABELS: Record<
  ManagedJobName,
  { name: string; description: string }
> = {
  'breaking-check-10min': {
    name: '속보 체크',
    description: '네이버 속보·트렌드 급등을 확인해 속보 발행 큐를 만든다.',
  },
  'collect-hourly': {
    name: '이슈 수집',
    description: '11개 소스에서 이슈 신호를 수집한다.',
  },
  'score-rank-hourly': {
    name: '점수·랭킹 계산',
    description: '수집된 후보에 점수를 매겨 카테고리별 순위를 정한다.',
  },
  'publish-decide-hourly': {
    name: '발행 판정',
    description: '카테고리별 1위(60점 이상)를 골라 발행 큐에 넣는다.',
  },
  'weekly-analyze': {
    name: '주간 분석',
    description: '방문자·애드포스트 현황을 분석해 주간 리포트를 만든다.',
  },
  'expire-stale-daily': {
    name: '만료 후보 정리',
    description: '24시간 지난 미처리(NEW) 후보를 만료 처리한다.',
  },
  'archive-signals-weekly': {
    name: '신호 아카이브',
    description: '90일 지난 신호를 정리한다.',
  },
};

/** 0004 마이그레이션 기준 기본 스케줄 (UTC cron). */
export const JOB_DEFAULT_SCHEDULES: Record<ManagedJobName, string> = {
  'breaking-check-10min': '*/10 * * * *',
  'collect-hourly': '0 * * * *',
  'score-rank-hourly': '5 * * * *',
  'publish-decide-hourly': '10 * * * *',
  'weekly-analyze': '0 0 * * 1',
  'expire-stale-daily': '0 18 * * *',
  'archive-signals-weekly': '0 19 * * 6',
};

const FIELD_BOUNDS: Array<[number, number]> = [
  [0, 59], // 분
  [0, 23], // 시
  [1, 31], // 일
  [1, 12], // 월
  [0, 7], // 요일 (0·7 = 일요일)
];

function isValidField(field: string, index: number): boolean {
  const [lo, hi] = FIELD_BOUNDS[index];
  for (const item of field.split(',')) {
    if (item === '') return false;
    const slash = item.indexOf('/');
    let base = item;
    if (slash >= 0) {
      const step = item.slice(slash + 1);
      if (!/^[0-9]+$/.test(step) || Number(step) < 1) return false;
      if (step.includes('/')) return false;
      base = item.slice(0, slash);
    }
    if (base === '*') continue;
    if (/^[0-9]+$/.test(base)) {
      const n = Number(base);
      if (n < lo || n > hi) return false;
    } else if (/^[0-9]+-[0-9]+$/.test(base)) {
      const [a, b] = base.split('-').map(Number);
      if (a < lo || b > hi || a > b) return false;
    } else {
      return false;
    }
  }
  return true;
}

/** 5필드 cron 표현식인지 검증한다. 잘못된 값은 false. */
export function isValidCronExpression(schedule: string): boolean {
  if (typeof schedule !== 'string') return false;
  const fields = schedule.trim().split(/\s+/);
  if (fields.length !== 5) return false;
  return fields.every((f, i) => isValidField(f, i));
}

const KOREAN_DOW = ['일', '월', '화', '수', '목', '금', '토'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * cron 스케줄을 한국어로 풀어쓴다 (UTC 기준).
 * 흔한 패턴은 구체적으로, 그 외는 "cron 표현식대로 실행"으로 돌려준다.
 */
export function describeCron(schedule: string): string {
  if (!isValidCronExpression(schedule)) return '잘못된 스케줄 형식입니다.';
  const [min, hour, dom, month, dow] = schedule.trim().split(/\s+/);

  if (min.startsWith('*/') && hour === '*' && dom === '*' && month === '*' && dow === '*') {
    const n = Number(min.slice(2));
    return `매 ${n}분마다`;
  }
  if (/^\d+$/.test(min) && hour === '*' && dom === '*' && month === '*' && dow === '*') {
    return `매시간 ${Number(min)}분`;
  }
  if (/^\d+$/.test(min) && /^\d+$/.test(hour) && dom === '*' && month === '*' && dow === '*') {
    return `매일 ${Number(hour)}시 ${pad(Number(min))}분 (UTC)`;
  }
  if (
    /^\d+$/.test(min) &&
    /^\d+$/.test(hour) &&
    dom === '*' &&
    month === '*' &&
    /^\d+$/.test(dow)
  ) {
    return `매주 ${KOREAN_DOW[Number(dow) % 7]}요일 ${Number(hour)}시 ${pad(Number(min))}분 (UTC)`;
  }
  if (
    /^\d+$/.test(min) &&
    /^\d+$/.test(hour) &&
    /^\d+$/.test(dom) &&
    month === '*' &&
    dow === '*'
  ) {
    return `매월 ${Number(dom)}일 ${Number(hour)}시 ${pad(Number(min))}분 (UTC)`;
  }
  return 'cron 표현식대로 실행 (UTC 기준)';
}

/**
 * 고정 시각 스케줄을 KST(UTC+9)로 바꾼 표시를 돌려준다.
 * 간격형(매 10분 등)은 KST에서도 간격이 같으므로 따로 변환하지 않는다.
 * 변환할 수 없는 패턴이면 null을 돌려준다.
 */
export function cronToKstLabel(schedule: string): string | null {
  if (!isValidCronExpression(schedule)) return null;
  const [min, hour, dom, , dow] = schedule.trim().split(/\s+/);
  // 매시간 고정 분(예: 5 * * * *)은 KST에서도 매시간 같은 분이다.
  if (/^\d+$/.test(min) && hour === '*' && dom === '*' && dow === '*') {
    return `KST 매시간 ${pad(Number(min))}분`;
  }
  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour)) return null;
  const kstHour = (Number(hour) + 9) % 24;
  const dayShift = Number(hour) + 9 >= 24 ? 1 : 0;
  const time = `${kstHour}시 ${pad(Number(min))}분`;
  if (/^\d+$/.test(dow) && dom === '*') {
    const kstDow = KOREAN_DOW[(Number(dow) + dayShift) % 7];
    return `KST 매주 ${kstDow}요일 ${time}`;
  }
  if (/^\d+$/.test(dom) && dow === '*') {
    return dayShift === 1
      ? `KST 매월 ${Number(dom) + 1}일 ${time} (월말이면 다음 달 1일)`
      : `KST 매월 ${Number(dom)}일 ${time}`;
  }
  if (dom === '*' && dow === '*') {
    return `KST 매일 ${time}`;
  }
  return `KST ${time}`;
}

/**
 * cron 스케줄을 목업(UI-06) 스타일의 짧은 KST 표시로 바꾼다.
 * 예: 10분마다, 매시 5분, 매시 정각, 월 09:00, 매일 03:00, 일 04:00.
 * 변환할 수 없는 패턴이면 null을 돌려준다.
 */
export function cronToShortKstLabel(schedule: string): string | null {
  if (!isValidCronExpression(schedule)) return null;
  const [min, hour, dom, , dow] = schedule.trim().split(/\s+/);

  // 간격형 (매 N분마다) — KST에서도 간격이 같다.
  if (min.startsWith('*/') && hour === '*' && dom === '*' && dow === '*') {
    return `${Number(min.slice(2))}분마다`;
  }
  // 매시간 고정 분.
  if (/^\d+$/.test(min) && hour === '*' && dom === '*' && dow === '*') {
    const m = Number(min);
    return m === 0 ? '매시 정각' : `매시 ${m}분`;
  }
  if (!/^\d+$/.test(min) || !/^\d+$/.test(hour)) return null;
  // 고정 시각은 UTC+9로 변환한다.
  const kstHour = (Number(hour) + 9) % 24;
  const dayShift = Number(hour) + 9 >= 24 ? 1 : 0;
  const time = `${pad(kstHour)}:${pad(Number(min))}`;
  if (/^\d+$/.test(dow) && dom === '*') {
    return `${KOREAN_DOW[(Number(dow) + dayShift) % 7]} ${time}`;
  }
  if (dom === '*' && dow === '*') {
    return `매일 ${time}`;
  }
  if (/^\d+$/.test(dom) && dow === '*') {
    return `매월 ${Number(dom) + dayShift}일 ${time}`;
  }
  return time;
}

export type CronJobRow = {
  jobname: string;
  schedule: string;
  active: boolean;
  command: string | null;
  last_run_at: string | null;
  last_run_status: string | null;
  last_run_duration_ms: number | null;
};
