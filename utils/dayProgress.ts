import type { Habit, List, Task } from '../types';
import { getDailyHabitProgress, isHabitCompletedForDate } from './dailyHabitProgress';
import { getToday, getTomorrow, isTaskForDate, isTaskShownOnRelativeTomorrowView } from './dateUtils';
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
