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
      <div className="detail-head">
        <h1>{c.keyword}</h1>
        <div className="detail-badges">
          <span className="badge badge-brand">
            {CATEGORY_LABELS[c.category]}
          </span>
          <span className="badge badge-muted">
            {URGENCY_LABELS[c.urgency] ?? c.urgency}
          </span>
          {c.is_breaking && <span className="badge badge-danger">속보</span>}
          {c.sensitive_flag && (
            <span className="badge badge-warning">민감 이슈</span>
          )}
          <span className="badge badge-muted">{c.status}</span>
        </div>
      </div>

      <div className="card">
        <div className="score-total">
          <span className="big-score">{c.score}점</span>
        </div>
        {c.score_detail && (
          <div className="score-bars">
            {SCORE_BARS.map((b) => {
              const value = c.score_detail![b.key];
              return (
                <div className="score-bar-row" key={b.key}>
                  <div className="bar-label">
                    <span>{b.label}</span>
                    <span>
                      {value} / {b.max}
                    </span>
                  </div>
                  <div className="score-bar-track">
                    <div
                      className="score-bar-fill"
                      style={{ width: `${Math.min(100, (value / b.max) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">순위</div>
            <div className="stat-value">
              {c.category_rank ?? '-'}위
              {c.rank_delta !== null && c.rank_delta !== 0
                ? ` (${c.rank_delta > 0 ? '▲' : '▼'}${Math.abs(c.rank_delta)})`
                : ''}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">확인된 소스</div>
            <div className="stat-value">{c.source_count}개</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">속보</div>
            <div className="stat-value">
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
        <div className="form-actions">
          <form action={hold}>
            <button type="submit" className="btn">
              이 후보 보류하기
            </button>
          </form>
        </div>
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
                <span className="meta">({row.signal.discovered_at})</span>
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
