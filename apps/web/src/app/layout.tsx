import './globals.css';
import AppShell from '@/components/AppShell';
import { createClient } from '@/lib/supabase/server';

export const metadata = {
  title: '실시간 이슈 모니터링',
  description: '카테고리별 실시간 순위 · 발행 큐 · 주간 분석 대시보드',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = createClient();
  // 사이드바 하단 상태 카드용 운영 설정 (읽기 실패 시 기본값).
  const { data: configRows } = await supabase
    .from('config')
    .select('config_key, config_value')
    .in('config_key', ['operating_start', 'operating_end', 'publish_paused']);
  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) config[row.config_key] = row.config_value;
  const operatingStart =
    typeof config.operating_start === 'string' ? config.operating_start : '07:00';
  const operatingEnd =
    typeof config.operating_end === 'string' ? config.operating_end : '23:00';
  const publishPaused = config.publish_paused === true;

  return (
    <html lang="ko">
      <body>
        <AppShell
          operatingStart={operatingStart}
          operatingEnd={operatingEnd}
          publishPaused={publishPaused}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
