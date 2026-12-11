// 지금 수집 실행 버튼 (목업 UI-05). 확인 없이 바로 호출한다.
// POST /api/admin/collect 는 invoke_edge_function('collect')을 부른다.
// pg_net 호출이 비동기라 성공 응답은 "요청 접수"이며, 실제 수집 결과는
// collect_log·소스 상태에서 확인해야 한다는 점을 함께 보여준다.
// 동기 실패(Edge Function 미배포·시크릿 미설정 등)는 에러로 드러낸다.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CollectNowButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function runCollect() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/collect', { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          body?.error
            ? `수집 실행 실패: ${body.error}${body?.hint ? ` (${body.hint})` : ''}`
            : `수집 실행 실패 (${res.status})`,
        );
        return;
      }
      setNotice(
        `수집 요청을 보냈습니다${body?.request_id ? ` (요청 #${body.request_id})` : ''}. ` +
          '결과는 소스 상태의 최근 수집 시각과 수집 로그에서 확인하세요. ' +
          'Edge Functions가 배포되지 않았다면 실제 수집은 실패합니다.',
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={runCollect}
      >
        {busy ? '수집 요청 중…' : '지금 수집 실행'}
      </button>
      {error && (
        <p className="mt-3 rounded-md border border-[#f3c6c0] bg-danger-bg px-3 py-2.5 text-[13.5px] text-danger [overflow-wrap:anywhere]">
          {error}
        </p>
      )}
      {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}
    </div>
  );
}
