// 조용한 토글 스위치 (목업 UI-05/UI-06). 켜짐은 딥 틸, 꺼짐은 회색.
'use client';

export default function ToggleSwitch({
  on,
  disabled,
  onToggle,
  label,
}: {
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={
        on
          ? 'relative h-6 w-11 shrink-0 rounded-full bg-accent transition-colors disabled:cursor-not-allowed disabled:opacity-50'
          : 'relative h-6 w-11 shrink-0 rounded-full bg-[#d6d3d1] transition-colors disabled:cursor-not-allowed disabled:opacity-50'
      }
    >
      <span
        className={
          on
            ? 'absolute left-[22px] top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all'
            : 'absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all'
        }
      />
    </button>
  );
}
