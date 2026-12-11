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
  cronToShortKstLabel,
  describeCron,
  isValidCronExpression,
  type CronJobRow,
} from '@/lib/cron';
import ToggleSwitch from '@/components/ToggleSwitch';

type JobView = CronJobRow & {
  label: string;
  description: string;
  exists: boolean;
};

function lastRunLabel(job: JobView): string {
  if (!job.exists) return '잡 없음 (0004 미적용)';
  if (!job.last_run_at) return '아직 실행 기록 없음';
  const time = new Date(job.last_run_at).toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Seoul',
  });
  const status =
    job.last_run_status === 'succeeded'
      ? '성공'
      : job.last_run_status === 'failed'
        ? '실패'
        : (job.last_run_status ?? '');
  return `${time} ${status}`.trim();
}

export default function ScheduleManager() {
  const [jobs, setJobs] = useState<JobView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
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
    setEditing(null);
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
      <h2>DB 스케줄 실행 시간</h2>
      <p className="mb-1 text-right text-xs text-muted">API-14/15 · 마이그레이션 0005 적용됨</p>
      <p className="text-sm text-muted">
        실행 시점만 바꾸며 위 설정값과는 별개입니다. 수정 시 평문 미리보기와
        확인 다이얼로그를 거칩니다.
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
      {notice && <p className="mt-2 text-sm text-accent-ink">{notice}</p>}

      {jobs === null && !error ? (
        <p className="mt-3 text-sm text-muted">스케줄을 불러오는 중입니다…</p>
      ) : jobs ? (
        <div className="table-scroll mt-3">
          <table>
            <thead>
              <tr>
                <th>잡</th>
                <th>UTC cron</th>
                <th>KST</th>
                <th>최근 실행</th>
                <th>수정 · 활성화</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const draft = drafts[job.jobname] ?? job.schedule;
                const valid = isValidCronExpression(draft);
                const changed = draft.trim() !== job.schedule;
                const isEditing = editing === job.jobname;
                return (
                  <tr key={job.jobname}>
                    <td>
                      <span className="font-[650]">{job.label}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {job.description}
                      </span>
                    </td>
                    <td>
                      <code>{job.schedule}</code>
                      {isEditing && (
                        <span className="mt-1.5 block">
                          <input
                            value={draft}
                            disabled={!job.exists || busy !== null}
                            onChange={(e) =>
                              setDrafts((d) => ({ ...d, [job.jobname]: e.target.value }))
                            }
                            placeholder="예: */10 * * * *"
                            aria-label={`${job.label} 스케줄`}
                            className="m-0 w-[180px] px-2.5 py-1.5 font-mono text-[13px]"
                          />
                          <span className="mt-0.5 block text-xs text-muted">
                            {draft.trim() !== ''
                              ? valid
                                ? describeCron(draft)
                                : '형식이 잘못되었습니다 (5필드 cron)'
                              : ''}
                          </span>
                          <span className="mt-1.5 flex gap-2">
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={
                                !job.exists || !valid || !changed || busy !== null
                              }
                              onClick={() => apply(job, { schedule: draft.trim() })}
                            >
                              {busy === job.jobname ? '적용 중…' : '적용'}
                            </button>
                            <button
                              type="button"
                              className="btn"
                              disabled={busy !== null}
                              onClick={() => {
                                setEditing(null);
                                setDrafts((d) => ({ ...d, [job.jobname]: job.schedule }));
                              }}
                            >
                              취소
                            </button>
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      {cronToShortKstLabel(job.schedule) ??
                        cronToKstLabel(job.schedule) ??
                        '—'}
                    </td>
                    <td className="whitespace-nowrap">{lastRunLabel(job)}</td>
                    <td>
                      <span className="flex items-center gap-3">
                        {!isEditing && (
                          <button
                            type="button"
                            className="font-semibold text-accent-ink underline underline-offset-2"
                            disabled={!job.exists || busy !== null}
                            onClick={() => {
                              setEditing(job.jobname);
                              setDrafts((d) => ({ ...d, [job.jobname]: job.schedule }));
                            }}
                          >
                            수정
                          </button>
                        )}
                        <ToggleSwitch
                          on={job.active}
                          disabled={!job.exists || busy !== null}
                          onToggle={() => apply(job, { active: !job.active })}
                          label={`${job.label} ${job.active ? '비활성화' : '활성화'}`}
                        />
                      </span>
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
