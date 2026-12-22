import React from 'react';
import type { InitialDataStatus } from '../context/hooks/useAuth';

export default function InitialDataState({ status }: { status: Exclude<InitialDataStatus, 'ready'> }) {
    return (
        <div className="flex flex-col items-center justify-center py-16 px-6 gap-4 text-center"
            role={status === 'loading' ? 'status' : 'alert'} aria-live="polite">
            {status === 'loading' ? (
                <>
                    <div aria-hidden="true" className="w-9 h-9 rounded-full border-[3px] border-primary-container-light dark:border-primary-container-dark border-t-primary-light dark:border-t-primary-dark motion-safe:animate-spin" />
                    <span className="sr-only">loading…</span>
                </>
            ) : (
                <>
                    <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark">couldn’t load your data</p>
                    <button type="button" onClick={() => window.location.reload()}
                        className="rounded-full px-6 py-3 text-label-large bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark">try again</button>
                </>
            )}
        </div>
    );
}
