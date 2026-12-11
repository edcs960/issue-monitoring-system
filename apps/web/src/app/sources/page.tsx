// UI-05 소스 상태. 기존 6개 + AI·기술 소스별 최근 수집·장애·on/off 상태.
import { createClient } from '@/lib/supabase/server';
import CollectNowButton from '@/components/CollectNowButton';
import type { SourceStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function SourcesPage() {
  const supabase = createClient();
  const { data: sources } = await supabase
    .from('source')
    .select('*')
    .order('source_id');

  const list = (sources ?? []) as SourceStatus[];

  return (
    <>
      <h1>소스 상태</h1>
      <div className="card">
        <CollectNowButton />
        <p className="mt-2 text-sm text-muted">
          스케줄을 기다리지 않고 지금 바로 수집을 실행합니다. 수집은 백그라운드로
          진행되며, 결과는 아래 최근 수집 시각과 수집 로그에서 확인하세요.
        </p>
      </div>
      <div className="card">
        {list.length === 0 ? (
          <p className="text-sm text-muted">
            등록된 소스가 없습니다. 마이그레이션 0002_seed_sources.sql을 실행하면
            11개 소스(구글 트렌드, 네이버 숏텐츠, 네이버 뉴스 많이 본 뉴스, 네이버
            데이터랩, 유튜브 인기 급상승, 디마툴즈·트렌드위젯, GitHub Trending,
            MCP 서버 디렉터리, 모델·API 릴리스 노트, 기술 블로그·커뮤니티,
            Product Hunt)가 등록됩니다.
          </p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>소스</th>
                  <th>종류</th>
                  <th>상태</th>
                  <th>주기(분)</th>
                  <th>최근 수집</th>
                  <th>최근 오류</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.source_id}>
                    <td className="font-[650]">{s.name}</td>
                    <td>{s.kind}</td>
                    <td>
                      <span
                        className={
                          s.enabled
                            ? 'inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-success'
                            : 'inline whitespace-nowrap text-[11px] font-[750] leading-none tracking-[0.06em] text-muted'
                        }
                      >
                        {s.enabled ? 'on' : 'off'}
                      </span>
                    </td>
                    <td className="font-mono text-[13px]">
                      {s.check_interval_minutes}
                    </td>
                    <td>{s.last_collected_at ?? '—'}</td>
                    <td className={s.last_error ? 'text-danger' : undefined}>
                      {s.last_error ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
