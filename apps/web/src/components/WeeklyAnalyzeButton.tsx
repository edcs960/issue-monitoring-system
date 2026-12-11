// 주간 분석 실행 버튼 (목업 UI-04).
// POST /api/admin/weekly-analyze 는 invoke_edge_function('weekly-analyze')을 부른다.
// pg_net 호출이 비동기라 성공 응답은 "요청 접수"이며, 실제 분석 결과는
// 주간 분석 목록에서 확인해야 한다는 점을 함께 보여준다.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function WeeklyAnalyzeButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/weekly-analyze', { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          body?.error
            ? `분석 실행 실패: ${body.error}${body?.hint ? ` (${body.hint})` : ''}`
            : `분석 실행 실패 (${res.status})`,
        );
        return;
      }
      setNotice(
        `분석 요청을 보냈습니다${body?.request_id ? ` (요청 #${body.request_id})` : ''}. ` +
          '결과는 주간 분석 목록에서 확인하세요. ' +
          'Edge Functions가 배포되지 않았다면 실제 분석은 실패합니다.',
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy}
        onClick={run}
      >
        {busy ? '분석 요청 중…' : '분석 실행'}
      </button>
      {error && (
        <span className="mt-2 block max-w-[320px] rounded-md border border-[#f3c6c0] bg-danger-bg px-3 py-2.5 text-[13px] text-danger">
          {error}
        </span>
      )}
      {notice && (
        <span className="mt-2 block max-w-[320px] text-[13px] text-muted">{notice}</span>
      )}
    </span>
  );
}
