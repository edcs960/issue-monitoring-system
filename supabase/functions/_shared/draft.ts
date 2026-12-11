// 자연스러운 초안 생성 — SI v1.7 9.3 (AI티 나지 않게).
// 규칙:
// 1. 제목: 검색 키워드 포함, 과장·낚시성 표현 금지. 매번 같은 제목 틀 반복 금지.
// 2. 구성: 핵심 팩트 → 배경·타임라인 → 해석 순서. 글마다 문단 길이와 시작 방식을 달리한다.
// 3. 문체: 정형화된 접속·요약 문구와 기계적인 나열을 피하고, 사람이 쓴 블로그 글처럼 쓴다.
// 4. 근거: 뉴스 문장 복제 금지. 확인된 팩트만 쓰고 출처 링크를 붙인다.
// 5. 하단: 출처 링크, 해시태그.
//
// 중요: 확인되지 않은 숫자·인용·타임라인은 만들지 않는다. 팩트가 부족하면
// "아직 확인된 건 이 정도"라는 선에서 멈추고, 해석은 해석임을 분명히 한다.

export interface DraftSource {
  title: string;
  url: string | null;
  sourceId: string;
  /** 속보 플래시 등에서 온 신호인지 */
  breaking?: boolean;
}

export interface DraftFacts {
  keyword: string;
  category: string;
  score?: number;
  isBreaking: boolean;
  breakingReason?: string | null;
  firstSeenAt: string;
  sourceCount: number;
  sources: DraftSource[];
}

export interface Draft {
  title: string;
  body: string;
}

/** 템플릿 문구 금지 목록 (9.3-3). 본문에 들어가면 안 된다. */
export const BANNED_PHRASES = [
  '요약하면',
  '결론적으로',
  '첫째,',
  '둘째,',
  '셋째,',
  '이 글에서는',
  '아래와 같습니다',
  '핵심 정리',
];

const CATEGORY_LABEL: Record<string, string> = {
  SPORTS: '스포츠',
  ENTERTAINMENT: '연예',
  SOCIETY: '사회',
  LIFE: '생활',
  AI_TECH: 'AI·기술',
  UNCLASSIFIED: '이슈',
};

const TITLE_PATTERNS = [
  (kw: string) => `${kw}, 지금 왜 화제인지 정리해봤어요`,
  (kw: string) => `요즘 뜨는 ${kw}, 핵심만 짚어봤어요`,
  (kw: string) => `${kw} 소식, 확인된 내용부터 차근차근`,
  (kw: string) => `${kw}가 화제인 이유, 팩트 중심으로 봤어요`,
  (kw: string) => `${kw} — 오늘 가장 많이 언급된 얘기예요`,
];

const OPENINGS = [
  (kw: string, area: string) =>
    `오늘 ${area}에서 가장 많이 언급된 얘기 중 하나가 ${kw}예요. 여기저기서 이름이 보이길래, 확인된 내용만 모아봤어요.`,
  (kw: string, _area: string) =>
    `${kw} 얘기가 아침부터 이어지고 있어요. 아직은 단편적인 소식들이 많지만, 지금까지 나온 내용을 시간 순서대로 정리하면 이렇습니다.`,
  (kw: string, _area: string) =>
    `요즘 ${kw}에 관심이 쏠리고 있어요. 무슨 일인지 궁금하신 분들을 위해, 여러 매체에서 전한 내용을 바탕으로 핵심만 추려봤어요.`,
  (kw: string, area: string) =>
    `${area} 쪽에서 ${kw} 관련 소식이 계속 올라오고 있어요. 아직 확인되지 않은 부분도 있어서, 확실한 것부터 하나씩 짚어볼게요.`,
];

const INTERPRETATION_OPENINGS = [
  '이걸 어떻게 봐야 할까요.',
  '조금 떨어져서 보면,',
  '여기서 한 가지 짚고 넘어갈 게 있어요.',
  '앞으로가 더 궁금해지는 지점이에요.',
];

function hashSeed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

function pick<T>(arr: readonly T[], seed: number): T {
  return arr[seed % arr.length];
}

function kstDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function hashtags(keyword: string, category: string): string {
  const tags: string[] = [];
  const label = CATEGORY_LABEL[category] ?? '이슈';
  tags.push(`#${label}`);
  const tokens = keyword
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 3);
  for (const t of tokens) tags.push(`#${t}`);
  tags.push('#실시간이슈');
  return [...new Set(tags)].slice(0, 5).join(' ');
}

/** 확인된 팩트만으로 9.3 규칙에 맞는 초안을 만든다. */
export function buildDraft(facts: DraftFacts, seedText?: string): Draft {
  const seed = hashSeed(seedText ?? facts.keyword);
  const area = CATEGORY_LABEL[facts.category] ?? '이슈';
  const sources = facts.sources.filter((s) => s.title.trim().length > 0).slice(0, 5);

  const title = facts.isBreaking
    ? `[속보] ${facts.keyword} — 확인된 내용 정리했어요`
    : pick(TITLE_PATTERNS, seed)(facts.keyword);

  const lines: string[] = [];

  // 도입 — 글마다 다른 시작 방식.
  lines.push(pick(OPENINGS, seed)(facts.keyword, area));
  lines.push('');

  // 핵심 팩트 — 출처 제목을 근거로 삼되, 문장을 그대로 베끼지 않고
  // "어디에서 무엇을 전했다"는 형태로만 쓴다.
  if (sources.length > 0) {
    const firstSeen = kstDate(facts.firstSeenAt);
    lines.push(
      `지금까지 확인된 건 이 정도예요. ${facts.sourceCount}곳 이상의 소스에서 같은 주제가 언급되고 있고` +
        (firstSeen ? `, 오늘 ${firstSeen}쯤 처음 포착됐어요.` : '.'),
    );
    lines.push('');
    for (const s of sources.slice(0, 3)) {
      lines.push(`- ${s.title}`);
    }
    lines.push('');
    lines.push(
      '위 내용은 각 매체가 전한 소식의 제목을 모은 거예요. 본문을 그대로 옮긴 게 아니라, 제목에서 드러나는 핵심만 추렸어요. 세부 내용은 아래 출처 링크에서 직접 확인하는 게 정확해요.',
    );
    lines.push('');
  } else {
    lines.push(
      '아직 출처가 충분히 모이지 않았어요. 소스가 더 쌓이면 내용을 채워서 다시 정리할게요.',
    );
    lines.push('');
  }

  // 배경·타임라인 — 확인된 시간 정보만 쓴다. 없는 건 만들지 않는다.
  lines.push('어떻게 된 일인지, 지금까지의 흐름만 놓고 보면요.');
  lines.push('');
  if (facts.isBreaking && facts.breakingReason) {
    lines.push(
      `속보로 분류된 이유는 ${facts.breakingReason}예요. 다만 속보라고 해서 모든 내용이 확정된 건 아니에요. 추가 소식이 나오면 내용이 바뀔 수 있어요.`,
    );
  } else {
    lines.push(
      '오늘 하루 동안 관련 언급이 늘면서 순위권에 올라온 주제예요. 아직은 초기 단계라, 새로운 소식이 들어오는 대로 흐름이 달라질 수 있어요.',
    );
  }
  lines.push('');

  // 해석 — 해석임을 분명히 하고, 단정하지 않는다.
  lines.push(pick(INTERPRETATION_OPENINGS, seed + 1));
  lines.push('');
  if (facts.category === 'AI_TECH') {
    lines.push(
      '이런 소식은 발표 자체보다 실제로 써보고 어떤지, 내 작업에 바로 쓸 수 있는지가 중요해요. 아직은 지켜보면서, 정식 문서나 후기가 나오는지 확인하는 게 좋겠어요.',
    );
  } else if (facts.category === 'SPORTS') {
    lines.push(
      '경기나 선수 관련 소식은 후속 결과가 바로 이어지는 경우가 많아요. 오늘 나온 얘기가 다음 경기나 일정에 어떻게 이어지는지 보는 게 관전 포인트예요.',
    );
  } else if (facts.category === 'ENTERTAINMENT') {
    lines.push(
      '반응이 빠르게 번지는 주제라, 첫 소식 이후에 어떤 얘기가 더 나오는지가 관건이에요. 공식 입장이 나왔는지, 팬 반응은 어떤지 함께 보면 흐름이 보여요.',
    );
  } else if (facts.category === 'SOCIETY') {
    lines.push(
      '사회 이슈는 사실관계가 가장 중요해요. 아직 확인 중인 부분이 있다면 단정하지 말고, 공식 발표나 후속 보도를 기다리는 게 맞아요.',
    );
  } else {
    lines.push(
      '생활 정보는 당장 써먹을 수 있는지가 관건이에요. 다만 사람마다 상황이 다르니, 본인에게 맞는지 한 번 더 확인하고 활용하는 게 좋아요.',
    );
  }
  lines.push('');

  // 출처 + 해시태그.
  lines.push('출처');
  for (const s of sources) {
    lines.push(s.url ? `- ${s.title} (${s.url})` : `- ${s.title}`);
  }
  if (sources.length === 0) lines.push('- (출처 수집 중)');
  lines.push('');
  lines.push(hashtags(facts.keyword, facts.category));

  const body = lines.join('\n');
  for (const banned of BANNED_PHRASES) {
    if (body.includes(banned)) {
      throw new Error(`draft contains banned phrase: ${banned}`);
    }
  }
  return { title, body };
}
