// 초안 작성 규칙 검증 — SI v1.7 9.3 (TC-09).
import { assertEquals, assert } from '@std/assert';
import { buildDraft, BANNED_PHRASES, type DraftFacts } from './draft.ts';

function facts(over: Partial<DraftFacts> = {}): DraftFacts {
  return {
    keyword: '손흥민 골 토트넘 승리',
    category: 'SPORTS',
    score: 82,
    isBreaking: false,
    firstSeenAt: new Date(Date.now() - 30 * 60_000).toISOString(),
    sourceCount: 3,
    sources: [
      { title: '손흥민 골 토트넘 승리', url: 'https://n.news.naver.com/article/1', sourceId: 'naver_news_mostread' },
      { title: '손흥민 결승골', url: 'https://example.com/2', sourceId: 'google_trends' },
    ],
    ...over,
  };
}

Deno.test('draft: 제목에 키워드 포함, 본문에 출처 링크와 해시태그 포함', () => {
  const d = buildDraft(facts());
  assert(d.title.includes('손흥민'));
  assert(d.body.includes('https://n.news.naver.com/article/1'));
  assert(d.body.includes('#스포츠'));
  assert(d.body.includes('출처'));
});

Deno.test('draft: 금지 문구가 들어가지 않는다', () => {
  for (const seed of ['a', 'b', 'c', '손흥민', '챗GPT']) {
    const d = buildDraft(facts(), seed);
    for (const banned of BANNED_PHRASES) {
      assert(!d.body.includes(banned), `banned phrase found: ${banned}`);
    }
  }
});

Deno.test('draft: 후보마다 제목·도입이 달라진다 (같은 틀 반복 금지)', () => {
  const titles = new Set<string>();
  const openings = new Set<string>();
  for (const kw of ['손흥민 골', '챗GPT 새 모델', '드라마 시청률', '부동산 정책', '맛집 추천']) {
    const d = buildDraft(facts({ keyword: kw }));
    titles.add(d.title);
    openings.add(d.body.split('\n')[0]);
  }
  assertEquals(titles.size, 5);
  assert(openings.size >= 3);
});

Deno.test('draft: 속보는 [속보] 제목과 속보 이유를 포함한다', () => {
  const d = buildDraft(facts({
    isBreaking: true,
    breakingReason: '네이버 뉴스 속보·긴급 표시',
  }));
  assert(d.title.startsWith('[속보]'));
  assert(d.body.includes('네이버 뉴스 속보·긴급 표시'));
});

Deno.test('draft: 확인되지 않은 내용을 지어내지 않는다 — 출처가 없으면 명시한다', () => {
  const d = buildDraft(facts({ sources: [], sourceCount: 0 }));
  assert(d.body.includes('아직 출처가 충분히 모이지 않았어요'));
});

Deno.test('draft: 카테고리별 해석 문단이 다르다', () => {
  const ai = buildDraft(facts({ keyword: '새 MCP 서버 출시', category: 'AI_TECH' }));
  const life = buildDraft(facts({ keyword: '맛집 추천', category: 'LIFE' }));
  assert(ai.body !== life.body);
});
