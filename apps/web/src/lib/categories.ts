import type { Category } from './types';

/** 5개 카테고리 (SI v1.6 5.1). 순서는 대시보드 열 순서. */
export const CATEGORIES: { id: Category; label: string; hint: string }[] = [
  { id: 'SPORTS', label: '스포츠', hint: '경기 결과, 이적, 선수 이슈' },
  { id: 'ENTERTAINMENT', label: '연예', hint: '컴백, 드라마, 화제 인물' },
  { id: 'SOCIETY', label: '사회', hint: '사건, 정책, 교통, 날씨' },
  { id: 'LIFE', label: '생활', hint: '꿀팁, 맛집, 생활정보' },
  { id: 'AI_TECH', label: 'AI·기술', hint: '신규 모델·플러그인·스킬·MCP·보안 이슈' },
];

export const CATEGORY_LABELS: Record<Category, string> = {
  SPORTS: '스포츠',
  ENTERTAINMENT: '연예',
  SOCIETY: '사회',
  LIFE: '생활',
  AI_TECH: 'AI·기술',
  UNCLASSIFIED: '미분류',
};

export const URGENCY_LABELS: Record<string, string> = {
  S: '속보',
  A: '상위권',
  B: '상시',
};
