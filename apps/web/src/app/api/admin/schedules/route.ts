// API-14 GET /api/admin/schedules — 스케줄(실행 시간) 목록 조회.
// 관리자 인증 필수. 0005 마이그레이션의 list_cron_jobs()를 service_role로 호출한다.
// (0005가 아직 적용되지 않았으면 503 + migration_pending을 돌려준다.)
import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import {
  JOB_DEFAULT_SCHEDULES,
  JOB_LABELS,
  type CronJobRow,
  type ManagedJobName,
} from '@/lib/cron';

export async function GET() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const svc = createServiceClient();
  const { data: rows, error } = await svc.rpc('list_cron_jobs');
  if (error) {
    const message = error.message ?? '';
    const pending =
      message.includes('list_cron_jobs') || message.includes('does not exist');
    return NextResponse.json(
      {
        error: pending
          ? 'migration 0005_schedule_admin.sql has not been applied yet'
          : message,
        migration_pending: pending,
      },
      { status: pending ? 503 : 500 },
    );
  }

  const byName = new Map<string, CronJobRow>();
  for (const row of (rows ?? []) as CronJobRow[]) byName.set(row.jobname, row);

  // DB에 없는 잡(0004 미적용·삭제 등)도 목록에 보여주고, 기본 스케줄을 함께 준다.
  const jobs = (Object.keys(JOB_LABELS) as ManagedJobName[]).map((jobname) => {
    const row = byName.get(jobname);
    return {
      jobname,
      label: JOB_LABELS[jobname].name,
      description: JOB_LABELS[jobname].description,
      schedule: row?.schedule ?? JOB_DEFAULT_SCHEDULES[jobname],
      active: row?.active ?? false,
      exists: Boolean(row),
      last_run_at: row?.last_run_at ?? null,
      last_run_status: row?.last_run_status ?? null,
      last_run_duration_ms: row?.last_run_duration_ms ?? null,
    };
  });

  return NextResponse.json({ jobs });
}
