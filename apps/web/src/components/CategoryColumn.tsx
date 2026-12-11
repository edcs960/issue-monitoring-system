// 카테고리 순위 열 (목업 UI-01). 4위까지, 변동·신규·점수, 하단 발행 판정 알림.
// 후보가 없으면 빈 상태(빈 슬롯 · 발행 없음)를 보여준다.
import Link from 'next/link';
import type { IssueCandidate } from '@/lib/types';
import type { Category } from '@/lib/types';

function deltaLabel(c: IssueCandidate): { text: string; hot: boolean } {
  if (c.rank_delta === null || c.rank_delta === undefined) {
    return { text: '신규', hot: true };
  }
  if (c.rank_delta === 0) return { text: '0', hot: false };
  return {
    text: c.rank_delta > 0 ? `+${c.rank_delta}` : `${c.rank_delta}`,
    hot: c.rank_delta > 0,
  };
}

export default function CategoryColumn({
  category,
  label,
  code,
  candidates,
  minScore,
}: {
  category: Category;
  label: string;
  code: string;
  candidates: IssueCandidate[];
  minScore: number;
}) {
  const top = candidates
    .slice()
    .sort((a, b) => (a.category_rank ?? 99) - (b.category_rank ?? 99))
    .slice(0, 4);
  const topScore = top[0]?.score ?? null;

  return (
    <section className="flex min-w-0 flex-col rounded-lg border border-line bg-surface px-4 pb-3.5 pt-4" data-category={category}>
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-line-soft pb-2.5">
        <h2 className="m-0 text-[15px] font-extrabold tracking-[-0.01em]">{label}</h2>
        <span className="font-mono text-[11px] font-semibold tracking-[0.06em] text-faint">
          {code}
        </span>
      </div>
      {top.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-2 py-10 text-center">
          <p className="text-[14px] font-bold">이번 회차 후보가 없습니다</p>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
            분류 확신이 낮은 신호는 미분류로 두어 순위에 올리지 않습니다.
          </p>
        </div>
      ) : (
        <ol className="m-0 flex-1 list-none p-0">
          {top.map((c, i) => {
            const d = deltaLabel(c);
            return (
              <li
                key={c.candidate_id}
                className={i === 0 ? '' : 'border-t border-line-soft'}
              >
                <Link
                  href={`/candidates/${c.candidate_id}`}
                  className="flex items-start gap-2.5 py-[11px] no-underline"
                >
                  <span className="w-4 shrink-0 pt-px text-right text-[13px] font-semibold tabular-nums text-faint">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-[650] leading-[1.45]">
                      {c.keyword}
                    </span>
                    <span
                      className={
                        d.hot
                          ? 'mt-0.5 block text-xs font-bold text-accent-ink'
                          : 'mt-0.5 block text-xs font-semibold text-muted'
                      }
                    >
                      {d.text}
                    </span>
                  </span>
                  <span className="shrink-0 text-[14px] font-extrabold tabular-nums">
                    {c.score}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-3">
        {topScore === null ? (
          <span className="inline-block rounded-md bg-warning-bg px-2.5 py-1.5 text-[12.5px] font-bold text-warning">
            빈 슬롯 · 발행 없음
          </span>
        ) : topScore >= minScore ? (
          <span className="inline-block rounded-md bg-accent-bg px-2.5 py-1.5 text-[12.5px] font-bold text-accent-ink">
            1위 · {minScore}점 이상 → 발행 대상
          </span>
        ) : (
          <span className="inline-block rounded-md bg-warning-bg px-2.5 py-1.5 text-[12.5px] font-bold text-warning">
            1위 {topScore}점 · 보류(빈 슬롯)
          </span>
        )}
      </div>
    </section>
  );
}
