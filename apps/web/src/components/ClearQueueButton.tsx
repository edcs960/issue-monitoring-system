// 발행 큐 비우기 버튼 (목업 UI-03). 확인을 거친 뒤
// POST /api/publish-jobs/clear-queue 를 호출한다. QUEUED 작업만
// 보류(HOLD)로 바꾸고, 진행 중·발행 완료 작업은 건드리지 않는다.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ClearQueueButton({
  queuedCount,
}: {
  queuedCount: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function clearQueue() {
    if (
      !window.confirm(
        `대기 중인 발행 작업 ${queuedCount}건을 모두 취소할까요?\n취소된 작업은 보류(HOLD)로 바뀌고, 진행 중·발행 완료 작업은 건드리지 않습니다.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/publish-jobs/clear-queue', {
        method: 'POST',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `큐 비우기 실패 (${res.status})`);
        return;
      }
      setNotice(`대기 중인 작업 ${body?.cancelled ?? 0}건을 취소했습니다.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button
        type="button"
        className="btn btn-danger"
        disabled={busy || queuedCount === 0}
        onClick={clearQueue}
      >
        {busy ? '비우는 중…' : `큐 비우기 (${queuedCount})`}
      </button>
      {error && (
        <span className="mt-0.5 block text-xs text-danger">{error}</span>
      )}
      {notice && <span className="mt-0.5 block text-xs">{notice}</span>}
    </span>
  );
}
