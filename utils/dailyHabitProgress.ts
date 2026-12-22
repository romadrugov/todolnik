import type { Habit } from '../types';
import { getToday } from './dateUtils';

/** Each habit contributes at most one point, even for large numeric goals. */
export function getHabitDailyFraction(habit: Habit, date: string, today = getToday()): number {
    if (date < habit.startDate || date > today) return 0;
    const completions = habit.completedOn ?? [];
    if (habit.type === 'avoid') {
        // Current-day avoidance is successful so far unless a slip or excess is recorded.
        if (completions.includes(date)) return 0;
        if (habit.approach === 'goal' && (habit.goalTarget ?? 0) > 0 &&
            (habit.currentProgress?.[date] ?? 0) > habit.goalTarget!) return 0;
        return 1;
    }
    if (habit.approach === 'goal' && (habit.goalTarget ?? 0) > 0) {
        const progress = habit.currentProgress?.[date] ?? 0;
        return Number.isFinite(progress) ? Math.max(0, Math.min(1, progress / habit.goalTarget!)) : 0;
    }
    return Math.min(1, completions.filter(d => d === date).length / Math.max(1, habit.dailyCount ?? 1));
}

/** Completion used for collapsing/sorting cards. An avoid habit remains actionable today. */
export function isHabitCompletedForDate(habit: Habit, date: string, today = getToday()): boolean {
    if (habit.type === 'avoid' && date === today) return false;
    return getHabitDailyFraction(habit, date, today) === 1;
}

/** Full habit count for the label, fractional sum for the overall progress indicator. */
export function getDailyHabitProgress(habits: Habit[], date: string, today = getToday()) {
    const active = habits.filter(habit => habit.startDate <= date);
    const fractions = active.map(habit => getHabitDailyFraction(habit, date, today));
    return {
        total: active.length,
        completed: fractions.filter(value => value === 1).length,
        progress: fractions.reduce((sum, value) => sum + value, 0),
    };
}
