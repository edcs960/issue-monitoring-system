// API-01 GET /api/rankings — 카테고리별 실시간 순위·변동·급상승·신규.
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES } from '@/lib/categories';

export async function GET() {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('issue_candidate')
    .select('*')
    .in('status', ['NEW', 'RANKED', 'QUEUED'])
    .order('category_rank', { ascending: true, nullsFirst: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rankings: Record<string, unknown[]> = {};
  for (const cat of CATEGORIES) {
    rankings[cat.id] = (data ?? [])
      .filter((c) => c.category === cat.id)
      .sort((a, b) => (a.category_rank ?? 99) - (b.category_rank ?? 99));
  }
  return NextResponse.json({ rankings });
}
