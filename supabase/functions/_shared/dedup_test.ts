// 중복 제거 검증 — SI v1.7 5.3 (TC-02·TC-07).
import { assertEquals } from '@std/assert';
import { jaccard, isDuplicate, normalizeTokens } from './dedup.ts';

Deno.test('normalizeTokens: 소문자화·특수문자 제거·공백 정리', () => {
  assertEquals([...normalizeTokens('손흥민 골! 토트넘 승리')].sort(), ['골', '손흥민', '승리', '토트넘']);
});

Deno.test('jaccard: 토큰 자카드 유사도', () => {
  assertEquals(jaccard(new Set(['a', 'b']), new Set(['a', 'b'])), 1);
  assertEquals(jaccard(new Set(['a']), new Set(['b'])), 0);
  assertEquals(jaccard(new Set(['a', 'b', 'c']), new Set(['a', 'b', 'd'])), 0.5);
});

Deno.test('isDuplicate: 0.7 이상이면 동일 내용', () => {
  // 완전 동일
  assertEquals(isDuplicate('손흥민 골 토트넘 승리', '손흥민 골 토트넘 승리'), true);
  // 토큰 4개 중 3개 일치 = 3/5 = 0.6 → 별도 후보
  assertEquals(isDuplicate('손흥민 골 토트넘 승리', '손흥민 골 토트넘 패배'), false);
  // 토큰 5개 중 4개 일치 = 4/6 = 0.67 → 별도 후보
  assertEquals(isDuplicate('A B C D E', 'A B C D F'), false);
  // 토큰 7개 중 6개 일치 = 6/8 = 0.75 → 동일 내용
  assertEquals(isDuplicate('A B C D E F G', 'A B C D E F H'), true);
  // 전혀 다른 주제
  assertEquals(isDuplicate('손흥민 골 토트넘 승리', '챗GPT 새 모델 출시'), false);
});
