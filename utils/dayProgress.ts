import type { Habit, List, Task } from '../types';
import { getAvoidStreak } from './avoidStreak';
import { getDailyHabitProgress, getHabitStreak, isHabitCompletedForDate } from './dailyHabitProgress';
import { getMultipleWeeks, getToday, getTomorrow, isTaskForDate, isTaskShownOnRelativeTomorrowView } from './dateUtils';
import { isHabitScheduled } from './habitSchedule';
import { isTaskFullyCompletedForDate } from './taskCompletionUtils';

/** Tasks shown on the home screen for this date. */
export function getTasksForDate(tasks: Task[], date: string): Task[] {
    const visible = tasks.filter(task => isTaskForDate(task, date));
    return date === getTomorrow()
        ? visible.filter(task => isTaskShownOnRelativeTomorrowView(task, date, getToday()))
        : visible;
}

export interface DayProgress {
    total: number;
    /** Finished tasks and habits. */
    completed: number;
    /** 0..1, counts partly reached habit goals like the home screen does. */
    fraction: number;
    /** Titles still open; an avoid habit has nothing left to do. */
    openTasks: string[];
    openHabits: string[];
}

export function getDayProgress(tasks: Task[], lists: List[], habits: Habit[], date: string, userId?: string): DayProgress {
    const today = getToday();
    const byId = new Map(lists.map(list => [list.id, list]));
    const dayTasks = getTasksForDate(tasks, date);
    const openTasks = dayTasks.filter(task => !isTaskFullyCompletedForDate(task, byId.get(task.listId) ?? null, date, userId));
    const habitProgress = getDailyHabitProgress(habits, date, today);
    const total = dayTasks.length + habitProgress.total;
    const tasksDone = dayTasks.length - openTasks.length;
    return {
        total,
        completed: tasksDone + habitProgress.completed,
        fraction: total ? (tasksDone + habitProgress.progress) / total : 0,
        openTasks: openTasks.map(task => task.title),
        openHabits: habits.filter(habit => habit.type !== 'avoid' && isHabitScheduled(habit, date) &&
            !isHabitCompletedForDate(habit, date, today)).map(habit => habit.title),
    };
}

/** Finished share of every day of the current week; future days have no value yet. */
export function getWeekProgress(tasks: Task[], lists: List[], habits: Habit[], userId?: string) {
    const today = getToday();
    return getMultipleWeeks(1)[0].map(date => ({
        date,
        fraction: date > today ? null : getDayProgress(tasks, lists, habits, date, userId).fraction,
    }));
}

const currentStreak = (habit: Habit, today: string) =>
    habit.type === 'avoid' ? getAvoidStreak(habit, today, today).count : getHabitStreak(habit, today);

export function getProgressStats(tasks: Task[], habits: Habit[]) {
    const today = getToday();
    const streaks = habits.map(habit => ({ id: habit.id, title: habit.title, days: currentStreak(habit, today) }));
    return {
        running: streaks.filter(streak => streak.days > 0).sort((a, b) => b.days - a.days),
        // The stored record is only updated when a habit is marked, so a running streak may be longer.
        best: Math.max(0, ...streaks.map(streak => streak.days), ...habits.map(habit => habit.bestStreak ?? 0)),
        // In an avoid habit a marked day is a slip, not an achievement.
        done: tasks.reduce((sum, task) => sum + task.completedOn.length, 0) + habits
            .filter(habit => habit.type !== 'avoid')
            .reduce((sum, habit) => sum + new Set(habit.completedOn ?? []).size, 0),
    };
}
