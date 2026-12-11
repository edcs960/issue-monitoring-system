-- 0005_schedule_admin.sql — SI v1.7 UI-06 스케줄 관리.
-- pg_cron 잡 7개의 실행 시간(UTC cron)과 활성 여부를 관리자 메뉴에서
-- 조회·변경할 수 있게 한다. 0004 이후 순서대로 Supabase SQL Editor에서 실행한다.
--
-- !! 이 파일은 실행 시간만 바꾼다 !!
-- UI-06의 기존 설정(발행 주기·발행 수·최소 점수 등 config 값)과는 별개다.
-- config 값은 "얼마나 자주/몇 개를 발행할지"를 정하고, 여기 스케줄은
-- "배치가 실제로 몇 시에 도는지"를 정한다. 두 개념을 혼동하지 말 것.
--
-- 보안: 함수는 전부 SECURITY DEFINER이며 service_role에만 실행 권한을 준다.
-- anon/authenticated에는 권한을 주지 않는다. 호출은 Next.js API
-- (/api/admin/schedules)가 관리자 로그인 확인 후 service_role 클라이언트로만 한다.
-- cron 표현식 검증은 SQL 함수와 API 양쪽에서 한다.
--
-- 전제: pg_cron 1.5 이상 (Supabase Cloud는 1.6을 제공하며 cron.alter_job이 있다).

-- 허용 잡 이름 (0004에서 만든 7개만) ---------------------------------------------
-- * breaking-check-10min    속보 체크 (매 10분)
-- * collect-hourly          이슈 수집 (매시간 정각)
-- * score-rank-hourly       점수·랭킹 계산 (매시간 5분)
-- * publish-decide-hourly   발행 판정 (매시간 10분)
-- * weekly-analyze          주간 분석 (매주 월요일 00:00 UTC)
-- * expire-stale-daily      만료 후보 정리 (매일 18:00 UTC)
-- * archive-signals-weekly  신호 아카이브 (매주 토요일 19:00 UTC)

-- cron 표현식 검증 (5필드, 숫자·*·범위·목록·스텝만 허용; 요일/월 이름은 거부) -----
create or replace function public.validate_cron_expression(p_schedule text)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog, public
as $$
declare
  fields text[];
  -- 필드별 허용 범위: 분, 시, 일, 월, 요일
  bounds int[][] := array[[0,59],[0,23],[1,31],[1,12],[0,7]];
  i int;
  item text;
  base text;
  step_text text;
  lo int;
  hi int;
  n int;
begin
  if p_schedule is null then
    return false;
  end if;
  fields := regexp_split_to_array(btrim(p_schedule), '\s+');
  if array_length(fields, 1) <> 5 then
    return false;
  end if;

  for i in 1..5 loop
    if fields[i] = '' then
      return false;
    end if;
    foreach item in array string_to_array(fields[i], ',') loop
      if item = '' then
        return false;
      end if;
      -- 스텝 (/n) 분리
      if position('/' in item) > 0 then
        base := split_part(item, '/', 1);
        step_text := split_part(item, '/', 2);
        if step_text !~ '^[0-9]+$' or step_text::int < 1 then
          return false;
        end if;
      else
        base := item;
      end if;

      if base = '*' then
        continue;
      elsif base ~ '^[0-9]+$' then
        n := base::int;
        if n < bounds[i][1] or n > bounds[i][2] then
          return false;
        end if;
      elsif base ~ '^[0-9]+-[0-9]+$' then
        lo := split_part(base, '-', 1)::int;
        hi := split_part(base, '-', 2)::int;
        if lo < bounds[i][1] or hi > bounds[i][2] or lo > hi then
          return false;
        end if;
      else
        return false;
      end if;
    end loop;
  end loop;

  return true;
end;
$$;

-- 잡 목록 조회 (마지막 실행 상태 포함) --------------------------------------------
create or replace function public.list_cron_jobs()
returns table (
  jobname text,
  schedule text,
  active boolean,
  command text,
  last_run_at timestamptz,
  last_run_status text,
  last_run_duration_ms integer
)
language sql
security definer
set search_path = pg_catalog, public
as $$
  select
    j.jobname,
    j.schedule,
    j.active,
    j.command,
    d.start_time,
    d.status,
    case
      when d.end_time is not null
      then (extract(epoch from (d.end_time - d.start_time)) * 1000)::integer
      else null
    end
  from cron.job j
  left join lateral (
    select r.start_time, r.end_time, r.status
      from cron.job_run_details r
     where r.jobid = j.jobid
     order by r.start_time desc nulls last
     limit 1
  ) d on true
  where j.jobname in (
    'breaking-check-10min',
    'collect-hourly',
    'score-rank-hourly',
    'publish-decide-hourly',
    'weekly-analyze',
    'expire-stale-daily',
    'archive-signals-weekly'
  )
  order by j.jobname;
$$;

-- 스케줄 변경 (허용된 잡만, cron 검증 후 교체; 활성 상태는 그대로 유지) -----------
create or replace function public.set_cron_job_schedule(p_jobname text, p_schedule text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_jobid bigint;
  v_schedule text := btrim(p_schedule);
begin
  if p_jobname not in (
    'breaking-check-10min',
    'collect-hourly',
    'score-rank-hourly',
    'publish-decide-hourly',
    'weekly-analyze',
    'expire-stale-daily',
    'archive-signals-weekly'
  ) then
    raise exception 'unknown cron job: %', p_jobname;
  end if;

  if not public.validate_cron_expression(v_schedule) then
    raise exception 'invalid cron expression: %', v_schedule;
  end if;

  select jobid into v_jobid from cron.job where jobname = p_jobname;
  if v_jobid is null then
    raise exception 'cron job not found: % (run migration 0004 first)', p_jobname;
  end if;

  -- alter_job은 schedule만 바꾸고 command·active는 그대로 둔다.
  perform cron.alter_job(v_jobid, schedule := v_schedule);
  return v_schedule;
end;
$$;

-- 활성/비활성 전환 (비활성은 다음 실행부터 멈춘다; 이미 실행 중인 작업은 건드리지 않는다)
create or replace function public.set_cron_job_active(p_jobname text, p_active boolean)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_jobid bigint;
begin
  if p_jobname not in (
    'breaking-check-10min',
    'collect-hourly',
    'score-rank-hourly',
    'publish-decide-hourly',
    'weekly-analyze',
    'expire-stale-daily',
    'archive-signals-weekly'
  ) then
    raise exception 'unknown cron job: %', p_jobname;
  end if;

  select jobid into v_jobid from cron.job where jobname = p_jobname;
  if v_jobid is null then
    raise exception 'cron job not found: % (run migration 0004 first)', p_jobname;
  end if;

  perform cron.alter_job(v_jobid, active := p_active);
  return p_active;
end;
$$;

-- 권한: service_role만 실행 가능. anon/authenticated에는 주지 않는다. ------------
revoke all on function public.validate_cron_expression(text) from public;
revoke all on function public.list_cron_jobs() from public;
revoke all on function public.set_cron_job_schedule(text, text) from public;
revoke all on function public.set_cron_job_active(text, boolean) from public;

grant execute on function public.validate_cron_expression(text) to service_role;
grant execute on function public.list_cron_jobs() to service_role;
grant execute on function public.set_cron_job_schedule(text, text) to service_role;
grant execute on function public.set_cron_job_active(text, boolean) to service_role;
