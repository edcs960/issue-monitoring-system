// API-16 POST /api/admin/config/restore — 변경 이력의 한 항목을 이전값으로 되돌린다.
// "이 값으로 복원" (목업 UI-06). 관리자 인증 필수.
// - 일반 설정 키: old_value를 API-11과 동일한 검증(validateConfigValue)으로
//   검사한 뒤 적용하고, 복원 자체를 새 이력 행으로 기록한다
//   (changed_by에 "· 복원"을 붙여 복원 이력임을 표시한다).
//   old_value가 null이면 되돌릴 값이 없어 400으로 거부한다.
// - schedule:<jobname>: old_value {schedule, active}를 기존
//   set_cron_job_schedule / set_cron_job_active 함수로 적용한다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { validateConfigValue } from '@/lib/adminConfig';
import {
  isManagedJob,
  isValidCronExpression,
  type CronJobRow,
} from '@/lib/cron';

function isDbValidationError(message: string): boolean {
  return (
    message.includes('invalid cron expression') ||
    message.includes('unknown cron job') ||
    message.includes('cron job not found')
  );
}

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const actor = `${data.user.email ?? 'admin'} · 복원`;

  const body = await req.json().catch(() => null);
  const historyId = body?.history_id;
  if (typeof historyId !== 'number' || !Number.isInteger(historyId)) {
    return NextResponse.json(
      { error: 'history_id (number) is required' },
      { status: 400 },
    );
  }

  const svc = createServiceClient();
  const { data: entry, error: entryError } = await svc
    .from('config_history')
    .select('*')
    .eq('history_id', historyId)
    .single();
  if (entryError || !entry) {
    return NextResponse.json({ error: 'history entry not found' }, { status: 404 });
  }

  const key = String(entry.config_key);
  const oldValue = entry.old_value as unknown;

  // --- 스케줄 이력 (config_key `schedule:<jobname>`, 값 {schedule, active}) ---
  if (key.startsWith('schedule:')) {
    const jobname = key.slice('schedule:'.length);
    if (!isManagedJob(jobname)) {
      return NextResponse.json({ error: `unknown job: ${jobname}` }, { status: 400 });
    }
    if (
      typeof oldValue !== 'object' ||
      oldValue === null ||
      Array.isArray(oldValue)
    ) {
      return NextResponse.json(
        { error: 'cannot restore: no previous schedule value recorded' },
        { status: 400 },
      );
    }
    const { schedule, active } = oldValue as {
      schedule?: unknown;
      active?: unknown;
    };
    if (typeof schedule !== 'string' || !isValidCronExpression(schedule)) {
      return NextResponse.json(
        { error: 'previous schedule value is not a valid cron expression' },
        { status: 400 },
      );
    }
    if (typeof active !== 'boolean') {
      return NextResponse.json(
        { error: 'previous schedule value has no valid active flag' },
        { status: 400 },
      );
    }

    const { data: rows, error: listError } = await svc.rpc('list_cron_jobs');
    if (listError) {
      return NextResponse.json({ error: listError.message }, { status: 500 });
    }
    const before = ((rows ?? []) as CronJobRow[]).find(
      (r) => r.jobname === jobname,
    );
    if (!before) {
      return NextResponse.json(
        { error: 'job not found — run migration 0004 first' },
        { status: 404 },
      );
    }

    const { error: scheduleError } = await svc.rpc('set_cron_job_schedule', {
      p_jobname: jobname,
      p_schedule: schedule.trim(),
    });
    if (scheduleError) {
      const message = scheduleError.message ?? '';
      return NextResponse.json(
        { error: message },
        { status: isDbValidationError(message) ? 400 : 500 },
      );
    }
    const { error: activeError } = await svc.rpc('set_cron_job_active', {
      p_jobname: jobname,
      p_active: active,
    });
    if (activeError) {
      const message = activeError.message ?? '';
      return NextResponse.json(
        { error: message },
        { status: isDbValidationError(message) ? 400 : 500 },
      );
    }

    await svc.from('config_history').insert({
      config_key: key,
      old_value: { schedule: before.schedule, active: before.active },
      new_value: { schedule: schedule.trim(), active },
      changed_by: actor,
    });
    return NextResponse.json({
      ok: true,
      restored: { config_key: key, value: { schedule: schedule.trim(), active } },
    });
  }

  // --- 일반 설정 키 ---
  if (oldValue === null) {
    // 이전값이 없으면 되돌릴 값이 없다 (처음 저장된 값). 행 삭제는 하지 않는다.
    return NextResponse.json(
      { error: 'cannot restore: no previous value recorded' },
      { status: 400 },
    );
  }

  const problem = validateConfigValue(key, oldValue);
  if (problem) {
    return NextResponse.json(
      { error: `cannot restore: ${problem}` },
      { status: 400 },
    );
  }

  const { data: current } = await svc
    .from('config')
    .select('config_value')
    .eq('config_key', key)
    .single();
  const { error: upsertError } = await svc.from('config').upsert({
    config_key: key,
    config_value: oldValue,
    updated_at: new Date().toISOString(),
  });
  if (upsertError) {
    return NextResponse.json({ error: upsertError.message }, { status: 500 });
  }
  await svc.from('config_history').insert({
    config_key: key,
    old_value: current?.config_value ?? null,
    new_value: oldValue,
    changed_by: actor,
  });
  return NextResponse.json({
    ok: true,
    restored: { config_key: key, value: oldValue },
  });
}
