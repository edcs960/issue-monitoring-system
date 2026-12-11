// UI-02 후보 상세. 왜 뜨는지·초안 미리보기·출처 신호·총점·발행 판정.
// 총점 막대의 만점은 관리자 설정 가중치(기본 30·30·20·20)를 따른다.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CATEGORIES, CATEGORY_LABELS, URGENCY_LABELS } from '@/lib/categories';
import { resolveScoreWeights } from '@/lib/scoring';
import type { IssueCandidate } from '@/lib/types';
import { formatKstHHMM } from '@/lib/time';

export const dynamic = 'force-dynamic';

/** 세부 점수 항목 (SI 5.2). 막대 만점은 가중치 설정값이다. */
const SCORE_BARS = [
  { key: 'freshness', label: '신선도', weightKey: 'freshness' },
  { key: 'rise', label: '상승세', weightKey: 'rise' },
  { key: 'fit', label: '적합도', weightKey: 'fit' },
  { key: 'saturation', label: '포화도(역점수)', weightKey: 'saturation' },
] as const;

function formatHours(hours: number): string {
  if (hours < 1) return `발견 후 ${Math.max(1, Math.round(hours * 60))}분`;
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m === 0 ? `발견 후 ${h}시간` : `발견 후 ${h}시간 ${m}분`;
}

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
    .select(
      'signal:signal_id (source_id, source_url, keyword, rank_value, metric_value, discovered_at)',
    )
    .eq('candidate_id', c.candidate_id);
  // Supabase는 다대일 조인을 배열로 추론하므로 실제 형태(단일 객체)로 캐스팅한다.
  type SourceLink = {
    signal: {
      source_id: string;
      source_url: string | null;
      keyword: string;
      rank_value: number | null;
      metric_value: number | null;
      discovered_at: string;
    };
  };
  const links = (linkRows ?? []) as unknown as SourceLink[];

  // 이 후보의 최신 초안 (publish_job에 저장된 draft_title/draft_body).
  const { data: draftJob } = await supabase
    .from('publish_job')
    .select('job_id, status, draft_title, draft_body, created_at')
    .eq('candidate_id', c.candidate_id)
    .or('draft_title.not.is.null,draft_body.not.is.null')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  // 관리자 설정: 발행 최소 점수 + 점수 가중치 (막대 만점용).
  const { data: configRows } = await supabase
    .from('config')
    .select('config_key, config_value')
    .in('config_key', ['min_score', 'score_weights', 'category_score_weights']);
  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) config[row.config_key] = row.config_value;
  const minScore = typeof config.min_score === 'number' ? config.min_score : 60;
  const weights = resolveScoreWeights(
    config.score_weights,
    config.category_score_weights,
    c.category,
  );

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

  async function changeCategory(formData: FormData) {
    'use server';
    const next = String(formData.get('category') ?? '');
    if (!CATEGORIES.some((cat) => cat.id === next)) return;
    const { createClient: createServerClient } = await import(
      '@/lib/supabase/server'
    );
    const sb = createServerClient();
    const { data: current } = await sb
      .from('issue_candidate')
      .select('score_detail')
      .eq('candidate_id', c.candidate_id)
      .single();
    const detail =
      current?.score_detail && typeof current.score_detail === 'object'
        ? { ...(current.score_detail as Record<string, unknown>) }
        : {};
    // 수동 지정이면 적합도 만점 처리된다 (스코어링 fitScore).
    // 순위는 다음 순위 산정에서 다시 매긴다.
    await sb
      .from('issue_candidate')
      .update({
        category: next,
        category_rank: null,
        score_detail: { ...detail, manual_category: true },
      })
      .eq('candidate_id', c.candidate_id);
  }

  const inputs = (c.score_detail?.inputs ?? {}) as Record<
    string,
    number | string | Record<string, number>
  >;
  const hoursSince =
    typeof inputs.hoursSinceFirstSeen === 'number' ? inputs.hoursSinceFirstSeen : null;
  const sourceCount =
    typeof inputs.sourceCount === 'number' ? inputs.sourceCount : c.source_count;
  const keywordMatches =
    typeof inputs.keywordMatches === 'number' ? inputs.keywordMatches : null;
  const sourceField =
    typeof inputs.sourceField === 'string' ? inputs.sourceField : null;
  const ownPosts =
    typeof inputs.ownPostsLast6h === 'number' ? inputs.ownPostsLast6h : null;
  const competing =
    typeof inputs.competingItemsLast6h === 'number' ? inputs.competingItemsLast6h : null;

  const barNotes: Record<string, string> = {
    freshness:
      hoursSince !== null ? formatHours(hoursSince) : '발견 시각 기준',
    rise: `소스 ${sourceCount}개`,
    fit:
      keywordMatches !== null
        ? `핵심 키워드 ${keywordMatches}개 · ${
            sourceField === 'match'
              ? '분야 일치'
              : sourceField === 'mismatch'
                ? '분야 불일치'
                : '분야 미확인'
          }`
        : '키워드 사전 기준',
    saturation:
      ownPosts !== null && competing !== null
        ? `우리 글 ${ownPosts}건 · 경쟁 글 ${competing}건`
        : '최근 6시간 기준',
  };

  const isTop = c.category_rank === 1;
  const meetsScore = c.score >= minScore;
  const lastPublished = c.last_published_at
    ? new Date(c.last_published_at).getTime()
    : null;
  const duplicateWithin6h =
    lastPublished !== null && Date.now() - lastPublished < 6 * 60 * 60 * 1000;
  const checks = [
    {
      label: '카테고리 1위',
      ok: isTop,
      value: isTop ? '충족' : c.category_rank ? `${c.category_rank}위` : '순위 없음',
    },
    {
      label: `발행 최소 점수 ${minScore}점`,
      ok: meetsScore,
      value: `${c.score}점`,
    },
    {
      label: '최근 6시간 동일 내용',
      ok: !duplicateWithin6h,
      value: duplicateWithin6h ? '있음' : '없음',
    },
    {
      label: '민감·미확인 플래그',
      ok: !c.sensitive_flag,
      value: c.sensitive_flag ? '있음' : '없음',
    },
    {
      label: '속보 기준',
      ok: c.is_breaking,
      value: c.is_breaking ? (c.breaking_reason ?? '충족') : '—',
    },
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            UI-02 · 후보 상세 · 실시간 순위 › {CATEGORY_LABELS[c.category]}
          </p>
          <h1>{c.keyword}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <form action={changeCategory} className="flex items-center gap-2">
            <select
              name="category"
              defaultValue={c.category}
              aria-label="카테고리 변경"
              className="m-0 w-auto px-2.5 py-2 text-[13.5px]"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
            <button type="submit" className="btn shrink-0">
              카테고리 변경
            </button>
          </form>
          <form action={hold}>
            <button type="submit" className="btn shrink-0">
              보류
            </button>
          </form>
          <Link href="/publish" className="btn btn-primary shrink-0 no-underline">
            발행 큐로 보기
          </Link>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
        <span className="rounded border border-line bg-surface px-2 py-1 font-bold text-ink-soft">
          {CATEGORY_LABELS[c.category]}
        </span>
        {c.is_breaking && (
          <span className="rounded bg-ink px-2 py-1 font-extrabold tracking-[0.06em] text-white">
            S · 속보
          </span>
        )}
        <span className="rounded bg-accent-bg px-2 py-1 font-bold text-accent-ink">
          {c.status}
        </span>
        <span className="text-muted">
          candidate #{c.candidate_id} · 첫 발견 {formatKstHHMM(c.first_seen_at) ?? '—'} ·
          갱신 {formatKstHHMM(c.updated_at) ?? '—'}
        </span>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <div className="card">
            <h2>왜 뜨는지</h2>
            <p className="text-[14.5px] leading-relaxed text-ink-soft">
              {c.reason ?? '이유 정보가 아직 없습니다.'}
            </p>
            <div className="mt-4 border-t border-line-soft pt-4">
              <div className="text-[12.5px] font-semibold text-muted">
                제목 초안 · Muse
              </div>
              <p className="mt-1.5 text-[16px] font-bold leading-snug tracking-[-0.01em]">
                {draftJob?.draft_title ?? c.title ?? '제목 초안이 아직 없습니다.'}
              </p>
            </div>
          </div>

          <div className="card">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="m-0">초안 본문 미리보기</h2>
              <span className="text-xs text-muted">
                {draftJob ? 'Muse 작성 · WRITING 완료' : '초안 없음'}
              </span>
            </div>
            {draftJob?.draft_body ? (
              <>
                <div className="whitespace-pre-wrap rounded-lg border border-line bg-surface-muted px-4 py-3.5 text-[14px] leading-relaxed">
                  {draftJob.draft_body}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded border border-line bg-surface px-2.5 py-1 text-[12px] font-semibold text-ink-soft">
                    핵심 팩트 → 배경 → 해석
                  </span>
                  <span className="rounded border border-line bg-surface px-2.5 py-1 text-[12px] font-semibold text-ink-soft">
                    출처 {links.length}개
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted">
                  작업 #{draftJob.job_id} · {draftJob.status} ·{' '}
                  {formatKstHHMM(draftJob.created_at) ?? ''}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted">
                {draftJob
                  ? '제목 초안만 준비되어 있고 본문 초안은 아직 없습니다.'
                  : '아직 준비된 초안이 없습니다.'}
              </p>
            )}
          </div>

          <div className="card">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="m-0">출처 · 근거 신호</h2>
              <span className="text-xs text-muted">확인 소스 {links.length}개</span>
            </div>
            {links.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>소스</th>
                      <th>순위 · 지표</th>
                      <th>발견 시각</th>
                      <th>링크</th>
                    </tr>
                  </thead>
                  <tbody>
                    {links.map((row, i) => (
                      <tr key={i}>
                        <td className="font-[650]">{row.signal.source_id}</td>
                        <td>
                          {row.signal.rank_value !== null
                            ? `${row.signal.rank_value}위`
                            : '—'}
                          {row.signal.metric_value !== null
                            ? ` · ${row.signal.metric_value}`
                            : ''}
                        </td>
                        <td className="whitespace-nowrap">
                          {formatKstHHMM(row.signal.discovered_at) ?? '—'}
                        </td>
                        <td>
                          {row.signal.source_url ? (
                            <a
                              href={row.signal.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-accent-ink"
                            >
                              원문 링크
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">연결된 출처 신호가 없습니다.</p>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="m-0">총점</h2>
              <span className="font-mono text-xs text-muted">score_detail</span>
            </div>
            <div className="mb-5 flex items-baseline gap-2">
              <span className="text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">
                {c.score}
              </span>
              <span className="text-[15px] font-semibold text-muted">/ 100</span>
            </div>
            {c.score_detail ? (
              <div className="space-y-4">
                {SCORE_BARS.map((b) => {
                  const value = c.score_detail![b.key];
                  const max = weights[b.weightKey];
                  return (
                    <div key={b.key} className="text-[13px]">
                      <div className="mb-[5px] flex justify-between font-semibold text-ink-soft">
                        <span>{b.label}</span>
                        <span className="tabular-nums text-muted">
                          {value} / {max}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{
                            width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-[12.5px] text-muted">{barNotes[b.key]}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted">세부 점수가 아직 없습니다.</p>
            )}
          </div>

          <div className="card">
            <h2>발행 판정</h2>
            <ul className="m-0 list-none p-0">
              {checks.map((chk) => (
                <li
                  key={chk.label}
                  className="flex items-center justify-between gap-3 border-t border-line-soft py-2.5 text-[13.5px] first:border-t-0"
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <span
                      className={
                        chk.ok ? 'font-extrabold text-accent-ink' : 'font-bold text-faint'
                      }
                      aria-hidden="true"
                    >
                      {chk.ok ? '✓' : '·'}
                    </span>
                    {chk.label}
                  </span>
                  <span className="whitespace-nowrap text-muted">{chk.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
