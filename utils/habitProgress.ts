import type { Habit, SyncOperation } from '../types';

/** An increment is an intent, never a checkbox index captured by an old render. `extra` is one that may go over the daily count. */
export type HabitCompletionAction = number | 'increment' | 'extra';

export function nextHabitCompletions(habit: Habit, date: string, action?: HabitCompletionAction): string[] {
  const previous = habit.completedOn;
  const count = previous.filter(d => d === date).length;
  if (habit.type === 'do' && (habit.dailyCount ?? 1) > 1 && action !== undefined) {
    if (action === -1) return previous.filter(d => d !== date);
    if (action === 'extra') return [...previous, date];
    if (action === 'increment') return count >= habit.dailyCount! ? previous : [...previous, date];
    if (action < count) {
      const first = previous.indexOf(date);
      return [...previous.slice(0, first), ...previous.slice(first + 1)];
    }
    return count < habit.dailyCount! ? [...previous, date] : previous;
  }
  return count ? previous.filter(d => d !== date) : [...previous, date];
}

export interface PendingHabitCompletion {
  operationId: string;
  habit: Habit;
}

export function withHabitCompletion(habit: Habit, progress: Habit): Habit {
  return {
    ...habit,
    completedOn: progress.completedOn,
    currentProgress: progress.currentProgress,
    healthWaterEvents: progress.healthWaterEvents,
    currentStreak: progress.currentStreak,
    bestStreak: progress.bestStreak,
  };
}

/** Keep optimistic progress against stale Realtime/focus reads; take other remote fields. */
export function mergeServerHabit(
  local: Habit | undefined, server: Habit, pending: ReadonlyMap<string, PendingHabitCompletion>,
): Habit {
  const optimistic = pending.get(server.id)?.habit;
  if (optimistic && optimistic.userId === server.userId) return withHabitCompletion(server, optimistic);
  if (local?.updatedAt && server.updatedAt && Date.parse(server.updatedAt) < Date.parse(local.updatedAt)) return local;
  return server;
}

/** Identify the targeted, replaceable completion-only patch (not habit edits or goals). */
export function isHabitCompletionOperation(operation: SyncOperation): boolean {
  return operation.table === 'habits' && operation.type === 'update' &&
    Array.isArray(operation.data.completed_on) &&
    Object.keys(operation.data).every(key => ['id', 'user_id', 'completed_on', 'current_streak', 'best_streak', 'current_progress', 'health_water_events'].includes(key));
}
