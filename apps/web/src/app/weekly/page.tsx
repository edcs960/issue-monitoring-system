// UI-04 주간 분석. 방문자·애드포스트 추이, 유형별 성과, 개선안·조정 이력.
// 분석·개선안은 Muse가 작성해 weekly_analysis에 기록한다 (SI 9.4).
import { createClient } from '@/lib/supabase/server';
import type { WeeklyAnalysis } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function WeeklyPage() {
  const supabase = createClient();
  const { data: rows } = await supabase
    .from('weekly_analysis')
    .select('*')
    .order('week_start', { ascending: false })
    .limit(12);

  const list = (rows ?? []) as WeeklyAnalysis[];

  return (
    <>
      <h1>주간 분석</h1>
      {list.length === 0 ? (
        <div className="card">
          <p className="text-sm text-muted">
            아직 주간 분석이 없습니다. 지표는 Muse가 브라우저로 네이버 통계·애드포스트를
            읽어 API-09로 적재하고, 분석·개선안을 작성해 기록합니다.
          </p>
        </div>
      ) : (
        list.map((w) => (
          <div className="card" key={w.week_id}>
            <h2 className="text-[17px]">{w.week_start} 주</h2>
            <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
              <div className="rounded-md border border-line bg-surface px-4 py-3.5">
                <div className="text-[11px] font-[750] tracking-[0.08em] text-muted">
                  방문자
                </div>
                <div className="text-[28px] font-extrabold leading-[1.3] tracking-[-0.02em] tabular-nums">
                  {w.visitors_total?.toLocaleString('ko-KR') ?? '—'}
                </div>
              </div>
              <div className="rounded-md border border-line bg-surface px-4 py-3.5">
                <div className="text-[11px] font-[750] tracking-[0.08em] text-muted">
                  애드포스트
                </div>
                <div className="text-[28px] font-extrabold leading-[1.3] tracking-[-0.02em] tabular-nums">
                  {w.adpost_total?.toLocaleString('ko-KR') ?? '—'}
                </div>
              </div>
            </div>
            {w.analysis_text && (
              <p className="whitespace-pre-wrap text-[14.5px] text-ink-soft">
                {w.analysis_text}
              </p>
            )}
          </div>
        ))
      )}
    </>
  );
}
