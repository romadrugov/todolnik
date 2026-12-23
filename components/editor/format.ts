import type { RepeatConfig } from '../../types';
import { getToday, getTomorrow } from '../../utils/dateUtils';
import { WEEKDAYS } from '../../utils/habitSchedule';

/** Texts and dates of the task and habit editors. */

/** Monday first, like WEEKDAYS. */
export const DAY_NAMES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const REPEAT_PRESETS = [
    { name: 'every day', days: WEEKDAYS },
    { name: 'weekdays', days: WEEKDAYS.slice(0, 5) },
    { name: 'weekends', days: WEEKDAYS.slice(5) },
];

export const isSamePreset = (repeat: RepeatConfig | null, days: typeof WEEKDAYS): boolean =>
    repeat?.type === 'weekly' && repeat.days.length === days.length && days.every(day => repeat.days.includes(day));
export const isEveryDay = (repeat: RepeatConfig | null): boolean => isSamePreset(repeat, WEEKDAYS);

export function repeatText(repeat: RepeatConfig | null): string {
    if (!repeat) return 'never';
    if (repeat.type === 'monthly') {
        const days = [...repeat.days].sort((a, b) => a - b);
        return days.length > 3 ? `${days.length} days a month` : `monthly on ${days.join(', ')}`;
    }
    return REPEAT_PRESETS.find(({ days }) => isSamePreset(repeat, days))?.name
        ?? WEEKDAYS.flatMap((day, i) => repeat.days.includes(day) ? [DAY_NAMES[i]] : []).join(', ');
}

export const localDate = (date: string): Date => {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day);
};
/** 0 is Monday. */
export const weekdayIndex = (date: string): number => (localDate(date).getDay() + 6) % 7;

const format = (date: string, options: Intl.DateTimeFormatOptions) => localDate(date).toLocaleDateString('en-US', options).toLowerCase();
export const shortDate = (date: string): string => format(date, { month: 'short', day: 'numeric' });
export const dateText = (date: string): string =>
    date === getToday() ? 'today' : date === getTomorrow() ? 'tomorrow' : format(date, { weekday: 'short', month: 'short', day: 'numeric' });

export const minutesText = (minutes: number): string =>
    minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
export const daysText = (days: number): string => `${days} ${days === 1 ? 'day' : 'days'}`;
