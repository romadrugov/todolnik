import React, { useState } from 'react';

interface Props {
  value: number;
  max: number;
  onChange: (value: number) => void;
}

const buttonClass = 'w-10 h-10 shrink-0 rounded-full bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors';

export default function QuantityTargetInput({ value, max, onChange }: Props) {
  const [empty, setEmpty] = useState(false);
  const display = empty ? '' : String(value);

  const adjust = (delta: number) => {
    setEmpty(false);
    onChange(Math.max(1, Math.min(max, value + delta)));
  };

  return (
    <div className="flex flex-1 min-w-0 items-center gap-3">
      <button type="button" aria-label="decrease quantity" onClick={() => adjust(-1)} disabled={value <= 1} className={buttonClass} style={{ WebkitTapHighlightColor: 'transparent' }}>
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4" />
        </svg>
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="quantity target"
        value={display}
        onChange={event => {
          const raw = event.target.value;
          if (raw === '') { setEmpty(true); return; }
          if (!/^\d+$/.test(raw)) return;
          const next = Number(raw);
          if (!Number.isSafeInteger(next) || next < 1 || next > max) return;
          setEmpty(false);
          onChange(next);
        }}
        onBlur={() => setEmpty(false)}
        style={{ width: `max(2rem, calc(${Math.max(1, display.length)}ch + 0.75rem))` }}
        className="text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark text-center bg-transparent focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark rounded-lg py-1 px-1.5 min-w-0 tabular-nums shrink-0"
      />
      <button type="button" aria-label="increase quantity" onClick={() => adjust(1)} disabled={value >= max} className={buttonClass} style={{ WebkitTapHighlightColor: 'transparent' }}>
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
        </svg>
      </button>
    </div>
  );
}
