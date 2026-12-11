// PATCH /api/sources/[id] — 소스 on/off 전환 (목업 UI-05 토글).
// source.enabled를 바꾼다. collect는 enabled=true인 소스만 수집한다.
// 관리자 인증 필수. config.source_enabled 오버라이드는 건드리지 않는다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.enabled !== 'boolean') {
    return NextResponse.json({ error: 'enabled(boolean)가 필요합니다' }, { status: 400 });
  }
  const { data: row, error } = await supabase
    .from('source')
    .update({ enabled: body.enabled })
    .eq('source_id', params.id)
    .select('source_id, enabled')
    .single();
  if (error) {
    if (error.code === 'PGRST116') {
      return NextResponse.json({ error: 'source not found' }, { status: 404 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, source_id: row.source_id, enabled: row.enabled });
}
