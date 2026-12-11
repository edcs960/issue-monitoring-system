-- 0004_cron_jobs.sql — SI v1.6 10.3 배치·운영.
-- Supabase pg_cron + pg_net 으로 Edge Functions를 호출한다.
-- Vercel 무료 크론(하루 1회)은 10분 속보 체크·1시간 발행 판정을 못 돌리기 때문이다.
-- cron 스케줄은 UTC 기준이다 (KST = UTC+9).
--
-- !! 실행 전 준비 !!
-- 1) Supabase 대시보드 → Database → Extensions 에서 pg_cron, pg_net은 extensions 스키마,
--    Vault는 supabase_vault를 vault 스키마에 활성화
--    (SQL Editor에서 아래 create extension 문을 실행해도 된다).
-- 2) 아래 Vault 시크릿 자리(<YOUR_SERVICE_ROLE_KEY>)에 실제 service_role 키를 넣는다.
--    키는 절대 이 파일에 커밋하지 않는다. 이미 실행한 뒤에는 이 파일을 되돌려
--    플레이스홀더 상태로 유지한다.

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;
-- Vault: Supabase Cloud의 확장 프로그램 이름은 supabase_vault이며 반드시 vault 스키마에 둔다.
-- (구버전: create extension vault with schema extensions — Supabase Cloud에서 실패한다.)
create schema if not exists vault;
create extension if not exists "supabase_vault" with schema vault;

-- Edge Function 호출용 시크릿 (Vault). 프로젝트 URL은 공개 엔드포인트라 그대로 둔다.
-- vault.create_secret 시그니처는 (secret text, name text, description text) — 세 번째 인자는 설명 문자열이다 (boolean 아님).
select vault.create_secret('https://beobyucsielnroupjodx.supabase.co', 'supabase_url', 'Supabase project URL')
  where not exists (select 1 from vault.secrets where name = 'supabase_url');
-- TODO: 아래 플레이스홀더를 실제 service_role 키로 바꿔 실행할 것. 실행 뒤 이 파일은 되돌릴 것.
-- select vault.create_secret('<YOUR_SERVICE_ROLE_KEY>', 'service_role_key', 'Supabase service role key')
--   where not exists (select 1 from vault.secrets where name = 'service_role_key');

-- Edge Function 호출 헬퍼 --------------------------------------------------------
create or replace function public.invoke_edge_function(function_name text, payload jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer as $$
declare
  base_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url' limit 1);
  svc_key  text := (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1);
  req_id   bigint;
begin
  if base_url is null or svc_key is null then
    raise exception 'supabase_url / service_role_key vault secrets are not set';
  end if;
  select net.http_post(
    url := base_url || '/functions/v1/' || function_name,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || svc_key
    ),
    body := payload
  ) into req_id;
  return req_id;
end;
$$;

-- 만료 정리: 오래된 NEW 후보 EXPIRED 처리 (매일 1회) ------------------------------
create or replace function public.expire_stale_candidates()
returns void language sql as $$
  update public.issue_candidate
     set status = 'EXPIRED'
   where status = 'NEW'
     and first_seen_at < now() - interval '24 hours';
$$;

-- 신호 아카이브: 90일 경과 신호 정리 (주 1회, SI NFR-004) --------------------------
create or replace function public.archive_old_signals()
returns void language sql as $$
  delete from public.signal
   where discovered_at < now() - interval '90 days';
$$;

-- 스케줄 등록 (기존 동일 이름 잡이 있으면 교체) ------------------------------------
select cron.unschedule('breaking-check-10min') where exists (select 1 from cron.job where jobname = 'breaking-check-10min');
select cron.schedule('breaking-check-10min', '*/10 * * * *',
  $$select public.invoke_edge_function('breaking-check', '{}'::jsonb)$$);

select cron.unschedule('score-rank-hourly') where exists (select 1 from cron.job where jobname = 'score-rank-hourly');
select cron.schedule('score-rank-hourly', '5 * * * *',
  $$select public.invoke_edge_function('score-rank', '{}'::jsonb)$$);

select cron.unschedule('publish-decide-hourly') where exists (select 1 from cron.job where jobname = 'publish-decide-hourly');
select cron.schedule('publish-decide-hourly', '10 * * * *',
  $$select public.invoke_edge_function('publish-decide', '{}'::jsonb)$$);

select cron.unschedule('collect-hourly') where exists (select 1 from cron.job where jobname = 'collect-hourly');
select cron.schedule('collect-hourly', '0 * * * *',
  $$select public.invoke_edge_function('collect', '{}'::jsonb)$$);

-- 주간 분석: 매주 월요일 09:00 KST = 월요일 00:00 UTC
select cron.unschedule('weekly-analyze') where exists (select 1 from cron.job where jobname = 'weekly-analyze');
select cron.schedule('weekly-analyze', '0 0 * * 1',
  $$select public.invoke_edge_function('weekly-analyze', '{}'::jsonb)$$);

-- 만료 정리: 매일 03:00 KST = 매일 18:00 UTC(전일)
select cron.unschedule('expire-stale-daily') where exists (select 1 from cron.job where jobname = 'expire-stale-daily');
select cron.schedule('expire-stale-daily', '0 18 * * *',
  $$select public.expire_stale_candidates()$$);

-- 신호 아카이브: 매주 일요일 04:00 KST = 토요일 19:00 UTC
select cron.unschedule('archive-signals-weekly') where exists (select 1 from cron.job where jobname = 'archive-signals-weekly');
select cron.schedule('archive-signals-weekly', '0 19 * * 6',
  $$select public.archive_old_signals()$$);
