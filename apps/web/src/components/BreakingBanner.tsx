'use client';

import Link from 'next/link';
import type { IssueCandidate } from '@/lib/types';

/** 속보(S) 후보를 대시보드 상단에 별도 영역으로 표시한다 (SI 8장). */
export default function BreakingBanner({
  items,
}: {
  items: IssueCandidate[];
}) {
  if (items.length === 0) return null;
  return (
    <section className="breaking-banner">
      <h2>속보</h2>
      <ul>
        {items.map((c) => (
          <li key={c.candidate_id}>
            <Link href={`/candidates/${c.candidate_id}`}>
              {c.keyword} — {c.breaking_reason ?? '속보 기준 충족'}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
