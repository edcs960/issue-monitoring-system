import Link from 'next/link';
import type { IssueCandidate } from '@/lib/types';
import type { Category } from '@/lib/types';
import { URGENCY_LABELS } from '@/lib/categories';

const SCORE_BASE =
  'shrink-0 text-[13px] font-[750] tabular-nums text-ink-soft';

function scoreClass(score: number): string {
  if (score >= 60) return `${SCORE_BASE} text-accent-ink`;
  if (score >= 40) return `${SCORE_BASE} text-warning`;
  return SCORE_BASE;
}

export default function CategoryColumn({
  category,
  label,
  hint,
  candidates,
}: {
  category: Category;
  label: string;
  hint: string;
  candidates: IssueCandidate[];
}) {
  return (
    <section className="column" data-category={category}>
      <div className="mb-0.5 flex items-baseline justify-between gap-2">
        <h2>{label}</h2>
        <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-muted">
          {candidates.length}개
        </span>
      </div>
      <p className="mb-2.5 text-xs text-muted">{hint}</p>
      {candidates.length === 0 ? (
        <p className="border border-dashed border-line px-1 pb-[14px] pt-[18px] text-center text-sm text-muted">
          아직 후보가 없습니다.
        </p>
      ) : (
        <ol>
          {candidates.map((c, i) => (
            <li key={c.candidate_id} className={c.is_breaking ? 'breaking' : ''}>
              <Link href={`/candidates/${c.candidate_id}`}>
                <span className="rank">{i + 1}</span>
                <span className="item-body">
                  <span className="keyword">{c.keyword}</span>
                  <span className="mt-[3px] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    {c.is_breaking && (
                      <span className="text-[11px] font-extrabold tracking-[0.08em] text-danger">
                        속보
                      </span>
                    )}
                    <span>{URGENCY_LABELS[c.urgency] ?? c.urgency}</span>
                    {c.rank_delta !== null && c.rank_delta !== 0 && (
                      <span
                        className={
                          c.rank_delta > 0
                            ? 'font-bold text-success'
                            : 'font-bold text-danger'
                        }
                      >
                        {c.rank_delta > 0 ? '▲' : '▼'}
                        {Math.abs(c.rank_delta)}
                      </span>
                    )}
                    {c.source_count > 0 && (
                      <span>{c.source_count}개 소스</span>
                    )}
                  </span>
                </span>
                <span className={scoreClass(c.score)}>{c.score}점</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
