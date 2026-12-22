import React from 'react';
import type { HabitDisplay } from '../utils/unifiedHome';

export default function HabitDisplayMenu({ display, onChange }: { display: HabitDisplay; onChange: (display: HabitDisplay) => void }) {
    return <div className="px-2 py-2 border-t border-outline-light/20 dark:border-outline-dark/20">
        <div className="text-label-medium px-2 pb-1 text-on-surface-variant-light dark:text-on-surface-variant-dark">display</div>
        {(['Today','Weekly','Overall'] as const).map(view =>
            <button key={view} type="button" aria-pressed={display.view === view}
                onClick={e => { e.stopPropagation(); onChange({ ...display, view }); }}
                className={`w-full rounded-lg px-3 py-2 text-left text-body-medium ${display.view === view
                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                    : 'text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-light dark:hover:bg-surface-container-dark'}`}>
                {view.toLowerCase()}
            </button>)}
        {display.view === 'Weekly' && <div className="flex gap-1 mt-1">
            {([1,2,3,4] as const).map(weeks => <button key={weeks} type="button" aria-pressed={display.weeks === weeks}
                onClick={e => { e.stopPropagation(); onChange({ ...display, weeks }); }}
                className={`flex-1 py-1 rounded-md text-label-small ${display.weeks === weeks ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>{weeks}W</button>)}
        </div>}
    </div>;
}
