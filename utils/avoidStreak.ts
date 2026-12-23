import type { Habit } from '../types';
import { isHabitScheduled, scheduledDates } from './habitSchedule';
import { getToday } from './dateUtils';
import { getHabitDailyFraction } from './dailyHabitProgress';

type DayStatus = 'before' | 'rest' | 'clean' | 'today' | 'slip';
const DAY_MS = 86400000;
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY_MS;
const dateFromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0,10);

/** Completed calendar days, not elapsed 24-hour periods. Today's recorded slip
 * resets the streak immediately; a clean current day is counted tomorrow. */
export function getAvoidStreak(habit: Habit, date: string, today = getToday()) {
    const asOf = date > today ? today : date;
    const first = dayNumber(habit.startDate), end = dayNumber(asOf);
    const slipped = (d: string) => isHabitScheduled(habit,d) && getHabitDailyFraction(habit, d, today) === 0;
    let count = 0;
    if (Number.isFinite(first) && Number.isFinite(end) && end >= first && !slipped(asOf)) {
        // Find most recent slip (including numeric/time limit violations).
        // Ignore events outside this habit's current start date and selected day.
        const failures = [...(habit.completedOn ?? []), ...Object.keys(habit.currentProgress ?? {})]
            .filter(d => d >= habit.startDate && d <= asOf && slipped(d));
        const last = failures.reduce((latest,d) => d > latest ? d : latest, '');
        const from = last ? Math.max(first, dayNumber(last) + 1) : first;
        count = scheduledDates(habit,dateFromDay(end-(asOf===today?1:0)),dateFromDay(from)).length;
    }
    const recent: {date:string;status:DayStatus}[] = Number.isFinite(end) ? Array.from({length:7},(_, i) => {
        const d = dateFromDay(end - 6 + i);
        const status: DayStatus = d < habit.startDate ? 'before' : !isHabitScheduled(habit,d) ? 'rest' : slipped(d) ? 'slip' : d === today ? 'today' : 'clean';
        return {date:d,status};
    }) : [];
    return { count, asOf, recent, slipped: asOf >= habit.startDate && slipped(asOf), editable: isHabitScheduled(habit,date) && date <= today };
}
