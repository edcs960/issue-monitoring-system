// API-02 GET /api/candidates/{id} — 상세. 점수 근거, 출처 링크, 제목 초안.
// API-03 PATCH /api/candidates/{id}/status — 보류/제외 등 상태 변경.
// API-04 PATCH /api/candidates/{id}/category — 카테고리 수동 지정·수정.
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

async function requireAuth() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  return data.user ? supabase : null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = await requireAuth();
  if (!supabase) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { data, error } = await supabase
    .from('issue_candidate')
    .select('*, signals:candidate_signal(signal:signal_id(*))')
    .eq('candidate_id', Number(params.id))
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 404 });
  return NextResponse.json(data);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const supabase = await requireAuth();
  if (!supabase) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = await req.json();
  const patch: Record<string, unknown> = {};
  if (typeof body.status === 'string') patch.status = body.status;
  if (typeof body.category === 'string') {
    patch.category = body.category;
    // 운영자가 카테고리를 수동 지정하면 적합도 점수는 만점으로 처리한다 (SI 5.2).
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'nothing to update' }, { status: 400 });
  }
  const { data, error } = await supabase
    .from('issue_candidate')
    .update(patch)
    .eq('candidate_id', Number(params.id))
    .select()
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}
