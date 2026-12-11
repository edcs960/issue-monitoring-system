// 어사이드 Routine 작업 선점: POST /api/publish-jobs/{id}/claim
// QUEUED 작업을 PUBLISHING으로 바꾸고, 다른 실행기가 같은 작업을
// 가져가지 못하게 한다. 콜백 토큰(Bearer PUBLISH_CALLBACK_TOKEN) 인증.
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';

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
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from('publish_job')
    .update({ status: 'PUBLISHING', claimed_at: new Date().toISOString() })
    .eq('job_id', Number(params.id))
    .eq('status', 'QUEUED')
    .select()
    .single();
  if (error || !data) {
    return NextResponse.json(
      { error: 'job not available (already claimed or missing)' },
      { status: 409 },
    );
  }
  return NextResponse.json(data);
}
