// UI-05 소스 상태. 기존 6개 + AI·기술 소스별 최근 수집·장애·on/off 상태.
// 소스 상태는 collect_log·source.last_error 실데이터 기준이다.
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import CollectNowButton from '@/components/CollectNowButton';
import SourceToggle from '@/components/SourceToggle';
import {
  classifySourceError,
  formatIntervalMinutes,
  sourceStatusLabel,
} from '@/lib/sources';
import { formatKstHHMM } from '@/lib/time';
import type { SourceStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function SourcesPage() {
  const supabase = createClient();
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [{ data: sources }, { data: failures }] = await Promise.all([
    supabase.from('source').select('*').order('source_id'),
    supabase
      .from('collect_log')
      .select('source_id, error_message')
      .eq('status', 'FAILED')
      .gte('started_at', dayAgo),
  ]);

  const list = (sources ?? []) as SourceStatus[];
  const classified = list.map((s) => ({
    ...s,
    health: classifySourceError(s.last_error),
  }));
  const healthyCount = classified.filter((s) => s.health.kind === 'healthy').length;
  const restricted = classified.filter((s) => s.health.kind === 'restricted');
  const keyMissing = classified.filter((s) => s.health.kind === 'key-missing');

  const failedCount = (failures ?? []).length;
  const failedCodes = Array.from(
    new Set(
      (failures ?? []).flatMap((f) => {
        const m = /\b(404|403|429|500|502|503)\b/.exec(f.error_message ?? '');
        return m ? [m[1]] : [];
      }),
    ),
  );

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">최근 수집 기록 기준</p>
          <h1>소스 상태</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex whitespace-nowrap rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] font-bold text-ink-soft">
            정상 {healthyCount} · 제한 {restricted.length} · 키 미설정{' '}
            {keyMissing.length}
          </span>
          <CollectNowButton />
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
        <div className="bg-surface px-5 py-4">
          <div className="text-[12.5px] font-semibold text-muted">정상</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {healthyCount}
          </div>
        </div>
        <div className="bg-surface px-5 py-4">
          <div className="text-[12.5px] font-semibold text-muted">제한·차단</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {restricted.length}
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">
            {restricted.length > 0
              ? restricted
                  .map(
                    (s) =>
                      `${s.name}${s.health.code ? ` ${s.health.code}` : ''}`,
                  )
                  .join(' · ')
              : '없음'}
          </div>
        </div>
        <div className="bg-surface px-5 py-4">
          <div className="text-[12.5px] font-semibold text-muted">키 미설정</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {keyMissing.length}
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">
            {keyMissing.length > 0
              ? keyMissing.map((s) => s.name).join(' · ')
              : '없음'}
          </div>
        </div>
        <div className="bg-surface px-5 py-4">
          <div className="text-[12.5px] font-semibold text-muted">최근 실패 (24h)</div>
          <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] tabular-nums">
            {failedCount}
          </div>
          <div className="mt-1.5 text-[12.5px] text-muted">
            {failedCodes.length > 0
              ? `${failedCodes.join(' · ')} · 재시도 3회 후 실패`
              : failedCount > 0
                ? '재시도 3회 후 실패'
                : '실패 없음'}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>키워드 급상승으로 속보 판정하기</h2>
        <p className="text-[14px] leading-relaxed text-ink-soft">
          구글 트렌드 수집이 막혀 있어, 속보 급상승은 네이트 실시간 검색어
          신규 진입·3계단 이상 상승 또는 네이버 데이터랩 검색량 급등(전일
          대비 +50% 이상)으로 판정합니다. 네이버 속보 표시와 30분 내 주요
          매체 3곳 동시 보도 기준은 그대로입니다.
        </p>
      </div>

      <div className="card">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="m-0">수집기 {list.length}개</h2>
          <span className="text-xs text-muted">
            소스를 끄면 순위·속보 판정에서 제외
          </span>
        </div>
        {list.length === 0 ? (
          <p className="text-sm text-muted">
            등록된 소스가 없습니다. 소스 목록을 적용하면 13개 소스(네이버
            숏텐츠, 네이버 뉴스 많이 본 뉴스, 네이버 데이터랩, 네이버 뉴스
            검색, 다음 검색, 네이트 실시간 검색어, 유튜브 인기 급상승,
            디마툴즈·트렌드위젯, GitHub Trending, MCP 서버 디렉터리, 모델·API
            릴리스 노트, 기술 블로그·커뮤니티, Product Hunt)가 등록됩니다.
            구글 트렌드는 수집이 막혀 있어 등록되지 않습니다.
          </p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>소스</th>
                  <th>주기</th>
                  <th>최근 수집</th>
                  <th>상태</th>
                  <th>on/off</th>
                </tr>
              </thead>
              <tbody>
                {classified.map((s) => {
                  const label = sourceStatusLabel(s.health.kind, s.health.code);
                  return (
                    <tr key={s.source_id}>
                      <td className="font-[650]">{s.name}</td>
                      <td className="whitespace-nowrap">
                        {formatIntervalMinutes(s.check_interval_minutes)}
                      </td>
                      <td className="whitespace-nowrap font-mono text-[13px]">
                        {formatKstHHMM(s.last_collected_at) ?? '—'}
                      </td>
                      <td>
                        <span
                          className={
                            s.health.kind === 'healthy'
                              ? 'inline whitespace-nowrap rounded bg-accent-bg px-2 py-1 text-[11px] font-[750] leading-none tracking-[0.06em] text-accent-ink'
                              : s.health.kind === 'key-missing'
                                ? 'inline whitespace-nowrap rounded border border-line bg-surface px-2 py-1 text-[11px] font-[750] leading-none tracking-[0.06em] text-muted'
                                : 'inline whitespace-nowrap rounded bg-warning-bg px-2 py-1 text-[11px] font-[750] leading-none tracking-[0.06em] text-warning'
                          }
                          title={s.last_error ?? undefined}
                        >
                          {label}
                        </span>
                      </td>
                      <td>
                        <SourceToggle
                          sourceId={s.source_id}
                          initialEnabled={s.enabled}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[13px] text-muted">
          수집은 백그라운드로 진행되며, 결과는 최근 수집 시각에서
          확인하세요. <Link href="/admin">관리자 메뉴</Link>의 스케줄 표에서
          수집 실행 시각을 바꿀 수 있습니다.
        </p>
      </div>
    </>
  );
}
