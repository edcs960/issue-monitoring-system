import Link from 'next/link';
import './globals.css';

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
          <strong>실시간 이슈 모니터링</strong>
          <nav>
            <Link href="/">대시보드 (UI-01)</Link>
            <Link href="/publish">발행 큐·이력 (UI-03)</Link>
            <Link href="/weekly">주간 분석 (UI-04)</Link>
            <Link href="/sources">소스 상태 (UI-05)</Link>
            <Link href="/admin">관리자 메뉴 (UI-06)</Link>
            <Link href="/login">로그인</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
