import type { HabitView } from '../types';

export const UNIFIED_HOME_KEY = 'todolnik.unifiedHome';
export function unifiedHomeEnabled(storage = localStorage): boolean {
    return storage.getItem(UNIFIED_HOME_KEY) !== 'false';
}
export function setUnifiedHomeEnabled(value: boolean, storage = localStorage) {
    storage.setItem(UNIFIED_HOME_KEY, String(value));
}
export type HabitDisplay = { view: HabitView; weeks: 1 | 2 | 3 | 4 };
export const DEFAULT_HABIT_DISPLAY: HabitDisplay = { view: 'Today', weeks: 1 };
const displayKey = (userId: string) => `todolnik.habitDisplay.${userId}`;
export function readHabitDisplays(userId: string, storage = localStorage): Record<string, HabitDisplay> {
    try {
        const records = JSON.parse(storage.getItem(displayKey(userId)) || '{}');
        return Object.fromEntries(Object.entries(records).filter(([, value]) => {
            const display = value as HabitDisplay;
            return display && ['Today', 'Weekly', 'Overall'].includes(display.view) && [1,2,3,4].includes(display.weeks);
        })) as Record<string, HabitDisplay>;
    } catch { return {}; }
}
export function saveHabitDisplays(userId: string, displays: Record<string, HabitDisplay>, storage = localStorage) {
    storage.setItem(displayKey(userId), JSON.stringify(displays));
}
