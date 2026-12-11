// 기본 점수 가중치 (목업 UI-06, 전 카테고리 공통).
// 4개 요소 슬라이더, 합계 100%여야 저장된다 (API-11 PUT /api/admin/config).
'use client';

import { useState } from 'react';
import type { ScoreWeights } from '@/lib/adminConfig';
import { SCORE_WEIGHT_KEYS } from '@/lib/adminConfig';

const LABELS: Record<keyof ScoreWeights, string> = {
  freshness: '신선도',
  rise: '상승세',
  fit: '카테고리 적합도',
  saturation: '포화도 역점수',
};

export default function ScoreWeightsEditor({
  initial,
}: {
  initial: ScoreWeights;
}) {
  const [values, setValues] = useState<ScoreWeights>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sum = SCORE_WEIGHT_KEYS.reduce((a, k) => a + values[k], 0);
  const dirty = SCORE_WEIGHT_KEYS.some((k) => values[k] !== initial[k]);

  async function save() {
    if (sum !== 100) {
      setError('합계가 100%가 아니면 저장되지 않습니다.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score_weights: values }),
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
      {SCORE_WEIGHT_KEYS.map((key) => (
        <div key={key} className="mb-4 last:mb-0">
          <div className="mb-1.5 flex items-baseline justify-between text-[13.5px]">
            <label htmlFor={`score-weight-${key}`} className="m-0 font-semibold text-ink-soft">
              {LABELS[key]}
            </label>
            <span className="font-bold tabular-nums">{values[key]}%</span>
          </div>
          <input
            id={`score-weight-${key}`}
            type="range"
            min={0}
            max={100}
            step={5}
            value={values[key]}
            onChange={(e) =>
              setValues((v) => ({ ...v, [key]: Number(e.target.value) }))
            }
            className="m-0 w-full accent-[#0f766e]"
            aria-label={`${LABELS[key]} 가중치`}
          />
        </div>
      ))}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !dirty || sum !== 100}
          onClick={save}
        >
          {busy ? '저장 중…' : '가중치 저장'}
        </button>
        <span className="text-[13px] font-semibold tabular-nums text-muted">
          합계 {sum}%
        </span>
        {sum !== 100 && (
          <span className="text-[13px] font-semibold text-danger">
            합계가 100%가 아니면 저장되지 않습니다.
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
