// Supabase Realtime 구독: issue_candidate / ranking_snapshot 변경 시
// 대시보드를 새로고침한다 (SI NFR-001, 신호 수신 즉시 자동 갱신).
// 구독 상태를 목업의 'Realtime 연결됨' 칩으로 함께 보여준다.
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function RealtimeRefresh() {
  const router = useRouter();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('ranking-updates')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'issue_candidate' },
        () => router.refresh(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ranking_snapshot' },
        () => router.refresh(),
      )
      .subscribe((status) => setConnected(status === 'SUBSCRIBED'));
    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);

  return (
    <span
      className={
        connected
          ? 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-accent-bg px-2.5 py-1.5 text-[12.5px] font-bold text-accent-ink'
          : 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-surface-muted px-2.5 py-1.5 text-[12.5px] font-bold text-muted'
      }
    >
      <span
        className={
          connected
            ? 'inline-block h-1.5 w-1.5 rounded-full bg-accent'
            : 'inline-block h-1.5 w-1.5 rounded-full bg-faint'
        }
        aria-hidden="true"
      />
      {connected ? 'Realtime 연결됨' : 'Realtime 연결 중…'}
    </span>
  );
}
