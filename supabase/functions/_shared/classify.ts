// 규칙 기반 분류 — SI v1.7 5.1.
// 키워드 사전 + 소스 분야 정보로 5개 카테고리를 판정한다.
// 확신이 낮으면 UNCLASSIFIED로 두고 순위·발행 대상에서 제외한다.
// 오분류 사례는 운영하면서 사전을 보정한다 (규칙 기반 → 모델 확장).

import type { Category } from './types.ts';

/** 카테고리별 핵심 키워드 사전 (부분 일치로 센다). */
export const CATEGORY_KEYWORDS: Record<Exclude<Category, 'UNCLASSIFIED'>, string[]> = {
  SPORTS: [
    '경기', '이적', '선수', '우승', '골', 'FA', '감독', '대표팀', '월드컵', '올림픽',
    '야구', '축구', '농구', '배구', '골프', '테니스', '홈런', '승리', '패배', '결승',
    '준결승', '리그', '챔피언', '올스타', '트레이드', '방출', '영입', '부상', '복귀',
    '은퇴', '메달', '기록', '연봉', '계약', 'KBO', 'K리그', '프리미어리그',
  ],
  ENTERTAINMENT: [
    '컴백', '드라마', '영화', '아이돌', '배우', '가수', '앨범', '콘서트', '예능',
    '화제', '출연', '개봉', '시청률', '음원', '뮤직비디오', '팬미팅', '시상식',
    '오디션', '웹툰', '버라이어티', '방송', '트로트', '걸그룹', '보이그룹', '예능',
    '개그', '토크쇼', '드라마', '영화제', 'OST', '차트',
  ],
  SOCIETY: [
    '사건', '정책', '교통', '날씨', '지진', '화재', '사고', '법원', '검찰', '경찰',
    '정부', '국회', '대통령', '선거', '재난', '태풍', '폭우', '한파', '미세먼지',
    '물가', '금리', '부동산', '세금', '연금', '교육', '입시', '수능', '취업',
    '파업', '시위', '재판', '구속', '기소', '복지', '의료', '병원', '감염',
    '환경', '기후', '에너지', '원전', '노동', '임금', '물가',
  ],
  LIFE: [
    '꿀팁', '맛집', '레시피', '생활', '할인', '여행', '요리', '건강', '다이어트',
    '운동', '인테리어', '청소', '절약', '쿠폰', '특가', '카페', '디저트', '캠핑',
    '육아', '반려동물', '패션', '뷰티', '자기계발', '루틴', '정리', '요가',
    '필라테스', '등산', '자전거', '낚시', '맛집', '호텔', '항공권',
  ],
  AI_TECH: [
    'MCP', '플러그인', '스킬', '에이전트', 'LLM', 'GPT', 'Claude', '챗봇', '생성형',
    '프롬프트', '토큰', '파인튜닝', '추론', '오픈소스', '깃허브', '자동화', '코딩',
    '개발자', '프로그래밍', '보안', '취약점', '업데이트', '인공지능', '머신러닝',
    '딥러닝', '랭체인', 'RAG', '벡터', '임베딩', 'API', 'SDK', '모델', '출시',
    '베타', '알파', '릴리스', '버전', '서버', '클라우드', '데이터베이스',
  ],
};

/**
 * 모호한 키워드: 단독으로만 등장하면 해당 카테고리로 단정하지 않는다.
 * 예) '모델'은 패션 모델일 수 있고, '출시'는 일반 제품 출시일 수 있다.
 * 같은 카테고리의 다른 키워드와 함께 나와야 카운트한다.
 */
const AMBIGUOUS_KEYWORDS = new Set(['모델', '출시', '업데이트', '버전', '서버']);

/** 자동 발행에서 보류·제외하는 민감 이슈 키워드 (SI 5.3·10.2). */
export const SENSITIVE_KEYWORDS = [
  '사망', '숨진', '숨져', '자살', '살인', '살해', '성폭행', '성추행', '성관계',
  '미성년', '아동학대', '실종', '유괴', '참사', '붕괴', '폭발', '테러', '대형사고',
];

/** 속보에서 보류하는 미확인·루머 표현. */
export const RUMOR_KEYWORDS = ['루머', '카더라', '미확인', '찌라시'];

export interface Classification {
  category: Category;
  /** 해당 카테고리 사전에서 매칭된 서로 다른 키워드 수 */
  keywordMatches: number;
  /** matched keyword list (디버깅·score_detail용) */
  matchedKeywords: string[];
  /** 'high' = 2개 이상 매칭, 'low' = 1개, 'none' = 0개(미분류) */
  confidence: 'high' | 'low' | 'none';
  sensitive: boolean;
  rumor: boolean;
}

const CATEGORY_ORDER: Exclude<Category, 'UNCLASSIFIED'>[] = [
  'SPORTS',
  'ENTERTAINMENT',
  'SOCIETY',
  'LIFE',
  'AI_TECH',
];

function matchedKeywordsFor(keyword: string, dict: string[]): string[] {
  const hits: string[] = [];
  for (const kw of dict) {
    if (kw.length > 0 && keyword.includes(kw) && !hits.includes(kw)) hits.push(kw);
  }
  return hits;
}

/** 키워드 문자열을 5개 카테고리 중 하나로 분류한다. */
export function classifyKeyword(keyword: string): Classification {
  const text = keyword;
  const sensitive = SENSITIVE_KEYWORDS.some((k) => text.includes(k));
  const rumor = RUMOR_KEYWORDS.some((k) => text.includes(k));

  let best: Exclude<Category, 'UNCLASSIFIED'> | null = null;
  let bestMatches: string[] = [];
  for (const category of CATEGORY_ORDER) {
    const hits = matchedKeywordsFor(text, CATEGORY_KEYWORDS[category]);
    // 모호한 키워드만으로 매칭된 경우는 카운트하지 않는다.
    const solid = hits.filter((h) => !AMBIGUOUS_KEYWORDS.has(h));
    const effective = solid.length > 0 ? hits : [];
    if (effective.length > bestMatches.length) {
      best = category;
      bestMatches = effective;
    }
  }

  if (!best || bestMatches.length === 0) {
    return {
      category: 'UNCLASSIFIED',
      keywordMatches: 0,
      matchedKeywords: [],
      confidence: 'none',
      sensitive,
      rumor,
    };
  }
  return {
    category: best,
    keywordMatches: bestMatches.length,
    matchedKeywords: bestMatches,
    confidence: bestMatches.length >= 2 ? 'high' : 'low',
    sensitive,
    rumor,
  };
}

/** 소스 분야 정보 → 적합도 점수용 필드 판정 (SI 5.2). */
export type SourceField = 'match' | 'unknown' | 'mismatch';

/** AI 전용 소스에서 온 신호는 AI_TECH 카테고리와 분야가 일치한다. */
const AI_SOURCES = new Set([
  'github_trending',
  'mcp_directory',
  'model_release_notes',
  'tech_blogs',
  'product_hunt',
]);

export function fieldForSource(sourceId: string, category: Category): SourceField {
  if (AI_SOURCES.has(sourceId)) {
    return category === 'AI_TECH' ? 'match' : 'mismatch';
  }
  return 'unknown';
}

/** 후보에 연결된 소스들로부터 분야 판정을 합친다. */
export function fieldFromSources(sourceIds: string[], category: Category): SourceField {
  let sawMismatch = false;
  for (const id of sourceIds) {
    const f = fieldForSource(id, category);
    if (f === 'match') return 'match';
    if (f === 'mismatch') sawMismatch = true;
  }
  return sawMismatch ? 'mismatch' : 'unknown';
}
