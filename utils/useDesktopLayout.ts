import { useSyncExternalStore } from 'react';

/** Same condition as the desktop rules in index.css: touch-first devices keep the mobile layout. */
export const DESKTOP_QUERY = '(min-width: 768px) and (hover: hover) and (pointer: fine)';

const query = () => (typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_QUERY) : null);
const subscribe = (onChange: () => void) => {
    const media = query();
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
};

export const useDesktopLayout = (): boolean => useSyncExternalStore(subscribe, () => query()?.matches ?? false);
