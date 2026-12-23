import type { DayProgress } from './dayProgress';

export const CHECKIN_ID_PREFIX = 'checkin-';
export const CHECKIN_DAYS = 7;
const MAX_TITLES = 3;

export interface CheckinRecord {
    id: string;
    type: 'checkin';
    /** The store is indexed by task id; no task has this one. */
    taskId: string;
    taskTitle: string;
    dueDate: string;
    body: string;
    scheduledFor: string;
}

/** Text for today, or null when nothing is left. */
export function checkinBody({ openTasks, openHabits }: Pick<DayProgress, 'openTasks' | 'openHabits'>): string | null {
    const open = [...openTasks, ...openHabits];
    if (!open.length) return null;
    const rest = open.length - MAX_TITLES;
    return `Still open: ${open.slice(0, MAX_TITLES).join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
}

/** Records for the next days. Only today's text can name items: the rest changes before its evening comes. */
export function buildCheckins(time: string, today: DayProgress, now = new Date()): CheckinRecord[] {
    const [hours, minutes] = time.split(':').map(Number);
    const records: CheckinRecord[] = [];
    for (let day = 0; day < CHECKIN_DAYS; day++) {
        const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hours, minutes);
        const body = day === 0 ? checkinBody(today) : 'Take a minute to see what is still open today';
        if (at <= now || !body) continue;
        const date = [at.getFullYear(), at.getMonth() + 1, at.getDate()].map(part => String(part).padStart(2, '0')).join('-');
        records.push({ id: CHECKIN_ID_PREFIX + date, type: 'checkin', taskId: '__checkin__', taskTitle: 'Evening check-in', dueDate: date, body, scheduledFor: at.toISOString() });
    }
    return records;
}
