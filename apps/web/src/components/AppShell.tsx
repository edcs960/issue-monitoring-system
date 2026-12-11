// 앱 셸 — 목업 v3 기준 고정 왼쪽 사이드바 + 모바일 하단 탭바.
// 데스크톱: 사이드바(IMS 마크, 번호 내비, 하단 자동 발행 상태 카드).
// 모바일(<md): 사이드바 숨김, 하단 탭바(순위/발행 큐/분석/설정).
// 로그인 페이지(/login)에서는 셸을 쓰지 않는다.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const NAV = [
  { n: '01', href: '/', label: '실시간 순위', match: (p: string) => p === '/' },
  {
    n: '02',
    href: '/candidates',
    label: '후보 상세',
    match: (p: string) => p.startsWith('/candidates'),
  },
  {
    n: '03',
    href: '/publish',
    label: '발행 큐·이력',
    match: (p: string) => p.startsWith('/publish'),
  },
  {
    n: '04',
    href: '/weekly',
    label: '주간 분석',
    match: (p: string) => p.startsWith('/weekly'),
  },
  {
    n: '05',
    href: '/sources',
    label: '소스 상태',
    match: (p: string) => p.startsWith('/sources'),
  },
  {
    n: '06',
    href: '/admin',
    label: '관리자 메뉴',
    match: (p: string) => p.startsWith('/admin'),
  },
];

const TABS = [
  { href: '/', label: '순위' },
  { href: '/publish', label: '발행 큐' },
  { href: '/weekly', label: '분석' },
  { href: '/admin', label: '설정' },
];

function nowKstHHMM(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return now.toISOString().slice(11, 16);
}

function withinHours(start: string, end: string, now: string): boolean {
  if (start <= end) return now >= start && now < end;
  return now >= start || now < end;
}

/** 하단 자동 발행 상태 카드. 운영 중 여부는 현재 KST 시각·일시중지 설정으로 정한다. */
function StatusCard({
  operatingStart,
  operatingEnd,
  paused,
}: {
  operatingStart: string;
  operatingEnd: string;
  paused: boolean;
}) {
  const [now, setNow] = useState('');
  useEffect(() => {
    setNow(nowKstHHMM());
  }, []);
  const running = !paused && now !== '' && withinHours(operatingStart, operatingEnd, now);
  const label = paused ? '일시중지됨' : running ? '운영 중' : '운영 시간 외';
  const dot = paused
    ? 'bg-warning'
    : running
      ? 'bg-accent'
      : 'bg-faint';
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3.5">
      <div className="text-[12px] font-semibold text-muted">자동 발행</div>
      <div className="mt-1 flex items-center gap-2 text-[13.5px] font-bold">
        <span className={`inline-block h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
        {label} · {operatingStart}–{operatingEnd}
      </div>
      <div className="mt-0.5 text-[12.5px] text-muted">발행: Kim · 어사이드 Routine</div>
    </div>
  );
}

export default function AppShell({
  children,
  topCandidateId,
  operatingStart,
  operatingEnd,
  publishPaused,
}: {
  children: React.ReactNode;
  /** '02 후보 상세' 내비 대상 — 현재 최상위 후보. 없으면 null. */
  topCandidateId: number | null;
  operatingStart: string;
  operatingEnd: string;
  publishPaused: boolean;
}) {
  const pathname = usePathname();
  if (pathname === '/login') {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col px-5 pb-6 pt-7 md:flex xl:w-[264px]">
        <Link href="/" className="flex items-center gap-2.5 no-underline">
          <span
            className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-ink text-[13px] font-extrabold tracking-[-0.02em] text-white"
            aria-hidden="true"
          >
            IMS
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-extrabold tracking-[-0.02em]">
              이슈 모니터링
            </span>
            <span className="block font-mono text-[11px] text-muted">v1.8 · 관리자</span>
          </span>
        </Link>
        <nav className="mt-9 flex flex-col gap-1" aria-label="주요 메뉴">
          {NAV.map((item) => {
            const href =
              item.href === '/candidates'
                ? topCandidateId !== null
                  ? `/candidates/${topCandidateId}`
                  : '/'
                : item.href;
            const active = item.match(pathname);
            return (
              <Link
                key={item.n}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={
                  active
                    ? 'flex items-center gap-3 rounded-lg bg-ink px-3.5 py-2.5 text-[14px] font-bold text-white no-underline'
                    : 'flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-[14px] font-semibold text-ink-soft no-underline hover:bg-surface-muted'
                }
              >
                <span
                  className={
                    active
                      ? 'font-mono text-[12px] text-white/60'
                      : 'font-mono text-[12px] text-faint'
                  }
                >
                  {item.n}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto pt-6">
          <StatusCard
            operatingStart={operatingStart}
            operatingEnd={operatingEnd}
            paused={publishPaused}
          />
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-5 pb-28 pt-6 md:px-8 md:pb-16 md:pt-8">
        <div className="mx-auto max-w-[1180px]">{children}</div>
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface md:hidden"
        aria-label="모바일 메뉴"
      >
        {TABS.map((t) => {
          const active =
            t.href === '/'
              ? pathname === '/'
              : pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? 'page' : undefined}
              className={
                active
                  ? 'flex-1 border-t-2 border-ink py-3 text-center text-[13.5px] font-extrabold text-ink no-underline'
                  : 'flex-1 border-t-2 border-transparent py-3 text-center text-[13.5px] font-semibold text-muted no-underline'
              }
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
