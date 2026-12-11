// UI-06 관리자 메뉴. 발행 주기·발행 수·최소 점수·속보 주기·중복 시간·
// 운영 시간대·점수 가중치·카테고리별 가중치 조절, 변경 이력 조회. 관리자 인증 필수.
// 변경은 이력 기록 후 다음 주기부터 적용되며 진행 중 작업에는 소급하지 않는다.
// 아래쪽 "DB 스케줄 실행 시간"(ScheduleManager)는 config 값과 별개로
// pg_cron 잡 7개의 실행 시각을 바꾼다 (0005 마이그레이션, API-14/15).
import { createClient } from '@/lib/supabase/server';
import ScheduleManager from '@/components/ScheduleManager';
import RestoreHistoryButton from '@/components/RestoreHistoryButton';
import ScoreWeightsEditor from '@/components/ScoreWeightsEditor';
import CategoryWeightsEditor from '@/components/CategoryWeightsEditor';
import {
  DEFAULT_CATEGORY_SCORE_WEIGHTS,
  DEFAULT_SCORE_WEIGHTS,
  type CategoryScoreWeights,
  type ScoreWeights,
} from '@/lib/adminConfig';

export const dynamic = 'force-dynamic';

const FIELDS = [
  { key: 'publish_interval_minutes', label: '일반 발행 주기', unit: '분', min: 30, max: 120, def: 60 },
  { key: 'per_category_count', label: '카테고리별 발행 수', unit: '개', min: 1, max: 3, def: 1 },
  { key: 'min_score', label: '발행 최소 점수', unit: '점', min: 0, max: 100, def: 60 },
  { key: 'breaking_check_minutes', label: '속보 체크 주기', unit: '분', min: 5, max: 30, def: 10 },
  { key: 'duplicate_window_hours', label: '중복 체크 시간', unit: '시간', min: 1, max: 24, def: 6 },
] as const;

function isScoreWeights(v: unknown): v is ScoreWeights {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    ['freshness', 'rise', 'fit', 'saturation'].every(
      (k) => typeof o[k] === 'number',
    ) &&
    (['freshness', 'rise', 'fit', 'saturation'] as const).reduce(
      (a, k) => a + (o[k] as number),
      0,
    ) === 100
  );
}

function isCategoryScoreWeights(v: unknown): v is CategoryScoreWeights {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const entries = Object.entries(v as Record<string, unknown>);
  return entries.length > 0 && entries.every(([, row]) => isScoreWeights(row));
}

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

  const hourlyCap = typeof config.hourly_cap === 'number' ? config.hourly_cap : 5;
  const scoreWeights = isScoreWeights(config.score_weights)
    ? (config.score_weights as ScoreWeights)
    : { ...DEFAULT_SCORE_WEIGHTS };
  const categoryScoreWeights = isCategoryScoreWeights(config.category_score_weights)
    ? (config.category_score_weights as CategoryScoreWeights)
    : JSON.parse(JSON.stringify(DEFAULT_CATEGORY_SCORE_WEIGHTS)) as CategoryScoreWeights;

  async function save(formData: FormData) {
    'use server';
    const { createClient: createServerClient } = await import(
      '@/lib/supabase/server'
    );
    const sb = createServerClient();
    const keys = [
      ...FIELDS.map((f) => f.key),
      'operating_start',
      'operating_end',
    ] as const;
    for (const key of keys) {
      const raw = formData.get(key);
      if (raw === null) continue;
      const field = FIELDS.find((f) => f.key === key);
      const value = field ? Number(raw) : String(raw);
      if (
        field &&
        (Number.isNaN(value as number) ||
          (value as number) < field.min ||
          (value as number) > field.max)
      ) {
        continue; // 범위 밖 값은 저장하지 않는다 (SI 6.2)
      }
      if (!field && !/^\d{2}:\d{2}$/.test(String(raw))) continue;
      const { data: prev } = await sb
        .from('config')
        .select('config_value')
        .eq('config_key', key)
        .single();
      await sb.from('config').upsert({
        config_key: key,
        config_value: value,
        updated_at: new Date().toISOString(),
      });
      await sb.from('config_history').insert({
        config_key: key,
        old_value: prev?.config_value ?? null,
        new_value: value,
        changed_by: 'admin',
      });
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">UI-06 · 설정은 다음 수집·발행 주기부터 적용</p>
          <h1>관리자 메뉴</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex whitespace-nowrap rounded-md bg-accent-bg px-2.5 py-1.5 text-[12.5px] font-bold text-accent-ink">
            관리자 인증됨
          </span>
          <button type="reset" form="admin-settings-form" className="btn shrink-0">
            되돌리기
          </button>
          <button
            type="submit"
            form="admin-settings-form"
            className="btn btn-primary shrink-0"
          >
            변경 저장
          </button>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="card">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 className="m-0">발행·체크 설정</h2>
            <span className="text-xs text-muted">
              저장 시 범위 검증 · 다음 주기부터 적용
            </span>
          </div>
          <form id="admin-settings-form" action={save}>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-5 gap-y-4">
              {FIELDS.map((f) => (
                <label key={f.key} className="m-0 block">
                  <span className="mb-1.5 block text-[13.5px] font-semibold text-ink-soft">
                    {f.label}
                  </span>
                  <span className="relative block">
                    <input
                      name={f.key}
                      type="number"
                      defaultValue={String(
                        typeof config[f.key] === 'number' ? config[f.key] : f.def,
                      )}
                      className="m-0 w-full pr-10 text-right tabular-nums"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted">
                      {f.unit}
                    </span>
                  </span>
                  <span className="mt-1.5 block text-[12.5px] text-faint">
                    기본 {f.def}
                    {f.unit} · 허용 {f.min}–{f.max}
                    {f.unit}
                    {f.key === 'per_category_count'
                      ? ` · 시간당 상한 ${hourlyCap}`
                      : ''}
                  </span>
                </label>
              ))}
              <label className="m-0 block">
                <span className="mb-1.5 block text-[13.5px] font-semibold text-ink-soft">
                  운영 시간대
                </span>
                <span className="flex items-center gap-2">
                  <input
                    name="operating_start"
                    type="text"
                    defaultValue={String(config.operating_start ?? '07:00')}
                    aria-label="운영 시작 시각"
                    className="m-0 w-full text-center font-mono"
                  />
                  <span className="shrink-0 text-muted">–</span>
                  <input
                    name="operating_end"
                    type="text"
                    defaultValue={String(config.operating_end ?? '23:00')}
                    aria-label="운영 종료 시각"
                    className="m-0 w-full text-center font-mono"
                  />
                </span>
                <span className="mt-1.5 block text-[12.5px] text-faint">
                  기본 07:00–23:00 · 허용 조절 가능
                </span>
              </label>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 className="m-0">기본 점수 가중치</h2>
            <span className="text-xs text-muted">전 카테고리 공통 · 합계 100%</span>
          </div>
          <ScoreWeightsEditor initial={scoreWeights} />
        </div>
      </div>

      <div className="card">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="m-0">카테고리별 가중치</h2>
          <span className="text-xs text-muted">
            카테고리마다 4개 요소 배분 · 합계 100%
          </span>
        </div>
        <CategoryWeightsEditor initial={categoryScoreWeights} />
      </div>

      <ScheduleManager />

      <div className="card">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="m-0">변경 이력</h2>
          <span className="font-mono text-xs text-muted">config_history</span>
        </div>
        {history && history.length > 0 ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>시각</th>
                  <th>변경자</th>
                  <th>항목</th>
                  <th>이전 → 새 값</th>
                  <th>복원</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h: Record<string, unknown>) => (
                  <tr key={String(h.history_id)}>
                    <td className="whitespace-nowrap font-mono text-[13px]">
                      {String(h.changed_at)}
                    </td>
                    <td>{String(h.changed_by ?? '')}</td>
                    <td className="font-mono text-[13px]">{String(h.config_key)}</td>
                    <td>
                      {JSON.stringify(h.old_value)} → {JSON.stringify(h.new_value)}
                    </td>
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
