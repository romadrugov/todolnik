import type { Habit } from '../types';
import { isHabitScheduled, scheduledDates } from './habitSchedule';
import { getToday } from './dateUtils';
import { getHabitDailyFraction } from './dailyHabitProgress';

type DayStatus = 'before' | 'rest' | 'clean' | 'today' | 'slip';
const DAY_MS = 86400000;
const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY_MS;
const dateFromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0,10);

/** Which day of the run this is, counted from 1. A slip belongs to the run that it
 * ends: the next run starts on the next scheduled day, so there is no day 0. */
export function getAvoidStreak(habit: Habit, date: string, today = getToday()) {
    const asOf = date > today ? today : date;
    const end = dayNumber(asOf);
    const slipped = (d: string) => isHabitScheduled(habit,d) && getHabitDailyFraction(habit, d, today) === 0;
    const days = Number.isFinite(end) ? scheduledDates(habit, asOf) : [];
    let count = 0;
    for (let i = days.length - 1; i >= 0 && (i === days.length - 1 || !slipped(days[i])); i--) count++;
    const recent: {date:string;status:DayStatus}[] = Number.isFinite(end) ? Array.from({length:7},(_, i) => {
        const d = dateFromDay(end - 6 + i);
        const status: DayStatus = d < habit.startDate ? 'before' : !isHabitScheduled(habit,d) ? 'rest' : slipped(d) ? 'slip' : d === today ? 'today' : 'clean';
        return {date:d,status};
    }) : [];
    return { count, asOf, recent, slipped: asOf >= habit.startDate && slipped(asOf), editable: isHabitScheduled(habit,date) && date <= today };
}
