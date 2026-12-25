import React, { useEffect, useRef } from 'react';
import { ListChecks, RotateCcw } from 'lucide-react';
import type { TitleHint } from '../utils/titleHints';

/** Under a field for a new title: what was already done under this name and can come back. Enter in the field still makes a new one. */
export default function TitleHints({ hints, active = -1, onPick }: { hints: TitleHint[]; active?: number; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const count = hints.length;
  // They open below the field, where the keyboard of a phone may cover them.
  useEffect(() => {
    if (!count) return;
    const timer = setTimeout(() => box.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 260);
    return () => clearTimeout(timer);
  }, [count]);
  return <div ref={box} className={`th ${count ? '' : 'is-shut'}`}><div>
    {hints.map((hint, i) => hint.isOpen
      ? <p key={hint.id} className="th-row is-note"><ListChecks size={18} aria-hidden="true" /><span>{hint.note}</span></p>
      // The field keeps the focus: losing it would save the typed text as a new task.
      : <button key={hint.id} type="button" className={`th-row ${i === active ? 'is-active' : ''}`} aria-label={`bring back: ${hint.title}, ${hint.note}`} onMouseDown={event => event.preventDefault()}
        onClick={event => { event.stopPropagation(); onPick(hint.id); }}>
        <RotateCcw size={18} aria-hidden="true" />
        <span><b className="user-text">{hint.title}</b><small className="user-text">{hint.note}</small></span>
        <i aria-hidden="true">bring back</i>
      </button>)}
  </div></div>;
}
