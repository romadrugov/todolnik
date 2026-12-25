import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { List, Task, User } from '../../types';
import { getToday, getYesterday } from '../../utils/dateUtils';
import { useTasks } from './useTasks';

vi.mock('../../db', () => ({ addToSyncQueue: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../supabaseClient', () => ({ supabase: {} }));
vi.mock('../../utils/notifications', () => ({
  scheduleTaskReminder: vi.fn(), cancelTaskReminder: vi.fn(), cancelAllTaskReminders: vi.fn(), updateAllTaskReminders: vi.fn(),
}));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));

const HOME = '11111111-1111-4111-8111-111111111111';
const WORK = '22222222-2222-4222-8222-222222222222';
const USER = '33333333-3333-4333-8333-333333333333';
const today = getToday();
const yesterday = getYesterday();
const lists = [HOME, WORK].map((id, position) => ({ id, name: id, color: '', textColor: '', position, userId: USER, ownerId: USER })) as List[];
let nextId = 0;
const milk = (change: Partial<Task> = {}): Task => ({
  id: `task-${nextId++}`, title: 'Milk', listId: HOME, dueDate: today, completedOn: [], repeat: null, position: 0, carryOver: true, userId: USER, ...change,
});

describe('the title of a new task', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  /** Adds "Milk" for today next to the given tasks and returns the titles of what was created and the old ones. */
  const add = async (existing: Task[]) => {
    let tasks = existing;
    let addTask!: ReturnType<typeof useTasks>['addTask'];
    function Harness() {
      const [state, setState] = useState(existing);
      tasks = state;
      addTask = useTasks({
        tasks: state, setTasks: setState, tasksRef: useRef(state), lists, listsRef: useRef(lists),
        isOnline: false, isMutating: false, setIsMutating: vi.fn(), updateLastSyncSuccessAt: vi.fn(),
        getCurrentUserId: () => USER, userRef: useRef({ id: USER } as User),
        getListRole: async () => null, getListCollaborators: async () => [],
      }).addTask;
      return null;
    }
    act(() => root.render(<Harness />));
    await act(() => addTask({ title: 'Milk', listId: HOME, dueDate: today, repeat: null, carryOver: true }));
    const isOld = (task: Task) => existing.some(old => old.id === task.id);
    return { created: tasks.filter(task => !isOld(task)).map(task => task.title), kept: tasks.filter(isOld) };
  };

  it.each([
    ['nothing', () => []],
    ['one done on an earlier day', () => [milk({ dueDate: yesterday, completedOn: [yesterday] })]],
    ['one done today', () => [milk({ completedOn: [today] })]],
    ['an unfinished one', () => [milk(), milk({ title: 'milk' })]],
    ['an unfinished one for another day', () => [milk({ dueDate: '2099-01-01' })]],
  ])('stays as typed next to %s, which stays as it was', async (_, others) => {
    const existing = others();
    const { created, kept } = await add(existing);
    expect(created).toEqual(['Milk']);
    expect(kept).toEqual(existing);
  });
});
