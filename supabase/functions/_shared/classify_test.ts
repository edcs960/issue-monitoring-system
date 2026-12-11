// 분류 검증 — SI v1.7 5.1 (TC-03·TC-13).
import { assertEquals } from '@std/assert';
import { classifyKeyword, fieldFromSources } from './classify.ts';

Deno.test('classify: 5개 카테고리 기본 판정', () => {
  assertEquals(classifyKeyword('손흥민 골 토트넘 승리').category, 'SPORTS');
  assertEquals(classifyKeyword('아이돌 컴백 앨범 콘서트').category, 'ENTERTAINMENT');
  assertEquals(classifyKeyword('정부 정책 발표 부동산 세금').category, 'SOCIETY');
  assertEquals(classifyKeyword('맛집 레시피 꿀팁 여행').category, 'LIFE');
  assertEquals(classifyKeyword('새 LLM 모델 MCP 플러그인 출시').category, 'AI_TECH');
});

Deno.test('classify: 확신 낮으면 UNCLASSIFIED, 순위·발행 제외 대상', () => {
  const c = classifyKeyword('오늘 기분이 좋네요');
  assertEquals(c.category, 'UNCLASSIFIED');
  assertEquals(c.confidence, 'none');
});

Deno.test('classify: 키워드 2개 이상이면 high, 1개면 low', () => {
  assertEquals(classifyKeyword('손흥민 골 승리').confidence, 'high');
  assertEquals(classifyKeyword('골 소식').confidence, 'low');
});

Deno.test('classify: 모호한 키워드 단독으로는 분류하지 않는다', () => {
  // '모델'만으로는 AI_TECH로 단정하지 않는다 (패션 모델일 수 있음).
  assertEquals(classifyKeyword('새 모델 화보').category, 'UNCLASSIFIED');
  // 다른 AI 키워드와 함께 나오면 분류한다.
  assertEquals(classifyKeyword('새 모델 MCP 플러그인').category, 'AI_TECH');
});

Deno.test('classify: 민감 이슈 플래그', () => {
  assertEquals(classifyKeyword('아파트 화재 사망 사고').sensitive, true);
  assertEquals(classifyKeyword('미성년 관련 사건').sensitive, true);
  assertEquals(classifyKeyword('손흥민 골 토트넘 승리').sensitive, false);
});

Deno.test('classify: 루머 표현 감지', () => {
  assertEquals(classifyKeyword('연예인 결혼 루머').rumor, true);
  assertEquals(classifyKeyword('드라마 컴백 소식').rumor, false);
});

Deno.test('fieldFromSources: AI 소스는 AI_TECH과 분야 일치', () => {
  assertEquals(fieldFromSources(['github_trending'], 'AI_TECH'), 'match');
  assertEquals(fieldFromSources(['github_trending'], 'SPORTS'), 'mismatch');
  assertEquals(fieldFromSources(['naver_news_mostread'], 'SOCIETY'), 'unknown');
  assertEquals(fieldFromSources(['naver_news_mostread', 'github_trending'], 'AI_TECH'), 'match');
});
