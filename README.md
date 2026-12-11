# 실시간 이슈 모니터링 시스템 (issue-monitoring-system)

스포츠 · 연예 · 사회 · 생활 · **AI·기술**별 실시간 순위를 산정하고, 웹앱 대시보드에서 트렌드를
추적하는 시스템. 순위를 근거로 네이버 블로그 글을 작성·발행하고, 매주 방문자·애드포스트 현황을
분석·이력화한다. 설계 기준은 SI 설계문서 v1.7(IMS-SI-DESIGN-001)이며,
발행 방식은 v1.7 기준인 **어사이드(Aside) Routine 발행**을 따른다.

## 아키텍처

```
외부 소스 ──▶ 수집(Edge Functions) ──▶ 정규화 · 중복 제거 · 분류 · 스코어링
   │                                                        │
   │                                              Supabase Postgres
   │                                              (11개 테이블, ch.6)
   ▼                                                        ▼
Next.js 대시보드 (Vercel) ◀── Supabase Realtime ── 순위 · 발행 큐 · 초안
   │
   │  발행 큐 API (GET /api/publish-jobs?status=QUEUED)
   ▼
어사이드 Routine (Kim 컴퓨터에서 동작하는 AI 브라우저)
   │  큐를 읽어 네이버 블로그에 발행
   │  결과를 되돌려줌 (POST /api/publish-jobs/{id}/complete)
   ▼
post / publish_job 이력 기록 ──▶ 주간 분석
```

### 발행 흐름 (어사이드 Routine 방식)

1. 시스템이 카테고리별 1위(60점 이상)를 골라 `publish_job`을 만들고 초안(제목·팩트 개요·출처)을 준비한다.
2. **어사이드 Routine**이 발행 큐 API를 읽어 대기 중인 작업을 가져간다
   (`POST /api/publish-jobs/{id}/claim` → 상태 `PUBLISHING`).
   어사이드는 운영 시간(07:00~23:00)에만 발행하고, 글 사이에 5~15분 간격을 둔다.
3. 어사이드가 네이버 블로그에 글을 발행한다. (Muse가 브라우저를 직접 조종하지 않으며,
   시스템 안에 브라우저 자동화 코드도 없다. 클라우드 브라우저 자동화는 봇 탐지·계정
   정지 위험이 있어 어사이드를 기본 발행 수단으로 쓴다. 예외적으로 어사이드가 동작하지
   않을 때만 Muse 브라우저 발행을 최후 수단으로 쓴다.)
4. 어사이드가 결과를 되돌려준다
   (`POST /api/publish-jobs/{id}/complete`, API-13 — 발행 URL, 상태, 실패 사유).
   로그인·2단계 인증은 Kim이 어사이드 안에서 직접 하고, 재시도는 어사이드가 최대 3회까지 한다.
   롤백(잘못 발행한 글 비공개/삭제)도 Kim 또는 어사이드가 수행한다.
5. 시스템이 `publish_job`/`post`에 결과를 기록하고, 실패 시 최대 3회 재시도(1분 → 3분 → 9분)
   후 `FAILED`·보류 처리한다. 잘못 발행된 글은 9.5 롤백 절차(킬 스위치 → 30분 이내 비공개/삭제)를 따른다.

## 기술 스택

| 영역 | 기술 |
|---|---|
| 프론트엔드·호스팅 | Next.js (App Router, TypeScript) on Vercel |
| DB·인증·백엔드 | Supabase Postgres, Supabase Auth, Edge Functions, Realtime |
| 스케줄링 | Supabase `pg_cron` + `pg_net` (Vercel 무료 크론은 하루 1회라 사용 안 함) |
| 발행 | 어사이드 Routine (별도, Kim 컴퓨터) — 큐 API + 결과 콜백으로 연동 |

## 레포 구조

```
apps/web/                  Next.js 대시보드·관리자 메뉴
  src/app/                 UI-01 대시보드, UI-02 후보 상세, UI-03 발행 큐·이력,
                           UI-04 주간 분석, UI-05 소스 상태, UI-06 관리자 메뉴, 로그인
  src/app/api/             API-01~API-12 + API-13(발행 콜백) + API-14/15(스케줄 관리) + API-16(설정 복원) + API-17(주간 분석 실행) + 소스 on/off·발행 재시도·큐 비우기·지금 수집 실행 (관리자 인증 필수)
  src/lib/                 Supabase 클라이언트, 타입, 카테고리, 스코어링(v1.6 5.2절)·점수 가중치·시간(KST)·소스 상태 분류
  src/components/          AppShell(사이드바·모바일 탭바), 카테고리 열, 속보 배너, 킬 스위치, 스케줄 관리, 점수 가중치 편집기, 소스 토글
supabase/
  migrations/              0001 스키마(11개 테이블) · 0002 소스 시드 · 0003 설정 기본값 · 0004 pg_cron · 0005 스케줄 관리 함수
  functions/               Edge Functions: collect, score-rank, breaking-check,
                           publish-decide, weekly-analyze (+ _shared 헬퍼)
```

## 수집 소스 (SI 4장)

| 소스 | 방식 | 주기 | 비고 |
|---|---|---|---|
| 구글 트렌드 | 비공식 dailytrends API | 10분/1시간 | 공식 API 없음. 비공식 엔드포인트가 현재 404라 수집이 실패로 기록된다. 속보 기준 (2)는 당분간 네이버 속보·다중 소스 판정에 의존한다. 우회 수집 금지 |
| 네이버 숏텐츠 | 모바일 메인 숏츠 영역 파싱 | 1시간 | 공개 문서화된 엔드포인트 없음. 베스트 에포트, 단독 근거 금지·교차 확인용 |
| 네이버 뉴스 많이 본 뉴스 | 랭킹 페이지 + 뉴스 홈 속보 플래시 파싱 | 10분/1시간 | 제목·링크만 수집. 속보 플래시는 breaking 플래그로 속보 기준 (1) 판정 |
| 네이버 데이터랩 | 공식 Open API | 1일 | `NAVER_CLIENT_ID`·`NAVER_CLIENT_SECRET` 필요. 현재 상위 후보 키워드 추이 검증용 |
| 유튜브 인기 급상승 | 공식 Data API v3 | 3시간 | `YOUTUBE_API_KEY` 필요. 쿼터 관리 |
| 디마툴즈·트렌드위젯 | 페이지 파싱 | 1시간 | 서버 측 요청이 Cloudflare 403/무응답으로 막혀 현재 수집 불가. 교차 확인용 |
| GitHub Trending | Trending 페이지 파싱 | 1시간 | 저장소·설명·오늘 스타 수. 스타 수만으로 판단 금지 |
| MCP 서버 디렉터리 | 공식 MCP Registry API | 1시간 | active 상태만, 최신 변경 순 |
| 모델·API 릴리스 노트 | 공식 RSS (OpenAI·Anthropic·DeepMind·Google AI) | 1시간 | 최근 72시간만. 보안 경고는 사실 확인 전 발행 보류 |
| 기술 블로그·커뮤니티 | RSS (Hacker News·Naver D2·InfoQ) | 1시간 | 최근 72시간만. 피드 하나가 죽어도 나머지는 계속 수집 |
| Product Hunt | 공식 GraphQL API | 1시간 | `PRODUCT_HUNT_TOKEN` 필요 |

공통: 제목·링크·순위만 수집하고 본문은 복제하지 않는다. 일시 오류는 지수 백오프
최대 3회 재시도하고, 실패는 `collect_log`에 기록해 대시보드 소스 상태(UI-05)에
표시한다. 소스 하나가 죽어도 나머지는 계속 돈다 (TC-01).

### Edge Function 시크릿

```bash
supabase secrets set YOUTUBE_API_KEY=... NAVER_CLIENT_ID=... NAVER_CLIENT_SECRET=... PRODUCT_HUNT_TOKEN=...
```

키가 없는 소스는 수집하지 않고 이유를 로그에 남긴다. 키는 절대 레포에 커밋하지 않는다.

## 시작하기

### 1. Supabase

- 프로젝트: https://supabase.com/dashboard/project/beobyucsielnroupjodx
- SQL Editor에서 마이그레이션을 순서대로 실행한다:
  `supabase/migrations/0001_init.sql` → `0002_seed_sources.sql` →
  `0003_seed_config.sql` → `0004_cron_jobs.sql` → `0005_schedule_admin.sql`
  (0005는 관리자 메뉴의 스케줄 실행 시간 관리용 함수다. 0004 이후에 실행한다.)
- `0004_cron_jobs.sql` 안의 Vault 시크릿(`service_role_key`) 자리에는 실제
  서비스 롤 키를 넣어야 한다. 키는 절대 레포에 커밋하지 않는다.
- Edge Functions 배포: `supabase functions deploy collect score-rank breaking-check publish-decide weekly-analyze`
  (Supabase CLI 필요, 배포 시 시크릿은 `supabase secrets set`으로 주입)

### 2. Vercel (대시보드)

- Vercel 프로젝트는 이미 생성되어 있다: https://vercel.com/edcs961/issue-monitoring-system
  (배포가 Ready 상태인지, 라이브 도메인이 무엇인지 확인이 필요하다.)
- Vercel에서 이 레포를 Import하고 **Root Directory를 `apps/web`**으로 지정한다.
- 환경변수:
  - `NEXT_PUBLIC_SUPABASE_URL` — `https://beobyucsielnroupjodx.supabase.co`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase anon key (공개 키, 시크릿 아님)
  - `SUPABASE_SERVICE_ROLE_KEY` — 서버 전용. 프론트 번들에 노출 금지.
  - `PUBLISH_CALLBACK_TOKEN` — 어사이드 Routine 결과 콜백 인증용 토큰.
    Vercel 환경변수와 어사이드 Routine 설정에 같은 값을 넣는다.
- 로컬 실행: `apps/web/.env.local`에 위 값을 넣고 `npm install && npm run dev`

### 3. 어사이드 Routine (별도)

- 어사이드 Routine은 이 레포에 포함되지 않는다. Kim 컴퓨터에서 동작하며,
  아래 API로 시스템과 연동한다.
  - 큐 조회: `GET /api/publish-jobs?status=QUEUED` (관리자 인증 또는 콜백 토큰)
  - 작업 선점: `POST /api/publish-jobs/{id}/claim`
  - 결과 보고: `POST /api/publish-jobs/{id}/complete` (API-13)
    `{ "status": "PUBLISHED" | "FAILED", "url": "https://blog.naver.com/...", "error": "..." }`

## 의도적으로 아직 만들지 않은 것

- **인시스템 자동 발행 코드**: 없다. 발행은 어사이드 Routine이 담당한다.
- **실데이터**: 샘플·가짜 데이터를 넣지 않았다. 테이블이 비어 있으면
  대시보드는 빈 상태로 보인다.

## 알려진 제한 (2026-12-11 확인)

- **Google Trends**: 비공식 API 엔드포인트(dailytrends/realtimetrends)가 404를
  반환하고 explore 페이지도 429로 막힌다. 공식 API가 없고 우회 수집은
  제외한다. 소스는 비활성화했고(0006) 수집기 코드만 유지한다. 키워드
  트렌드는 네이트 실시간 검색어 → 네이버 데이터랩 → 네이버 뉴스 검색·다음
  검색 순서로 만든다 (SI v1.9 4장). 속보 기준 (2)는 네이트 급상승·데이터랩
  급등으로 재정의했다 (SI v1.9 5.3). 유료 Trends API 도입은 비용·약관 검토
  후 Kim 승인 필요.
- **Dima.tools**: 서버 측 요청이 Cloudflare에 막힌다. 대체 소스 검토 대상이다.
- **네이버 숏텐츠**: 주제 목록의 공개 엔드포인트가 없어 모바일 메인 파싱으로
  베스트 에포트 수집한다. 구조가 바뀌면 해당 커넥터만 중단된다.
- **초안 품질**: 초안은 확인된 팩트(출처 제목·링크)만으로 9.3 규칙에 맞게
  생성한다. 숫자를 지어내지 않으며, 출처가 부족하면 그 사실을 명시한다.
  본격 운영 전에는 시범 운영으로 초안 표본을 점검하는 것이 좋다.

## 규칙 요약 (v1.7)

- 일반 발행: 기본 1시간마다 카테고리별 1위, 60점 이상만. 시간당 최대 5개.
  60점 미만이면 보류하고 빈 슬롯으로 둔다.
- 속보: 기본 10분마다 체크, 3개 기준 중 하나 충족 + 사실 확인 시 즉시 발행 큐 등록.
- 중복 제외: 기본 최근 6시간 내 동일 내용(토큰 자카드 유사도 0.7 이상) 재발행 금지.
- 운영 시간: 기본 07:00~23:00. 관리자 메뉴(UI-06)에서 주기·횟수·점수·시간 조절 가능.
- 스케줄 실행 시간: 배치 잡 7개의 실제 실행 시각은 관리자 메뉴의
  &lsquo;스케줄 실행 시간 관리&rsquo;에서 바꾼다 (API-14 조회·API-15 변경, 0005 마이그레이션).
  cron 표현식은 서버에서 검증하고 변경은 이력에 기록되며 다음 실행부터 적용된다.
  발행 설정(config 값)과는 별개다.
- 점수: 100점 만점 = 신선도 30 + 상승세 30 + 카테고리 적합도 20 + 포화도 역점수 20.
  계산식은 `apps/web/src/lib/scoring.ts`와 `supabase/functions/_shared/scoring.ts` 참조.
  가중치는 config의 `score_weights`(기본)·`category_score_weights`(카테고리별)로
  바꾸며, 관리자 메뉴(UI-06) 슬라이더·표에서 조절한다. 합계 100%여야 저장되고,
  카테고리별 가중치가 기본 가중치보다 우선한다. score-rank는 적용한 가중치를
  `score_detail.inputs`에 기록한다. 기존 `category_weights`(0–3배 배율)는 다른
  개념이라 건드리지 않았다.

## 대시보드 디자인 (2026-12-11, v3 목업 적용)

- 디자인 목업 v3(화면 디자인 v1.8) 기준으로 앱 셸·UI-01~06·로그인·빈 상태·
  모바일을 다시 만들었다. 목업은 참고용이라, 목업과 실제 시스템이 사실(스케줄·
  개수·상태)에서 다르면 실제 시스템이 이긴다. 샘플 제목·점수·수치는 넣지 않았다.
- 고정 왼쪽 사이드바(01 실시간 순위, 02 후보 상세, 03 발행 큐·이력, 04 주간 분석,
  05 소스 상태, 06 관리자 메뉴)와 하단 자동 발행 상태 카드, 모바일 하단 탭바
  (순위 / 발행 큐 / 분석 / 설정), 모바일 UI-01 카테고리 탭. 따뜻한 종이 배경,
  흰 카드, 얇은 경계선, 검정에 가까운 텍스트·버튼, 딥 틸 강조색만 사용한다.
  그라데이션·무지개 카테고리 색·필 배지 남발은 쓰지 않는다.
- UI-01은 실제 통계(이번 시간 발행, 발행 큐 대기, 마지막 속보 체크, 소스 정상 수)와
  5개 카테고리 순위를 보여주고, 속보 배너는 속보가 있을 때만 뜬다. UI-04 주간 분석은
  실제 weekly_analysis·post 데이터만 보여주고, 미집계는 &lsquo;미집계&rsquo;·&lsquo;확인 필요&rsquo;로
  표시한다. UI-05 소스 상태는 collect_log·source.last_error 기준으로 정상·제한·
  키 미설정을 나눈다.

## 운영자 기능 (목업 UI-01~06 반영)

- **점수 가중치 (UI-06)**: 기본 가중치 슬라이더와 카테고리별 가중치 표.
  `PUT /api/admin/config` (API-11)가 `score_weights`·`category_score_weights`를
  저장한다. 합계 100%가 아니면 저장되지 않고, 변경은 config_history에 기록된다.
- **소스 on/off (UI-05)**: 소스별 토글. `PATCH /api/sources/[id]`가 `source.enabled`를
  바꾼다. 수집은 `source.enabled`와 `config.source_enabled` 둘 다 켜져 있을 때만 돈다.
- **주간 분석 실행 (UI-04)**: &lsquo;주간 분석 실행&rsquo; 버튼. `POST /api/admin/weekly-analyze`
  (API-17)가 pg_net으로 weekly-analyze Edge Function 호출을 요청한다. 비동기라
  성공 응답은 &lsquo;요청 접수&rsquo;이며 실제 결과는 weekly_analysis에서 확인한다.

- **설정 복원 (UI-06 변경 이력)**: 이력 행마다 &lsquo;이 값으로 복원&rsquo; 링크.
  `POST /api/admin/config/restore` (API-16, 관리자 인증 필수)가 이전값을
  저장 경로와 같은 검증으로 검사해 적용하고, 복원 자체를 새 이력 행으로
  기록한다(changed_by에 &lsquo;· 복원&rsquo; 표시). 스케줄 이력(`schedule:<jobname>`)은
  기존 set_cron_job_schedule/active 함수로 되돌린다. 이전값이 없는 행은 복원 불가.
- **FAILED 수동 재시도 (UI-03)**: FAILED 행의 &lsquo;재시도&rsquo; 버튼.
  `POST /api/publish-jobs/{id}/retry`가 작업을 QUEUED로 되돌리고 시도 횟수를
  0으로 초기화해 어사이드가 처음부터 다시 가져가게 한다. FAILED가 아니면 400.
  재시도 사실은 config_history에 `publish_job:<id>:retry`로 기록한다.
  자동 재시도(어사이드, 최대 3회·1→3→9분)와는 별개다.
- **지금 수집 실행 (UI-05)**: `POST /api/admin/collect`가 0004의
  `invoke_edge_function('collect')`을 호출한다. pg_net 호출은 비동기라 성공
  응답은 &lsquo;요청 접수&rsquo;(요청 ID 포함)이며 실제 결과는 collect_log·소스
  상태에서 확인한다. Edge Functions 미배포·시크릿 미설정 등 동기 실패는
  그대로 에러로 보여준다.
- **큐 비우기 (UI-03)**: `POST /api/publish-jobs/clear-queue`가 QUEUED 작업만
  보류(HOLD)로 바꾼다. 진행 중·발행 완료 작업은 건드리지 않는다.
  publish_job에는 CANCELLED 상태가 없어 운영자 보류 HOLD를 쓴다. 후보 상태도
  QUEUED인 경우에만 함께 HOLD로 바꿔, 취소된 후보가 조용히 다시 큐에 들어가지
  않게 한다. 취소 내역은 config_history에 `publish_queue:clear`로 기록한다.
- **초안 표시 (UI-02)**: 후보 상세에 &lsquo;발행 초안&rsquo; 카드가 있다. 해당 후보의
  가장 최근 초안 작업에서 draft_title과 draft_body 미리보기를 보여준다.
  초안이 없으면 &lsquo;아직 준비된 초안이 없습니다.&rsquo;로 표시한다.
