import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelTop } from 'lucide-react';
import type { HabitDisplay } from '../utils/unifiedHome';

export function HabitDisplayMenuItem({ onOpen }: { onOpen: () => void }) {
    return <button type="button" onClick={e => { e.stopPropagation(); onOpen(); }}
        className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
        <PanelTop size={20} aria-hidden="true"/><span>display</span>
    </button>;
}
export default function HabitDisplayDialog({ display, allowStreak = false, onSave, onClose }: { allowStreak?: boolean; display: HabitDisplay; onSave: (display: HabitDisplay) => void; onClose: () => void }) {
    const [draft, setDraft] = useState<HabitDisplay>(() => display.view === 'Streak' && !allowStreak ? { ...display, view: 'Today' } : display);
    const views: HabitDisplay['view'][] = allowStreak ? ['Today','Weekly','Overall','Streak'] : ['Today','Weekly','Overall'];
    const first = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        first.current?.focus();
        const key = (e: KeyboardEvent) => { if(e.key === 'Escape') onClose(); };
        document.addEventListener('keydown', key);
        return () => document.removeEventListener('keydown', key);
    }, [onClose]);
    return createPortal(<div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 p-5" onClick={e => { e.stopPropagation(); if(e.target === e.currentTarget) onClose(); }}>
        <div role="dialog" aria-modal="true" aria-label="display" className="w-full max-w-sm rounded-3xl bg-surface-light dark:bg-surface-dark p-5 shadow-xl text-on-surface-light dark:text-on-surface-dark">
            <h2 className="text-title-large mb-4">display</h2>
            <div className={allowStreak ? "grid grid-cols-2 gap-2" : "flex gap-2"}>
                {views.map((view,index) => <button key={view} ref={index === 0 ? first : undefined} type="button" aria-pressed={draft.view === view}
                    onClick={() => setDraft(prev => ({ ...prev, view }))}
                    className={`flex-1 rounded-xl px-2 py-3 text-body-medium ${draft.view === view ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark' : 'bg-surface-container-light dark:bg-surface-container-dark'}`}>{view.toLowerCase()}</button>)}
            </div>
            {draft.view === 'Weekly' && <div className="mt-4">
                <div className="text-body-medium mb-2 text-on-surface-variant-light dark:text-on-surface-variant-dark">weeks</div>
                <div className="flex gap-2">{([1,2,3,4] as const).map(weeks => <button key={weeks} type="button" aria-pressed={draft.weeks === weeks} onClick={() => setDraft(prev => ({...prev,weeks}))}
                    className={`flex-1 py-2 rounded-xl text-body-medium ${draft.weeks === weeks ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark' : 'bg-surface-container-light dark:bg-surface-container-dark'}`}>{weeks}</button>)}</div>
            </div>}
            <div className="flex justify-end gap-2 mt-5">
                <button type="button" onClick={onClose} className="rounded-full px-4 py-2 text-primary-light dark:text-primary-dark text-label-large">cancel</button>
                <button type="button" onClick={() => onSave(draft)} className="rounded-full px-5 py-2 bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark text-label-large">save</button>
            </div>
        </div>
    </div>, document.body);
}
