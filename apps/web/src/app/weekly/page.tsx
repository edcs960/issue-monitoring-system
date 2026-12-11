// UI-04 주간 분석. 방문자·애드포스트 추이, 유형별 성과, 개선안·조정 이력.
// 분석·개선안은 Muse가 작성해 weekly_analysis에 기록한다 (SI 9.4).
// 지표가 없으면 '미집계'로 보여준다 — 숫자를 만들지 않는다.
import { createClient } from '@/lib/supabase/server';
import type { WeeklyAnalysis, Post } from '@/lib/types';
import { CATEGORY_LABELS } from '@/lib/categories';
import WeeklyAnalyzeButton from '@/components/WeeklyAnalyzeButton';
import MetricsImportForm from '@/components/MetricsImportForm';
import { weekInfo } from '@/lib/time';

export const dynamic = 'force-dynamic';

function jsonbToLines(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) {
    return value.map((v) =>
      typeof v === 'string' ? v : JSON.stringify(v),
    );
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(
      ([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`,
    );
  }
  return [String(value)];
}

function pathLabel(path: string | null): string {
  if (path === 'BREAKING') return '속보';
  if (path === 'REGULAR') return '일반 1위';
  return path ?? '—';
}

function changeLabel(curr: number | null, prev: number | null): string {
  if (curr === null || prev === null || prev === 0) return '—';
  const pct = ((curr - prev) / prev) * 100;
  if (pct > 2) return '상승';
  if (pct < -2) return '하락';
  return '유지';
}

export default async function WeeklyPage() {
  const supabase = createClient();
  const [{ data: rows }, { data: posts }] = await Promise.all([
    supabase
      .from('weekly_analysis')
      .select('*')
      .order('week_start', { ascending: false })
      .limit(12),
    supabase
      .from('post')
      .select('*')
      .order('published_at', { ascending: false })
      .limit(200),
  ]);

  const list = (rows ?? []) as WeeklyAnalysis[];
  const allPosts = (posts ?? []) as Post[];
  const w0 = list[0] ?? null;
  const w1 = list[1] ?? null;

  // 최신 주의 발행 글 (week_start부터 7일간).
  let postsInWeek: Post[] = [];
  let postsPrevWeek: Post[] = [];
  let weekChip = '주간 데이터 없음';
  if (w0) {
    const info = weekInfo(w0.week_start);
    weekChip = `${info.year} W${info.week} · ${info.startLabel}–${info.endLabel}`;
    const start = new Date(`${w0.week_start}T00:00:00Z`).getTime();
    const end = start + 7 * 86400000;
    postsInWeek = allPosts.filter((p) => {
      const t = new Date(p.published_at).getTime();
      return t >= start && t < end;
    });
    if (w1) {
      const pStart = new Date(`${w1.week_start}T00:00:00Z`).getTime();
      const pEnd = pStart + 7 * 86400000;
      postsPrevWeek = allPosts.filter((p) => {
        const t = new Date(p.published_at).getTime();
        return t >= pStart && t < pEnd;
      });
    }
  }

  const visitors = w0?.visitors_total ?? null;
  const adpost = w0?.adpost_total ?? null;
  const prevVisitors = w1?.visitors_total ?? null;
  const visitorsChange =
    visitors !== null && prevVisitors !== null && prevVisitors !== 0
      ? ((visitors - prevVisitors) / prevVisitors) * 100
      : null;
  const avgVisitors =
    visitors !== null && postsInWeek.length > 0
      ? Math.round(visitors / postsInWeek.length)
      : null;

  // 유형별 성과: (카테고리, 발행 경로)별 글당 방문·애드포스트·전주 대비.
  type TypeRow = {
    category: string;
    path: string;
    count: number;
    avgVisitors: number | null;
    adpostSum: number | null;
    change: string;
  };
  const typeRows: TypeRow[] = [];
  if (w0) {
    const groups = new Map<string, Post[]>();
    for (const p of postsInWeek) {
      const key = `${p.category}::${p.publish_path ?? ''}`;
      const arr = groups.get(key) ?? [];
      arr.push(p);
      groups.set(key, arr);
    }
    const prevGroups = new Map<string, Post[]>();
    for (const p of postsPrevWeek) {
      const key = `${p.category}::${p.publish_path ?? ''}`;
      const arr = prevGroups.get(key) ?? [];
      arr.push(p);
      prevGroups.set(key, arr);
    }
    for (const [key, group] of [...groups.entries()].sort()) {
      const [category, path] = key.split('::');
      const withVisitors = group.filter((p) => p.visitors !== null);
      const avg =
        withVisitors.length > 0
          ? Math.round(
              withVisitors.reduce((a, p) => a + (p.visitors ?? 0), 0) /
                withVisitors.length,
            )
          : null;
      const adpostSum =
        group.some((p) => p.adpost_revenue !== null)
          ? group.reduce((a, p) => a + Number(p.adpost_revenue ?? 0), 0)
          : null;
      const prevGroup = prevGroups.get(key) ?? [];
      const prevWith = prevGroup.filter((p) => p.visitors !== null);
      const prevAvg =
        prevWith.length > 0
          ? Math.round(
              prevWith.reduce((a, p) => a + (p.visitors ?? 0), 0) / prevWith.length,
            )
          : null;
      typeRows.push({
        category,
        path,
        count: group.length,
        avgVisitors: avg,
        adpostSum,
        change: changeLabel(avg, prevAvg),
      });
    }
  }

  const improvements = w0 ? jsonbToLines(w0.improvements) : [];

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">UI-04 · Muse가 지표를 읽어 API-09로 적재</p>
          <h1>주간 분석</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] font-bold text-ink-soft">
            {weekChip}
          </span>
          <WeeklyAnalyzeButton />
        </div>
      </div>

      {!w0 ? (
        <div className="card">
          <p className="text-sm leading-relaxed text-muted">
            아직 주간 분석이 없습니다. 지표는 Muse가 브라우저로 네이버
            통계·애드포스트를 읽어 API-09로 적재하고, 분석·개선안을 작성해
            기록합니다.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
            <div className="bg-surface px-5 py-4">
              <div className="text-[12.5px] font-semibold text-muted">주간 방문자</div>
              <div className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
                {visitors !== null ? visitors.toLocaleString('ko-KR') : '미집계'}
              </div>
              <div className="mt-1.5 text-[12.5px] text-muted">
                {visitorsChange !== null
                  ? `전주 대비 ${visitorsChange >= 0 ? '+' : ''}${visitorsChange.toFixed(1)}%`
                  : '전주 데이터 없음'}
              </div>
            </div>
            <div className="bg-surface px-5 py-4">
              <div className="text-[12.5px] font-semibold text-muted">애드포스트 수익</div>
              <div className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
                {adpost !== null
                  ? `${Number(adpost).toLocaleString('ko-KR')}원`
                  : '미집계'}
              </div>
              <div className="mt-1.5 text-[12.5px] text-muted">
                심사 상태: 확인 필요
              </div>
            </div>
            <div className="bg-surface px-5 py-4">
              <div className="text-[12.5px] font-semibold text-muted">발행 글</div>
              <div className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
                {postsInWeek.length > 0 ? `${postsInWeek.length}개` : '미집계'}
              </div>
              <div className="mt-1.5 text-[12.5px] text-muted">일반 · 속보 합계</div>
            </div>
            <div className="bg-surface px-5 py-4">
              <div className="text-[12.5px] font-semibold text-muted">글당 평균 방문</div>
              <div className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
                {avgVisitors !== null ? avgVisitors.toLocaleString('ko-KR') : '미집계'}
              </div>
              <div className="mt-1.5 text-[12.5px] text-muted">API-09 적재 기준</div>
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="card">
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2 className="m-0">요일별 방문자</h2>
                <span className="text-xs text-muted">막대 높이 = 주간 최고 대비</span>
              </div>
              <div className="py-8 text-center">
                <p className="text-[14px] font-bold">요일별 데이터가 아직 없습니다</p>
                <p className="mx-auto mt-1.5 max-w-[420px] text-[13px] leading-relaxed text-muted">
                  일별 방문자 지표는 API-09로 적재되지 않았습니다. 주간
                  합계만으로 분석합니다.
                </p>
              </div>
            </div>

            <div className="card">
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <h2 className="m-0">다음 주 개선안</h2>
                <span className="text-xs text-muted">Muse 작성</span>
              </div>
              {improvements.length > 0 ? (
                <ol className="m-0 list-none p-0">
                  {improvements.map((line, i) => (
                    <li
                      key={i}
                      className="flex gap-3 border-t border-line-soft py-2.5 text-[14px] first:border-t-0"
                    >
                      <span className="shrink-0 font-mono text-[12.5px] font-bold text-muted">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted">
                  아직 작성된 개선안이 없습니다.
                </p>
              )}
            </div>
          </div>

          {w0.analysis_text && (
            <div className="card">
              <h2>이번 주 분석</h2>
              <p className="whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-soft">
                {w0.analysis_text}
              </p>
            </div>
          )}

          <div className="card">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="m-0">유형별 성과</h2>
              <span className="text-xs text-muted">카테고리 · 발행 경로</span>
            </div>
            {typeRows.length === 0 ? (
              <p className="text-sm text-muted">
                방문자 지표가 적재된 글이 아직 없어 유형별 성과를 계산할 수
                없습니다.
              </p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>카테고리</th>
                      <th>주 경로</th>
                      <th>글 수</th>
                      <th>글당 방문</th>
                      <th>애드포스트</th>
                      <th>전주 대비</th>
                    </tr>
                  </thead>
                  <tbody>
                    {typeRows.map((r) => (
                      <tr key={`${r.category}::${r.path}`}>
                        <td className="font-[650]">
                          {CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS] ?? r.category}
                        </td>
                        <td>{pathLabel(r.path)}</td>
                        <td className="tabular-nums">{r.count}개</td>
                        <td className="tabular-nums">
                          {r.avgVisitors !== null
                            ? r.avgVisitors.toLocaleString('ko-KR')
                            : '미집계'}
                        </td>
                        <td className="tabular-nums">
                          {r.adpostSum !== null
                            ? `${r.adpostSum.toLocaleString('ko-KR')}원`
                            : '미집계'}
                        </td>
                        <td>{r.change}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="m-0">조정 이력</h2>
              <span className="font-mono text-xs text-muted">weekly_analysis</span>
            </div>
            {list.length === 0 ? (
              <p className="text-sm text-muted">조정 이력이 없습니다.</p>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>주차</th>
                      <th>적용한 조정</th>
                      <th>결과</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((w, i) => {
                      const info = weekInfo(w.week_start);
                      const adj = jsonbToLines(w.adjustments);
                      const nextWeek = list[i - 1] ?? null;
                      const result =
                        nextWeek &&
                        w.visitors_total !== null &&
                        nextWeek.visitors_total !== null &&
                        w.visitors_total !== 0
                          ? `방문자 ${(((nextWeek.visitors_total - w.visitors_total) / w.visitors_total) * 100).toFixed(1)}%`
                          : '결과 집계 중';
                      return (
                        <tr key={w.week_id}>
                          <td className="whitespace-nowrap font-mono text-[13px]">
                            W{info.week}
                          </td>
                          <td>
                            {adj.length > 0 ? adj.join(' · ') : '—'}
                          </td>
                          <td className="whitespace-nowrap">{result}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <MetricsImportForm
        posts={allPosts.slice(0, 20).map((p) => ({
          post_id: p.post_id,
          category: CATEGORY_LABELS[p.category as keyof typeof CATEGORY_LABELS] ?? p.category,
          url: p.url,
          published_at: p.published_at,
          visitors: p.visitors,
          adpost_revenue: p.adpost_revenue,
        }))}
      />
    </>
  );
}
