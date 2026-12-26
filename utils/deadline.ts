import { dateText, daysText, localDate, shortDate } from '../components/editor/format';
import { getToday } from './dateUtils';

const between = (from: string, to: string) => Math.round((localDate(to).getTime() - localDate(from).getTime()) / 86_400_000);

/** The mark of a deadline as seen on `day`. `isDue` is the last day and everything after it. */
export function deadlineMark(deadline: string, day = getToday(), isDone = false): { text: string; isDue: boolean } {
    const left = between(day, deadline);
    const isToday = day === getToday();
    if (isDone || left > 0) {
        const soon = isToday && left === 1 ? 'tomorrow' : left > 0 && left < 7 ? localDate(deadline).toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase() : shortDate(deadline);
        return { text: `by ${soon}`, isDue: false };
    }
    return { text: left === 0 ? 'last day' : isToday ? `${daysText(-left)} late` : 'after deadline', isDue: true };
}
export const deadlineText = (deadline: string) => `by ${dateText(deadline)}`;

export const REMIND_OPTIONS = [
    { value: 'never', label: 'never' }, { value: '0', label: 'on time' }, { value: '10', label: '10 min before' }, { value: '60', label: '1 hour before' },
];
export const remindText = (before: number | null | undefined) =>
    before == null ? 'no reminder' : before === 0 ? 'reminder on time' : `reminder ${REMIND_OPTIONS.find(item => item.value === String(before))?.label ?? `${before} min before`}`;
