// 속보 기준 판정 — SI v1.9 5.3.
// 속보 기준 (하나라도 충족 + 사실 확인):
// (1) 네이버 뉴스 속보·긴급 표시 — naver_news_mostread 신호의 breaking 플래그
// (2) 키워드 급상승 (1시간 내) — 아래 (2a) 또는 (2b)
//     (2a) 네이트 실시간 검색어 신규 진입(N) 또는 3계단 이상 급상승(+3)
//          — nate_realtime 신호의 surge 플래그
//     (2b) 네이버 데이터랩 검색량 급등 — 전일 대비 +50% 이상
//          (trend 'up' + changePct >= 50; 데이터랩은 일 단위라
//          '1시간 내 급상승'이 아니라 '일간 급등'으로 확인한다)
// (3) 30분 안에 주요 매체 3곳 이상 동시 보도 — source_count >= 3
//     (이 모듈 밖에서 판정한다: 호출자가 후보의 source_count로 확인한다)
// 구글 트렌드 급상승 기준은 v1.9에서 빠졌다 (비공식 API 404, 우회 수집 제외).
// DATALAB_SURGE_PCT는 초기값이며 주간 분석(9.4)으로 조정한다.

export const DATALAB_SURGE_PCT = 50;

export interface BreakingSignalInput {
  source_id: string;
  raw_payload?: Record<string, unknown> | null;
}

/**
 * 기준 (1)·(2)에 해당하는 속보 기준 문구를 반환한다. 없으면 null.
 * 판정 순서: (1) 네이버 속보 표시 → (2a) 네이트 급상승 → (2b) 데이터랩 급등.
 * (3) 다중 소스 동시 보도는 호출자가 source_count로 따로 확인한다.
 */
export function detectBreakingCriterion(
  signals: BreakingSignalInput[],
): string | null {
  const hasBreakingFlag = signals.some(
    (s) => s.source_id === 'naver_news_mostread' && s.raw_payload?.breaking === true,
  );
  if (hasBreakingFlag) return '네이버 뉴스 속보·긴급 표시';

  const hasNateSurge = signals.some(
    (s) => s.source_id === 'nate_realtime' && s.raw_payload?.surge === true,
  );
  if (hasNateSurge) return '네이트 실시간 검색어 급상승 (신규 진입·3계단 이상 상승)';

  const hasDatalabSurge = signals.some((s) => {
    if (s.source_id !== 'naver_datalab' || !s.raw_payload) return false;
    const trend = s.raw_payload.trend;
    const changePct = s.raw_payload.changePct;
    return trend === 'up' &&
      typeof changePct === 'number' &&
      changePct >= DATALAB_SURGE_PCT;
  });
  if (hasDatalabSurge) {
    return `네이버 데이터랩 검색량 급등 (전일 대비 +${DATALAB_SURGE_PCT}% 이상)`;
  }

  return null;
}
