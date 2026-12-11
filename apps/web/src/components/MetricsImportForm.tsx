// 지표 수동 입력 (목업 UI-04, API-09 대체 수단).
// 최근 발행 글 목록에 방문자·애드포스트 수익을 입력해
// POST /api/metrics/import 로 적재한다. 관리자 세션으로 적재한다.
'use client';

import { useState } from 'react';

export interface MetricsPost {
  post_id: number;
  category: string;
  url: string;
  published_at: string;
  visitors: number | null;
  adpost_revenue: number | null;
}

export default function MetricsImportForm({ posts }: { posts: MetricsPost[] }) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, { visitors: string; adpost: string }>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [results, setResults] = useState<Record<number, string>>({});

  function draftFor(p: MetricsPost) {
    return (
      drafts[p.post_id] ?? {
        visitors: p.visitors === null ? '' : String(p.visitors),
        adpost: p.adpost_revenue === null ? '' : String(p.adpost_revenue),
      }
    );
  }

  async function save(p: MetricsPost) {
    const d = draftFor(p);
    const visitors = d.visitors === '' ? undefined : Number(d.visitors);
    const adpost = d.adpost === '' ? undefined : Number(d.adpost);
    if (
      (visitors !== undefined && (Number.isNaN(visitors) || visitors < 0)) ||
      (adpost !== undefined && (Number.isNaN(adpost) || adpost < 0))
    ) {
      setResults((r) => ({ ...r, [p.post_id]: '0 이상 숫자로 입력해주세요.' }));
      return;
    }
    setBusyId(p.post_id);
    try {
      const res = await fetch('/api/metrics/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          post_id: p.post_id,
          visitors,
          adpost_revenue: adpost,
        }),
      });
      const body = await res.json().catch(() => null);
      setResults((r) => ({
        ...r,
        [p.post_id]: res.ok
          ? '저장되었습니다.'
          : (body?.error ?? `저장 실패 (${res.status})`),
      }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0">지표 수동 입력</h2>
        <button type="button" className="btn" onClick={() => setOpen((o) => !o)}>
          {open ? '닫기' : '지표 수동 입력'}
        </button>
      </div>
      {open &&
        (posts.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            아직 발행된 글이 없습니다. 글이 발행되면 여기에 목록이 나옵니다.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted">
              네이버 통계·애드포스트에서 읽은 숫자를 글별로 저장합니다. 기본은
              Muse가 브라우저로 읽어 저장하는 것이고, 수동 입력은 직접
              입력하는 방법입니다.
            </p>
            <div className="table-scroll mt-3">
              <table>
                <thead>
                  <tr>
                    <th>발행일</th>
                    <th>카테고리</th>
                    <th>글 URL</th>
                    <th>방문자</th>
                    <th>애드포스트 수익</th>
                    <th>저장</th>
                  </tr>
                </thead>
                <tbody>
                  {posts.map((p) => {
                    const d = draftFor(p);
                    return (
                      <tr key={p.post_id}>
                        <td className="whitespace-nowrap">
                          {new Date(p.published_at).toLocaleDateString('ko-KR')}
                        </td>
                        <td>{p.category}</td>
                        <td>
                          <a href={p.url} target="_blank" rel="noreferrer">
                            {p.url}
                          </a>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            value={d.visitors}
                            onChange={(e) =>
                              setDrafts((x) => ({
                                ...x,
                                [p.post_id]: { ...draftFor(p), visitors: e.target.value },
                              }))
                            }
                            aria-label={`글 #${p.post_id} 방문자`}
                            className="m-0 w-[110px] px-2.5 py-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            value={d.adpost}
                            onChange={(e) =>
                              setDrafts((x) => ({
                                ...x,
                                [p.post_id]: { ...draftFor(p), adpost: e.target.value },
                              }))
                            }
                            aria-label={`글 #${p.post_id} 애드포스트 수익`}
                            className="m-0 w-[110px] px-2.5 py-1.5 text-right tabular-nums"
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn"
                            disabled={busyId === p.post_id}
                            onClick={() => save(p)}
                          >
                            {busyId === p.post_id ? '저장 중…' : '저장'}
                          </button>
                          {results[p.post_id] && (
                            <span className="ml-2 text-xs text-muted">
                              {results[p.post_id]}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ))}
    </div>
  );
}
