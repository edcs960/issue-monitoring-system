// UI-06 관리자 메뉴. 발행 주기·발행 수·최소 점수·속보 주기·중복 시간·
// 운영 시간대·카테고리 가중치·소스 on/off 조절, 변경 이력 조회. 관리자 인증 필수.
// 변경은 이력 기록 후 다음 주기부터 적용되며 진행 중 작업에는 소급하지 않는다.
// 아래쪽 "스케줄 실행 시간 관리"(ScheduleManager)는 config 값과 별개로
// pg_cron 잡 7개의 실행 시각을 바꾼다 (0005 마이그레이션, API-14/15).
import { createClient } from '@/lib/supabase/server';
import ScheduleManager from '@/components/ScheduleManager';
import RestoreHistoryButton from '@/components/RestoreHistoryButton';

export const dynamic = 'force-dynamic';

const FIELDS = [
  { key: 'publish_interval_minutes', label: '일반 발행 주기 (분)', min: 30, max: 120, def: 60 },
  { key: 'per_category_count', label: '카테고리별 발행 수', min: 1, max: 3, def: 1 },
  { key: 'hourly_cap', label: '시간당 전체 발행 상한', min: 1, max: 15, def: 5 },
  { key: 'min_score', label: '발행 최소 점수', min: 0, max: 100, def: 60 },
  { key: 'breaking_check_minutes', label: '속보 체크 주기 (분)', min: 5, max: 30, def: 10 },
  { key: 'duplicate_window_hours', label: '중복 체크 시간', min: 1, max: 24, def: 6 },
  { key: 'operating_start', label: '운영 시작 (HH:MM)', min: null, max: null, def: '07:00' },
  { key: 'operating_end', label: '운영 종료 (HH:MM)', min: null, max: null, def: '23:00' },
] as const;

export default async function AdminPage() {
  const supabase = createClient();
  const { data: configRows } = await supabase.from('config').select('*');
  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) config[row.config_key] = row.config_value;
  const { data: history } = await supabase
    .from('config_history')
    .select('*')
    .order('changed_at', { ascending: false })
    .limit(50);

  async function save(formData: FormData) {
    'use server';
    const { createClient: createServerClient } = await import(
      '@/lib/supabase/server'
    );
    const sb = createServerClient();
    for (const f of FIELDS) {
      const raw = formData.get(f.key);
      if (raw === null) continue;
      const value =
        f.min !== null ? Number(raw) : String(raw);
      if (f.min !== null && (Number.isNaN(value as number) || (value as number) < f.min || (value as number) > f.max!)) {
        continue; // 범위 밖 값은 저장하지 않는다 (SI 6.2)
      }
      const { data: prev } = await sb
        .from('config')
        .select('config_value')
        .eq('config_key', f.key)
        .single();
      await sb.from('config').upsert({
        config_key: f.key,
        config_value: value,
        updated_at: new Date().toISOString(),
      });
      await sb.from('config_history').insert({
        config_key: f.key,
        old_value: prev?.config_value ?? null,
        new_value: value,
        changed_by: 'admin',
      });
    }
  }

  return (
    <>
      <h1>관리자 메뉴</h1>
      <div className="card">
        <form action={save}>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-5 gap-y-1">
            {FIELDS.map((f) => (
              <label key={f.key}>
                {f.label}
                {f.min !== null ? (
                  <span className="text-[12.5px] font-medium text-faint">
                    {' '}
                    ({f.min}~{f.max})
                  </span>
                ) : (
                  ''
                )}
                <input
                  name={f.key}
                  type={f.min !== null ? 'number' : 'text'}
                  defaultValue={String(config[f.key] ?? f.def)}
                />
              </label>
            ))}
          </div>
          <div className="mt-4">
            <button type="submit" className="btn btn-primary">
              저장 (다음 주기부터 적용)
            </button>
          </div>
        </form>
      </div>
      <ScheduleManager />
      <div className="card">
        <h2>변경 이력</h2>
        {history && history.length > 0 ? (
          <div className="table-scroll">
            <table>
            <thead>
              <tr>
                <th>항목</th>
                <th>이전값</th>
                <th>새값</th>
                <th>변경자</th>
                <th>시각</th>
                <th>복원</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h: Record<string, unknown>) => (
                <tr key={String(h.history_id)}>
                  <td>{String(h.config_key)}</td>
                  <td>{JSON.stringify(h.old_value)}</td>
                  <td>{JSON.stringify(h.new_value)}</td>
                  <td>{String(h.changed_by ?? '')}</td>
                  <td>{String(h.changed_at)}</td>
                  <td>
                    {h.old_value === null ? (
                      <span className="text-xs text-muted">복원 불가 (이전값 없음)</span>
                    ) : (
                      <RestoreHistoryButton
                        historyId={Number(h.history_id)}
                        configKey={String(h.config_key)}
                        oldValueLabel={JSON.stringify(h.old_value)}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted">변경 이력이 없습니다.</p>
        )}
      </div>
    </>
  );
}
