// 병합 그룹핑 검증 — SI v1.7 5.3 (TC-02, DB 없이 순수 로직만).
import { assertEquals } from '@std/assert';
import { groupSignalsByDedup, dedupKey, type SignalRow } from './normalize.ts';

function row(id: number, keyword: string, sourceId: string): SignalRow {
  return {
    signal_id: id,
    source_id: sourceId,
    keyword,
    source_url: null,
    discovered_at: '2026-12-11T10:00:00Z',
    raw_payload: null,
  };
}

Deno.test('groupSignalsByDedup: 동일 이슈를 한 그룹으로 묶는다', () => {
  const groups = groupSignalsByDedup([
    row(1, '손흥민 골 토트넘 승리', 'naver_news_mostread'),
    row(2, '손흥민 골 토트넘 승리', 'google_trends'),
    row(3, '챗GPT 새 모델 출시', 'github_trending'),
  ]);
  assertEquals(groups.length, 2);
  assertEquals(groups[0].members.length, 2);
  assertEquals(groups[1].members.length, 1);
});

Deno.test('groupSignalsByDedup: 0.7 미만 유사도는 별도 그룹', () => {
  const groups = groupSignalsByDedup([
    row(1, '손흥민 골 토트넘 승리', 'naver_news_mostread'),
    row(2, '손흥민 골 토트넘 패배', 'google_trends'),
  ]);
  assertEquals(groups.length, 2);
});

Deno.test('dedupKey: 토큰 정렬이라 순서가 달라도 같은 키', () => {
  assertEquals(dedupKey('손흥민 골 토트넘'), dedupKey('토트넘 손흥민 골'));
});
