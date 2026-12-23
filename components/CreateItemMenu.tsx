import React, { useEffect, useRef, useState } from 'react';
import { Plus, ListTodo, Repeat } from 'lucide-react';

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
        {open && <div role="group" aria-label="create item" className="dashboard-create-options fd-create absolute bottom-full right-0 mb-3">
            <button type="button" onClick={() => choose(onAddTask)}><ListTodo size={22} aria-hidden="true"/>task</button>
            <button type="button" onClick={() => choose(onAddHabit)}><Repeat size={22} aria-hidden="true"/>habit</button>
        </div>}
        <button ref={triggerRef} type="button" aria-label="create task or habit" aria-expanded={open} onClick={() => setOpen(previous => !previous)}
            className="dashboard-create-trigger w-14 h-14 bg-primary-container-light dark:bg-primary-container-dark rounded-2xl flex items-center justify-center text-on-primary-container-light dark:text-on-primary-container-dark" style={{ WebkitTapHighlightColor: 'transparent' }}>
            <Plus size={24} aria-hidden="true"/>
            <span className="desktop-create-label hidden text-label-large">create</span>
        </button>
    </div>;
}
