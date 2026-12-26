import type { Task } from '../types';
import { createLocalDateTimeFromDateAndTime } from './dateUtils';

/** The time of a task and its reminder. `reminder` holds the moment of the notification itself:
 * versions before 0.20 (and their APKs) know only that field, and they keep working with it. */

export const REMIND_BEFORE = [0, 10, 60];
type Times = Partial<Pick<Task, 'time' | 'reminder'>>;
/** `before` is in minutes, null without a reminder. */
export interface TaskTime { time: string; before: number | null }

const DAY = 24 * 60;
const clean = (time: string | null | undefined) => /^\d{1,2}:\d{2}/.test(time?.trim() ?? '') ? time!.trim().padStart(5, '0').slice(0, 5) : null;
const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

export function taskTime(task: Times): TaskTime | null {
    const time = clean(task.time), reminder = clean(task.reminder);
    if (!reminder) return time ? { time, before: null } : null;
    const before = time ? (minutes(time) - minutes(reminder) + DAY) % DAY : 0;
    // Any other distance means that an older version changed the reminder: it is the newer of the two.
    return time && REMIND_BEFORE.includes(before) ? { time, before } : { time: reminder, before: 0 };
}

/** What to keep in `reminder`. For a time soon after midnight it falls on the day before. */
export function reminderFor(time: string | null, before: number | null): string | null {
    if (!time || before === null) return null;
    const at = (minutes(time) - before + DAY) % DAY;
    return [Math.floor(at / 60), at % 60].map(part => String(part).padStart(2, '0')).join(':');
}

/** The moment of the notification for the task of `date`. */
export function reminderMoment(task: Times, date: string): Date {
    const moment = createLocalDateTimeFromDateAndTime(date, task.reminder!);
    const own = taskTime(task);
    if (own?.before && clean(task.reminder)! > own.time) moment.setDate(moment.getDate() - 1);
    return moment;
}

export const REMIND_OPTIONS = [
    { value: 'never', label: 'never' }, { value: '0', label: 'on time' }, { value: '10', label: '10 min before' }, { value: '60', label: '1 hour before' },
];
export const remindText = (before: number | null) =>
    before === null ? 'no reminder' : before === 0 ? 'reminder on time' : `reminder ${REMIND_OPTIONS.find(item => item.value === String(before))!.label}`;
