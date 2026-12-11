// 모바일 UI-01 카테고리 알약 탭. 한 번에 한 카테고리 열만 보여준다.
// (데스크톱은 5열 그리드를 쓴다.)
'use client';

import { useState } from 'react';
import CategoryColumn from '@/components/CategoryColumn';
import type { IssueCandidate } from '@/lib/types';
import type { Category } from '@/lib/types';

export interface MobileCategory {
  id: Category;
  label: string;
  code: string;
  candidates: IssueCandidate[];
}

export default function MobileCategoryTabs({
  categories,
  minScore,
}: {
  categories: MobileCategory[];
  minScore: number;
}) {
  const [selected, setSelected] = useState<Category>(categories[0]?.id ?? 'SPORTS');
  const current =
    categories.find((c) => c.id === selected) ?? categories[0];
  if (!current) return null;
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="카테고리">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === selected}
            onClick={() => setSelected(c.id)}
            className={
              c.id === selected
                ? 'rounded-full bg-ink px-4 py-2 text-[13.5px] font-bold text-white'
                : 'rounded-full border border-line bg-surface px-4 py-2 text-[13.5px] font-semibold text-ink-soft'
            }
          >
            {c.label}
          </button>
        ))}
      </div>
      <CategoryColumn
        category={current.id}
        label={current.label}
        code={current.code}
        candidates={current.candidates}
        minScore={minScore}
      />
    </div>
  );
}
