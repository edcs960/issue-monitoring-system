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
          <div className="site-inner">
            <Link href="/" className="brand">
              <span className="brand-mark" aria-hidden="true">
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
