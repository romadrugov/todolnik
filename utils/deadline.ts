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
