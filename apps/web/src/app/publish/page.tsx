// UI-03 발행 큐·이력. 일반 1위/속보 작업, 60점 미만 보류·빈 슬롯,
// 제외·실패 사유, 글 URL, 일시중지 스위치.
// 발행 자체는 어사이드 Routine이 큐 API를 읽어 수행하고, 결과는
// POST /api/publish-jobs/{id}/complete 로 되돌려받는다.
import { createClient } from '@/lib/supabase/server';
import KillSwitch from '@/components/KillSwitch';
import ClearQueueButton from '@/components/ClearQueueButton';
import RetryJobButton from '@/components/RetryJobButton';
import type { PublishJob } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** 작업 상태를 조용한 텍스트 라벨로 표시한다 (표시용 매핑, 로직 변경 없음). */
const BADGE_BASE =
  'inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em]';

function statusBadge(status: string): string {
  switch (status) {
    case 'PUBLISHED':
      return `${BADGE_BASE} text-success`;
    case 'QUEUED':
    case 'WRITING':
    case 'PUBLISHING':
      return `${BADGE_BASE} text-accent-ink`;
    case 'FAILED':
      return `${BADGE_BASE} text-danger`;
    default:
      return `${BADGE_BASE} text-muted`;
  }
}

function typeBadge(jobType: string): string {
  return jobType === 'BREAKING'
    ? `${BADGE_BASE} text-danger`
    : `${BADGE_BASE} text-muted`;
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
    .select('config_value')
    .eq('config_key', 'publish_paused')
    .single();

  const list = (jobs ?? []) as PublishJob[];
  const queuedCount = list.filter((j) => j.status === 'QUEUED').length;

  return (
    <>
      <h1>발행 큐·이력</h1>
      <div className="card">
        <div className="flex flex-wrap items-center gap-3">
          <KillSwitch paused={config?.config_value === true} />
          <ClearQueueButton queuedCount={queuedCount} />
        </div>
        <p className="text-sm text-muted">
          발행은 어사이드 Routine이 큐를 읽어 네이버 블로그에 올린다.
          어사이드는 작업을 가져갈 때 claim, 끝나면 complete API로 결과를 보고한다.
        </p>
      </div>
      <div className="card">
        {list.length === 0 ? (
          <p className="text-sm text-muted">발행 작업이 없습니다.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>작업</th>
                  <th>구분</th>
                  <th>상태</th>
                  <th>초안 제목</th>
                  <th>결과 URL / 사유</th>
                  <th>시도</th>
                  <th>작업</th>
                </tr>
              </thead>
              <tbody>
                {list.map((j) => (
                  <tr key={j.job_id}>
                    <td>
                      <span className="font-[650]">
                        #{j.job_id} · {j.candidate?.keyword ?? j.candidate_id}
                      </span>
                      {j.candidate && (
                        <span className="mt-0.5 block text-xs text-muted">
                          {j.candidate.category} · {j.candidate.score}점
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={typeBadge(j.job_type)}>{j.job_type}</span>
                    </td>
                    <td>
                      <span className={statusBadge(j.status)}>{j.status}</span>
                    </td>
                    <td>{j.draft_title ?? '—'}</td>
                    <td>
                      {j.result_url ? (
                        <a href={j.result_url} target="_blank" rel="noreferrer">
                          {j.result_url}
                        </a>
                      ) : (
                        j.error_message ?? '—'
                      )}
                    </td>
                    <td className="font-mono text-[13px]">{j.attempts}</td>
                    <td>
                      {j.status === 'FAILED' ? (
                        <RetryJobButton jobId={j.job_id} />
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
