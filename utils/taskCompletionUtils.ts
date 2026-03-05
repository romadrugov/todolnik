/**
 * Shared logic for "task fully completed" (all participants in "all" mode).
 * Used by TasksScreen (list order, auto-collapse) and TaskList (list checkmark, collapse).
 */

import type { Task, List } from '../types';
import { isSubtaskForDate } from './dateUtils';

const dateNorm = (s: string) => (s || '').slice(0, 10);

function getByDate<T>(m: Record<string, T> | undefined, d: string): T | undefined {
  if (!d || !m) return undefined;
  const norm = dateNorm(d);
  const key = Object.keys(m).find((k) => dateNorm(k) === norm);
  return key !== undefined ? m[key] : undefined;
}

function completedOnIncludes(arr: string[] | undefined, d: string): boolean {
  return (arr || []).some((x) => dateNorm(x) === dateNorm(d));
}

/**
 * Required participant ids for "all" mode: owner + accepted collaborators (edit/admin).
 * When list.collaborators is not populated, uses sharedWithAvatars + currentUserId.
 */
export function getRequiredParticipantIds(list: List | null, currentUserId?: string): string[] {
  if (!list) return [];
  const ids = new Set<string>();
  if (list.ownerId) ids.add(list.ownerId);
  if (list.collaborators?.length) {
    list.collaborators.forEach((c) => {
      if (c.role === 'edit' || c.role === 'admin') ids.add(c.userId);
    });
  } else if (list.isShared) {
    list.sharedWithAvatars?.forEach((a) => ids.add(a.userId));
    if (currentUserId) ids.add(currentUserId);
  }
  return Array.from(ids);
}

/**
 * Returns true when the task is "fully" completed for the given date:
 * - In "all" mode (shared list): all required participants have completed/acknowledged for this date.
 * - Otherwise: task.completedOn includes the date (and subtasks if any).
 * Used for list-level completion (checkmark, collapse, move to end).
 */
export function isTaskFullyCompletedForDate(
  task: Task,
  list: List | null,
  currentDate: string,
  currentUserId?: string
): boolean {
  if (!currentDate) return false;
  const subtasksForDate = (task.subtasks || []).filter((st) =>
    isSubtaskForDate(st, task.dueDate, currentDate, task.repeat)
  );
  const subtasksDone =
    subtasksForDate.length === 0 ||
    subtasksForDate.every((st) => completedOnIncludes(st.completedOn, currentDate));
  if (!subtasksDone) return false;
  const completionMode = task.completionMode ?? 'any';
  const isSharedList = !!list?.isShared;
  if (completionMode === 'all' && isSharedList && list) {
    const required = getRequiredParticipantIds(list, currentUserId);
    if (required.length === 0) return completedOnIncludes(task.completedOn, currentDate);
    const completedByRaw = getByDate(task.completedBy, currentDate);
    const acknowledgedRaw = getByDate(task.acknowledgedBy, currentDate);
    const completedByArr = Array.isArray(completedByRaw)
      ? completedByRaw
      : completedByRaw != null && completedByRaw !== ''
        ? [completedByRaw]
        : [];
    const acknowledgedArr = Array.isArray(acknowledgedRaw)
      ? acknowledgedRaw
      : acknowledgedRaw != null
        ? [acknowledgedRaw]
        : [];
    const completedOrAck = Array.from(new Set([...completedByArr, ...acknowledgedArr]));
    return required.every((id) => completedOrAck.includes(id));
  }
  return completedOnIncludes(task.completedOn, currentDate);
}
