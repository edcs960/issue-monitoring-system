// POST /api/publish-jobs/clear-queue — 대기 중인 발행 큐를 비운다 (목업 UI-03 "큐 비우기").
// 관리자 인증 필수. QUEUED 상태인 작업만 취소한다. WRITING/PUBLISHING/
// PUBLISHED 작업은 절대 건드리지 않는다.
// publish_job에는 CANCELLED 상태가 없으므로(ENUM: NEW·RANKED·QUEUED·WRITING·
// PUBLISHING·PUBLISHED·SKIPPED_DUPLICATE·HOLD·FAILED·EXPIRED), 취소 상태로
// 운영자 보류 HOLD를 쓴다. HOLD는 어사이드가 가져가지 않고(큐 조회는
// status=QUEUED만), score-rank는 NEW·RANKED만, publish-decide는 RANKED만
// 다시 보기 때문에 취소된 후보가 조용히 다시 큐에 들어가지 않는다.
// 후보 상태도 QUEUED인 경우에만 함께 HOLD로 바꿔 정합성을 맞춘다.
// 취소 내역은 config_history에 `publish_queue:clear`로 기록한다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const svc = createServiceClient();
  const { data: queued, error: listError } = await svc
    .from('publish_job')
    .select('job_id, candidate_id')
    .eq('status', 'QUEUED');
  if (listError) {
    return NextResponse.json({ error: listError.message }, { status: 500 });
  }
  const jobs = queued ?? [];
  if (jobs.length === 0) {
    return NextResponse.json({ ok: true, cancelled: 0, job_ids: [] });
  }

  const jobIds = jobs.map((j) => j.job_id as number);
  const candidateIds = Array.from(
    new Set(jobs.map((j) => j.candidate_id as number)),
  );

  const { error: updateError } = await svc
    .from('publish_job')
    .update({
      status: 'HOLD',
      error_message: '운영자가 큐 비우기로 취소함',
      claimed_at: null,
    })
    .in('job_id', jobIds)
    .eq('status', 'QUEUED');
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  // 후보도 QUEUED인 경우에만 HOLD로 (이미 진행·발행된 후보는 건드리지 않는다).
  await svc
    .from('issue_candidate')
    .update({ status: 'HOLD' })
    .in('candidate_id', candidateIds)
    .eq('status', 'QUEUED');

  await svc.from('config_history').insert({
    config_key: 'publish_queue:clear',
    old_value: { cancelled: jobs.length, job_ids: jobIds.slice(0, 50) },
    new_value: { cancelled: jobs.length, cleared_at: new Date().toISOString() },
    changed_by: data.user.email ?? 'admin',
  });

  return NextResponse.json({ ok: true, cancelled: jobs.length, job_ids: jobIds });
}
