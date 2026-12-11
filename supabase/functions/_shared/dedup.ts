// 중복 제거 — SI v1.6 5.3.
// 정규화 키워드 일치 → 토큰 유사도(자카드 0.7 이상이면 동일 내용) → 대표 후보 병합.

export function normalizeTokens(keyword: string): Set<string> {
  return new Set(
    keyword
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0),
  );
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** 0.7 이상이면 동일 내용으로 판정한다. */
export function isDuplicate(keywordA: string, keywordB: string): boolean {
  if (keywordA.trim() === keywordB.trim()) return true;
  return jaccard(normalizeTokens(keywordA), normalizeTokens(keywordB)) >= 0.7;
}
