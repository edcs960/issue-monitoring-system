// FAILED 발행 작업 수동 재시도 버튼 (목업 UI-03). 확인을 거친 뒤
// POST /api/publish-jobs/{id}/retry 를 호출한다. 재시도하면 시도 횟수가
// 0으로 초기화되어 어사이드가 처음부터 다시 가져간다.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RetryJobButton({ jobId }: { jobId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    if (
      !window.confirm(
        `작업 #${jobId}을(를) 다시 큐에 넣어 재시도할까요?\n시도 횟수가 0으로 초기화됩니다.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/publish-jobs/${jobId}/retry`, {
        method: 'POST',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `재시도 실패 (${res.status})`);
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button type="button" className="btn" disabled={busy} onClick={retry}>
        {busy ? '재시도 중…' : '재시도'}
      </button>
      {error && (
        <span className="mt-0.5 block text-xs text-danger">{error}</span>
      )}
    </span>
  );
}
