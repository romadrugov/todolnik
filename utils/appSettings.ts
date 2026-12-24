import { useSyncExternalStore } from 'react';
import { UNIFIED_HOME_KEY } from './unifiedHome';
import accents from '../theme/accents.json';

/** Settings of the account: cached on the device, shared between devices as
 * `setting:<name>` rows of `home_preferences`. Theme and notifications are not
 * here on purpose, they belong to one device. */
export type Accent = keyof typeof accents.seeds;
export type WeekStart = 'mon' | 'sun';
export interface AppSettings {
    accent: Accent;
    weekStart: WeekStart;
    /** Tasks and habits in one feed instead of separate tabs. */
    unified: boolean;
    /** Default "carry forward" of new tasks. */
    carryForward: boolean;
    /** Lists and habits in their own colors, or neutral cards with color accents only. */
    look: 'color' | 'calm';
    density: 'cozy' | 'compact';
    /** Tasks of the home feed: a card per list or per part of the day. */
    group: 'lists' | 'time';
    /** Completed lists and habits go under the open ones. Off: they keep their place. */
    doneLast: boolean;
    /** Off: no animations at all. On: as the system of the device asks. */
    motion: boolean;
}
export type SettingName = keyof AppSettings;

export const ACCENTS = Object.keys(accents.seeds) as Accent[];
export const DEFAULT_SETTINGS: AppSettings = {
    accent: 'violet', weekStart: 'mon', unified: true, carryForward: true, look: 'color', density: 'cozy', group: 'lists', doneLast: true, motion: true,
};
/** Read by the inline script of index.html as well. */
export const SETTINGS_KEY = 'todolnik.settings';

const isBoolean = (value: unknown) => typeof value === 'boolean';
const valid: Record<SettingName, (value: unknown) => boolean> = {
    accent: value => ACCENTS.includes(value as Accent),
    weekStart: value => value === 'mon' || value === 'sun',
    unified: isBoolean,
    carryForward: isBoolean,
    look: value => value === 'color' || value === 'calm',
    density: value => value === 'cozy' || value === 'compact',
    group: value => value === 'lists' || value === 'time',
    doneLast: isBoolean,
    motion: isBoolean,
};
export const isSettingName = (name: string): name is SettingName => Object.prototype.hasOwnProperty.call(valid, name);

/** Drops unknown names and values, e.g. rows written by a newer version. */
export function parseSettings(values: unknown): Partial<AppSettings> {
    if (!values || typeof values !== 'object') return {};
    return Object.fromEntries(Object.entries(values)
        .filter(([name, value]) => isSettingName(name) && valid[name](value)));
}

type Stored = { owner?: string; values: Partial<AppSettings> };
function readStored(storage: Storage): Stored {
    let stored: { owner?: unknown; values?: unknown } = {};
    try { stored = JSON.parse(storage.getItem(SETTINGS_KEY) || '{}') ?? {}; } catch { /* corrupt local data */ }
    const values = parseSettings(stored.values);
    // Kept in its own key, which existed before the other settings.
    const unified = storage.getItem(UNIFIED_HOME_KEY);
    if (unified === 'true' || unified === 'false') values.unified = unified === 'true';
    return { owner: typeof stored.owner === 'string' ? stored.owner : undefined, values };
}

const listeners = new Set<() => void>();
export function saveSettings(owner: string | undefined, values: Partial<AppSettings>, storage: Storage = localStorage) {
    storage.setItem(SETTINGS_KEY, JSON.stringify({ owner, values }));
    if (values.unified === undefined) storage.removeItem(UNIFIED_HOME_KEY);
    else storage.setItem(UNIFIED_HOME_KEY, String(values.unified));
    listeners.forEach(listener => listener());
}

/** Only what this account chose explicitly. Another account on the same device starts clean. */
export function claimSettings(userId: string, storage: Storage = localStorage): Partial<AppSettings> {
    const { owner, values } = readStored(storage);
    if (owner === userId) return values;
    const own = owner ? {} : values;
    saveSettings(userId, own, storage);
    return own;
}

/** A change made without an account context (signed out, tests). */
export function saveLocalSetting<K extends SettingName>(name: K, value: AppSettings[K]) {
    const { owner, values } = readStored(localStorage);
    saveSettings(owner, { ...values, [name]: value });
}

let cache: { raw: string; settings: AppSettings } | null = null;
/** Current settings; usable outside React. The object is stable until something changes. */
export function getAppSettings(): AppSettings {
    if (typeof localStorage === 'undefined') return DEFAULT_SETTINGS;
    const raw = localStorage.getItem(SETTINGS_KEY) + '|' + localStorage.getItem(UNIFIED_HOME_KEY);
    if (cache?.raw !== raw) cache = { raw, settings: { ...DEFAULT_SETTINGS, ...readStored(localStorage).values } };
    return cache.settings;
}

export function subscribeSettings(listener: () => void) {
    const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === SETTINGS_KEY || event.key === UNIFIED_HOME_KEY) listener();
    };
    listeners.add(listener);
    window.addEventListener('storage', onStorage);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
    };
}
export const useAppSettings = () => useSyncExternalStore(subscribeSettings, getAppSettings);
