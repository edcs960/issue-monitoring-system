-- 0003_seed_config.sql — SI v1.6 6.2 기본값.
-- 발행 주기 60분, 카테고리별 발행 수 1(시간당 전체 발행 상한 5개),
-- 최소 점수 60, 속보 체크 10분, 중복 체크 6시간, 운영 시간대 07:00~23:00.
-- 허용 범위를 벗어난 값은 저장하지 않는다 (API-11 / UI-06에서 검증).
insert into public.config (config_key, config_value) values
  ('publish_interval_minutes', '60'::jsonb),
  ('per_category_count',        '1'::jsonb),
  ('hourly_cap',                '5'::jsonb),
  ('min_score',                 '60'::jsonb),
  ('breaking_check_minutes',    '10'::jsonb),
  ('duplicate_window_hours',    '6'::jsonb),
  ('operating_start',           '"07:00"'::jsonb),
  ('operating_end',             '"23:00"'::jsonb),
  ('publish_paused',            'false'::jsonb),
  ('category_weights',          '{"SPORTS":1.0,"ENTERTAINMENT":1.0,"SOCIETY":1.0,"LIFE":1.0,"AI_TECH":1.0}'::jsonb),
  ('source_enabled',            '{"google_trends":true,"naver_shorts":true,"naver_news_mostread":true,"naver_datalab":true,"youtube_trending":true,"dima_tools":true,"github_trending":true,"mcp_directory":true,"model_release_notes":true,"tech_blogs":true,"product_hunt":true}'::jsonb)
on conflict (config_key) do nothing;
