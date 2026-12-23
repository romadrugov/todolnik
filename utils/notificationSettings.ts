import { useSyncExternalStore } from 'react';

/** Notifications of this device. The browser permission is stored by the browser itself. */
export interface NotificationSettings {
    enabled: boolean;
    reminders: boolean;
    checkin: boolean;
    /** HH:mm */
    checkinTime: string;
}
export const NOTIFICATION_SETTINGS_KEY = 'todolnik.notifications';
const DEFAULTS: NotificationSettings = { enabled: true, reminders: true, checkin: false, checkinTime: '21:00' };

function parse(raw: string | null): NotificationSettings {
    try {
        const value = JSON.parse(raw || '{}') ?? {};
        const flag = (name: 'enabled' | 'reminders' | 'checkin') => typeof value[name] === 'boolean' ? value[name] : DEFAULTS[name];
        return {
            enabled: flag('enabled'), reminders: flag('reminders'), checkin: flag('checkin'),
            checkinTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(value.checkinTime) ? value.checkinTime : DEFAULTS.checkinTime,
        };
    } catch { return DEFAULTS; }
}

let cache: { raw: string | null; value: NotificationSettings } | null = null;
export function getNotificationSettings(): NotificationSettings {
    const raw = localStorage.getItem(NOTIFICATION_SETTINGS_KEY);
    if (!cache || cache.raw !== raw) cache = { raw, value: parse(raw) };
    return cache.value;
}
const listeners = new Set<() => void>();
export function saveNotificationSettings(changes: Partial<NotificationSettings>) {
    localStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify({ ...getNotificationSettings(), ...changes }));
    listeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
};
export const useNotificationSettings = () => useSyncExternalStore(subscribe, getNotificationSettings);
export const remindersAllowed = () => { const s = getNotificationSettings(); return s.enabled && s.reminders; };
