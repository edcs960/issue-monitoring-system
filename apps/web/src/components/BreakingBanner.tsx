// 속보 배너 (목업 UI-01). 속보(S) 후보가 있으면 검은 배너,
// 없으면 점선 빈 상태('현재 속보 없음 · 마지막 체크 · 다음 체크').
import Link from 'next/link';
import type { IssueCandidate } from '@/lib/types';

export default function BreakingBanner({
  items,
  lastCheckLabel,
  nextCheckLabel,
}: {
  items: IssueCandidate[];
  /** 마지막 속보 체크 시각 (KST 'HH:MM'), 알 수 없으면 null. */
  lastCheckLabel: string | null;
  /** 다음 속보 체크 시각 (KST 'HH:MM'), 알 수 없으면 null. */
  nextCheckLabel: string | null;
}) {
  if (items.length === 0) {
    return (
      <div className="mb-5 rounded-lg border border-dashed border-line bg-surface px-5 py-4 text-[14px] text-muted">
        <span className="mr-2 font-bold text-ink-soft">현재 속보 없음</span>
        {lastCheckLabel ? (
          <span>
            마지막 체크 {lastCheckLabel}
            {nextCheckLabel ? ` · 다음 체크 ${nextCheckLabel}` : ''}
          </span>
        ) : (
          <span>마지막 체크 확인 필요</span>
        )}
      </div>
    );
  }
  const top = items[0];
  return (
    <section className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-ink px-5 py-4 text-white">
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded border border-white/40 px-2 py-1 text-[12px] font-extrabold tracking-[0.08em]">
        S · 속보
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={`/candidates/${top.candidate_id}`}
          className="block truncate text-[16px] font-extrabold tracking-[-0.01em] text-white no-underline hover:underline"
        >
          {top.keyword}
        </Link>
        <p className="mt-0.5 truncate text-[13px] text-white/70">
          {top.breaking_reason ?? '속보 기준 충족'}
          {items.length > 1 ? ` · 외 ${items.length - 1}건` : ''}
        </p>
      </div>
      <Link
        href="/publish"
        className="shrink-0 text-[13.5px] font-bold text-white underline underline-offset-4"
      >
        발행 큐에서 보기 →
      </Link>
    </section>
  );
}
