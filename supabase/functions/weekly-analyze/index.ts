// weekly-analyze — 주간 분석 Edge Function (SI v1.7 9.4).
// 지난 1주일의 방문자·애드포스트·발행 성과를 집계하고 전주와 비교해
// weekly_analysis 행을 만든다. 규칙 기반 개선안 초안까지 자동 생성한다.
// 최종 분석·개선안은 Muse가 작성해 같은 행에 기록한다.
// 지표 적재는 API-09 (Muse가 브라우저로 네이버 통계·애드포스트를 읽어 넣는다).
// 지표가 없으면 집계는 0으로 남기고 분석문은 "지표 미적재"로 표시한다 —
// 수치를 지어내지 않는다.
import { createServiceClient, jsonResponse } from '../_shared/supabase.ts';

interface PostRow {
  visitors: number | null;
  adpost_revenue: number | null;
  category: string | null;
  publish_path: string | null;
  published_at: string;
}

interface CategoryStat {
  posts: number;
  visitors: number;
  adpost: number;
}

function aggregate(posts: PostRow[]): {
  visitorsTotal: number;
  adpostTotal: number;
  byCategory: Record<string, CategoryStat>;
  byPath: Record<string, CategoryStat>;
  byHour: Record<string, CategoryStat>;
} {
  const byCategory: Record<string, CategoryStat> = {};
  const byPath: Record<string, CategoryStat> = {};
  const byHour: Record<string, CategoryStat> = {};
  let visitorsTotal = 0;
  let adpostTotal = 0;
  for (const p of posts) {
    const v = p.visitors ?? 0;
    const a = Number(p.adpost_revenue ?? 0);
    visitorsTotal += v;
    adpostTotal += a;
    const cat = p.category ?? 'UNKNOWN';
    const path = p.publish_path ?? 'UNKNOWN';
    const hour = new Date(p.published_at).toISOString().slice(11, 13) + '시';
    for (const [map, key] of [
      [byCategory, cat],
      [byPath, path],
      [byHour, hour],
    ] as const) {
      map[key] ??= { posts: 0, visitors: 0, adpost: 0 };
      map[key].posts++;
      map[key].visitors += v;
      map[key].adpost += a;
    }
  }
  return { visitorsTotal, adpostTotal, byCategory, byPath, byHour };
}

function pctChange(now: number, prev: number): number | null {
  if (prev === 0) return now > 0 ? null : 0;
  return Math.round(((now - prev) / prev) * 1000) / 10;
}

function bestWorst(byCategory: Record<string, CategoryStat>): {
  best: string | null;
  worst: string | null;
} {
  const entries = Object.entries(byCategory).filter(([, s]) => s.posts > 0);
  if (entries.length === 0) return { best: null, worst: null };
  const byAvg = entries.map(([k, s]) => [k, s.visitors / s.posts] as const);
  byAvg.sort((a, b) => b[1] - a[1]);
  return { best: byAvg[0][0], worst: byAvg[byAvg.length - 1][0] };
}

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

  const prevWeekStart = new Date(weekStart);
  prevWeekStart.setDate(prevWeekStart.getDate() - 7);

  const { data: posts } = await supabase
    .from('post')
    .select('visitors, adpost_revenue, category, publish_path, published_at')
    .gte('published_at', weekStart.toISOString());
  const { data: prevPosts } = await supabase
    .from('post')
    .select('visitors, adpost_revenue, category, publish_path, published_at')
    .gte('published_at', prevWeekStart.toISOString())
    .lt('published_at', weekStart.toISOString());

  const cur = aggregate((posts ?? []) as PostRow[]);
  const prev = aggregate((prevPosts ?? []) as PostRow[]);
  const hasMetrics = (posts ?? []).length > 0;

  // 규칙 기반 개선안 초안 (집계에서 직접 도출되는 것만).
  const suggestions: string[] = [];
  const { best, worst } = bestWorst(cur.byCategory);
  if (best) {
    const avg = Math.round(cur.byCategory[best].visitors / cur.byCategory[best].posts);
    suggestions.push(
      `글당 방문자가 가장 높은 카테고리는 ${best}(평균 ${avg}명)입니다. 다음 주에는 이 카테고리의 후보를 우선 검토하세요.`,
    );
  }
  if (worst && worst !== best && cur.byCategory[worst].posts >= 2) {
    const avg = Math.round(cur.byCategory[worst].visitors / cur.byCategory[worst].posts);
    suggestions.push(
      `글당 방문자가 가장 낮은 카테고리는 ${worst}(평균 ${avg}명)입니다. 제목·발행 시간대를 점검하거나 비중을 줄이는 것을 검토하세요.`,
    );
  }
  const breaking = cur.byPath['BREAKING'];
  const regular = cur.byPath['REGULAR'];
  if (breaking && regular && breaking.posts > 0 && regular.posts > 0) {
    const bAvg = Math.round(breaking.visitors / breaking.posts);
    const rAvg = Math.round(regular.visitors / regular.posts);
    suggestions.push(
      `속보 발행 글당 평균 방문자는 ${bAvg}명, 일반 1위 발행은 ${rAvg}명입니다. ` +
        (bAvg > rAvg
          ? '속보가 더 잘 읽히고 있으니 속보 판정 기준을 유지하세요.'
          : '일반 발행이 더 잘 읽히고 있으니 속보를 남발하지 말고 기준을 엄격히 유지하세요.'),
    );
  }
  const hourEntries = Object.entries(cur.byHour).filter(([, s]) => s.posts > 0);
  if (hourEntries.length >= 2) {
    hourEntries.sort((a, b) => b[1].visitors / b[1].posts - a[1].visitors / a[1].posts);
    suggestions.push(
      `글당 방문자가 가장 높은 발행 시간대는 ${hourEntries[0][0]}(평균 ${Math.round(hourEntries[0][1].visitors / hourEntries[0][1].posts)}명)입니다. 발행 시간대 조정을 검토하세요.`,
    );
  }
  if (!hasMetrics) {
    suggestions.push(
      '이번 주에는 방문자·애드포스트 지표가 적재되지 않았습니다. Muse가 브라우저로 지표를 읽어 API-09로 적재한 뒤 분석을 보완하세요.',
    );
  }

  const visitorsChange = pctChange(cur.visitorsTotal, prev.visitorsTotal);
  const adpostChange = pctChange(cur.adpostTotal, prev.adpostTotal);
  const analysisText = [
    `주간 분석 초안 (${weekStartDate} 주, 시스템 자동 집계 — Muse가 최종 분석으로 다듬습니다).`,
    `이번 주 발행 ${(posts ?? []).length}건, 방문자 합계 ${cur.visitorsTotal}명` +
      (visitorsChange === null
        ? ' (전주 비교 불가)'
        : ` (전주 대비 ${visitorsChange >= 0 ? '+' : ''}${visitorsChange}%)`) +
      `, 애드포스트 합계 ${cur.adpostTotal}원` +
      (adpostChange === null
        ? ' (전주 비교 불가)'
        : ` (전주 대비 ${adpostChange >= 0 ? '+' : ''}${adpostChange}%)`) +
      '.',
    ...suggestions.map((s) => `- ${s}`),
    hasMetrics
      ? '위 수치는 post 테이블에 적재된 실제 지표 기준입니다.'
      : '지표가 없어 성과 비교는 비어 있습니다. 수치를 지어내지 않았습니다.',
  ].join('\n');

  const { data, error } = await supabase
    .from('weekly_analysis')
    .insert({
      week_start: weekStartDate,
      visitors_total: cur.visitorsTotal,
      adpost_total: cur.adpostTotal,
      analysis_text: analysisText,
      improvements: {
        by_category: cur.byCategory,
        by_path: cur.byPath,
        by_hour: cur.byHour,
        prev_week: {
          visitors_total: prev.visitorsTotal,
          adpost_total: prev.adpostTotal,
          by_category: prev.byCategory,
        },
        visitors_change_pct: visitorsChange,
        adpost_change_pct: adpostChange,
        suggestions,
        has_metrics: hasMetrics,
      },
      adjustments: {},
    })
    .select()
    .single();
  if (error) return jsonResponse({ ok: false, error: error.message }, 500);
  return jsonResponse({ ok: true, week_id: data.week_id, week_start: weekStartDate });
});
