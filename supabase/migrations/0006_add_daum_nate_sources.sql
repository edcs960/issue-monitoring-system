-- 0006_add_daum_nate_sources.sql — SI v1.9 4장 키워드 트렌드 전략.
-- 구글 트렌드 수집 불가(비공식 API 404, 우회 수집 제외)로, 키워드 트렌드는
-- 네이트 실시간 검색어 → 네이버 데이터랩 → 네이버 뉴스 검색·다음 검색
-- 순서로 만든다. 새 소스 2개만 추가하고, 기존 마이그레이션(0001~0005)은 건드리지 않는다.
-- 적용 방법: Supabase 대시보드 → SQL Editor에 이 파일 내용을 붙여넣고 실행한다
-- (0005 때와 같은 방식). 소스가 비활성화돼 있으면 수집 대상에서 빠진다.
insert into public.source (source_id, name, kind, enabled, check_interval_minutes, notes) values
  ('daum_search',   '다음 검색 (카카오 Daum)', 'trend', true, 60, '상위 후보 키워드의 다음 웹문서 커버리지 확인. 공식 Daum 검색 API, KAKAO_REST_API_KEY 필요. 키가 없으면 해당 소스만 실패로 기록'),
  ('nate_realtime', '네이트 실시간 검색어',    'trend', true, 60, '순위형 키워드 트렌드 공급. 실시간 검색어 JSON 파싱(EUC-KR), 키 불필요. 신규 진입·3계단 이상 급상승은 속보 기준 (2a) 재료')
on conflict (source_id) do nothing;

-- 구글 트렌드: 비공식 API 404로 수집 불가 (2026-12-11 실제 요청 확인).
-- 공식 API가 없고 우회 수집은 제외한다. 수집기 코드는 유지하되 소스를
-- 비활성화해서 매시간 실패 로그가 쌓이지 않게 한다.
update public.source
set enabled = false,
    notes = '비공식 API 404로 수집 불가 (2026-12-11 확인). 공식 API 없음, 우회 수집 제외. 소스 비활성화됨'
where source_id = 'google_trends';
