// API-09 POST /api/metrics/import — 블로그·애드포스트 성과 지표 적재.
// 지표 수집은 Muse가 브라우저로 네이버 통계·애드포스트를 읽어 적재하는 것이
// 기본이고, Kim 수동 입력은 대체 수단이다 (SI 9.4).
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const callbackOk =
    !!token &&
    !!process.env.PUBLISH_CALLBACK_TOKEN &&
    token === process.env.PUBLISH_CALLBACK_TOKEN;
  if (!callbackOk) {
    // 관리자 세션으로도 적재할 수 있다 (수동 입력 대체 수단).
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.post_id !== 'number') {
    return NextResponse.json({ error: 'post_id is required' }, { status: 400 });
  }
  const supabase = createServiceClient();
  const { error } = await supabase
    .from('post')
    .update({
      visitors: typeof body.visitors === 'number' ? body.visitors : undefined,
      adpost_revenue:
        typeof body.adpost_revenue === 'number' ? body.adpost_revenue : undefined,
    })
    .eq('post_id', body.post_id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, post_id: body.post_id });
}
