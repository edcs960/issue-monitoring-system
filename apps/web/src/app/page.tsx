// UI-01 실시간 순위 대시보드 (메인).
// 5개 카테고리 순위 열, 속보 배너, 4개 현황 카드, 자동 갱신(Realtime).
// 실데이터만 표시한다 — 비어 있으면 빈 상태로 보인다.
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { CATEGORIES } from '@/lib/categories';
import type { IssueCandidate } from '@/lib/types';
import CategoryColumn from '@/components/CategoryColumn';
import BreakingBanner from '@/components/BreakingBanner';
import RealtimeRefresh from '@/components/RealtimeRefresh';
import KillSwitch from '@/components/KillSwitch';
import MobileCategoryTabs from '@/components/MobileCategoryTabs';
import { classifySourceError } from '@/lib/sources';
import {
  currentHourStartIso,
  formatKstHHMM,
  nextScoreRankHHMM,
  nowKstHHMM,
  todayKst,
} from '@/lib/time';

export const dynamic = 'force-dynamic';

/** 소스 상태를 목업 기준 3가지로 나눈다 (실데이터 기준). */
function classifySources(
  sources: { name: string; last_error: string | null; enabled: boolean }[],
) {
  const healthy: string[] = [];
  const restricted: { name: string; code: string | null }[] = [];
  const keyMissing: string[] = [];
  for (const s of sources) {
    const { kind, code } = classifySourceError(s.last_error);
    if (kind === 'healthy') healthy.push(s.name);
    else if (kind === 'key-missing') keyMissing.push(s.name);
    else restricted.push({ name: s.name, code });
  }
  return { healthy, restricted, keyMissing };
}

export default async function DashboardPage() {
  const supabase = createClient();
  const hourStart = currentHourStartIso();

  const [{ data: candidates }, { data: configRows }, { data: postsThisHour }, { data: jobs }, { data: sources }] =
    await Promise.all([
      supabase
        .from('issue_candidate')
        .select('*')
        .in('status', ['NEW', 'RANKED', 'QUEUED'])
        .order('category', { ascending: true })
        .order('category_rank', { ascending: true, nullsFirst: false })
        .limit(50),
      supabase.from('config').select('config_key, config_value'),
      supabase
        .from('post')
        .select('post_id')
        .gte('published_at', hourStart),
      supabase
        .from('publish_job')
        .select('status, created_at')
        .gte('created_at', hourStart),
      supabase.from('source').select('name, last_error, enabled'),
    ]);

  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) config[row.config_key] = row.config_value;
  const minScore = typeof config.min_score === 'number' ? config.min_score : 60;
  const hourlyCap = typeof config.hourly_cap === 'number' ? config.hourly_cap : 5;
  const paused = config.publish_paused === true;

  const list = (candidates ?? []) as IssueCandidate[];
  const breaking = list.filter((c) => c.is_breaking && c.urgency === 'S');

  const publishedThisHour = (postsThisHour ?? []).length;
  const queuedCount = (jobs ?? []).filter((j) => j.status === 'QUEUED').length;
  const holdsThisHour = (jobs ?? []).filter((j) => j.status === 'HOLD').length;

  const { healthy, restricted, keyMissing } = classifySources(
    (sources ?? []) as { name: string; last_error: string | null; enabled: boolean }[],
  );
  const totalSources = (sources ?? []).length;

  // 마지막 속보 체크: breaking-check 잡의 최근 실행 (0005 적용 전이면 확인 불가).
  let lastCheckLabel: string | null = null;
  let nextCheckLabel: string | null = null;
  try {
    const svc = createServiceClient();
    const { data: rows } = await svc.rpc('list_cron_jobs');
    const breakingJob = (rows ?? []).find(
      (r: { jobname: string }) => r.jobname === 'breaking-check-10min',
    ) as { last_run_at: string | null } | undefined;
    lastCheckLabel = formatKstHHMM(breakingJob?.last_run_at ?? null);
    if (breakingJob?.last_run_at) {
      nextCheckLabel = formatKstHHMM(
        new Date(new Date(breakingJob.last_run_at).getTime() + 10 * 60 * 1000).toISOString(),
      );
    }
  } catch {
    lastCheckLabel = null;
  }

  const mobileCategories = CATEGORIES.map((cat) => ({
    id: cat.id,
    label: cat.label,
    code: cat.id,
    candidates: list
      .filter((c) => c.category === cat.id)
      .sort((a, b) => (a.category_rank ?? 99) - (b.category_rank ?? 99)),
  }));

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            UI-01 · {todayKst()} {nowKstHHMM()} KST
          </p>
          <h1>실시간 순위</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <RealtimeRefresh />
          <span className="inline-flex whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] font-bold text-ink-soft">
            다음 순위 산정 {nextScoreRankHHMM()}
          </span>
          <KillSwitch paused={paused} />
        </div>
      </div>

      <BreakingBanner
        items={breaking}
        lastCheckLabel={lastCheckLabel}
        nextCheckLabel={nextCheckLabel}
      />

      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
        <div className="bg-surface px-5 py-4">
          <div className="text-[12.5px] font-semibold text-muted">이번 시간 발행</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {publishedThisHour} <span className="text-muted">/ {hourlyCap}</span>
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">
            {holdsThisHour > 0 ? `보류 ${holdsThisHour}건` : '보류 없음'}
          </div>
        </div>
        <div className="hidden bg-surface px-5 py-4 md:block">
          <div className="text-[12.5px] font-semibold text-muted">발행 큐 대기</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {queuedCount}
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">어사이드 Routine 지터 5–15분</div>
        </div>
        <div className="hidden bg-surface px-5 py-4 md:block">
          <div className="text-[12.5px] font-semibold text-muted">마지막 속보 체크</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {lastCheckLabel ?? '—'}
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">
            {nextCheckLabel ? `다음 체크 ${nextCheckLabel}` : '확인 필요'}
          </div>
        </div>
        <div className="bg-surface px-5 py-4">
          <div className="text-[12.5px] font-semibold text-muted">소스 정상</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {healthy.length} <span className="text-muted">/ {totalSources}</span>
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">
            제한 {restricted.length} · 키 미설정 {keyMissing.length}
          </div>
        </div>
      </div>

      {/* 모바일: 카테고리 알약 탭 + 한 열씩 */}
      <div className="md:hidden">
        <MobileCategoryTabs categories={mobileCategories} minScore={minScore} />
      </div>

      {/* 데스크톱: 5열 그리드 */}
      <div className="hidden gap-4 md:grid md:grid-cols-3 xl:grid-cols-5">
        {CATEGORIES.map((cat) => (
          <CategoryColumn
            key={cat.id}
            category={cat.id}
            label={cat.label}
            code={cat.id}
            candidates={list
              .filter((c) => c.category === cat.id)
              .sort((a, b) => (a.category_rank ?? 99) - (b.category_rank ?? 99))}
            minScore={minScore}
          />
        ))}
      </div>

      <p className="mt-6 text-[13.5px] leading-relaxed text-ink-soft">
        점수는 카테고리 안에서만 비교합니다. 일반 발행은 각 카테고리 1위이면서{' '}
        {minScore}점 이상일 때만 하며, {minScore}점 미만이면 2위를 올리지 않고 빈
        슬롯으로 둡니다.
      </p>
    </>
  );
}
