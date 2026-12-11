// API-13 어사이드 Routine 결과 보고: POST /api/publish-jobs/{id}/complete
// 발행 URL, 상태, 실패 사유를 되돌려받는다 (SI v1.7, 어사이드 발행 방식).
// 콜백 토큰(Bearer PUBLISH_CALLBACK_TOKEN) 인증.
//
// Body:
//   { "status": "PUBLISHED" | "FAILED", "url": "https://blog.naver.com/...", "error": "..." }
// 성공 시 publish_job을 PUBLISHED로 바꾸고 post 행을 만든다.
// 실패 시 attempts를 올리고, 3회 실패하면 FAILED·보류한다 (SI 9.1, 재시도 1→3→9분).
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';

const MAX_ATTEMPTS = 3;

function authorized(req: NextRequest): boolean {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return (
    !!token &&
    !!process.env.PUBLISH_CALLBACK_TOKEN &&
    token === process.env.PUBLISH_CALLBACK_TOKEN
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || (body.status !== 'PUBLISHED' && body.status !== 'FAILED')) {
    return NextResponse.json(
      { error: 'status must be PUBLISHED or FAILED' },
      { status: 400 },
    );
  }
  if (body.status === 'PUBLISHED' && typeof body.url !== 'string') {
    return NextResponse.json(
      { error: 'url is required when status is PUBLISHED' },
      { status: 400 },
    );
  }

  const supabase = createServiceClient();
  const jobId = Number(params.id);
  const { data: job, error: jobError } = await supabase
    .from('publish_job')
    .select('*, candidate:issue_candidate(category, score)')
    .eq('job_id', jobId)
    .single();
  if (jobError || !job) {
    return NextResponse.json({ error: 'job not found' }, { status: 404 });
  }

  if (body.status === 'PUBLISHED') {
    const { error } = await supabase
      .from('publish_job')
      .update({ status: 'PUBLISHED', result_url: body.url, error_message: null })
      .eq('job_id', jobId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const { error: postError } = await supabase.from('post').insert({
      candidate_id: job.candidate_id,
      publish_job_id: jobId,
      publish_path: job.job_type,
      category: job.candidate?.category ?? null,
      score: job.candidate?.score ?? null,
      url: body.url,
      published_at: new Date().toISOString(),
    });
    if (postError) {
      return NextResponse.json({ error: postError.message }, { status: 500 });
    }
    await supabase
      .from('issue_candidate')
      .update({ status: 'PUBLISHED', last_published_at: new Date().toISOString() })
      .eq('candidate_id', job.candidate_id);
    return NextResponse.json({ ok: true, job_id: jobId, status: 'PUBLISHED', url: body.url });
  }

  // FAILED
  const attempts = (job.attempts ?? 0) + 1;
  const exhausted = attempts >= MAX_ATTEMPTS;
  const { error } = await supabase
    .from('publish_job')
    .update({
      status: exhausted ? 'FAILED' : 'QUEUED',
      error_message: typeof body.error === 'string' ? body.error : 'publish failed',
      attempts,
    })
    .eq('job_id', jobId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    ok: true,
    job_id: jobId,
    status: exhausted ? 'FAILED' : 'QUEUED',
    attempts,
    note: exhausted
      ? 'Max attempts reached. Job is on hold until the operator re-queues it.'
      : 'Job re-queued for retry (backoff 1 → 3 → 9 min).',
  });
}
