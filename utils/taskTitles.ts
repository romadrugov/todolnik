import type { Task } from '../types';
import { getToday, isPlainDueSatisfiedByCompletions } from './dateUtils';

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Still to be done. Finished, skipped and expired one-off tasks stay in the data, but the user no longer sees them as tasks of the list. */
function isStillInList(task: Task, today: string): boolean {
  if (task.repeat) return true;
  if (isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn)) return false;
  if (task.skippedOn?.includes(task.dueDate)) return false;
  return task.carryOver !== false || task.dueDate >= today;
}

/**
 * Title for a new task: as typed, or with " (01)", " (02)" and so on
 * when the list already has an unfinished task of that name.
 */
export function titleForNewTask(title: string, tasksInList: Task[], today = getToday()): string {
  const base = title.trim();
  const openTitles = tasksInList.filter(task => isStillInList(task, today)).map(task => task.title.trim());
  if (!openTitles.some(open => sameTitle(open, base))) return base;

  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped} \\((\\d+)\\)$`, 'i');
  const numbers = openTitles.map(open => Number(open.match(pattern)?.[1] ?? 0));
  return `${base} (${String(Math.max(...numbers) + 1).padStart(2, '0')})`;
}
