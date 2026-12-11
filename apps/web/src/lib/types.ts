// Database types — SI 설계문서 v1.6 6장 기준.

export type Category =
  | 'SPORTS'
  | 'ENTERTAINMENT'
  | 'SOCIETY'
  | 'LIFE'
  | 'AI_TECH'
  | 'UNCLASSIFIED';

export type Urgency = 'S' | 'A' | 'B';

export type CandidateStatus =
  | 'NEW'
  | 'RANKED'
  | 'QUEUED'
  | 'WRITING'
  | 'PUBLISHING'
  | 'PUBLISHED'
  | 'SKIPPED_DUPLICATE'
  | 'HOLD'
  | 'FAILED'
  | 'EXPIRED';

export type JobType = 'REGULAR' | 'BREAKING';

export interface ScoreDetail {
  freshness: number;
  rise: number;
  fit: number;
  saturation: number;
  /** 입력값 기록 (주간 분석으로 보정하기 위함, v1.6 5.2).
   * scoreWeights는 산정 당시 적용된 가중치(4개 요소)다. */
  inputs?: Record<string, number | string | Record<string, number>>;
}

export interface IssueCandidate {
  candidate_id: number;
  keyword: string;
  title: string | null;
  category: Category;
  score: number;
  score_detail: ScoreDetail | null;
  source_count: number;
  urgency: Urgency;
  category_rank: number | null;
  rank_delta: number | null;
  is_breaking: boolean;
  breaking_reason: string | null;
  status: CandidateStatus;
  last_published_at: string | null;
  dedup_key: string | null;
  reason: string | null;
  sensitive_flag: boolean;
  first_seen_at: string;
  updated_at: string;
}

export interface PublishJob {
  job_id: number;
  candidate_id: number;
  job_type: JobType;
  status: CandidateStatus;
  /** 초안: 제목 제안 + 핵심 팩트 + 출처 (본문 자연어 작성은 별도 단계) */
  draft_title: string | null;
  draft_body: string | null;
  result_url: string | null;
  error_message: string | null;
  attempts: number;
  claimed_at: string | null;
  created_at: string;
  updated_at: string;
  candidate?: IssueCandidate;
}

export interface Post {
  post_id: number;
  candidate_id: number;
  publish_job_id: number | null;
  publish_path: string | null;
  category: Category;
  score: number | null;
  url: string;
  published_at: string;
  visitors: number | null;
  adpost_revenue: number | null;
}

export interface SourceStatus {
  source_id: string;
  name: string;
  kind: string;
  enabled: boolean;
  check_interval_minutes: number;
  last_collected_at: string | null;
  last_error: string | null;
}

export interface RankingSnapshot {
  snapshot_id: number;
  category: Category;
  candidate_id: number;
  rank: number;
  score: number;
  rank_delta: number | null;
  snapshot_at: string;
}

export interface WeeklyAnalysis {
  week_id: number;
  week_start: string;
  visitors_total: number | null;
  adpost_total: number | null;
  analysis_text: string | null;
  improvements: unknown;
  adjustments: unknown;
  created_at: string;
}

export interface AdminConfig {
  publish_interval_minutes: number;
  per_category_count: number;
  hourly_cap: number;
  min_score: number;
  breaking_check_minutes: number;
  duplicate_window_hours: number;
  operating_start: string;
  operating_end: string;
  publish_paused: boolean;
  category_weights: Record<string, number>;
  source_enabled: Record<string, boolean>;
  /** 기본 점수 가중치 (전 카테고리 공통, 4개 요소 합계 100). */
  score_weights: import('./adminConfig').ScoreWeights;
  /** 카테고리별 점수 가중치 (카테고리마다 4개 요소 합계 100). */
  category_score_weights: import('./adminConfig').CategoryScoreWeights;
}
