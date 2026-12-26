import type { Habit, List, Task } from '../types';
import { getDayProgress } from './dayProgress';
import { daysSinceWeekStart, getToday, toLocalISOString } from './dateUtils';
import { getAvoidStreak } from './avoidStreak';
import { getHabitDailyFraction, getHabitStreak, isHabitCompletedForDate } from './dailyHabitProgress';
import { isHabitScheduled } from './habitSchedule';

export type Period = 'week' | 'month' | 'year';
export interface DayStat { date: string; done: number; total: number }

const at = (date: string) => new Date(`${date}T12:00:00`);
/** First day of the period that holds the date. */
export function periodStart(period: Period, date: string): string {
    if (period !== 'week') return period === 'month' ? `${date.slice(0, 7)}-01` : `${date.slice(0, 4)}-01-01`;
    const day = at(date);
    day.setDate(day.getDate() - daysSinceWeekStart(day));
    return toLocalISOString(day);
}
export function shiftPeriod(period: Period, start: string, by: number): string {
    const day = at(start);
    if (period === 'week') day.setDate(day.getDate() + 7 * by);
    else if (period === 'month') day.setMonth(day.getMonth() + by);
    else day.setFullYear(day.getFullYear() + by);
    return toLocalISOString(day);
}
export function periodDays(period: Period, start: string): string[] {
    const end = shiftPeriod(period, start, 1), days: string[] = [];
    for (const day = at(start); toLocalISOString(day) < end; day.setDate(day.getDate() + 1)) days.push(toLocalISOString(day));
    return days;
}

/** The first day with anything in it. */
export const firstDay = (tasks: Task[], habits: Habit[]): string =>
    [...habits.map(habit => habit.startDate), ...tasks.flatMap(task => task.completedOn)].reduce((first, date) => date && date < first ? date : first, getToday());

/** Counts every day once, however often it is asked for. Days ahead are empty. */
export function dayCounter(tasks: Task[], lists: List[], habits: Habit[], userId?: string) {
    const today = getToday(), first = firstDay(tasks, habits), known = new Map<string, DayStat>();
    return (date: string): DayStat => {
        let stat = known.get(date);
        if (!stat) {
            const { completed: done, total } = date > today || date < first ? { completed: 0, total: 0 } : getDayProgress(tasks, lists, habits, date, userId);
            known.set(date, stat = { date, done, total });
        }
        return stat;
    };
}

export const isFull = (day: DayStat) => day.total > 0 && day.done === day.total;
export const rate = (part: { done: number; total: number }): number | null => part.total ? Math.floor(100 * part.done / part.total) : null;

export function sumDays(days: DayStat[], today = getToday()) {
    let done = 0, total = 0, active = 0, full = 0, run = 0, bestRun = 0;
    for (const day of days) {
        done += day.done;
        // What is still open today is not missed yet.
        total += day.date === today ? day.done : day.total;
        if (day.done) active++;
        if (isFull(day)) { full++; bestRun = Math.max(bestRun, ++run); }
        // A free day does not break the run, and neither does today while it goes on.
        else if (day.total && day.date !== today) run = 0;
    }
    return { done, total, active, full, bestRun };
}

/** One habit over some days. For an avoid habit the days kept, and the slips. */
export function habitStat(habit: Habit, dates: string[], today = getToday()) {
    let done = 0, total = 0;
    for (const date of dates) {
        if (date > today || !isHabitScheduled(habit, date)) continue;
        const isKept = habit.type === 'avoid' ? getHabitDailyFraction(habit, date, today) === 1 : isHabitCompletedForDate(habit, date, today);
        // Today counts once it is decided.
        if (date === today && !isKept && habit.type !== 'avoid') continue;
        total++;
        if (isKept) done++;
    }
    return { done, total, slips: habit.type === 'avoid' ? total - done : 0 };
}

/** The habits kept best over these days first; equal ones by the streak they are on. One without a decided day yet comes last. */
export function sortBySteadiness(habits: Habit[], dates: string[], today = getToday()): Habit[] {
    return habits.map(habit => {
        const { done, total } = habitStat(habit, dates, today);
        return { habit, share: total ? done / total : -1, streak: habit.type === 'avoid' ? getAvoidStreak(habit, today, today).count : getHabitStreak(habit, today) };
    }).sort((a, b) => b.share - a.share || b.streak - a.streak || a.habit.position - b.habit.position).map(({ habit }) => habit);
}

/** Tasks ticked in each list, the busiest list first. */
export function listStats(tasks: Task[], lists: List[], dates: string[]) {
    const days = new Set(dates);
    return lists.map(list => ({
        list, done: tasks.filter(task => task.listId === list.id).reduce((sum, task) => sum + new Set(task.completedOn.filter(date => days.has(date))).size, 0),
    })).filter(({ done }) => done > 0).sort((a, b) => b.done - a.done);
}
