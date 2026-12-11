import Link from 'next/link';
import './globals.css';
import SiteNav from '@/components/SiteNav';

export const metadata = {
  title: '실시간 이슈 모니터링',
  description: '카테고리별 실시간 순위 · 발행 큐 · 주간 분석 대시보드',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body>
        <header className="site">
          <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-7 px-6 max-[720px]:h-auto max-[720px]:min-h-14 max-[720px]:flex-wrap max-[720px]:gap-3 max-[720px]:px-4 max-[720px]:py-2">
            <Link
              href="/"
              className="flex items-center gap-2.5 whitespace-nowrap text-[15px] font-[750] tracking-[-0.02em] no-underline"
            >
              <span
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-md bg-ink text-[13px] font-extrabold text-white"
                aria-hidden="true"
              >
                이
              </span>
              실시간 이슈 모니터링
            </Link>
            <SiteNav />
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
