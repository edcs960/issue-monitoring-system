// API-10 GET /api/admin/config — 관리자 설정 조회 (현재값·기본값·허용 범위).
// API-11 PUT /api/admin/config — 관리자 설정 변경. 범위 검증·이력 기록,
// 다음 주기부터 적용. 관리자 인증 필수이며 허용 범위 밖 값은 400으로 거부한다.
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  CONFIG_DEFAULTS,
  CONFIG_RANGES,
  validateConfigValue,
} from '@/lib/adminConfig';

const RANGES = CONFIG_RANGES;
const DEFAULTS = CONFIG_DEFAULTS;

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
    const problem = validateConfigValue(key, value);
    if (problem) {
      return NextResponse.json({ error: problem }, { status: 400 });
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
