// weekly-analyze — 주간 분석 Edge Function (SI 9.4).
// 지난 1주일의 방문자·애드포스트·발행 성과를 집계해 weekly_analysis 행을 만든다.
// 집계까지만 자동화한다. 분석·개선안은 Muse가 작성해 같은 행에 기록한다.
// 지표 적재는 API-09 (Muse가 브라우저로 네이버 통계·애드포스트를 읽어 넣는다).
import { createServiceClient, jsonResponse } from '../_shared/supabase.ts';

Deno.serve(async (_req) => {
  const supabase = createServiceClient();

  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 7);
  const weekStartDate = weekStart.toISOString().slice(0, 10);

  // 같은 주 분석이 이미 있으면 다시 만들지 않는다.
  const { data: existing } = await supabase
    .from('weekly_analysis')
    .select('week_id')
    .eq('week_start', weekStartDate)
    .limit(1);
  if (existing && existing.length > 0) {
    return jsonResponse({ ok: true, skipped: 'already analyzed', week_start: weekStartDate });
  }

  const { data: posts } = await supabase
    .from('post')
    .select('visitors, adpost_revenue, category, publish_path')
    .gte('published_at', weekStart.toISOString());

  const visitorsTotal = (posts ?? []).reduce((s, p) => s + (p.visitors ?? 0), 0);
  const adpostTotal = (posts ?? []).reduce((s, p) => s + Number(p.adpost_revenue ?? 0), 0);

  // 카테고리·발행 경로별 집계 (유형별 성과 분석의 입력값).
  const byCategory: Record<string, { posts: number; visitors: number; adpost: number }> = {};
  for (const p of posts ?? []) {
    const key = `${p.category ?? 'UNKNOWN'}/${p.publish_path ?? 'UNKNOWN'}`;
    byCategory[key] ??= { posts: 0, visitors: 0, adpost: 0 };
    byCategory[key].posts++;
    byCategory[key].visitors += p.visitors ?? 0;
    byCategory[key].adpost += Number(p.adpost_revenue ?? 0);
  }

  const { data, error } = await supabase
    .from('weekly_analysis')
    .insert({
      week_start: weekStartDate,
      visitors_total: visitorsTotal,
      adpost_total: adpostTotal,
      analysis_text: null, // TODO: Muse가 분석·개선안을 작성해 기록한다.
      improvements: { by_category: byCategory },
      adjustments: {},
    })
    .select()
    .single();
  if (error) return jsonResponse({ ok: false, error: error.message }, 500);
  return jsonResponse({ ok: true, week_id: data.week_id, week_start: weekStartDate });
});
