import { supabase } from '../../supabaseClient';
import { logger } from '../../utils/logger';
import type { SubTask, Task } from '../../types';

export type TaskPositionPatch = {
  id: string;
  position: number;
};

/** Columns allowed when replaying task ops from the sync queue (snake_case). */
const TASK_SYNC_COLUMNS = new Set([
  'id',
  'title',
  'details',
  'list_id',
  'due_date',
  'completed_on',
  'completed_by',
  'acknowledged_by',
  'completion_mode',
  'skipped_on',
  'repeat',
  'position',
  'user_id',
  'carry_over',
  'subtasks',
  'reminder',
  'due_time',
  'deadline',
  'moved_days',
  'urgency',
  'images',
]);

const TASK_CAMEL_TO_SNAKE: Record<string, string> = {
  listId: 'list_id',
  dueDate: 'due_date',
  completedOn: 'completed_on',
  completedBy: 'completed_by',
  acknowledgedBy: 'acknowledged_by',
  completionMode: 'completion_mode',
  skippedOn: 'skipped_on',
  userId: 'user_id',
  carryOver: 'carry_over',
  time: 'due_time',
  movedDays: 'moved_days',
};

/**
 * Normalize queued task payloads for Supabase (snake_case, known columns only).
 * Legacy queue rows may contain camelCase or extra app-only fields.
 */
export function normalizeTaskSyncPayload(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (TASK_SYNC_COLUMNS.has(key)) {
      out[key] = value;
      continue;
    }
    const snake = TASK_CAMEL_TO_SNAKE[key];
    if (snake && TASK_SYNC_COLUMNS.has(snake)) {
      out[snake] = value;
    }
  }

  return out;
}

/** Client-only; tasks table has no updated_at column (see mapAppTaskToSupabaseTask). */
const CLIENT_ONLY_TASK_FIELDS = new Set(['updated_at', 'updatedAt']);

/** Strip fields that must not be sent to Supabase tasks table. */
export function taskFieldsForServer(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id' || CLIENT_ONLY_TASK_FIELDS.has(key)) continue;
    out[key] = value;
  }
  return out;
}

/** True when the patch only updates sort order (must use UPDATE, not UPSERT). */
export function isPositionOnlyTaskPatch(patch: Record<string, unknown>): boolean {
  const keys = Object.keys(patch).filter(
    (k) => k !== 'id' && !CLIENT_ONLY_TASK_FIELDS.has(k),
  );
  return keys.length > 0 && keys.every((k) => k === 'position');
}

/** UPSERT insert leg needs required NOT NULL columns; partial patches must use UPDATE. */
export function canTaskPatchUpsertInsert(patch: Record<string, unknown>): boolean {
  return typeof patch.title === 'string' && typeof patch.list_id === 'string';
}

async function applyTaskPatchOnServer(
  patch: Record<string, unknown>
): Promise<{ error: unknown | null }> {
  const id = patch.id;
  if (!id || typeof id !== 'string') {
    return { error: { message: 'Task sync patch missing id' } };
  }

  const fields = taskFieldsForServer(patch);
  if (Object.keys(fields).length === 0) {
    return { error: null };
  }

  const row = { id, ...fields };

  if (canTaskPatchUpsertInsert(patch)) {
    const { error } = await supabase.from('tasks').upsert([row as never]);
    return { error };
  }

  const { error } = await supabase.from('tasks').update(fields).eq('id', id);
  return { error };
}

export async function upsertTaskPatchesOnServer(
  patches: Record<string, unknown>[]
): Promise<{ error: unknown | null }> {
  if (patches.length === 0) return { error: null };

  const normalized = patches.map((p) => normalizeTaskSyncPayload(p)).filter((p) => p.id);
  if (normalized.length === 0) {
    return { error: { message: 'Task sync patch missing id' } };
  }

  for (const patch of normalized) {
    const { error } = await applyTaskPatchOnServer(patch);
    if (error) {
      logger.error('upsertTaskPatchesOnServer failed', {
        count: normalized.length,
        patchKeys: Object.keys(patch),
        positionOnly: isPositionOnlyTaskPatch(patch),
        error,
      }, 'taskSyncService');
      return { error };
    }
  }

  return { error: null };
}

export type TaskCompletionPatch = {
  id: string;
  completed_on: string[];
  completed_by: Record<string, string | string[]> | null;
  due_date?: string;
  acknowledged_by?: Record<string, string | string[]> | null;
  subtasks?: SubTask[];
};

export function buildTaskPositionPatch(
  taskId: string,
  position: number,
  _updatedAt?: string
): TaskPositionPatch {
  return {
    id: taskId,
    position,
  };
}

export function buildTaskPositionPatches(
  tasks: Array<{ id: string; position?: number }>,
  updatedAt?: string
): TaskPositionPatch[] {
  const ts = updatedAt ?? new Date().toISOString();
  return tasks.map((t, index) =>
    buildTaskPositionPatch(t.id, t.position ?? index, ts)
  );
}

export function buildTaskCompletionPatch(task: Task, _updatedAt?: string): TaskCompletionPatch {
  const patch: TaskCompletionPatch = {
    id: task.id,
    completed_on: task.completedOn,
    completed_by: task.completedBy ?? null,
  };
  if (!task.repeat && task.completedOn.includes(task.dueDate)) patch.due_date = task.dueDate;
  if (task.acknowledgedBy !== undefined) {
    patch.acknowledged_by = task.acknowledgedBy ?? null;
  }
  if (task.subtasks !== undefined) {
    patch.subtasks = task.subtasks;
  }
  return patch;
}

export function buildTaskSubtasksPatch(
  taskId: string,
  subtasks: SubTask[],
  _updatedAt?: string
): Pick<TaskCompletionPatch, 'id' | 'subtasks'> {
  return {
    id: taskId,
    subtasks,
  };
}

export async function mergeTaskCompletionOnServer(
  taskId: string,
  date: string,
  userId: string,
  completed: boolean
): Promise<{ error: unknown | null }> {
  const { error } = await supabase.rpc('merge_task_completion', {
    p_task_id: taskId,
    p_date: date.slice(0, 10),
    p_user_id: userId,
    p_completed: completed,
  });
  if (error) {
    logger.error('merge_task_completion failed', { taskId, date, completed, error }, 'taskSyncService');
  }
  return { error };
}

export async function patchTasksOnServer(
  patches: Record<string, unknown>[]
): Promise<{ error: unknown | null }> {
  return upsertTaskPatchesOnServer(patches);
}
