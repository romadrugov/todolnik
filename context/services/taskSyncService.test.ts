import { describe, expect, it } from 'vitest';
import {
  normalizeTaskSyncPayload,
  buildTaskCompletionPatch,
  buildTaskPositionPatch,
  buildTaskPositionPatches,
  isPositionOnlyTaskPatch,
  canTaskPatchUpsertInsert,
  taskFieldsForServer,
} from './taskSyncService';
import type { Task } from '../../types';

const baseTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  title: 'Test',
  listId: 'list-1',
  dueDate: '2026-06-15',
  completedOn: [],
  position: 0,
  repeat: null,
  carryOver: true,
  subtasks: [],
  ...overrides,
});

describe('buildTaskPositionPatch', () => {
  it('includes only id and position (updated_at is client-only)', () => {
    expect(buildTaskPositionPatch('task-1', 3, '2026-06-15T12:00:00.000Z')).toEqual({
      id: 'task-1',
      position: 3,
    });
  });
});

describe('buildTaskPositionPatches', () => {
  it('maps ordered tasks to position patches', () => {
    expect(
      buildTaskPositionPatches(
        [
          { id: 'a', position: 1 },
          { id: 'b', position: 0 },
        ],
        '2026-06-15T12:00:00.000Z'
      )
    ).toEqual([
      { id: 'a', position: 1 },
      { id: 'b', position: 0 },
    ]);
  });
});

describe('buildTaskCompletionPatch', () => {
  it('includes only completion-related columns and the day it was done', () => {
    const patch = buildTaskCompletionPatch(
      baseTask({
        completedOn: ['2026-06-15'],
        completedBy: { '2026-06-15': 'user-1' },
        subtasks: [],
      }),
      '2026-06-15T12:00:00.000Z'
    );

    expect(patch).toEqual({
      id: 'task-1',
      completed_on: ['2026-06-15'],
      completed_by: { '2026-06-15': 'user-1' },
      due_date: '2026-06-15',
      subtasks: [],
    });
    expect(patch).not.toHaveProperty('title');
    expect(patch).not.toHaveProperty('details');
  });
});

describe('taskFieldsForServer', () => {
  it('drops updated_at before Supabase write', () => {
    expect(
      taskFieldsForServer({
        id: 'task-1',
        position: 2,
        updated_at: '2026-06-15T12:00:00.000Z',
      })
    ).toEqual({ position: 2 });
  });
});

describe('isPositionOnlyTaskPatch', () => {
  it('detects position reorder patches', () => {
    expect(isPositionOnlyTaskPatch(buildTaskPositionPatch('task-1', 2))).toBe(true);
    expect(
      isPositionOnlyTaskPatch({
        id: 'task-1',
        position: 1,
        updated_at: '2026-06-15T12:00:00.000Z',
      })
    ).toBe(true);
    expect(
      isPositionOnlyTaskPatch({
        id: 'task-1',
        position: 1,
        updated_at: '2026-06-15T12:00:00.000Z',
        title: 'extra',
      })
    ).toBe(false);
  });
});

describe('canTaskPatchUpsertInsert', () => {
  it('requires title and list_id for upsert insert', () => {
    expect(canTaskPatchUpsertInsert({ id: 'x', title: 'T', list_id: 'l' })).toBe(true);
    expect(canTaskPatchUpsertInsert({ id: 'x', position: 1 })).toBe(false);
  });
});

describe('normalizeTaskSyncPayload', () => {
  it('keeps snake_case task columns and drops unknown fields', () => {
    expect(
      normalizeTaskSyncPayload({
        id: 'task-1',
        position: 2,
        updated_at: '2026-06-15T12:00:00.000Z',
        title: 'ignored in position patch',
        foo: 'bar',
      })
    ).toEqual({
      id: 'task-1',
      position: 2,
      title: 'ignored in position patch',
    });
    expect(normalizeTaskSyncPayload({ id: 'x', foo: 'bar' })).toEqual({ id: 'x' });
  });

  it('maps legacy camelCase keys from old queue rows', () => {
    expect(
      normalizeTaskSyncPayload({
        id: 'task-1',
        listId: 'list-1',
        dueDate: '2026-06-15',
        completedOn: ['2026-06-15'],
      })
    ).toEqual({
      id: 'task-1',
      list_id: 'list-1',
      due_date: '2026-06-15',
      completed_on: ['2026-06-15'],
    });
  });
});
