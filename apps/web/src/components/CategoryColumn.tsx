import Link from 'next/link';
import type { IssueCandidate } from '@/lib/types';
import type { Category } from '@/lib/types';
import { URGENCY_LABELS } from '@/lib/categories';

function scoreClass(score: number): string {
  if (score >= 60) return 'score high';
  if (score >= 40) return 'score mid';
  return 'score';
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
      <div className="column-head">
        <h2>{label}</h2>
        <span className="column-count">{candidates.length}개</span>
      </div>
      <p className="column-hint">{hint}</p>
      {candidates.length === 0 ? (
        <p className="empty">아직 후보가 없습니다.</p>
      ) : (
        <ol>
          {candidates.map((c, i) => (
            <li key={c.candidate_id} className={c.is_breaking ? 'breaking' : ''}>
              <Link href={`/candidates/${c.candidate_id}`}>
                <span className="rank">{i + 1}</span>
                <span className="item-body">
                  <span className="keyword">{c.keyword}</span>
                  <span className="meta">
                    {c.is_breaking && (
                      <span className="badge badge-danger">속보</span>
                    )}
                    <span>{URGENCY_LABELS[c.urgency] ?? c.urgency}</span>
                    {c.rank_delta !== null && c.rank_delta !== 0 && (
                      <span
                        className={
                          c.rank_delta > 0 ? 'delta-up' : 'delta-down'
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
