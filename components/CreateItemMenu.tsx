import React, { useEffect, useRef, useState } from 'react';
import { Plus, ListTodo, CheckCircle2 } from 'lucide-react';

export default function CreateItemMenu({ onAddTask, onAddHabit }: { onAddTask: () => void; onAddHabit: () => void }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (!open) return;
        const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
        const keyboard = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); } };
        document.addEventListener('pointerdown', close); document.addEventListener('keydown', keyboard);
        return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', keyboard); };
    }, [open]);
    const choose = (action: () => void) => { setOpen(false); action(); };
    return <div ref={ref} className="dashboard-create fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-6 z-30">
        {open && <div role="group" aria-label="create item" className="dashboard-create-options absolute bottom-full right-0 mb-3 w-44 rounded-2xl bg-surface-light dark:bg-surface-dark shadow-xl ring-1 ring-black/5 dark:ring-white/10 p-2 space-y-1">
            <button type="button" onClick={() => choose(onAddTask)} className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-light dark:hover:bg-surface-container-dark">
                <ListTodo size={20} aria-hidden="true"/> task
            </button>
            <button type="button" onClick={() => choose(onAddHabit)} className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-light dark:hover:bg-surface-container-dark">
                <CheckCircle2 size={20} aria-hidden="true"/> habit
            </button>
        </div>}
        <button ref={triggerRef} type="button" aria-label="create task or habit" aria-expanded={open} onClick={() => setOpen(previous => !previous)}
            className="dashboard-create-trigger w-14 h-14 bg-primary-container-light dark:bg-primary-container-dark rounded-2xl shadow-lg flex items-center justify-center text-on-primary-container-light dark:text-on-primary-container-dark active:scale-95 transition-transform ripple" style={{ WebkitTapHighlightColor: 'transparent' }}>
            <Plus size={24} aria-hidden="true" className={`transition-transform ${open ? 'rotate-45' : ''}`}/>
            <span className="desktop-create-label hidden text-label-large">create</span>
        </button>
    </div>;
}
