// 변경 이력 "이 값으로 복원" 버튼 (목업 UI-06). 확인을 거친 뒤
// POST /api/admin/config/restore 를 호출하고 페이지를 새로고침한다.
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RestoreHistoryButton({
  historyId,
  configKey,
  oldValueLabel,
}: {
  historyId: number;
  configKey: string;
  oldValueLabel: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function restore() {
    if (
      !window.confirm(
        `[${configKey}] 이전값(${oldValueLabel})으로 복원할까요?\n복원도 변경 이력에 새로 기록됩니다.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/config/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ history_id: historyId }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `복원 실패 (${res.status})`);
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={restore}
        title={error ?? undefined}
      >
        {busy ? '복원 중…' : '이 값으로 복원'}
      </button>
      {error && (
        <span className="mt-0.5 block text-xs text-danger">{error}</span>
      )}
    </span>
  );
}
