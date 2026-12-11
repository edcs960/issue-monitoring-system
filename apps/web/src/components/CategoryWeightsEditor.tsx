// 카테고리별 가중치 표 (목업 UI-06).
// 카테고리마다 4개 요소 배분, 각 행 합계 100%여야 저장된다
// (API-11 PUT /api/admin/config, 키 category_score_weights).
'use client';

import { useState } from 'react';
import { CATEGORIES } from '@/lib/categories';
import type { CategoryScoreWeights, ScoreWeights } from '@/lib/adminConfig';
import { DEFAULT_SCORE_WEIGHTS, SCORE_WEIGHT_KEYS } from '@/lib/adminConfig';

const LABELS: Record<keyof ScoreWeights, string> = {
  freshness: '신선도',
  rise: '상승세',
  fit: '카테고리 적합도',
  saturation: '포화도 역점수',
};

export default function CategoryWeightsEditor({
  initial,
}: {
  initial: CategoryScoreWeights;
}) {
  const [values, setValues] = useState<CategoryScoreWeights>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function rowSum(cat: string): number {
    const row = values[cat] ?? DEFAULT_SCORE_WEIGHTS;
    return SCORE_WEIGHT_KEYS.reduce((a, k) => a + row[k], 0);
  }
  const allValid = CATEGORIES.every((c) => rowSum(c.id) === 100);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  function setCell(cat: string, key: keyof ScoreWeights, raw: string) {
    const n = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(n) || n < 0 || n > 100) return;
    setValues((v) => ({
      ...v,
      [cat]: { ...(v[cat] ?? DEFAULT_SCORE_WEIGHTS), [key]: n },
    }));
  }

  function resetRow(cat: string) {
    setValues((v) => ({ ...v, [cat]: { ...DEFAULT_SCORE_WEIGHTS } }));
  }

  async function save() {
    if (!allValid) {
      setError('합계가 100%가 아닌 행이 있습니다. 각 행 합계를 100%로 맞춰주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category_score_weights: values }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error ?? `저장 실패 (${res.status})`);
        return;
      }
      setNotice('저장되었습니다. 다음 순위 산정부터 적용됩니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>카테고리</th>
              {SCORE_WEIGHT_KEYS.map((k) => (
                <th key={k}>{LABELS[k]}</th>
              ))}
              <th>합계</th>
              <th>초기화</th>
            </tr>
          </thead>
          <tbody>
            {CATEGORIES.map((cat) => {
              const row = values[cat.id] ?? DEFAULT_SCORE_WEIGHTS;
              const sum = rowSum(cat.id);
              return (
                <tr key={cat.id}>
                  <td className="font-[650]">{cat.label}</td>
                  {SCORE_WEIGHT_KEYS.map((k) => (
                    <td key={k}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        value={row[k]}
                        onChange={(e) => setCell(cat.id, k, e.target.value)}
                        aria-label={`${cat.label} ${LABELS[k]} 가중치`}
                        className="m-0 w-[84px] px-2.5 py-1.5 text-right tabular-nums"
                      />
                      <span className="ml-1 text-xs text-muted">%</span>
                    </td>
                  ))}
                  <td
                    className={
                      sum === 100
                        ? 'font-bold tabular-nums'
                        : 'font-bold tabular-nums text-danger'
                    }
                  >
                    {sum}%
                  </td>
                  <td>
                    <button
                      type="button"
                      className="font-semibold text-accent-ink underline underline-offset-2"
                      onClick={() => resetRow(cat.id)}
                    >
                      기본값
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[13px] text-muted">
        기본값은 5.2 배점(30·30·20·20)입니다. 합계가 100%가 아니면 저장되지
        않습니다.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !dirty || !allValid}
          onClick={save}
        >
          {busy ? '저장 중…' : '카테고리 가중치 저장'}
        </button>
        {!allValid && (
          <span className="text-[13px] font-semibold text-danger">
            합계가 100%가 아닌 행이 있습니다.
          </span>
        )}
      </div>
      {error && (
        <p className="mt-3 rounded-md border border-[#f3c6c0] bg-danger-bg px-3 py-2.5 text-[13.5px] text-danger">
          {error}
        </p>
      )}
      {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}
    </div>
  );
}
