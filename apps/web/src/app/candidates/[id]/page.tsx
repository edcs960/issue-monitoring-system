// UI-02 후보 상세. 총점·세부 점수, 소스 수, 출처, 속보 기준·중복 여부, 보류 버튼.
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CATEGORY_LABELS, URGENCY_LABELS } from '@/lib/categories';
import type { IssueCandidate } from '@/lib/types';

export const dynamic = 'force-dynamic';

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
      <h1>{c.keyword}</h1>
      <div className="card">
        <p>
          카테고리: {CATEGORY_LABELS[c.category]} · 긴급도:{' '}
          {URGENCY_LABELS[c.urgency] ?? c.urgency} · 상태: {c.status}
        </p>
        <p>
          총점: <strong>{c.score}점</strong>
          {c.score_detail
            ? ` (신선도 ${c.score_detail.freshness} · 상승세 ${c.score_detail.rise} · 적합도 ${c.score_detail.fit} · 포화도 ${c.score_detail.saturation})`
            : ''}
        </p>
        <p>확인된 소스: {c.source_count}개</p>
        <p>순위: {c.category_rank ?? '-'}위
          {c.rank_delta !== null && c.rank_delta !== 0
            ? ` (${c.rank_delta > 0 ? '▲' : '▼'}${Math.abs(c.rank_delta)})`
            : ''}
        </p>
        <p>속보: {c.is_breaking ? `예 — ${c.breaking_reason ?? ''}` : '아니오'}</p>
        <p>민감 이슈: {c.sensitive_flag ? '예 (자동 발행 보류 대상)' : '아니오'}</p>
        <p>왜 뜨는지: {c.reason ?? '—'}</p>
        <p>
          최근 발행: {c.last_published_at ?? '없음'}
          {c.dedup_key ? ` · 중복 키: ${c.dedup_key}` : ''}
        </p>
        <form action={hold}>
          <button type="submit">이 후보 보류하기</button>
        </form>
      </div>
      <div className="card">
        <h2>출처</h2>
        {links.length > 0 ? (
          <ul>
            {links.map((row, i) => (
              <li key={i}>
                {row.signal.source_url ? (
                  <a href={row.signal.source_url} target="_blank" rel="noreferrer">
                    {row.signal.source_id} — {row.signal.keyword}
                  </a>
                ) : (
                  `${row.signal.source_id} — ${row.signal.keyword}`
                )}{' '}
                ({row.signal.discovered_at})
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">연결된 출처 신호가 없습니다.</p>
        )}
      </div>
    </>
  );
}
