import type { Habit } from '../types';
import { getToday } from './dateUtils';

/** A habit contributes one item to the daily total, independently of its display mode. */
export function isHabitCompletedForDate(habit: Habit, date: string, today = getToday()): boolean {
    if (date < habit.startDate || date > today) return false;
    const completions = habit.completedOn ?? [];
    if (habit.type === 'avoid') {
        // A day of avoidance cannot be finalized until it ends.
        if (date === today) return false;
        if (habit.approach === 'goal' && (habit.goalTarget ?? 0) > 0) {
            return (habit.currentProgress?.[date] ?? 0) <= habit.goalTarget! && !completions.includes(date);
        }
        return !completions.includes(date);
    }
    if (habit.approach === 'goal' && (habit.goalTarget ?? 0) > 0) {
        return (habit.currentProgress?.[date] ?? 0) >= habit.goalTarget!;
    }
    return completions.filter(d => d === date).length >= Math.max(1, habit.dailyCount ?? 1);
}
export function getDailyHabitProgress(habits: Habit[], date: string, today = getToday()) {
    const active = habits.filter(habit => habit.startDate <= date);
    return { total: active.length, completed: active.filter(habit => isHabitCompletedForDate(habit, date, today)).length };
}
