import Link from 'next/link';
import type { IssueCandidate } from '@/lib/types';
import { URGENCY_LABELS } from '@/lib/categories';

export default function CategoryColumn({
  label,
  candidates,
}: {
  label: string;
  candidates: IssueCandidate[];
}) {
  return (
    <section className="column">
      <h2>{label}</h2>
      {candidates.length === 0 ? (
        <p className="empty">아직 후보가 없습니다.</p>
      ) : (
        <ol>
          {candidates.map((c, i) => (
            <li key={c.candidate_id} className={c.is_breaking ? 'breaking' : ''}>
              <Link href={`/candidates/${c.candidate_id}`}>
                <span className="rank">{i + 1}</span>
                <span className="keyword">{c.keyword}</span>
                <span className="score">{c.score}점</span>
                <span className="meta">
                  {URGENCY_LABELS[c.urgency] ?? c.urgency}
                  {c.rank_delta !== null && c.rank_delta !== 0
                    ? ` · ${c.rank_delta > 0 ? '▲' : '▼'}${Math.abs(c.rank_delta)}`
                    : ''}
                  {c.source_count > 0 ? ` · ${c.source_count}개 소스` : ''}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
