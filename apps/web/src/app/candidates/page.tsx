// 후보 목록. 점수순으로 보여주고, 행을 누르면 후보 상세로 간다.
// 수집된 후보가 아직 없으면 빈 상태를 보여준다.
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { CATEGORY_LABELS } from '@/lib/categories';
import type { IssueCandidate } from '@/lib/types';
import { formatKstHHMM } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function CandidatesPage() {
  const supabase = createClient();
  const { data: candidates } = await supabase
    .from('issue_candidate')
    .select('*')
    .order('score', { ascending: false })
    .limit(100);
  const list = (candidates ?? []) as IssueCandidate[];

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">수집된 이슈 후보 · 점수순</p>
          <h1>후보 목록</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/" className="btn shrink-0 no-underline">
            실시간 순위 보기
          </Link>
        </div>
      </div>

      <div className="card">
        {list.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-[15px] font-bold">아직 수집된 후보가 없습니다</p>
            <p className="mx-auto mt-2 max-w-[440px] text-[13.5px] leading-relaxed text-muted">
              수집이 돌아가면 이슈 후보가 여기에 쌓입니다. 소스 상태에서 지금
              수집 실행을 눌러 바로 모아볼 수도 있습니다.
            </p>
            <Link href="/sources" className="btn mt-5 inline-flex no-underline">
              소스 상태 보기
            </Link>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>순위</th>
                  <th>카테고리</th>
                  <th>키워드</th>
                  <th>점수</th>
                  <th>상태</th>
                  <th>발견 시각</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.candidate_id}>
                    <td className="tabular-nums">
                      {c.category_rank ? `${c.category_rank}위` : '—'}
                    </td>
                    <td className="whitespace-nowrap">
                      {CATEGORY_LABELS[c.category]}
                    </td>
                    <td>
                      <Link
                        href={`/candidates/${c.candidate_id}`}
                        className="font-[650] no-underline hover:underline"
                      >
                        {c.keyword}
                      </Link>
                    </td>
                    <td className="tabular-nums">{c.score}</td>
                    <td className="whitespace-nowrap">{c.status}</td>
                    <td className="whitespace-nowrap font-mono text-[13px]">
                      {formatKstHHMM(c.first_seen_at) ?? '—'}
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
