// API-15 PATCH /api/admin/schedules/[jobname] — 스케줄 변경·활성/비활성 전환.
// 관리자 인증 필수. cron 표현식은 서버에서 검증하고(5필드), 잘못된 값은 400으로 거부한다.
// 변경은 config_history에 config_key `schedule:<jobname>`으로 기록한다
// (UI-06 기존 설정 변경 이력과 같은 방식). 다음 실행부터 적용된다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { isManagedJob, isValidCronExpression, type CronJobRow } from '@/lib/cron';

function isDbValidationError(message: string): boolean {
  return (
    message.includes('invalid cron expression') ||
    message.includes('unknown cron job') ||
    message.includes('cron job not found')
  );
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { jobname: string } },
) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const jobname = params.jobname;
  if (!isManagedJob(jobname)) {
    return NextResponse.json({ error: 'unknown job' }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid body' }, { status: 400 });
  }
  const { schedule, active } = body as { schedule?: unknown; active?: unknown };

  if (schedule === undefined && active === undefined) {
    return NextResponse.json({ error: 'nothing to change' }, { status: 400 });
  }
  if (schedule !== undefined) {
    if (typeof schedule !== 'string' || !isValidCronExpression(schedule)) {
      return NextResponse.json(
        { error: 'invalid cron expression (expected 5 fields, e.g. */10 * * * *)' },
        { status: 400 },
      );
    }
  }
  if (active !== undefined && typeof active !== 'boolean') {
    return NextResponse.json({ error: 'active must be a boolean' }, { status: 400 });
  }

  const svc = createServiceClient();
  const { data: rows, error: listError } = await svc.rpc('list_cron_jobs');
  if (listError) {
    return NextResponse.json({ error: listError.message }, { status: 500 });
  }
  const before = ((rows ?? []) as CronJobRow[]).find((r) => r.jobname === jobname);
  if (!before) {
    return NextResponse.json(
      { error: 'job not found — run migration 0004 first' },
      { status: 404 },
    );
  }

  const newSchedule = typeof schedule === 'string' ? schedule.trim() : before.schedule;
  const newActive = typeof active === 'boolean' ? active : before.active;

  if (schedule !== undefined) {
    const { error } = await svc.rpc('set_cron_job_schedule', {
      p_jobname: jobname,
      p_schedule: newSchedule,
    });
    if (error) {
      const message = error.message ?? '';
      return NextResponse.json(
        { error: message },
        { status: isDbValidationError(message) ? 400 : 500 },
      );
    }
  }

  if (active !== undefined) {
    const { error } = await svc.rpc('set_cron_job_active', {
      p_jobname: jobname,
      p_active: newActive,
    });
    if (error) {
      const message = error.message ?? '';
      return NextResponse.json(
        { error: message },
        { status: isDbValidationError(message) ? 400 : 500 },
      );
    }
  }

  // 변경 이력 기록 (UI-06 기존 설정과 같은 config_history 사용).
  await svc.from('config_history').insert({
    config_key: `schedule:${jobname}`,
    old_value: { schedule: before.schedule, active: before.active },
    new_value: { schedule: newSchedule, active: newActive },
    changed_by: data.user.email ?? 'admin',
  });

  return NextResponse.json({
    ok: true,
    job: { jobname, schedule: newSchedule, active: newActive },
  });
}
