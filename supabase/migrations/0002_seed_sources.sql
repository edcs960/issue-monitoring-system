-- 0002_seed_sources.sql — SI v1.6 4장 수집 소스 정의.
-- 기존 6개 + AI·기술 전용 5개. on/off는 관리자 메뉴(UI-06)에서 조절한다.
insert into public.source (source_id, name, kind, enabled, check_interval_minutes, notes) values
  ('google_trends',       '구글 트렌드 (한국 급상승)', 'trend',      true,  10, '실시간 급상승 키워드 감지, 속보 급상승 판정. 공식 API 부재 시 수집 방식 약관 검토'),
  ('naver_shorts',        '네이버 숏텐츠',              'trend',      true,  60, '1시간 단위 인기 주제 감지. AI가 골라 요약한 주제 목록, 단독 근거 금지, 교차 확인용 보조 소스'),
  ('naver_news_mostread', '네이버 뉴스 많이 본 뉴스',  'news',       true,  10, '이슈 원본 팩트·분야 확인, 속보·긴급 표시 확인. 제목·링크만 수집, 본문 복제 금지'),
  ('naver_datalab',       '네이버 데이터랩',            'trend',      true, 1440, '추이·시즌성 검증. 상대값(최고점 100), 익일 반영으로 실시간 부적합'),
  ('youtube_trending',    '유튜브 인기 급상승',         'video',      true, 180, '연예·스포츠 반응 확인. 공식 API 쿼터 관리'),
  ('dima_tools',          '디마툴즈·트렌드위젯',        'crosscheck', true,  60, '교차 검증 보조 신호. 신뢰도 낮음, 단독 근거 금지'),
  ('github_trending',     'GitHub Trending',           'ai',         true,  60, 'AI·기술: 신규·인기 MCP 서버, SKILL.md 스킬, CLI/IDE 플러그인. 스타 수만으로 판단 금지'),
  ('mcp_directory',       'MCP 서버 디렉터리',          'ai',         true,  60, 'AI·기술: MCP 서버 목록·인기도. 실용성·유지 보수·보안 확인'),
  ('model_release_notes', '모델·API 공식 릴리스 노트',  'ai',         true,  60, 'AI·기술: 모델·API 업데이트(가격·성능·플러그인 영향). 공식 출처 우선'),
  ('tech_blogs',          '기술 블로그·커뮤니티',        'ai',         true,  60, 'AI·기술: 에이전트 하네스·토큰 절약 패턴, 실용 보안 경고(악성 MCP·권한 우회 등)'),
  ('product_hunt',        'Product Hunt',              'ai',         true,  60, 'AI·기술: 신규 AI 도구·플러그인 출시. 공식 출처와 교차 확인')
on conflict (source_id) do nothing;
