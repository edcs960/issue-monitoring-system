// POST /api/publish-jobs/{id}/retry — FAILED 발행 작업을 운영자가 수동으로 재시도한다.
// 관리자 인증 필수. FAILED가 아닌 작업은 400으로 거부한다.
// 자동 재시도(어사이드, 최대 3회·1→3→9분)와 별개로, 운영자 재시도는
// 시도 횟수를 0으로 초기화해 어사이드가 처음부터 다시 가져가게 한다.
// 재시도 사실은 config_history에 `publish_job:<id>:retry`로 기록한다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const svc = createServiceClient();
  const jobId = Number(params.id);
  if (!Number.isInteger(jobId)) {
    return NextResponse.json({ error: 'invalid job id' }, { status: 400 });
  }
  const { data: job, error: jobError } = await svc
    .from('publish_job')
    .select('job_id, status, attempts')
    .eq('job_id', jobId)
    .single();
  if (jobError || !job) {
    return NextResponse.json({ error: 'job not found' }, { status: 404 });
  }
  if (job.status !== 'FAILED') {
    return NextResponse.json(
      { error: `only FAILED jobs can be retried (current: ${job.status})` },
      { status: 400 },
    );
  }

  const { error: updateError } = await svc
    .from('publish_job')
    .update({
      status: 'QUEUED',
      attempts: 0,
      error_message: null,
      claimed_at: null,
      next_retry_at: null,
    })
    .eq('job_id', jobId);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  await svc.from('config_history').insert({
    config_key: `publish_job:${jobId}:retry`,
    old_value: { status: 'FAILED', attempts: job.attempts ?? 0 },
    new_value: { status: 'QUEUED', attempts: 0 },
    changed_by: data.user.email ?? 'admin',
  });

  return NextResponse.json({ ok: true, job_id: jobId, status: 'QUEUED' });
}
