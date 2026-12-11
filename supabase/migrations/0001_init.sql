-- 0001_init.sql — SI 설계문서 v1.6 6장 데이터베이스 설계.
-- 11개 테이블 + ENUM + 인덱스 + RLS. 모든 시각은 timestamptz(KST 기준 저장, SI 4.2).
-- RLS: 관리자 인증(로그인 세션) 뒤에만 읽고 쓸 수 있다. Edge Functions는
-- service_role 키로 RLS를 우회한다. 운영 시 정책을 더 조이는 것을 권장한다.

create extension if not exists pgcrypto;

-- ENUM -----------------------------------------------------------------------
do $$ begin
  create type issue_category as enum ('SPORTS','ENTERTAINMENT','SOCIETY','LIFE','AI_TECH','UNCLASSIFIED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type urgency_level as enum ('S','A','B');
exception when duplicate_object then null; end $$;

do $$ begin
  create type candidate_status as enum (
    'NEW','RANKED','QUEUED','WRITING','PUBLISHING','PUBLISHED',
    'SKIPPED_DUPLICATE','HOLD','FAILED','EXPIRED');
exception when duplicate_object then null; end $$;

-- updated_at 자동 갱신 ---------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- source: 수집 소스 정의와 상태 ------------------------------------------------
create table if not exists public.source (
  source_id            text primary key,
  name                 text not null,
  kind                 text not null,          -- trend | news | video | ai | crosscheck
  enabled              boolean not null default true,
  check_interval_minutes int not null default 60,
  last_collected_at    timestamptz,
  last_error           text,
  notes                text
);

-- signal: 원천 신호 (수집 1건) -------------------------------------------------
create table if not exists public.signal (
  signal_id    bigint generated always as identity primary key,
  source_id    text not null references public.source(source_id),
  keyword      text not null,
  rank_value   int,
  metric_value numeric,
  discovered_at timestamptz not null default now(),
  source_url   text,
  raw_payload  jsonb
);
create index if not exists idx_signal_source_discovered
  on public.signal (source_id, discovered_at desc);

-- issue_candidate: 병합·분류·스코어링된 후보 ----------------------------------
create table if not exists public.issue_candidate (
  candidate_id     bigint generated always as identity primary key,
  keyword          text not null,
  title            text,
  category         issue_category not null default 'UNCLASSIFIED',
  score            numeric(5,2) not null default 0,
  score_detail     jsonb,              -- 신선도·상승세·적합도·포화도 세부 점수 + 계산 입력값
  source_count     int not null default 0,
  urgency          urgency_level not null default 'B',
  category_rank    int,
  rank_delta       int,
  is_breaking      boolean not null default false,
  breaking_reason  text,
  status           candidate_status not null default 'NEW',
  last_published_at timestamptz,
  dedup_key        text,               -- 중복 판정 키 (기본 6시간)
  reason           text,               -- 왜 뜨는지 요약
  sensitive_flag   boolean not null default false,
  first_seen_at    timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_candidate_category_rank
  on public.issue_candidate (category, category_rank);
create index if not exists idx_candidate_status_urgency_score
  on public.issue_candidate (status, urgency, score desc);
create index if not exists idx_candidate_dedup
  on public.issue_candidate (dedup_key, last_published_at desc);
drop trigger if exists trg_candidate_updated_at on public.issue_candidate;
create trigger trg_candidate_updated_at
  before update on public.issue_candidate
  for each row execute function public.set_updated_at();

-- candidate_signal: 후보-신호 연결 (근거 추적) --------------------------------
create table if not exists public.candidate_signal (
  candidate_id bigint not null references public.issue_candidate(candidate_id) on delete cascade,
  signal_id    bigint not null references public.signal(signal_id) on delete cascade,
  primary key (candidate_id, signal_id)
);

-- ranking_snapshot: 주기별 카테고리 순위·변동 ---------------------------------
create table if not exists public.ranking_snapshot (
  snapshot_id  bigint generated always as identity primary key,
  category     issue_category not null,
  candidate_id bigint not null references public.issue_candidate(candidate_id) on delete cascade,
  rank         int not null,
  score        numeric(5,2) not null default 0,
  rank_delta   int,
  snapshot_at  timestamptz not null default now()
);
create index if not exists idx_snapshot_category_time
  on public.ranking_snapshot (category, snapshot_at desc);

-- publish_job: 발행 판정·작성·발행 작업과 제외 사유 ----------------------------
-- 발행은 어사이드 Routine이 큐를 읽어 수행한다 (SI v1.7).
-- draft_title/draft_body는 시스템이 준비하는 초안(제목 제안 + 핵심 팩트 + 출처).
create table if not exists public.publish_job (
  job_id         bigint generated always as identity primary key,
  candidate_id   bigint not null references public.issue_candidate(candidate_id),
  job_type       text not null default 'REGULAR',   -- REGULAR | BREAKING
  status         candidate_status not null default 'QUEUED',
  draft_title    text,
  draft_body     text,
  result_url     text,
  error_message  text,
  attempts       int not null default 0,
  claimed_at     timestamptz,
  next_retry_at  timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists idx_publish_job_status_created
  on public.publish_job (status, created_at desc);
drop trigger if exists trg_publish_job_updated_at on public.publish_job;
create trigger trg_publish_job_updated_at
  before update on public.publish_job
  for each row execute function public.set_updated_at();

-- post: 발행 글, URL, 방문자·애드포스트 성과 ------------------------------------
create table if not exists public.post (
  post_id        bigint generated always as identity primary key,
  candidate_id   bigint not null references public.issue_candidate(candidate_id),
  publish_job_id bigint references public.publish_job(job_id),
  publish_path   text,               -- REGULAR(일반 1위) | BREAKING(속보)
  category       issue_category,
  score          numeric(5,2),
  url            text not null,
  published_at   timestamptz not null default now(),
  visitors       int,
  adpost_revenue numeric(12,2),
  created_at     timestamptz not null default now()
);
create index if not exists idx_post_published_at on public.post (published_at desc);
create index if not exists idx_post_category on public.post (category, published_at desc);

-- weekly_analysis: 주간 분석 결과, 개선안, 조정 이력 ---------------------------
create table if not exists public.weekly_analysis (
  week_id        bigint generated always as identity primary key,
  week_start     date not null,
  visitors_total int,
  adpost_total   numeric(12,2),
  analysis_text  text,               -- Muse가 작성
  improvements   jsonb,
  adjustments    jsonb,
  created_at     timestamptz not null default now()
);

-- collect_log: 수집 실행·실패 로그 ----------------------------------------------
create table if not exists public.collect_log (
  log_id           bigint generated always as identity primary key,
  source_id        text not null references public.source(source_id),
  started_at       timestamptz not null default now(),
  finished_at      timestamptz,
  status           text not null default 'RUNNING',  -- RUNNING | OK | FAILED
  items_collected  int not null default 0,
  error_message    text
);
create index if not exists idx_collect_log_source_time
  on public.collect_log (source_id, started_at desc);

-- config: 관리자 설정 ------------------------------------------------------------
create table if not exists public.config (
  config_key   text primary key,
  config_value jsonb not null,
  updated_at   timestamptz not null default now()
);

-- config_history: 설정 변경 이력 --------------------------------------------------
create table if not exists public.config_history (
  history_id   bigint generated always as identity primary key,
  config_key   text not null,
  old_value    jsonb,
  new_value    jsonb,
  changed_by   text,
  changed_at   timestamptz not null default now()
);
create index if not exists idx_config_history_key_time
  on public.config_history (config_key, changed_at desc);

-- RLS ---------------------------------------------------------------------------
alter table public.source enable row level security;
alter table public.signal enable row level security;
alter table public.issue_candidate enable row level security;
alter table public.candidate_signal enable row level security;
alter table public.ranking_snapshot enable row level security;
alter table public.publish_job enable row level security;
alter table public.post enable row level security;
alter table public.weekly_analysis enable row level security;
alter table public.collect_log enable row level security;
alter table public.config enable row level security;
alter table public.config_history enable row level security;

-- 관리자 인증 사용자에게만 허용 (service_role은 RLS 우회).
do $$ declare t text;
begin
  foreach t in array array[
    'source','signal','issue_candidate','candidate_signal','ranking_snapshot',
    'publish_job','post','weekly_analysis','collect_log','config','config_history']
  loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format(
      'create policy admin_all on public.%I for all to authenticated using (true) with check (true)',
      t);
  end loop;
end $$;
