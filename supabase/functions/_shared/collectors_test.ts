// 수집기 파서 검증 — SI v1.7 4장 (TC-01·TC-02·TC-13).
// 실제 페이지 구조를 본뜬 축소 픽스처로 파싱만 검증한다 (네트워크 없이).
import { assertEquals, assert } from '@std/assert';
import {
  parseGoogleTrendsDaily,
  parseNaverRankingHtml,
  parseNaverFlashHtml,
  parseGithubTrendingHtml,
  parseMcpRegistryJson,
  parseYoutubeTrending,
  parseProductHuntJson,
  parseNaverShortsHtml,
  parseNateLiveKeywords,
  parseNaverNewsSearch,
  parseDaumWebSearch,
} from './collectors.ts';
import { parseFeed, recentItems } from './rss.ts';

Deno.test('parseGoogleTrendsDaily: )]} 접두사 JSON 파싱, 5위 이내 surge', () => {
  const text = `)]}'\n${JSON.stringify({
    default: {
      trendingSearchesDays: [{
        trendingSearches: [
          { title: { query: '손흥민' }, formattedTraffic: '200K+' },
          { title: { query: '챗GPT' }, formattedTraffic: '100K+' },
        ],
      }],
    },
  })}`;
  const signals = parseGoogleTrendsDaily(text);
  assertEquals(signals.length, 2);
  assertEquals(signals[0].keyword, '손흥민');
  assertEquals(signals[0].rankValue, 1);
  assertEquals(signals[0].rawPayload?.surge, true);
  assertEquals(signals[0].metricValue, 200000);
});

Deno.test('parseGoogleTrendsDaily: 깨진 JSON은 빈 결과', () => {
  assertEquals(parseGoogleTrendsDaily('not json'), []);
  assertEquals(parseGoogleTrendsDaily(''), []);
});

const NAVER_RANKING_FIXTURE = `
<div class="rankingnews_box">
  <a href="https://media.naver.com/press/660/ranking?type=popular" class="rankingnews_box_head">
    <strong class="rankingnews_name">kbc</strong>
  </a>
  <ul class="rankingnews_list">
    <li>
      <em class="list_ranking_num">1<span class="blind"></span></em>
      <div class="list_content">
        <a href="https://n.news.naver.com/article/660/0000123392?ntype=RANKING" class="list_title nclicks('RBP.rnknws')">손흥민 결승골 토트넘 승리</a>
        <span class="list_time ">2시간전</span>
      </div>
    </li>
    <li>
      <em class="list_ranking_num">2<span class="blind"></span></em>
      <div class="list_content">
        <a href="https://n.news.naver.com/article/660/0000123393?ntype=RANKING" class="list_title nclicks('RBP.rnknws')">날씨 한파 특보</a>
      </div>
    </li>
  </ul>
</div>`;

Deno.test('parseNaverRankingHtml: 언론사·순위·제목·링크 파싱', () => {
  const signals = parseNaverRankingHtml(NAVER_RANKING_FIXTURE);
  assertEquals(signals.length, 2);
  assertEquals(signals[0].keyword, '손흥민 결승골 토트넘 승리');
  assertEquals(signals[0].rankValue, 1);
  assertEquals(signals[0].sourceUrl, 'https://n.news.naver.com/article/660/0000123392');
  assertEquals(signals[0].rawPayload?.press, 'kbc');
  assertEquals(signals[1].rankValue, 2);
});

const NAVER_FLASH_FIXTURE = `
<div class="cjs_nf_list _item_list">
  <a class="cjs_nf_a _item _cds_link _newsflash_link" href="https://n.news.naver.com/article/087/0001237248">
    <div class="cn_title_area"><h4 class="cn_title">지진 발생 긴급 속보</h4></div>
  </a>
  <a class="cjs_nf_a _item _cds_link _newsflash_link" href="https://n.news.naver.com/article/022/0004182370">
    <div class="cn_title_area"><h4 class="cn_title">대통령 담화 발표</h4></div>
  </a>
</div>`;

Deno.test('parseNaverFlashHtml: 속보 플래시에 breaking 플래그', () => {
  const signals = parseNaverFlashHtml(NAVER_FLASH_FIXTURE);
  assertEquals(signals.length, 2);
  assertEquals(signals[0].rawPayload?.breaking, true);
  assertEquals(signals[0].keyword, '지진 발생 긴급 속보');
});

const GITHUB_FIXTURE = `
<article class="Box-row">
  <h2 class="h3 lh-condensed">
    <a data-hydro-click="{}" href="/langbot-app/LangBot"> langbot-app / LangBot </a>
  </h2>
  <p class="col-9 color-fg-muted my-1 tmp-pr-4">AI agents that work in your chats</p>
  <div><span>832 stars today</span></div>
</article>
<article class="Box-row">
  <h2 class="h3 lh-condensed">
    <a data-hydro-click="{}" href="/owner2/repo2"> owner2 / repo2 </a>
  </h2>
  <div><span>120 stars today</span></div>
</article>`;

Deno.test('parseGithubTrendingHtml: 저장소·설명·오늘 스타 수 파싱', () => {
  const signals = parseGithubTrendingHtml(GITHUB_FIXTURE);
  assertEquals(signals.length, 2);
  assertEquals(signals[0].keyword, 'langbot-app/LangBot');
  assertEquals(signals[0].metricValue, 832);
  assertEquals(signals[0].sourceUrl, 'https://github.com/langbot-app/LangBot');
  assertEquals(signals[0].rawPayload?.description, 'AI agents that work in your chats');
  assertEquals(signals[1].metricValue, 120);
});

Deno.test('parseMcpRegistryJson: active 서버만, 최신 변경 순', () => {
  const signals = parseMcpRegistryJson({
    servers: [
      {
        server: { name: 'a/b', title: 'B Server', description: 'desc b', websiteUrl: 'https://b.example' },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', statusChangedAt: '2026-12-10T00:00:00Z' } },
      },
      {
        server: { name: 'a/c', title: 'C Server', description: 'desc c', websiteUrl: 'https://c.example' },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'deprecated', statusChangedAt: '2026-12-11T00:00:00Z' } },
      },
      {
        server: { name: 'a/d', title: 'D Server', description: 'desc d', websiteUrl: 'https://d.example' },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', statusChangedAt: '2026-12-11T00:00:00Z' } },
      },
    ],
  });
  assertEquals(signals.length, 2);
  assertEquals(signals[0].keyword, 'D Server'); // 최신 변경이 먼저
  assertEquals(signals[1].keyword, 'B Server');
});

Deno.test('parseYoutubeTrending: 영상 제목·조회수·링크 파싱', () => {
  const signals = parseYoutubeTrending({
    items: [
      { id: 'abc123', snippet: { title: '인기 영상', channelTitle: '채널' }, statistics: { viewCount: '123456' } },
    ],
  });
  assertEquals(signals.length, 1);
  assertEquals(signals[0].metricValue, 123456);
  assertEquals(signals[0].sourceUrl, 'https://www.youtube.com/watch?v=abc123');
});

Deno.test('parseProductHuntJson: 이름·태그라인·투표 수 파싱', () => {
  const signals = parseProductHuntJson({
    data: {
      posts: {
        edges: [
          { node: { name: 'Cool AI Tool', tagline: 'AI로 일하는 법', url: 'https://www.producthunt.com/posts/cool-ai-tool', votesCount: 420 } },
        ],
      },
    },
  });
  assertEquals(signals.length, 1);
  assertEquals(signals[0].keyword, 'Cool AI Tool');
  assertEquals(signals[0].metricValue, 420);
});

Deno.test('parseNaverShortsHtml: 숏츠 링크에서 주제 추출', () => {
  const signals = parseNaverShortsHtml(`
    <a href="https://m.naver.com/shorts/abc">손흥민 골 모음</a>
    <a href="https://m.naver.com/shorts/def">오늘의 맛집</a>
  `);
  assertEquals(signals.length, 2);
  assertEquals(signals[0].rawPayload?.crosscheckOnly, true);
});

Deno.test('parseFeed: RSS item 파싱 + 최근 72시간 필터', () => {
  const now = new Date('2026-12-11T12:00:00Z').getTime();
  const xml = `
    <rss><channel>
      <item><title>New model released</title><link>https://example.com/1</link><pubDate>Thu, 11 Dec 2026 10:00:00 GMT</pubDate></item>
      <item><title>Old post</title><link>https://example.com/2</link><pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate></item>
    </channel></rss>`;
  const items = parseFeed(xml);
  assertEquals(items.length, 2);
  assertEquals(items[0].title, 'New model released');
  const recent = recentItems(items, 72, now);
  assertEquals(recent.length, 1);
  assertEquals(recent[0].title, 'New model released');
});

Deno.test('parseFeed: 엔티티 디코딩', () => {
  const items = parseFeed(`<rss><channel><item><title>Tom &amp; Jerry</title><link>https://x.co</link></item></channel></rss>`);
  assertEquals(items[0].title, 'Tom & Jerry');
  assert(items[0].link.length > 0);
});

// --- v1.9 키워드 트렌드 수집기 (TC-15) ---

Deno.test('parseNateLiveKeywords: 10위 JSON 파싱, 신규·급상승 surge', () => {
  // 실제 네이트 응답 형식을 본뜬 픽스처: [순위, 표시 문구, 기호, 변동폭, 짧은 키워드]
  const text = JSON.stringify([
    ['1', '헌재 조희대 탄핵심판 시작', 'S', '0', '헌재 조희대 탄핵심판'],
    ['2', '안세영, 73승 2패에도 탈락', '+', '4', '안세영'],
    ['3', '약수역 사고 사망', 'N', '0', '약수역 사고 사망'],
    ['4', '한준호 청문회와 비전', '-', '1', '한준호'],
  ]);
  const signals = parseNateLiveKeywords(text);
  assertEquals(signals.length, 4);
  // 짧은 키워드를 keyword로 쓴다.
  assertEquals(signals[0].keyword, '헌재 조희대 탄핵심판');
  assertEquals(signals[0].rankValue, 1);
  assertEquals(signals[0].rawPayload?.surge, false);
  // 4계단 상승 → surge
  assertEquals(signals[1].keyword, '안세영');
  assertEquals(signals[1].rawPayload?.surge, true);
  assertEquals(signals[1].rawPayload?.rankChange, 4);
  // 신규 진입 → surge
  assertEquals(signals[2].rawPayload?.surge, true);
  assertEquals(signals[2].rawPayload?.nateFlag, 'N');
  // 하락 → surge 아님
  assertEquals(signals[3].rawPayload?.surge, false);
  // 출처는 네이트 뉴스 검색 링크
  assert(signals[0].sourceUrl?.startsWith('https://news.nate.com/search?q='));
});

Deno.test('parseNateLiveKeywords: 깨진 JSON·빈 배열은 빈 결과', () => {
  assertEquals(parseNateLiveKeywords('not json'), []);
  assertEquals(parseNateLiveKeywords(''), []);
  assertEquals(parseNateLiveKeywords('[]'), []);
  assertEquals(parseNateLiveKeywords('{"a":1}'), []);
});

Deno.test('parseNaverNewsSearch: 제목 <b> 태그 제거, 원문 링크, total', () => {
  const json = {
    total: 1234,
    items: [
      {
        title: '<b>손흥민</b> 결승골 토트넘 승리',
        originallink: 'https://sports.example.com/article/1',
        link: 'https://n.news.naver.com/article/001/1',
        pubDate: 'Thu, 11 Dec 2026 10:00:00 +0900',
      },
      { title: '손흥민 인터뷰', originallink: 'https://sports.example.com/article/2', link: 'https://n.news.naver.com/article/001/2' },
    ],
  };
  const s = parseNaverNewsSearch(json, '손흥민');
  assert(s !== null);
  assertEquals(s.keyword, '손흥민');
  assertEquals(s.metricValue, 1234);
  assertEquals(s.sourceUrl, 'https://sports.example.com/article/1');
  assertEquals(s.rawPayload?.topTitle, '손흥민 결승골 토트넘 승리');
  assertEquals(s.rawPayload?.naverNewsSearch, true);
});

Deno.test('parseNaverNewsSearch: 기사 없으면 null', () => {
  assertEquals(parseNaverNewsSearch({ total: 0, items: [] }, '없는키워드'), null);
  assertEquals(parseNaverNewsSearch({}, '없는키워드'), null);
});

Deno.test('parseDaumWebSearch: 제목 <b> 태그 제거, total_count, 최상위 문서', () => {
  const json = {
    meta: { total_count: 5678, pageable_count: 800, is_end: false },
    documents: [
      {
        title: '<b>챗GPT</b> 새 모델 공개',
        contents: '새 모델이 공개됐다',
        url: 'https://blog.example.com/post/1',
        datetime: '2026-12-11T09:00:00.000+09:00',
      },
    ],
  };
  const s = parseDaumWebSearch(json, '챗GPT');
  assert(s !== null);
  assertEquals(s.keyword, '챗GPT');
  assertEquals(s.metricValue, 5678);
  assertEquals(s.sourceUrl, 'https://blog.example.com/post/1');
  assertEquals(s.rawPayload?.topTitle, '챗GPT 새 모델 공개');
  assertEquals(s.rawPayload?.daumSearch, true);
});

Deno.test('parseDaumWebSearch: 문서 없으면 null', () => {
  assertEquals(parseDaumWebSearch({ meta: { total_count: 0 }, documents: [] }, '없는키워드'), null);
  assertEquals(parseDaumWebSearch({}, '없는키워드'), null);
});
