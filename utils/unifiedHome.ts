import type { HabitView } from '../types';

export const UNIFIED_HOME_KEY = 'todolnik.unifiedHome';
export function unifiedHomeEnabled(storage = localStorage): boolean {
    return storage.getItem(UNIFIED_HOME_KEY) !== 'false';
}
export function setUnifiedHomeEnabled(value: boolean, storage = localStorage) {
    storage.setItem(UNIFIED_HOME_KEY, String(value));
}
/** 'Tile' is a small square card, 'Challenge' draws the way to the goal of a challenge. */
export const HABIT_VIEWS = ['Today', 'Tile', 'Weekly', 'Overall', 'Streak', 'Challenge'] as const satisfies readonly (HabitView | 'Tile' | 'Streak' | 'Challenge')[];
export type HabitDisplay = { view: typeof HABIT_VIEWS[number]; weeks: 1 | 2 | 3 | 4 };
export const DEFAULT_HABIT_DISPLAY: HabitDisplay = { view: 'Today', weeks: 1 };
const displayKey = (userId: string) => `todolnik.habitDisplay.${userId}`;
export function readHabitDisplays(userId: string, storage = localStorage): Record<string, HabitDisplay> {
    try {
        const records = JSON.parse(storage.getItem(displayKey(userId)) || '{}');
        return Object.fromEntries(Object.entries(records).filter(([, value]) => {
            const display = value as HabitDisplay;
            return display && HABIT_VIEWS.includes(display.view) && [1,2,3,4].includes(display.weeks);
        })) as Record<string, HabitDisplay>;
    } catch { return {}; }
}
export function saveHabitDisplays(userId: string, displays: Record<string, HabitDisplay>, storage = localStorage) {
    storage.setItem(displayKey(userId), JSON.stringify(displays));
}

export type HomeItem = { id: string; node: import('react').ReactNode; completed?: boolean; size?: 'square' };
const orderKey = (userId: string) => `todolnik.homeOrder.${userId}`;
export function readHomeOrder(userId: string, storage = localStorage): string[] {
    try {
        const value = JSON.parse(storage.getItem(orderKey(userId)) || '[]');
        return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string'))] : [];
    } catch { return []; }
}
export function saveHomeOrder(userId: string, order: string[], storage = localStorage) {
    storage.setItem(orderKey(userId), JSON.stringify(order));
}
export function mergeHomeOrder(saved: string[], all: string[]): string[] {
    const valid = new Set(all);
    const retained = saved.filter(id => valid.has(id));
    const seen = new Set(retained);
    const missing = all.filter(id => !seen.has(id));
    // Cards of the grouping by time stand where the lists stand until they are moved.
    const firstList = retained.findIndex(id => id.startsWith('list:'));
    if (firstList < 0) return [...retained, ...missing];
    const isTime = (id: string) => id.startsWith('time:');
    return [...retained.slice(0, firstList), ...missing.filter(isTime), ...retained.slice(firstList), ...missing.filter(id => !isTime(id))];
}
// Keep the positions of currently hidden cards, swapping only the visible slots.
export function moveHomeItem(order: string[], visible: string[], from: string, to: string): string[] {
    const source = visible.indexOf(from), target = visible.indexOf(to);
    if (source < 0 || target < 0 || source === target) return order;
    const next = [...visible];
    next.splice(source, 1);
    next.splice(target, 0, from);
    const present = new Set(visible);
    let i = 0;
    return order.map(id => present.has(id) ? next[i++] : id);
}

/** Completion is a temporary presentation priority, never written into the custom order. */
export function orderVisibleHomeItems(order: string[], items: HomeItem[]): string[] {
    const byId = new Map(items.map(item => [item.id, item]));
    const visible = order.filter(id => byId.has(id));
    return [...visible.filter(id => !byId.get(id)?.completed), ...visible.filter(id => byId.get(id)?.completed)];
}
