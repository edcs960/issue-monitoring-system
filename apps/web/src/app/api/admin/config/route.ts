// API-10 GET /api/admin/config — 관리자 설정 조회 (현재값·기본값·허용 범위).
// API-11 PUT /api/admin/config — 관리자 설정 변경. 범위 검증·이력 기록,
// 다음 주기부터 적용. 관리자 인증 필수이며 허용 범위 밖 값은 400으로 거부한다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const RANGES: Record<string, [number, number]> = {
  publish_interval_minutes: [30, 120],
  per_category_count: [1, 3],
  hourly_cap: [1, 15],
  min_score: [0, 100],
  breaking_check_minutes: [5, 30],
  duplicate_window_hours: [1, 24],
};

const DEFAULTS: Record<string, unknown> = {
  publish_interval_minutes: 60,
  per_category_count: 1,
  hourly_cap: 5,
  min_score: 60,
  breaking_check_minutes: 10,
  duplicate_window_hours: 6,
  operating_start: '07:00',
  operating_end: '23:00',
  publish_paused: false,
};

export async function GET() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const { data: rows, error } = await supabase.from('config').select('*');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const current: Record<string, unknown> = { ...DEFAULTS };
  for (const row of rows ?? []) current[row.config_key] = row.config_value;
  return NextResponse.json({ current, defaults: DEFAULTS, ranges: RANGES });
}

export async function PUT(req: NextRequest) {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'invalid body' }, { status: 400 });
  }
  for (const [key, value] of Object.entries(body)) {
    const range = RANGES[key];
    if (range && typeof value === 'number' && (value < range[0] || value > range[1])) {
      return NextResponse.json(
        { error: `${key} must be between ${range[0]} and ${range[1]}` },
        { status: 400 },
      );
    }
  }
  for (const [key, value] of Object.entries(body)) {
    const { data: prev } = await supabase
      .from('config')
      .select('config_value')
      .eq('config_key', key)
      .single();
    await supabase.from('config').upsert({
      config_key: key,
      config_value: value,
      updated_at: new Date().toISOString(),
    });
    await supabase.from('config_history').insert({
      config_key: key,
      old_value: prev?.config_value ?? null,
      new_value: value,
      changed_by: data.user.email ?? 'admin',
    });
  }
  return NextResponse.json({ ok: true });
}
