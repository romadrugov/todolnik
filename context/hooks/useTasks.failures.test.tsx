import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { List, SubTask, Task, User } from '../../types';
import { getToday, getTomorrow } from '../../utils/dateUtils';
import { mergeTaskCompletionOnServer } from '../services/taskSyncService';
import { addToSyncQueue } from '../../db';
import { useTasks } from './useTasks';

const answer = vi.hoisted(() => ({ error: null as unknown }));
vi.mock('../../db', () => ({ addToSyncQueue: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../supabaseClient', () => {
  const reply = () => Promise.resolve({ error: answer.error });
  return { supabase: { from: () => ({ insert: reply, update: () => ({ eq: reply }), delete: () => ({ eq: reply }) }) } };
});
vi.mock('../../utils/notifications', () => ({
  scheduleTaskReminder: vi.fn(), cancelTaskReminder: vi.fn(), cancelAllTaskReminders: vi.fn(), updateAllTaskReminders: vi.fn(),
}));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));
vi.mock('../../utils/retry', async original => ({ ...await original<object>(), retryWithBackoff: (run: () => unknown) => run() }));
vi.mock('../services/taskSyncService', async original => ({
  ...await original<object>(), mergeTaskCompletionOnServer: vi.fn(), patchTasksOnServer: vi.fn().mockResolvedValue({ error: null }),
}));

const HOME = '11111111-1111-4111-8111-111111111111', USER = '33333333-3333-4333-8333-333333333333';
const today = getToday(), tomorrow = getTomorrow();
const lists = [{ id: HOME, name: 'home', userId: USER, ownerId: USER }] as List[];
const task = (id: string, change: Partial<Task> = {}): Task =>
  ({ id, title: id, listId: HOME, dueDate: today, completedOn: [], repeat: null, position: 0, carryOver: true, userId: USER, ...change });
const lost = { message: 'TypeError: Failed to fetch' };
const refused = { message: 'new row violates row-level security policy', code: '42501' };

beforeEach(() => {
  vi.clearAllMocks();
  answer.error = null;
  vi.mocked(mergeTaskCompletionOnServer).mockResolvedValue({ error: null });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

/** Runs one action and returns the tasks on the screen after it, and what it threw. */
async function after(existing: Task[], action: (api: ReturnType<typeof useTasks>) => Promise<unknown>) {
  const root = createRoot(document.createElement('div'));
  let tasks = existing, api!: ReturnType<typeof useTasks>, thrown: unknown;
  function Harness() {
    const [state, setTasks] = useState(existing);
    tasks = state;
    api = useTasks({
      tasks: state, setTasks, tasksRef: useRef(state), lists, listsRef: useRef(lists), isOnline: true, isMutating: false, setIsMutating: vi.fn(),
      updateLastSyncSuccessAt: vi.fn(), getCurrentUserId: () => USER, userRef: useRef({ id: USER } as User), getListRole: async () => null, getListCollaborators: async () => [],
    });
    return null;
  }
  act(() => root.render(<Harness />));
  await act(async () => { try { await action(api); } catch (error) { thrown = error; } });
  act(() => root.unmount());
  return { tasks, thrown };
}
const add = (api: ReturnType<typeof useTasks>) => api.addTask({ title: 'milk', listId: HOME, dueDate: today, repeat: null, carryOver: true });

describe('a new task', () => {
  it('stays on the screen and in the queue when the connection is lost', async () => {
    answer.error = lost;
    const { tasks, thrown } = await after([], add);
    expect(thrown).toBeUndefined();
    expect(tasks).toHaveLength(1);
    expect(addToSyncQueue).toHaveBeenCalledTimes(1);
  });
  it('is taken back and not sent again when the server refuses it', async () => {
    answer.error = refused;
    const { tasks, thrown } = await after([], add);
    expect(thrown).toBeTruthy();
    expect(tasks).toEqual([]);
    expect(addToSyncQueue).not.toHaveBeenCalled();
  });
});

describe('a tick', () => {
  const tick = (date: string) => (api: ReturnType<typeof useTasks>) => api.toggleTaskCompletion('milk', date);
  it('stays and is queued when the connection is lost', async () => {
    vi.mocked(mergeTaskCompletionOnServer).mockResolvedValue({ error: lost });
    const { tasks, thrown } = await after([task('milk')], tick(today));
    expect(thrown).toBeUndefined();
    expect(tasks[0].completedOn).toEqual([today]);
    expect(addToSyncQueue).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ completed_on: [today] }) }));
  });
  it('is taken back when the server refuses it', async () => {
    vi.mocked(mergeTaskCompletionOnServer).mockResolvedValue({ error: refused });
    const { tasks, thrown } = await after([task('milk')], tick(today));
    expect(thrown).toBeTruthy();
    expect(tasks[0].completedOn).toEqual([]);
    expect(addToSyncQueue).not.toHaveBeenCalled();
  });
  it('on the page of a moved subtask leaves the task with its other subtasks on its own day', async () => {
    const step = (id: string, dueDate?: string): SubTask => ({ id, title: id, completedOn: [], position: 0, carryOver: true, repeat: null, dueDate });
    const { tasks } = await after([task('milk', { subtasks: [step('open'), step('moved', tomorrow)] })], tick(tomorrow));
    expect(tasks[0].dueDate).toBe(today);
    expect(tasks[0].subtasks!.map(st => st.completedOn)).toEqual([[], [tomorrow]]);
  });
});

it('a new order of the tasks of one day keeps those of other days', async () => {
  const [one, two, later] = [task('one'), task('two', { position: 1 }), task('later', { dueDate: tomorrow, position: 2 })];
  const { tasks } = await after([one, two, later], api => api.updateTaskOrder([{ ...two, position: 0 }, { ...one, position: 1 }]));
  expect(tasks.map(t => t.id).sort()).toEqual(['later', 'one', 'two']);
});
