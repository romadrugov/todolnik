import { useSyncExternalStore } from 'react';

/** Same condition as the desktop rules in index.css: touch-first devices keep the mobile layout. */
export const DESKTOP_QUERY = '(min-width: 768px) and (hover: hover) and (pointer: fine)';

/** Where index.css puts the controls of the home screen beside the feed. */
export const DASHBOARD_QUERY = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';

const matcher = (query: string) => {
    const media = () => (typeof window.matchMedia === 'function' ? window.matchMedia(query) : null);
    return {
        matches: () => media()?.matches ?? false,
        subscribe: (onChange: () => void) => {
            const list = media();
            list?.addEventListener('change', onChange);
            return () => list?.removeEventListener('change', onChange);
        },
    };
};
const desktop = matcher(DESKTOP_QUERY), dashboard = matcher(DASHBOARD_QUERY);

export const useDesktopLayout = (): boolean => useSyncExternalStore(desktop.subscribe, desktop.matches);
export const useDashboardLayout = (): boolean => useSyncExternalStore(dashboard.subscribe, dashboard.matches);
