import type { SubTask, Task } from '../types';
import { dueOfTicked, getToday, getTomorrow, isSubtaskForDate } from './dateUtils';

/**
 * A step of a one-off task that is not on the page of `date`, though it had to be done by then:
 * for example one of today, while another one set for Wednesday is ticked on the page of Wednesday.
 */
const isStillOwed = (subtask: SubTask, task: Task, date: string): boolean => {
    const due = subtask.dueDate || task.dueDate;
    return !task.repeat && !subtask.repeat && !subtask.completedOn.length && due <= date &&
        // Not carried over, it stays on its past day and holds nothing up.
        (subtask.carryOver !== false || due >= getToday());
};

/**
 * A task is done on a day when all its steps of that day are done and none is left from the days before.
 * Earlier days keep what was recorded for them: a subtask that was not there yet, or was hidden, must not undo them.
 *
 * @param changedDates - days whose subtasks were ticked, when they can be earlier ones
 */
export const updateTaskCompletionFromSubtasks = (task: Task, ...changedDates: string[]): Task => {
    const subtasks = task.subtasks || [];
    const today = getToday();
    const dates = new Set([...(task.completedOn || []), ...subtasks.flatMap(subtask => subtask.completedOn || []), today, ...changedDates, getTomorrow()]);
    const completedOn = [...dates].filter(date => {
        const ofDay = subtasks.filter(subtask => isSubtaskForDate(subtask, task.dueDate, date, task.repeat));
        // Without subtasks on this day the task keeps its own tick.
        if (!ofDay.length || (date < today && !changedDates.includes(date))) return task.completedOn.includes(date);
        return ofDay.every(subtask => subtask.completedOn.includes(date)) && !subtasks.some(subtask => isStillOwed(subtask, task, date));
    });
    return { ...task, completedOn };
};

/** The task as saved in its form: steps ticked, added or removed there settle it the same way as on the home screen. */
export const withSubtasksOfForm = (before: Task, after: Task): Task => {
    const ticks = (task: Task) => new Map((task.subtasks ?? []).map(subtask => [subtask.id, subtask.completedOn]));
    const [old, now] = [ticks(before), ticks(after)];
    const changed = [...new Set([...old.keys(), ...now.keys()])].flatMap(id => {
        const [was, is] = [old.get(id) ?? [], now.get(id) ?? []];
        return [...was.filter(day => !is.includes(day)), ...is.filter(day => !was.includes(day))];
    });
    if (!changed.length && old.size === now.size && [...now.keys()].every(id => old.has(id))) return after;
    const task = updateTaskCompletionFromSubtasks(after, ...changed);
    const ticked = task.completedOn.filter(day => !after.completedOn.includes(day)).sort().pop();
    return ticked ? { ...task, dueDate: dueOfTicked(task, ticked) } : task;
};
