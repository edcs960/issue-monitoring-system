'use client';

import { useState } from 'react';

/** 자동 발행 일시중지/재개 (API-06, 킬 스위치). */
export default function KillSwitch({ paused }: { paused: boolean }) {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(paused);

  async function toggle() {
    setBusy(true);
    const res = await fetch('/api/publish/pause', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paused: !state }),
    });
    if (res.ok) setState(!state);
    setBusy(false);
  }

  return (
    <button
      onClick={toggle}
      disabled={busy}
      className={state ? 'kill-switch resume' : 'kill-switch'}
    >
      {state ? '자동 발행 재개하기' : '자동 발행 일시중지'}
    </button>
  );
}
