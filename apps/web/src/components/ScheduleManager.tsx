// UI-06 스케줄 관리 — 7개 pg_cron 잡의 실행 시간(UTC cron)과 활성 여부를 바꾼다.
// 위쪽 "발행 설정" 카드의 config 값(주기·횟수·점수 등)과는 별개다:
// 여기는 배치 "실행 시각"만 다룬다. 적용 전 확인을 거치고,
// 변경은 다음 실행부터 적용되며 config_history에 기록된다.
// Edge Functions가 아직 배포되지 않아 예약 실행이 실패할 수 있다는 안내만
// 작은 참고 문구로 둔다 (스케줄 기능 자체는 배포 여부와 무관하게 동작한다).
'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  cronToKstLabel,
  describeCron,
  isValidCronExpression,
  type CronJobRow,
} from '@/lib/cron';

type JobView = CronJobRow & {
  label: string;
  description: string;
  exists: boolean;
};

function lastRunLabel(job: JobView): string {
  if (!job.exists) return '잡 없음 (0004 미적용)';
  if (!job.last_run_at) return '아직 실행 기록 없음';
  const status =
    job.last_run_status === 'succeeded'
      ? '성공'
      : job.last_run_status === 'failed'
        ? '실패'
        : (job.last_run_status ?? '');
  const duration =
    job.last_run_duration_ms !== null ? ` · ${job.last_run_duration_ms}ms` : '';
  return `${new Date(job.last_run_at).toLocaleString('ko-KR')} (${status}${duration})`;
}

export default function ScheduleManager() {
  const [jobs, setJobs] = useState<JobView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setMigrationPending(false);
    const res = await fetch('/api/admin/schedules');
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setMigrationPending(Boolean(body?.migration_pending));
      setError(body?.error ?? `조회 실패 (${res.status})`);
      setJobs(null);
      return;
    }
    setJobs(body.jobs as JobView[]);
    setDrafts({});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function apply(job: JobView, patch: { schedule?: string; active?: boolean }) {
    const what =
      patch.schedule !== undefined
        ? `스케줄을 "${patch.schedule}" (${describeCron(patch.schedule)}) 로`
        : patch.active
          ? '잡을 다시 활성화하도록'
          : '잡을 비활성화하도록';
    if (
      !window.confirm(
        `[${job.label}] ${what} 변경할까요?\n변경은 다음 실행부터 적용됩니다.`,
      )
    ) {
      return;
    }
    setBusy(job.jobname);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/schedules/${encodeURIComponent(job.jobname)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `변경 실패 (${res.status})`);
        return;
      }
      setNotice(`[${job.label}] 변경이 적용되었습니다. 다음 실행부터 적용됩니다.`);
      await load();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card">
      <h2>스케줄 실행 시간 관리</h2>
      <p className="text-sm text-muted">
        배치 잡이 실제로 몇 시에 도는지(UTC 기준 cron)를 정합니다. 위쪽
        &lsquo;발행 설정&rsquo;의 주기·횟수·점수 값과는 별개입니다.
      </p>
      <p className="text-sm text-muted">
        참고: Edge Functions가 아직 배포되지 않아 예약 실행이 실패할 수 있습니다.
        스케줄 변경 자체는 배포 여부와 무관하게 저장·적용됩니다.
      </p>

      {error && (
        <p className="mt-3 rounded-md border border-[#f3c6c0] bg-danger-bg px-3 py-2.5 text-[13.5px] text-danger [overflow-wrap:anywhere]">
          {migrationPending
            ? '스케줄 관리용 마이그레이션(0005)이 아직 DB에 적용되지 않았습니다. Kim이 Supabase SQL Editor에서 0005_schedule_admin.sql을 실행한 뒤 다시 열어주세요.'
            : `불러오기 실패: ${error}`}
        </p>
      )}
      {notice && <p>{notice}</p>}

      {jobs === null && !error ? (
        <p className="text-sm text-muted">스케줄을 불러오는 중입니다…</p>
      ) : jobs ? (
        <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>작업</th>
              <th>현재 스케줄 (UTC)</th>
              <th>상태</th>
              <th>마지막 실행</th>
              <th>변경</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => {
              const draft = drafts[job.jobname] ?? job.schedule;
              const valid = isValidCronExpression(draft);
              const changed = draft.trim() !== job.schedule;
              const kst = cronToKstLabel(job.schedule);
              return (
                <tr key={job.jobname}>
                  <td>
                    <span className="font-[650]">{job.label}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {job.jobname}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {job.description}
                    </span>
                  </td>
                  <td>
                    <code>{job.schedule}</code>
                    <span className="mt-0.5 block text-xs text-muted">
                      {describeCron(job.schedule)}
                    </span>
                    {kst && (
                      <span className="mt-0.5 block text-xs text-muted">
                        {kst}
                      </span>
                    )}
                  </td>
                  <td>
                    {job.active ? (
                      <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-success">
                        활성
                      </span>
                    ) : (
                      <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-muted">
                        중지됨
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="mt-0.5 block text-xs text-muted">
                      {lastRunLabel(job)}
                    </span>
                  </td>
                  <td>
                    <input
                      value={draft}
                      disabled={!job.exists || busy !== null}
                      onChange={(e) =>
                        setDrafts((d) => ({ ...d, [job.jobname]: e.target.value }))
                      }
                      placeholder="예: */10 * * * *"
                      aria-label={`${job.label} 스케줄`}
                    />
                    {draft.trim() !== '' && (
                      <span className="mt-0.5 block text-xs text-muted">
                        {valid ? describeCron(draft) : '형식이 잘못되었습니다 (5필드 cron)'}
                      </span>
                    )}
                    <div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={
                          !job.exists || !valid || !changed || busy !== null
                        }
                        onClick={() => apply(job, { schedule: draft.trim() })}
                      >
                        {busy === job.jobname ? '적용 중…' : '스케줄 적용'}
                      </button>{' '}
                      <button
                        type="button"
                        className="btn"
                        disabled={!job.exists || busy !== null}
                        onClick={() => apply(job, { active: !job.active })}
                      >
                        {job.active ? '비활성화' : '활성화'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      ) : null}
    </div>
  );
}
