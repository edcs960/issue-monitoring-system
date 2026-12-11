// 속보 기준 (2) 신정의 검증 — SI v1.9 5.3 (TC-16).
// 구글 트렌드 급상승 기준은 빠지고, 네이트 급상승·데이터랩 급등이 들어간다.
import { assertEquals } from '@std/assert';
import { detectBreakingCriterion, DATALAB_SURGE_PCT } from './breaking.ts';

Deno.test('detectBreakingCriterion: 네이버 속보 표시가 최우선', () => {
  const criterion = detectBreakingCriterion([
    { source_id: 'naver_news_mostread', raw_payload: { breaking: true } },
    { source_id: 'nate_realtime', raw_payload: { surge: true } },
  ]);
  assertEquals(criterion, '네이버 뉴스 속보·긴급 표시');
});

Deno.test('detectBreakingCriterion: 네이트 급상승 (신규 진입·3계단 상승)', () => {
  const criterion = detectBreakingCriterion([
    { source_id: 'nate_realtime', raw_payload: { surge: true, nateFlag: 'N' } },
  ]);
  assertEquals(criterion, '네이트 실시간 검색어 급상승 (신규 진입·3계단 이상 상승)');
});

Deno.test('detectBreakingCriterion: 네이트 surge 아니면 기준 없음', () => {
  assertEquals(
    detectBreakingCriterion([
      { source_id: 'nate_realtime', raw_payload: { surge: false, nateFlag: 'S' } },
    ]),
    null,
  );
});

Deno.test('detectBreakingCriterion: 데이터랩 급등 (+50% 이상)', () => {
  assertEquals(DATALAB_SURGE_PCT, 50);
  const criterion = detectBreakingCriterion([
    { source_id: 'naver_datalab', raw_payload: { trend: 'up', changePct: 87.5 } },
  ]);
  assertEquals(criterion, '네이버 데이터랩 검색량 급등 (전일 대비 +50% 이상)');
});

Deno.test('detectBreakingCriterion: 데이터랩 +49%는 급등 아님, trend up 아니면 급등 아님', () => {
  assertEquals(
    detectBreakingCriterion([
      { source_id: 'naver_datalab', raw_payload: { trend: 'up', changePct: 49 } },
    ]),
    null,
  );
  assertEquals(
    detectBreakingCriterion([
      { source_id: 'naver_datalab', raw_payload: { trend: 'flat', changePct: 120 } },
    ]),
    null,
  );
});

Deno.test('detectBreakingCriterion: 구글 트렌드 surge는 더 이상 기준이 아님', () => {
  assertEquals(
    detectBreakingCriterion([
      { source_id: 'google_trends', raw_payload: { surge: true } },
    ]),
    null,
  );
});

Deno.test('detectBreakingCriterion: 신호 없으면 null', () => {
  assertEquals(detectBreakingCriterion([]), null);
});
