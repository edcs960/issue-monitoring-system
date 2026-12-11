// API-06 POST /api/publish/pause — 자동 발행 일시중지/재개 (킬 스위치).
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.paused !== 'boolean') {
    return NextResponse.json({ error: 'paused must be boolean' }, { status: 400 });
  }
  const { data: prev } = await supabase
    .from('config')
    .select('config_value')
    .eq('config_key', 'publish_paused')
    .single();
  await supabase.from('config').upsert({
    config_key: 'publish_paused',
    config_value: body.paused,
    updated_at: new Date().toISOString(),
  });
  await supabase.from('config_history').insert({
    config_key: 'publish_paused',
    old_value: prev?.config_value ?? null,
    new_value: body.paused,
    changed_by: data.user.email ?? 'admin',
  });
  // 일시중지 시 발행 큐를 비운다 (SI 10.1).
  if (body.paused) {
    await supabase
      .from('publish_job')
      .update({ status: 'HOLD' })
      .eq('status', 'QUEUED');
  }
  return NextResponse.json({ paused: body.paused });
}
