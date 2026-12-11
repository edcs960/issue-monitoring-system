// UI-03 발행 큐·이력. 일반 1위/속보 작업, 60점 미만 보류·빈 슬롯,
// 제외·실패 사유, 글 URL, 일시중지 스위치.
// 발행 자체는 어사이드 Routine이 큐 API를 읽어 수행하고, 결과는
// POST /api/publish-jobs/{id}/complete 로 되돌려받는다.
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import KillSwitch from '@/components/KillSwitch';
import ClearQueueButton from '@/components/ClearQueueButton';
import RetryJobButton from '@/components/RetryJobButton';
import { CATEGORIES, CATEGORY_LABELS } from '@/lib/categories';
import type { PublishJob } from '@/lib/types';
import { currentHourStartIso, formatKstHHMM, nowKstHHMM } from '@/lib/time';

export const dynamic = 'force-dynamic';

/** 작업 상태를 조용한 텍스트 라벨로 표시한다 (표시용 매핑, 로직 변경 없음). */
const BADGE_BASE =
  'inline whitespace-nowrap rounded px-2 py-1 text-[11px] font-[750] leading-none tracking-[0.06em]';

function statusBadge(status: string): string {
  switch (status) {
    case 'PUBLISHED':
      return `${BADGE_BASE} bg-accent-bg text-accent-ink`;
    case 'PUBLISHING':
      return `${BADGE_BASE} bg-ink text-white`;
    case 'QUEUED':
    case 'WRITING':
      return `${BADGE_BASE} border border-line bg-surface text-ink-soft`;
    case 'FAILED':
      return `${BADGE_BASE} bg-warning-bg text-warning`;
    case 'HOLD':
      return `${BADGE_BASE} bg-warning-bg text-warning`;
    default:
      return `${BADGE_BASE} border border-line bg-surface text-muted`;
  }
}

function slotBadge(status: string, score: number | null): string {
  if (status === 'HOLD' && score !== null) return `HOLD · ${score}점`;
  return status;
}

export default async function PublishPage() {
  const supabase = createClient();
  const { data: jobs } = await supabase
    .from('publish_job')
    .select('*, candidate:issue_candidate(keyword, category, score)')
    .order('created_at', { ascending: false })
    .limit(100);
  const { data: config } = await supabase
    .from('config')
    .select('config_key, config_value')
    .in('config_key', ['publish_paused', 'hourly_cap']);

  const list = (jobs ?? []) as PublishJob[];
  const queuedCount = list.filter((j) => j.status === 'QUEUED').length;
  const configMap: Record<string, unknown> = {};
  for (const row of config ?? []) configMap[row.config_key] = row.config_value;
  const hourlyCap = typeof configMap.hourly_cap === 'number' ? configMap.hourly_cap : 5;

  // 이번 시간 회차 슬롯: 현재 KST 시간에 만들어진 작업을 카테고리별로.
  const hourStart = currentHourStartIso();
  const hourLabel = nowKstHHMM().slice(0, 2);
  const slotByCategory = new Map<string, PublishJob>();
  for (const j of list) {
    const cat = j.candidate?.category;
    if (!cat || j.created_at < hourStart) continue;
    if (!slotByCategory.has(cat)) slotByCategory.set(cat, j);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            UI-03 · NEW → RANKED → QUEUED → WRITING → PUBLISHING → PUBLISHED
          </p>
          <h1>발행 큐·이력</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] font-bold text-ink-soft">
            시간당 최대 {hourlyCap}개 · 지터 5–15분
          </span>
          <ClearQueueButton queuedCount={queuedCount} />
          <KillSwitch paused={configMap.publish_paused === true} />
        </div>
      </div>

      <div className="card">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="m-0 text-[16px]">{hourLabel}:00 회차 슬롯</h2>
          <span className="text-xs text-muted">
            카테고리별 1위 · 최대 {hourlyCap}개
          </span>
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-5">
          {CATEGORIES.map((cat) => {
            const job = slotByCategory.get(cat.id);
            return (
              <div key={cat.id} className="bg-surface px-4 py-3.5">
                <div className="text-[12.5px] font-semibold text-muted">{cat.label}</div>
                <div className="mt-2">
                  {job ? (
                    <span className={statusBadge(job.status)}>
                      {slotBadge(job.status, job.candidate?.score ?? null)}
                    </span>
                  ) : (
                    <span className="text-[12.5px] font-semibold text-faint">빈 슬롯</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2>발행 큐·이력</h2>
        {list.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-[15px] font-bold">발행 큐가 비어 있습니다</p>
            <p className="mx-auto mt-2 max-w-[440px] text-[13.5px] leading-relaxed text-muted">
              1위·60점 이상 후보나 속보가 생기면 여기에 쌓이고, 어사이드
              Routine이 차례로 발행합니다.
            </p>
            <Link href="/" className="btn mt-5 inline-flex no-underline">
              실시간 순위 보기
            </Link>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>시각</th>
                  <th>경로</th>
                  <th>카테고리</th>
                  <th>제목</th>
                  <th>점수</th>
                  <th>상태</th>
                  <th>URL · 사유</th>
                </tr>
              </thead>
              <tbody>
                {list.map((j) => (
                  <tr key={j.job_id}>
                    <td className="whitespace-nowrap font-mono text-[13px]">
                      {formatKstHHMM(j.created_at) ?? '—'}
                    </td>
                    <td className="whitespace-nowrap">
                      {j.job_type === 'BREAKING' ? '속보' : '일반 1위'}
                    </td>
                    <td className="whitespace-nowrap">
                      {j.candidate ? CATEGORY_LABELS[j.candidate.category] : '—'}
                    </td>
                    <td>
                      <Link
                        href={`/candidates/${j.candidate_id}`}
                        className="font-[650] no-underline hover:underline"
                      >
                        {j.draft_title ?? j.candidate?.keyword ?? `#${j.candidate_id}`}
                      </Link>
                    </td>
                    <td className="tabular-nums">
                      {j.candidate?.score ?? '—'}
                    </td>
                    <td>
                      <span className={statusBadge(j.status)}>{j.status}</span>
                    </td>
                    <td>
                      {j.result_url ? (
                        <a href={j.result_url} target="_blank" rel="noreferrer">
                          {j.result_url.replace(/^https?:\/\//, '').slice(0, 40)}
                        </a>
                      ) : j.status === 'FAILED' ? (
                        <span>
                          <span className="block text-[13px] text-danger">
                            재시도 {j.attempts}회 실패 · 운영자 확인 필요
                          </span>
                          <span className="mt-1.5 block">
                            <RetryJobButton jobId={j.job_id} />
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted">{j.error_message ?? '—'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="mt-5 text-[13px] leading-relaxed text-muted">
        API-13으로 URL이 보고되어야 PUBLISHED로 바뀝니다. 3회 실패한 작업은
        FAILED로 두고 자동 재발행하지 않습니다. 잘못 발행한 글은 9.5 롤백
        절차로 30분 안에 비공개 또는 삭제합니다.
      </p>
    </>
  );
}
