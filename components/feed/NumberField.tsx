import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

/** A whole number from zero up, typed in or changed by steps. */
export default function NumberField({ label, value, max = 999999, step, hasFocus = false, onChange, onEnter }: {
    label: string; value: number; max?: number; step: number; hasFocus?: boolean; onChange: (value: number) => void; onEnter?: () => void;
}) {
    const [isEmpty, setIsEmpty] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (!hasFocus) return;
        // After the sheet has taken the focus to itself.
        const timer = setTimeout(() => { input.current?.focus({ preventScroll: true }); input.current?.select(); }, 100);
        return () => clearTimeout(timer);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const go = (next: number) => { setIsEmpty(false); onChange(Math.max(0, Math.min(max, next))); };
    return <div className="fd-number">
        <button type="button" className="fd-round" aria-label={`minus ${step}`} disabled={value <= 0} onClick={() => go(value - step)}><Minus size={24} aria-hidden="true" /></button>
        <input ref={input} type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off" className="fd-num" aria-label={label} value={isEmpty ? '' : value}
            onBlur={() => setIsEmpty(false)}
            onChange={event => {
                const raw = event.target.value;
                if (raw === '') setIsEmpty(true);
                else if (/^\d+$/.test(raw)) go(Number(raw));
            }}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); onEnter?.(); } }} />
        <button type="button" className="fd-round" aria-label={`plus ${step}`} disabled={value >= max} onClick={() => go(value + step)}><Plus size={24} aria-hidden="true" /></button>
    </div>;
}
