// 소스별 수집기 — SI v1.9 4장.
// 원칙: 제목·링크·순위만 수집하고 본문은 복제하지 않는다 (SI 10.2).
// 각 소스의 이용약관·robots를 지키고, 차단·우회 수집은 하지 않는다.
// 구조가 바뀌거나 막힌 소스는 해당 커넥터만 실패로 기록하고 나머지는 계속 돈다 (SI 4.3).
//
// 키워드 트렌드 전략 (v1.9): 구글 트렌드 수집 불가로, 키워드 트렌드는
// 네이트 실시간 검색어(순위형 키워드 공급) → 네이버 데이터랩(검색량 급등 검증)
// → 네이버 뉴스 검색·다음 검색(다중 소스 커버리지 확인) 순서로 만든다.
// 정규화·병합·스코어링 파이프라인은 그대로 두고, 상승세 입력만 바뀐다
// (검색량 증가율은 데이터랩 changePct, 순위 상승은 네이트·다음·네이버 순위).
//
// 확인된 현황 (2026-12-11, 실제 요청으로 검증):
// - Google Trends: 비공식 dailytrends/realtimetrends API가 404, explore
//   페이지는 429를 반환한다. 공식 API가 없고 우회 수집은 제외한다 (SI 4.3).
//   수집기 코드는 유지하되 소스는 비활성화한다(0006). 속보 기준 (2)는
//   네이트 급상승·데이터랩 급등으로 재정의했다 (SI 5.3, breaking.ts).
// - Naver News 많이 본 뉴스: ranking 페이지 파싱 가능. 속보 플래시는 뉴스
//   홈(cjs_nf_list)에서 확인한다. 제목·링크만 수집.
// - Naver 뉴스 검색 API: 공식 API (openapi.naver.com/v1/search/news.json).
//   키워드별 최신 뉴스 확인용. DataLab과 같은 네이버 키 사용.
// - Kakao Daum 검색 API: 공식 API (dapi.kakao.com/v2/search/web).
//   키워드별 다음 웹문서 커버리지 확인용. KAKAO_REST_API_KEY 필요.
// - Nate 실시간 검색어: https://www.nate.com/js/data/jsonLiveKeywordDataV1.js
//   (EUC-KR JSON, 10위까지). 키 불필요, 베스트 에포트 파싱.
// - Dima.tools: 서버 측 요청이 Cloudflare 403 / 무응답으로 막힌다. 시도 후
//   실패를 로그에 남긴다.
// - GitHub Trending / MCP Registry API / 공식 RSS: 정상 동작 확인.
// - YouTube·DataLab·Product Hunt: 공식 API, 키가 필요하다. 키가 없으면
//   수집하지 않고 이유를 collect_log에 남긴다 (빈 결과 + 경고가 아니라 실패).
import { fetchText, fetchJson, fetchTextWithEncoding } from './http.ts';
import { parseFeed, recentItems } from './rss.ts';
import type { RawSignal } from './types.ts';

export interface CollectorContext {
  /** Edge Function 시크릿/환경변수 조회. Deno.env를 직접 쓰지 않고 주입한다. */
  getSecret: (name: string) => string | undefined;
  /** DataLab 검증용: 현재 상위 후보 키워드 (없으면 검증 건너뜀). */
  topKeywords?: string[];
}

export type CollectorFn = (ctx: CollectorContext) => Promise<RawSignal[]>;

function signal(
  keyword: string,
  sourceId: string,
  extra: Partial<RawSignal> = {},
): RawSignal {
  return { keyword: keyword.trim(), sourceId, ...extra };
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function stripTags(text: string): string {
  return decodeEntities(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Google Trends (한국 급상승)
// ---------------------------------------------------------------------------

interface GoogleTrendsDay {
  default?: {
    trendingSearchesDays?: Array<{
      trendingSearches?: Array<{
        title?: { query?: string };
        formattedTraffic?: string;
      }>;
    }>;
  };
}

function parseTraffic(formatted: string | undefined): number | null {
  if (!formatted) return null;
  const m = formatted.replace(/,/g, '').match(/([\d.]+)\s*([KM])?/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const mult = (m[2] ?? '').toUpperCase() === 'M' ? 1_000_000 : (m[2] ?? '').toUpperCase() === 'K' ? 1_000 : 1;
  return Math.round(n * mult);
}

/** dailytrends API JSON(앞에 )]}' 접두사가 붙는다)을 파싱한다. */
export function parseGoogleTrendsDaily(text: string): RawSignal[] {
  const jsonText = text.replace(/^\)\]\}'\s*/, '');
  let data: GoogleTrendsDay;
  try {
    data = JSON.parse(jsonText) as GoogleTrendsDay;
  } catch {
    return [];
  }
  const searches = data.default?.trendingSearchesDays?.[0]?.trendingSearches ?? [];
  return searches.slice(0, 20).map((s, i) => {
    const query = s.title?.query?.trim();
    if (!query) return null;
    return signal(query, 'google_trends', {
      rankValue: i + 1,
      metricValue: parseTraffic(s.formattedTraffic),
      sourceUrl: `https://trends.google.com/trends/explore?q=${encodeURIComponent(query)}&geo=KR`,
      rawPayload: {
        traffic: s.formattedTraffic ?? null,
        // 5위 이내 급상승 진입은 속보 기준 (2) 판정 재료 (SI 5.3).
        surge: i < 5,
      },
    });
  }).filter((s): s is RawSignal => s !== null);
}

// v1.9: 수집 불가로 소스가 비활성화됐다(0006). 코드는 삭제하지 않고
// 유지한다 — 공식 API가 생기거나 엔드포인트가 복구되면 다시 켤 수 있다.
// 우회 수집(프록시·브라우저 위장·쿠키 재사용)은 하지 않는다 (SI 4.3).
const googleTrends: CollectorFn = async () => {
  const text = await fetchText(
    'https://trends.google.com/trends/api/dailytrends?hl=ko&geo=KR',
  );
  const signals = parseGoogleTrendsDaily(text);
  if (signals.length === 0) {
    throw new Error(
      'google_trends: dailytrends API returned no usable data (unofficial endpoint may be retired; no official API exists)',
    );
  }
  return signals;
};

// ---------------------------------------------------------------------------
// Nate 실시간 검색어 (순위형 키워드 트렌드 공급 — v1.9)
// ---------------------------------------------------------------------------

/**
 * 네이트 실시간 검색어 JSON (EUC-KR) 파싱.
 * 형식: [[순위, 표시 문구, 변동 기호, 변동폭, 짧은 키워드], ...] (10위까지).
 * 변동 기호는 네이트 자체 JS와 같다: '+' 상승, '-' 하락, 'S' 동일, 'N' 신규 진입.
 * 키워드로는 짧은 키워드(5번째 값)를 쓰고, 표시 문구는 원문 확인용으로 남긴다.
 * surge: 신규 진입(N) 또는 3계단 이상 급상승(+3 이상) — 속보 기준 (2a) 재료.
 */
export function parseNateLiveKeywords(text: string): RawSignal[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const signals: RawSignal[] = [];
  for (const row of data.slice(0, 10)) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const rank = Number(row[0]);
    const displayText = String(row[1] ?? '').trim();
    const flag = String(row[2] ?? '').toUpperCase();
    const change = Number(row[3] ?? 0) || 0;
    const keyword = String(row[4] ?? '').trim() || displayText;
    if (!keyword || !Number.isFinite(rank)) continue;
    const surge = flag === 'N' || (flag === '+' && change >= 3);
    signals.push(signal(keyword, 'nate_realtime', {
      rankValue: rank,
      sourceUrl: `https://news.nate.com/search?q=${encodeURIComponent(displayText)}`,
      rawPayload: {
        nateFlag: flag,
        rankChange: change,
        displayText,
        // 신규 진입 또는 3계단 이상 급상승은 속보 기준 (2a) 판정 재료 (SI 5.3).
        surge,
      },
    }));
  }
  return signals;
}

const nateRealtime: CollectorFn = async () => {
  // 네이트 자체 JS와 같은 캐시버스터(?v=YYYYMMDDHHmm)를 붙인다.
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const v = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}`;
  const text = await fetchTextWithEncoding(
    `https://www.nate.com/js/data/jsonLiveKeywordDataV1.js?v=${v}`,
    'euc-kr',
  );
  const signals = parseNateLiveKeywords(text);
  if (signals.length === 0) {
    throw new Error(
      'nate_realtime: no live keywords parsed (page structure changed)',
    );
  }
  return signals;
};

// ---------------------------------------------------------------------------
// Naver News 많이 본 뉴스 + 속보 플래시
// ---------------------------------------------------------------------------

/** 랭킹 페이지: 언론사별 박스 → 순위·제목·링크. */
export function parseNaverRankingHtml(html: string): RawSignal[] {
  const signals: RawSignal[] = [];
  // 언론사 박스 단위로 나눠 언론사명을 붙인다.
  const boxes = html.split('<div class="rankingnews_box">');
  for (const box of boxes.slice(1)) {
    const pressMatch = box.match(/<strong class="rankingnews_name">([^<]+)<\/strong>/);
    const press = pressMatch ? stripTags(pressMatch[1]) : null;
    const itemRe =
      /<em class="list_ranking_num">(\d+)[\s\S]*?<a href="(https:\/\/n\.news\.naver\.com\/article\/[^"]+)" class="list_title[^>]*>([^<]+)<\/a>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRe.exec(box)) !== null) {
      const title = stripTags(m[3]);
      if (!title) continue;
      signals.push(signal(title, 'naver_news_mostread', {
        rankValue: Number(m[1]),
        sourceUrl: m[2].split('?')[0],
        rawPayload: { press, rank: Number(m[1]) },
      }));
    }
  }
  // 박스 구조가 바뀌었으면 전체에서라도 제목을 긁는다 (폴백).
  if (signals.length === 0) {
    const itemRe =
      /<a href="(https:\/\/n\.news\.naver\.com\/article\/[^"]+)" class="list_title[^>]*>([^<]+)<\/a>/g;
    let m: RegExpExecArray | null;
    let rank = 0;
    while ((m = itemRe.exec(html)) !== null) {
      const title = stripTags(m[2]);
      if (!title) continue;
      rank++;
      signals.push(signal(title, 'naver_news_mostread', {
        rankValue: rank,
        sourceUrl: m[1].split('?')[0],
        rawPayload: { press: null, rank },
      }));
    }
  }
  return signals;
}

/** 뉴스 홈 속보 플래시(cjs_nf_list): 속보·긴급 표시가 있는 기사. */
export function parseNaverFlashHtml(html: string): RawSignal[] {
  const signals: RawSignal[] = [];
  const flashRe =
    /<a[^>]*_newsflash_link[^>]*href="(https:\/\/n\.news\.naver\.com\/article\/[^"]+)"[^>]*>[\s\S]*?<h4 class="cn_title">([^<]+)<\/h4>/g;
  let m: RegExpExecArray | null;
  let rank = 0;
  while ((m = flashRe.exec(html)) !== null) {
    const title = stripTags(m[2]);
    if (!title) continue;
    rank++;
    signals.push(signal(title, 'naver_news_mostread', {
      rankValue: rank,
      sourceUrl: m[1].split('?')[0],
      // breaking=true가 속보 기준 (1) 판정 재료 (SI 5.3).
      rawPayload: { breaking: true, flashRank: rank },
    }));
  }
  return signals;
}

const naverNewsMostread: CollectorFn = async () => {
  const rankingHtml = await fetchText(
    'https://news.naver.com/main/ranking/popularDay.naver',
  );
  const ranked = parseNaverRankingHtml(rankingHtml);
  if (ranked.length === 0) {
    throw new Error('naver_news_mostread: ranking page structure changed (no items parsed)');
  }
  // 속보 플래시는 보조로 읽는다. 실패해도 랭킹 수집은 유지한다.
  let flash: RawSignal[] = [];
  try {
    const homeHtml = await fetchText('https://news.naver.com/');
    flash = parseNaverFlashHtml(homeHtml);
  } catch (e) {
    console.warn('naver_news_mostread: flash list fetch failed:', e instanceof Error ? e.message : String(e));
  }
  // 랭킹 상위 50개 + 속보 플래시 전부를 신호로 낸다.
  return [...ranked.slice(0, 50), ...flash];
};

// ---------------------------------------------------------------------------
// Naver 숏텐츠
// ---------------------------------------------------------------------------

/**
 * 숏텐츠 주제 목록은 공개 문서화된 엔드포인트가 없다. 모바일 메인에서
 * 숏폼/클립 영역의 주제 링크를 찾아본다. 찾지 못하면 실패로 기록한다.
 * (구조 변경 시 해당 커넥터만 중단, SI 4.3)
 */
export function parseNaverShortsHtml(html: string): RawSignal[] {
  const signals: RawSignal[] = [];
  const re =
    /<a[^>]*href="(https:\/\/(?:m\.)?naver\.com\/shorts[^"]*|https:\/\/m\.search\.naver\.com\/search\.naver\?where=shorts[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = re.exec(html)) !== null) {
    const title = stripTags(m[2]);
    if (!title || title.length < 2 || seen.has(title)) continue;
    seen.add(title);
    signals.push(signal(title, 'naver_shorts', {
      sourceUrl: m[1],
      rawPayload: { crosscheckOnly: true },
    }));
  }
  return signals.slice(0, 30);
}

const naverShorts: CollectorFn = async () => {
  const html = await fetchText('https://m.naver.com/');
  const signals = parseNaverShortsHtml(html);
  if (signals.length === 0) {
    throw new Error(
      'naver_shorts: no shorts topic list found on mobile main (endpoint undocumented / structure changed)',
    );
  }
  return signals;
};

// ---------------------------------------------------------------------------
// Naver DataLab (일 단위 추이 검증용 — 실시간 감지 아님)
// ---------------------------------------------------------------------------

interface DatalabResponse {
  results?: Array<{
    title?: string;
    keywords?: string[];
    data?: Array<{ period?: string; ratio?: number }>;
  }>;
}

const naverDatalab: CollectorFn = async (ctx) => {
  const clientId = ctx.getSecret('NAVER_CLIENT_ID');
  const clientSecret = ctx.getSecret('NAVER_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    throw new Error('naver_datalab: NAVER_CLIENT_ID / NAVER_CLIENT_SECRET not configured');
  }
  const keywords = (ctx.topKeywords ?? []).slice(0, 10);
  if (keywords.length === 0) {
    // 검증할 후보가 아직 없으면 조용히 건너뛴다 (실패가 아니다).
    console.info('naver_datalab: no top keywords to verify yet, skipping');
    return [];
  }
  const end = new Date();
  const start = new Date(end.getTime() - 7 * 24 * 3_600_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const body = JSON.stringify({
    startDate: fmt(start),
    endDate: fmt(end),
    timeUnit: 'date',
    keywordGroups: keywords.map((kw) => ({ groupName: kw, keywords: [kw] })),
  });
  const data = await fetchJson<DatalabResponse>(
    'https://openapi.naver.com/v1/datalab/search',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Naver-Client-Id': clientId,
        'X-Naver-Client-Secret': clientSecret,
      },
      body,
    },
  );
  const signals: RawSignal[] = [];
  for (const r of data.results ?? []) {
    const kw = r.title ?? r.keywords?.[0];
    const points = r.data ?? [];
    if (!kw || points.length < 2) continue;
    const latest = points[points.length - 1].ratio ?? 0;
    const prev = points[points.length - 2].ratio ?? 0;
    const change = prev > 0 ? Math.round(((latest - prev) / prev) * 1000) / 10 : null;
    signals.push(signal(kw, 'naver_datalab', {
      metricValue: latest,
      rawPayload: {
        datalab: true,
        latestRatio: latest,
        // 전일 대비 검색량 증감률(%). 상승세 검색량 증가율 입력이자
        // 속보 기준 (2b) 판정 재료 (SI 5.3, +50% 이상이면 급등).
        changePct: change,
        trend: change === null ? 'unknown' : change > 20 ? 'up' : change < -20 ? 'down' : 'flat',
      },
    }));
  }
  return signals;
};

// ---------------------------------------------------------------------------
// Naver 뉴스 검색 API (키워드별 최신 뉴스 커버리지 확인 — v1.9)
// ---------------------------------------------------------------------------

interface NaverNewsSearchResponse {
  total?: number;
  items?: Array<{
    title?: string;
    originallink?: string;
    link?: string;
    description?: string;
    pubDate?: string;
  }>;
}

/**
 * 뉴스 검색 응답을 키워드별 확인 신호 1건으로 만든다.
 * 제목의 <b> 강조 태그는 걷어내고, 원문 링크를 출처로 쓴다.
 * 기사가 없으면 해당 키워드는 신호 없음 (소스 실패가 아니다).
 */
export function parseNaverNewsSearch(
  json: NaverNewsSearchResponse,
  keyword: string,
): RawSignal | null {
  const items = (json.items ?? []).filter((it) => (it.title ?? '').trim().length > 0);
  if (items.length === 0) return null;
  const top = items[0];
  return signal(keyword, 'naver_news_search', {
    metricValue: typeof json.total === 'number' ? json.total : null,
    sourceUrl: top.originallink ?? top.link ?? null,
    rawPayload: {
      naverNewsSearch: true,
      totalCount: typeof json.total === 'number' ? json.total : null,
      topTitle: stripTags(top.title ?? ''),
      topPubDate: top.pubDate ?? null,
    },
  });
}

const naverNewsSearch: CollectorFn = async (ctx) => {
  const clientId = ctx.getSecret('NAVER_CLIENT_ID');
  const clientSecret = ctx.getSecret('NAVER_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    throw new Error('naver_news_search: NAVER_CLIENT_ID / NAVER_CLIENT_SECRET not configured');
  }
  const keywords = (ctx.topKeywords ?? []).slice(0, 10);
  if (keywords.length === 0) {
    console.info('naver_news_search: no top keywords to verify yet, skipping');
    return [];
  }
  const signals: RawSignal[] = [];
  for (const kw of keywords) {
    const data = await fetchJson<NaverNewsSearchResponse>(
      `https://openapi.naver.com/v1/search/news.json?query=${encodeURIComponent(kw)}&display=5&start=1&sort=date`,
      {
        headers: {
          'X-Naver-Client-Id': clientId,
          'X-Naver-Client-Secret': clientSecret,
        },
      },
    );
    const s = parseNaverNewsSearch(data, kw);
    if (s) signals.push(s);
  }
  return signals;
};

// ---------------------------------------------------------------------------
// Kakao Daum 검색 API (키워드별 다음 커버리지 확인 — v1.9)
// ---------------------------------------------------------------------------

interface DaumWebSearchResponse {
  meta?: { total_count?: number; pageable_count?: number; is_end?: boolean };
  documents?: Array<{
    title?: string;
    contents?: string;
    url?: string;
    datetime?: string;
  }>;
}

/**
 * 다음 웹문서 검색 응답을 키워드별 확인 신호 1건으로 만든다.
 * 제목의 <b> 강조 태그는 걷어내고, 최상위 문서 링크를 출처로 쓴다.
 * 문서가 없으면 해당 키워드는 신호 없음 (소스 실패가 아니다).
 */
export function parseDaumWebSearch(
  json: DaumWebSearchResponse,
  keyword: string,
): RawSignal | null {
  const docs = (json.documents ?? []).filter((d) => (d.title ?? '').trim().length > 0);
  if (docs.length === 0) return null;
  const top = docs[0];
  const total = json.meta?.total_count ?? json.meta?.pageable_count ?? null;
  return signal(keyword, 'daum_search', {
    metricValue: typeof total === 'number' ? total : null,
    sourceUrl: top.url ?? null,
    rawPayload: {
      daumSearch: true,
      totalCount: total,
      topTitle: stripTags(top.title ?? ''),
      topDatetime: top.datetime ?? null,
    },
  });
}

const daumSearch: CollectorFn = async (ctx) => {
  const key = ctx.getSecret('KAKAO_REST_API_KEY');
  if (!key) {
    throw new Error('daum_search: KAKAO_REST_API_KEY not configured');
  }
  const keywords = (ctx.topKeywords ?? []).slice(0, 10);
  if (keywords.length === 0) {
    console.info('daum_search: no top keywords to verify yet, skipping');
    return [];
  }
  const signals: RawSignal[] = [];
  for (const kw of keywords) {
    const data = await fetchJson<DaumWebSearchResponse>(
      `https://dapi.kakao.com/v2/search/web?query=${encodeURIComponent(kw)}&sort=recency&size=5`,
      { headers: { Authorization: `KakaoAK ${key}` } },
    );
    const s = parseDaumWebSearch(data, kw);
    if (s) signals.push(s);
  }
  return signals;
};

// ---------------------------------------------------------------------------
// YouTube 인기 급상승 (공식 Data API v3)
// ---------------------------------------------------------------------------

interface YoutubeResponse {
  items?: Array<{
    id?: string;
    snippet?: { title?: string; channelTitle?: string; publishedAt?: string };
    statistics?: { viewCount?: string };
  }>;
}

export function parseYoutubeTrending(json: YoutubeResponse): RawSignal[] {
  return (json.items ?? []).slice(0, 25).map((it, i) => {
    const title = it.snippet?.title?.trim() ?? '';
    const id = it.id ?? '';
    return signal(title, 'youtube_trending', {
      rankValue: i + 1,
      metricValue: it.statistics?.viewCount ? Number(it.statistics.viewCount) : null,
      sourceUrl: id ? `https://www.youtube.com/watch?v=${id}` : null,
      rawPayload: { channel: it.snippet?.channelTitle ?? null },
    });
  }).filter((s) => s.keyword.length > 0);
}

const youtubeTrending: CollectorFn = async (ctx) => {
  const key = ctx.getSecret('YOUTUBE_API_KEY');
  if (!key) {
    throw new Error('youtube_trending: YOUTUBE_API_KEY not configured');
  }
  const data = await fetchJson<YoutubeResponse>(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=KR&maxResults=25&key=${encodeURIComponent(key)}`,
  );
  const signals = parseYoutubeTrending(data);
  if (signals.length === 0) {
    throw new Error('youtube_trending: API returned no items (quota or key issue?)');
  }
  return signals;
};

// ---------------------------------------------------------------------------
// Dima.tools / TrendWidget (교차 검증 보조)
// ---------------------------------------------------------------------------

/** 트렌드위젯 페이지에서 순위 키워드를 찾아본다 (베스트 에포트). */
export function parseDimaHtml(html: string): RawSignal[] {
  const signals: RawSignal[] = [];
  const re = /<(?:li|div|span)[^>]*class="[^"]*(?:trend|rank|keyword)[^"]*"[^>]*>([\s\S]*?)<\/(?:li|div|span)>/gi;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((m = re.exec(html)) !== null) {
    const title = stripTags(m[1]);
    if (!title || title.length < 2 || title.length > 60 || seen.has(title)) continue;
    seen.add(title);
    signals.push(signal(title, 'dima_tools', {
      rankValue: signals.length + 1,
      rawPayload: { crosscheckOnly: true },
    }));
    if (signals.length >= 20) break;
  }
  return signals;
}

const dimaTools: CollectorFn = async () => {
  let html: string;
  try {
    html = await fetchText('https://dima.tools/');
  } catch {
    html = await fetchText('https://trendwidget.dima.tools/');
  }
  const signals = parseDimaHtml(html);
  if (signals.length === 0) {
    throw new Error('dima_tools: no trend keywords parsed (site may block server-side fetch)');
  }
  return signals;
};

// ---------------------------------------------------------------------------
// GitHub Trending (AI·기술)
// ---------------------------------------------------------------------------

/** Trending 페이지 Box-row에서 저장소·설명·오늘 스타 수를 파싱한다. */
export function parseGithubTrendingHtml(html: string): RawSignal[] {
  const signals: RawSignal[] = [];
  const h2Re = /<h2 class="h3 lh-condensed">[\s\S]*?<a[^>]*href="(\/[^"/]+?\/[^"/]+?)"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = h2Re.exec(html)) !== null) {
    const repo = stripTags(m[2]).replace(/\s+/g, '');
    if (!repo || !repo.includes('/')) continue;
    const after = html.slice(m.index, m.index + 6000);
    const starsMatch = after.match(/([\d,]+)\s+stars today/);
    const descMatch = after.match(/<p class="col-9[^>]*>([\s\S]*?)<\/p>/);
    const starsToday = starsMatch ? Number(starsMatch[1].replace(/,/g, '')) : null;
    const description = descMatch ? stripTags(descMatch[1]) : null;
    signals.push(signal(repo, 'github_trending', {
      rankValue: signals.length + 1,
      metricValue: starsToday,
      sourceUrl: `https://github.com${m[1]}`,
      rawPayload: { description, starsToday },
    }));
    if (signals.length >= 25) break;
  }
  return signals;
}

const githubTrending: CollectorFn = async () => {
  const html = await fetchText('https://github.com/trending?since=daily');
  const signals = parseGithubTrendingHtml(html);
  if (signals.length === 0) {
    throw new Error('github_trending: trending page structure changed (no repos parsed)');
  }
  return signals;
};

// ---------------------------------------------------------------------------
// MCP 서버 디렉터리 (공식 MCP Registry API)
// ---------------------------------------------------------------------------

interface McpRegistryResponse {
  servers?: Array<{
    server?: {
      name?: string;
      title?: string;
      description?: string;
      websiteUrl?: string;
      version?: string;
    };
    _meta?: {
      'io.modelcontextprotocol.registry/official'?: {
        status?: string;
        statusChangedAt?: string;
      };
    };
  }>;
}

export function parseMcpRegistryJson(json: McpRegistryResponse): RawSignal[] {
  const servers = (json.servers ?? [])
    .map((s) => {
      const status = s._meta?.['io.modelcontextprotocol.registry/official']?.status;
      const changedAt = s._meta?.['io.modelcontextprotocol.registry/official']?.statusChangedAt ?? null;
      return {
        name: s.server?.name ?? '',
        title: s.server?.title ?? s.server?.name ?? '',
        description: s.server?.description ?? '',
        url: s.server?.websiteUrl ?? '',
        status: status ?? 'unknown',
        changedAt,
      };
    })
    .filter((s) => s.status === 'active' && s.title.length > 0)
    .sort((a, b) => (b.changedAt ?? '').localeCompare(a.changedAt ?? ''));
  return servers.slice(0, 20).map((s, i) =>
    signal(s.title, 'mcp_directory', {
      rankValue: i + 1,
      sourceUrl: s.url || null,
      rawPayload: {
        mcpServer: s.name,
        description: s.description.slice(0, 200),
        updatedAt: s.changedAt,
      },
    })
  );
}

const mcpDirectory: CollectorFn = async () => {
  const data = await fetchJson<McpRegistryResponse>(
    'https://registry.modelcontextprotocol.io/v0.1/servers?limit=50',
  );
  const signals = parseMcpRegistryJson(data);
  if (signals.length === 0) {
    throw new Error('mcp_directory: registry returned no active servers');
  }
  return signals;
};

// ---------------------------------------------------------------------------
// 모델·API 공식 릴리스 노트 + 기술 블로그·커뮤니티 (RSS)
// ---------------------------------------------------------------------------

const RELEASE_FEEDS: Array<{ url: string; source: string }> = [
  { url: 'https://openai.com/blog/rss.xml', source: 'OpenAI Blog' },
  { url: 'https://www.anthropic.com/news/rss.xml', source: 'Anthropic News' },
  { url: 'https://deepmind.google/blog/rss.xml', source: 'Google DeepMind Blog' },
  { url: 'https://blog.google/technology/ai/rss/', source: 'Google AI Blog' },
];

const TECH_BLOG_FEEDS: Array<{ url: string; source: string }> = [
  { url: 'https://news.ycombinator.com/rss', source: 'Hacker News' },
  { url: 'https://d2.naver.com/d2.atom', source: 'Naver D2' },
  { url: 'https://www.infoq.com/feed', source: 'InfoQ' },
];

const SECURITY_HINTS = [
  '보안', '취약점', '악성', '해킹', '권한 우회', 'vulnerability', 'malicious',
  'security', 'exploit', 'backdoor',
];

async function collectFeeds(
  feeds: Array<{ url: string; source: string }>,
  sourceId: string,
  hoursBack: number,
  maxItems: number,
): Promise<RawSignal[]> {
  const signals: RawSignal[] = [];
  for (const feed of feeds) {
    try {
      const xml = await fetchText(feed.url);
      const items = recentItems(parseFeed(xml), hoursBack);
      for (const it of items.slice(0, 10)) {
        if (!it.title) continue;
        const security = SECURITY_HINTS.some((k) =>
          it.title.toLowerCase().includes(k.toLowerCase())
        );
        signals.push(signal(it.title, sourceId, {
          sourceUrl: it.link || null,
          rawPayload: {
            feed: feed.source,
            official: sourceId === 'model_release_notes',
            security,
            publishedAt: it.pubDate,
          },
        }));
      }
    } catch (e) {
      // 피드 하나가 죽어도 나머지는 계속 돈다 (SI 4.3, 단일 소스 장애 격리).
      console.warn(`feed failed (${feed.url}):`, e instanceof Error ? e.message : String(e));
    }
    if (signals.length >= maxItems) break;
  }
  return signals.slice(0, maxItems);
}

const modelReleaseNotes: CollectorFn = () =>
  collectFeeds(RELEASE_FEEDS, 'model_release_notes', 72, 20);

const techBlogs: CollectorFn = () =>
  collectFeeds(TECH_BLOG_FEEDS, 'tech_blogs', 72, 30);

// ---------------------------------------------------------------------------
// Product Hunt (공식 GraphQL API, 토큰 필요)
// ---------------------------------------------------------------------------

interface ProductHuntResponse {
  data?: {
    posts?: {
      edges?: Array<{
        node?: {
          name?: string;
          tagline?: string;
          url?: string;
          votesCount?: number;
        };
      }>;
    };
  };
}

export function parseProductHuntJson(json: ProductHuntResponse): RawSignal[] {
  const edges = json.data?.posts?.edges ?? [];
  return edges.slice(0, 20).map((e, i) => {
    const node = e.node ?? {};
    return signal(node.name ?? '', 'product_hunt', {
      rankValue: i + 1,
      metricValue: node.votesCount ?? null,
      sourceUrl: node.url ?? null,
      rawPayload: { tagline: node.tagline ?? null, votes: node.votesCount ?? null },
    });
  }).filter((s) => s.keyword.length > 0);
}

const productHunt: CollectorFn = async (ctx) => {
  const token = ctx.getSecret('PRODUCT_HUNT_TOKEN');
  if (!token) {
    throw new Error('product_hunt: PRODUCT_HUNT_TOKEN not configured');
  }
  const data = await fetchJson<ProductHuntResponse>(
    'https://api.producthunt.com/v2/api/graphql',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        query: `query { posts(first: 20, order: RANKING) { edges { node { name tagline url votesCount } } } }`,
      }),
    },
  );
  const signals = parseProductHuntJson(data);
  if (signals.length === 0) {
    throw new Error('product_hunt: API returned no posts (token or quota issue?)');
  }
  return signals;
};

// ---------------------------------------------------------------------------
// 등록
// ---------------------------------------------------------------------------

export const COLLECTORS: Record<string, CollectorFn> = {
  google_trends: googleTrends, // v1.9: 소스 비활성화(0006). 코드는 유지, 호출되지 않는다.
  naver_shorts: naverShorts,
  naver_news_mostread: naverNewsMostread,
  naver_datalab: naverDatalab,
  naver_news_search: naverNewsSearch,
  daum_search: daumSearch,
  nate_realtime: nateRealtime,
  youtube_trending: youtubeTrending,
  dima_tools: dimaTools,
  github_trending: githubTrending,
  mcp_directory: mcpDirectory,
  model_release_notes: modelReleaseNotes,
  tech_blogs: techBlogs,
  product_hunt: productHunt,
};
