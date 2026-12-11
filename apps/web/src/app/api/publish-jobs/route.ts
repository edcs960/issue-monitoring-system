// API-05 GET /api/publish-jobs — 발행 큐·작업 상태·중복 제외·60점 미만 보류 사유 조회.
// 어사이드 Routine이 이 API로 대기 중인 발행 작업을 가져간다 (?status=QUEUED).
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: userData } = await supabase.auth.getUser();
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const callbackOk =
    token && process.env.PUBLISH_CALLBACK_TOKEN && token === process.env.PUBLISH_CALLBACK_TOKEN;
  if (!userData.user && !callbackOk) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const status = req.nextUrl.searchParams.get('status');
  let query = supabase
    .from('publish_job')
    .select('*, candidate:issue_candidate(keyword, category, score, reason)')
    .order('created_at', { ascending: false })
    .limit(100);
  if (status) query = query.eq('status', status);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ jobs: data });
}
