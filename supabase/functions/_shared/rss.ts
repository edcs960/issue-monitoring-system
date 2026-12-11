// Minimal RSS / Atom parsing for Edge Functions (SI 4장).
// 외부 의존성 없이 정규식 기반으로 제목·링크·발행일만 추출한다.
// 본문은 수집하지 않는다 (원문 복제 금지, SI 10.2).

export interface FeedItem {
  title: string;
  link: string;
  pubDate: string | null;
}

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&#x27;': "'",
  '&#x2F;': '/',
};

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_m, code) => {
      try {
        return String.fromCodePoint(Number(code));
      } catch {
        return '';
      }
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, code) => {
      try {
        return String.fromCodePoint(parseInt(code, 16));
      } catch {
        return '';
      }
    })
    .replace(/&(amp|lt|gt|quot|apos|#39|#x27|#x2F);/g, (m) => ENTITY_MAP[m] ?? m);
}

export function stripTags(text: string): string {
  return decodeHtmlEntities(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function extractTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!m) return null;
  return stripTags(m[1]);
}

/** RSS 2.0 <item> 또는 Atom <entry>를 파싱한다. */
export function parseFeed(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const blocks = xml.match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/gi) ?? [];
  for (const block of blocks) {
    const title = extractTag(block, 'title');
    if (!title) continue;
    // RSS: <link>url</link> / Atom: <link href="url" />
    let link = extractTag(block, 'link');
    if (!link) {
      const href = block.match(/<link[^>]*href="([^"]+)"[^>]*\/?>/i);
      link = href ? href[1] : null;
    }
    const pubDate =
      extractTag(block, 'pubDate') ??
      extractTag(block, 'published') ??
      extractTag(block, 'updated');
    items.push({ title, link: link ?? '', pubDate });
  }
  return items;
}

/** 발행일이 주어진 시간 이내인 항목만 남긴다. */
export function recentItems(items: FeedItem[], hoursBack: number, now = Date.now()): FeedItem[] {
  const cutoff = now - hoursBack * 3_600_000;
  return items.filter((it) => {
    if (!it.pubDate) return true; // 날짜가 없으면 버리지 않고 포함한다
    const t = Date.parse(it.pubDate);
    return Number.isNaN(t) || t >= cutoff;
  });
}
