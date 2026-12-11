// Shared Supabase client for Edge Functions (Deno).
// Uses the service_role key — Edge Functions run server-side only.
import { createClient } from '@supabase/supabase-js';

export function createServiceClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** 관리자 설정값을 config 테이블에서 읽는다. 없으면 기본값을 쓴다. */
export async function getConfig(
  supabase: ReturnType<typeof createServiceClient>,
): Promise<Record<string, unknown>> {
  const { data } = await supabase.from('config').select('*');
  const defaultWeights = { freshness: 30, rise: 30, fit: 20, saturation: 20 };
  const config: Record<string, unknown> = {
    publish_interval_minutes: 60,
    per_category_count: 1,
    hourly_cap: 5,
    min_score: 60,
    breaking_check_minutes: 10,
    duplicate_window_hours: 6,
    operating_start: '07:00',
    operating_end: '23:00',
    publish_paused: false,
    score_weights: { ...defaultWeights },
    category_score_weights: {
      SPORTS: { ...defaultWeights },
      ENTERTAINMENT: { ...defaultWeights },
      SOCIETY: { ...defaultWeights },
      LIFE: { ...defaultWeights },
      AI_TECH: { ...defaultWeights },
    },
  };
  for (const row of data ?? []) config[row.config_key] = row.config_value;
  return config;
}

/** KST 현재 시각 (HH:MM). 운영 시간대 판정용. */
export function nowKstHHMM(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return now.toISOString().slice(11, 16);
}

export function withinOperatingHours(
  start: string,
  end: string,
  nowHHMM: string,
): boolean {
  if (start <= end) return nowHHMM >= start && nowHHMM < end;
  return nowHHMM >= start || nowHHMM < end; // 자정을 넘는 경우
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * candidate_signal 조인 결과를 평탄화한다.
 * supabase-js 타입은 embedded relation을 배열로 추론하지만,
 * candidate_signal → signal은 다대일이라 실제로는 단건 객체다.
 */
export function linkedSignals<T>(rows: unknown): T[] {
  return ((rows ?? []) as Array<{ signal: T }>).map((r) => r.signal);
}
