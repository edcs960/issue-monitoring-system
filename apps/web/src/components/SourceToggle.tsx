// 소스 on/off 토글 (목업 UI-05). PATCH /api/sources/[id] 로
// source.enabled를 바꾼다. 수집기(collect)는 enabled=true인 소스만 읽는다.
'use client';

import { useState } from 'react';
import ToggleSwitch from '@/components/ToggleSwitch';

export default function SourceToggle({
  sourceId,
  initialEnabled,
}: {
  sourceId: string;
  initialEnabled: boolean;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !enabled;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/sources/${encodeURIComponent(sourceId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `변경 실패 (${res.status})`);
        return;
      }
      setEnabled(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <ToggleSwitch
        on={enabled}
        disabled={busy}
        onToggle={toggle}
        label={`${sourceId} 수집 ${enabled ? '끄기' : '켜기'}`}
      />
      {error && (
        <span className="max-w-[140px] text-right text-[11px] text-danger">{error}</span>
      )}
    </span>
  );
}
