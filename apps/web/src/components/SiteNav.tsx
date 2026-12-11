'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/', label: '대시보드 (UI-01)' },
  { href: '/publish', label: '발행 큐·이력 (UI-03)' },
  { href: '/weekly', label: '주간 분석 (UI-04)' },
  { href: '/sources', label: '소스 상태 (UI-05)' },
  { href: '/admin', label: '관리자 메뉴 (UI-06)' },
  { href: '/login', label: '로그인' },
];

/** 상단 내비게이션. 현재 페이지에만 active 표시를 붙인다 (표시용). */
export default function SiteNav() {
  const pathname = usePathname();
  return (
    <nav>
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={
            pathname === l.href ||
            (l.href !== '/' && pathname.startsWith(l.href))
              ? 'active'
              : undefined
          }
          aria-current={
            pathname === l.href ? 'page' : undefined
          }
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
