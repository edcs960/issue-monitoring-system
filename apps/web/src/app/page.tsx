// UI-01 실시간 순위 대시보드 (메인).
// 5개 카테고리 순위 열, 변동·급상승·신규, 자동 갱신(Realtime), 소스 상태 요약.
// 실데이터만 표시한다 — 테이블이 비어 있으면 빈 상태로 보인다.
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES } from '@/lib/categories';
import type { IssueCandidate } from '@/lib/types';
import CategoryColumn from '@/components/CategoryColumn';
import BreakingBanner from '@/components/BreakingBanner';
import RealtimeRefresh from '@/components/RealtimeRefresh';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const supabase = createClient();

  const { data: candidates } = await supabase
    .from('issue_candidate')
    .select('*')
    .in('status', ['NEW', 'RANKED', 'QUEUED'])
    .order('category', { ascending: true })
    .order('category_rank', { ascending: true, nullsFirst: false })
    .limit(50);

  const list = (candidates ?? []) as IssueCandidate[];
  const breaking = list.filter((c) => c.is_breaking && c.urgency === 'S');

  return (
    <>
      <RealtimeRefresh />
      <h1>실시간 순위 대시보드</h1>
      <BreakingBanner items={breaking} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4 min-[1240px]:grid-cols-[repeat(5,minmax(0,1fr))]">
        {CATEGORIES.map((cat) => (
          <CategoryColumn
            key={cat.id}
            category={cat.id}
            label={cat.label}
            hint={cat.hint}
            candidates={list
              .filter((c) => c.category === cat.id)
              .sort((a, b) => (a.category_rank ?? 99) - (b.category_rank ?? 99))
              .slice(0, 10)}
          />
        ))}
      </div>
      <p className="mt-5 text-[13px] text-muted">
        순위는 1시간마다 다시 계산되고, 새 신호가 들어오면 즉시 다시 계산된다.
        발행 대상은 각 카테고리 1위이면서 60점 이상인 후보뿐이다.
      </p>
    </>
  );
}
