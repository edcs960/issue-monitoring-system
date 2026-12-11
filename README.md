# 실시간 이슈 모니터링 시스템 (issue-monitoring-system)

스포츠 · 연예 · 사회 · 생활 · **AI·기술**별 실시간 순위를 산정하고, 웹앱 대시보드에서 트렌드를
추적하는 시스템. 순위를 근거로 네이버 블로그 글을 작성·발행하고, 매주 방문자·애드포스트 현황을
분석·이력화한다. 설계 기준은 SI 설계문서 v1.6(IMS-SI-DESIGN-001)이며,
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
  src/app/api/             API-01~API-12 (REST, 관리자 인증 필수)
  src/lib/                 Supabase 클라이언트, 타입, 카테고리, 스코어링(v1.6 5.2절)
  src/components/          카테고리 열, 속보 배너, 킬 스위치
supabase/
  migrations/              0001 스키마(11개 테이블) · 0002 소스 시드 · 0003 설정 기본값 · 0004 pg_cron
  functions/               Edge Functions: collect, score-rank, breaking-check,
                           publish-decide, weekly-analyze (+ _shared 헬퍼)
```

## 시작하기

### 1. Supabase

- 프로젝트: https://supabase.com/dashboard/project/beobyucsielnroupjodx
- SQL Editor에서 마이그레이션을 순서대로 실행한다:
  `supabase/migrations/0001_init.sql` → `0002_seed_sources.sql` →
  `0003_seed_config.sql` → `0004_cron_jobs.sql`
- `0004_cron_jobs.sql` 안의 Vault 시크릿(`service_role_key`) 자리에는 실제
  서비스 롤 키를 넣어야 한다. 키는 절대 레포에 커밋하지 않는다.
- Edge Functions 배포: `supabase functions deploy collect score-rank breaking-check publish-decide weekly-analyze`
  (Supabase CLI 필요, 배포 시 시크릿은 `supabase secrets set`으로 주입)

### 2. Vercel (대시보드)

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

- **소스별 실제 수집 파서**: `supabase/functions/collect`는 소스별 호출 뼈대와
  공통 헬퍼만 있다. 각 소스의 파싱은 SI 4장(약관·robots 준수, 원문 복제 금지)을
  지키며 소스별로 구현한다.
- **자연어 초안 생성**: `publish-decide`가 만드는 초안은 제목 제안 + 핵심 팩트 +
  출처 링크 수준의 뼈대다. AI티 나지 않는 자연스러운 본문 작성(9.3)은 Muse가
  큐를 보고 다듬는 단계로, 별도 작업이다.
- **인시스템 자동 발행 코드**: 없다. 발행은 어사이드 Routine이 담당한다.
- **실데이터**: 샘플·가짜 데이터를 넣지 않았다. 테이블이 비어 있으면
  대시보드는 빈 상태로 보인다.

## 규칙 요약 (v1.6)

- 일반 발행: 기본 1시간마다 카테고리별 1위, 60점 이상만. 시간당 최대 5개.
  60점 미만이면 보류하고 빈 슬롯으로 둔다.
- 속보: 기본 10분마다 체크, 3개 기준 중 하나 충족 + 사실 확인 시 즉시 발행 큐 등록.
- 중복 제외: 기본 최근 6시간 내 동일 내용(토큰 자카드 유사도 0.7 이상) 재발행 금지.
- 운영 시간: 기본 07:00~23:00. 관리자 메뉴(UI-06)에서 주기·횟수·점수·시간 조절 가능.
- 점수: 100점 만점 = 신선도 30 + 상승세 30 + 카테고리 적합도 20 + 포화도 역점수 20.
  계산식은 `apps/web/src/lib/scoring.ts`와 `supabase/functions/_shared/scoring.ts` 참조.
