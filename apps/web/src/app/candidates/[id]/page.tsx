// UI-02 후보 상세. 총점·세부 점수, 소스 수, 출처, 속보 기준·중복 여부, 보류 버튼.
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CATEGORY_LABELS, URGENCY_LABELS } from '@/lib/categories';
import type { IssueCandidate } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** 세부 점수 항목별 만점 (SI v1.5 5.2: 신선도 30 · 상승세 30 · 적합도 20 · 포화도 20). */
const SCORE_BARS = [
  { key: 'freshness', label: '신선도', max: 30 },
  { key: 'rise', label: '상승세', max: 30 },
  { key: 'fit', label: '적합도', max: 20 },
  { key: 'saturation', label: '포화도', max: 20 },
] as const;

export default async function CandidatePage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createClient();
  const { data: candidate } = await supabase
    .from('issue_candidate')
    .select('*')
    .eq('candidate_id', Number(params.id))
    .single();
  if (!candidate) notFound();
  const c = candidate as IssueCandidate;

  const { data: linkRows } = await supabase
    .from('candidate_signal')
    .select('signal:signal_id (source_id, source_url, keyword, discovered_at)')
    .eq('candidate_id', c.candidate_id);
  // Supabase는 다대일 조인을 배열로 추론하므로 실제 형태(단일 객체)로 캐스팅한다.
  type SourceLink = {
    signal: {
      source_id: string;
      source_url: string | null;
      keyword: string;
      discovered_at: string;
    };
  };
  const links = (linkRows ?? []) as unknown as SourceLink[];

  // 이 후보의 최신 초안 (publish_job에 저장된 draft_title/draft_body).
  // 초안이 있는 가장 최근 작업 하나만 보여준다. 초안 본문은 시스템이
  // 준비한 내용 그대로이며, 이 화면에서는 새로 만들지 않는다.
  const { data: draftJob } = await supabase
    .from('publish_job')
    .select('job_id, status, draft_title, draft_body, created_at')
    .eq('candidate_id', c.candidate_id)
    .or('draft_title.not.is.null,draft_body.not.is.null')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  async function hold() {
    'use server';
    const { createClient: createServerClient } = await import(
      '@/lib/supabase/server'
    );
    const sb = createServerClient();
    await sb
      .from('issue_candidate')
      .update({ status: 'HOLD' })
      .eq('candidate_id', c.candidate_id);
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <h1 className="m-0 border-b-0 pb-0">{c.keyword}</h1>
        <div className="flex flex-wrap gap-3.5 pt-2">
          <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-accent-ink">
            {CATEGORY_LABELS[c.category]}
          </span>
          <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-muted">
            {URGENCY_LABELS[c.urgency] ?? c.urgency}
          </span>
          {c.is_breaking && (
            <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-danger">
              속보
            </span>
          )}
          {c.sensitive_flag && (
            <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-warning">
              민감 이슈
            </span>
          )}
          <span className="inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-muted">
            {c.status}
          </span>
        </div>
      </div>

      <div className="card">
        <div className="mb-4 flex items-baseline gap-2.5">
          <span className="text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
            {c.score}점
          </span>
        </div>
        {c.score_detail && (
          <div className="mb-[18px] grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-x-5 gap-y-2.5">
            {SCORE_BARS.map((b) => {
              const value = c.score_detail![b.key];
              return (
                <div className="text-[13px]" key={b.key}>
                  <div className="mb-[5px] flex justify-between font-semibold text-ink-soft">
                    <span>{b.label}</span>
                    <span className="tabular-nums text-muted">
                      {value} / {b.max}
                    </span>
                  </div>
                  <div className="h-1 overflow-hidden rounded-full bg-line-soft">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${Math.min(100, (value / b.max) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="my-1 mb-[18px] grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
          <div className="rounded-md border border-line bg-surface px-3.5 py-3">
            <div className="text-[11px] font-[750] tracking-[0.08em] text-muted">
              순위
            </div>
            <div className="text-[22px] font-extrabold leading-[1.3] tracking-[-0.02em] tabular-nums">
              {c.category_rank ?? '-'}위
              {c.rank_delta !== null && c.rank_delta !== 0
                ? ` (${c.rank_delta > 0 ? '▲' : '▼'}${Math.abs(c.rank_delta)})`
                : ''}
            </div>
          </div>
          <div className="rounded-md border border-line bg-surface px-3.5 py-3">
            <div className="text-[11px] font-[750] tracking-[0.08em] text-muted">
              확인된 소스
            </div>
            <div className="text-[22px] font-extrabold leading-[1.3] tracking-[-0.02em] tabular-nums">
              {c.source_count}개
            </div>
          </div>
          <div className="rounded-md border border-line bg-surface px-3.5 py-3">
            <div className="text-[11px] font-[750] tracking-[0.08em] text-muted">
              속보
            </div>
            <div className="text-[22px] font-extrabold leading-[1.3] tracking-[-0.02em] tabular-nums">
              {c.is_breaking ? '예' : '아니오'}
            </div>
          </div>
        </div>
        <dl className="kv">
          <dt>카테고리</dt>
          <dd>{CATEGORY_LABELS[c.category]}</dd>
          <dt>긴급도</dt>
          <dd>{URGENCY_LABELS[c.urgency] ?? c.urgency}</dd>
          <dt>상태</dt>
          <dd>{c.status}</dd>
          <dt>속보 사유</dt>
          <dd>{c.is_breaking ? c.breaking_reason ?? '속보 기준 충족' : '—'}</dd>
          <dt>민감 이슈</dt>
          <dd>{c.sensitive_flag ? '예 (자동 발행 보류 대상)' : '아니오'}</dd>
          <dt>왜 뜨는지</dt>
          <dd>{c.reason ?? '—'}</dd>
          <dt>최근 발행</dt>
          <dd>
            {c.last_published_at ?? '없음'}
            {c.dedup_key ? ` · 중복 키: ${c.dedup_key}` : ''}
          </dd>
        </dl>
        <div className="mt-4">
          <form action={hold}>
            <button type="submit" className="btn">
              이 후보 보류하기
            </button>
          </form>
        </div>
      </div>
      <div className="card">
        <h2>발행 초안</h2>
        {draftJob ? (
          <>
            {draftJob.draft_title ? (
              <p className="text-[17px] font-bold leading-snug tracking-[-0.01em]">
                {draftJob.draft_title}
              </p>
            ) : null}
            {draftJob.draft_body ? (
              <div className="mt-3 max-h-[320px] overflow-auto whitespace-pre-wrap rounded-md border border-line bg-surface-muted px-3.5 py-3 text-[13.5px] leading-relaxed">
                {draftJob.draft_body}
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">
                제목 초안만 준비되어 있고 본문 초안은 아직 없습니다.
              </p>
            )}
            <p className="mt-2 text-xs text-muted">
              작업 #{draftJob.job_id} · {draftJob.status} ·{' '}
              {new Date(draftJob.created_at).toLocaleString('ko-KR')}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">아직 준비된 초안이 없습니다.</p>
        )}
      </div>
      <div className="card">
        <h2>출처</h2>
        {links.length > 0 ? (
          <ul className="source-list">
            {links.map((row, i) => (
              <li key={i}>
                {row.signal.source_url ? (
                  <a href={row.signal.source_url} target="_blank" rel="noreferrer">
                    {row.signal.source_id} — {row.signal.keyword}
                  </a>
                ) : (
                  `${row.signal.source_id} — ${row.signal.keyword}`
                )}
                <span className="mt-[3px] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                  ({row.signal.discovered_at})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">연결된 출처 신호가 없습니다.</p>
        )}
      </div>
    </>
  );
}
