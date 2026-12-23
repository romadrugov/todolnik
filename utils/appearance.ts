import { useSyncExternalStore } from 'react';
import { getAppSettings, subscribeSettings } from './appSettings';

/** Theme of this device. index.html applies the same rules before the first paint. */
export type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'theme';
const listeners = new Set<() => void>();
const systemDark = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function getTheme(): Theme {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
}

export function applyAppearance() {
    const root = document.documentElement;
    const theme = getTheme();
    const { accent, look, density, motion } = getAppSettings();
    root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && !!systemDark()?.matches));
    if (accent === 'violet') root.removeAttribute('data-accent');
    else root.setAttribute('data-accent', accent);
    root.setAttribute('data-look', look);
    root.setAttribute('data-density', density);
    root.toggleAttribute('data-still', !motion);
    const surface = getComputedStyle(root).getPropertyValue('--color-surface').trim();
    if (surface) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', surface);
}

export function setTheme(theme: Theme) {
    localStorage.setItem(THEME_KEY, theme);
    applyAppearance();
    listeners.forEach(listener => listener());
}

/** Follows the system theme, other tabs and accent changes for the whole life of the page. */
export function watchAppearance() {
    applyAppearance();
    systemDark()?.addEventListener('change', applyAppearance);
    subscribeSettings(applyAppearance);
    window.addEventListener('storage', event => { if (event.key === null || event.key === THEME_KEY) applyAppearance(); });
}

const subscribeTheme = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
};
export const useTheme = () => useSyncExternalStore(subscribeTheme, getTheme);
