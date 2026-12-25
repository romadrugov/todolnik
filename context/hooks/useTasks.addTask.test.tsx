import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { List, Task, User } from '../../types';
import { getToday, getTomorrow, getYesterday } from '../../utils/dateUtils';
import { useTasks, type AddTaskOptions } from './useTasks';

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
const done = (change: Partial<Task> = {}) => milk({ dueDate: yesterday, completedOn: [yesterday], ...change });

describe('the title of a new task', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  /** Adds "Milk" for today next to the given tasks and returns the titles of what was created. */
  const add = async (existing: Task[], change: Partial<Task> = {}, options: AddTaskOptions = { quickAdd: true }) => {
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
    await act(() => addTask({ title: 'Milk', listId: HOME, dueDate: today, repeat: null, carryOver: true, ...change }, options));
    return tasks.filter(task => !existing.some(old => old.id === task.id)).map(task => task.title);
  };

  it('stays as typed when the list has no unfinished task of that name', async () => {
    expect(await add([])).toEqual(['Milk']);
  });
  it.each([
    ['done on an earlier day', () => done()],
    ['done today', () => milk({ completedOn: [today] })],
    ['done late', () => milk({ dueDate: '2026-01-01', completedOn: [yesterday] })],
    ['skipped', () => milk({ skippedOn: [today] })],
    ['open in another list', () => milk({ listId: WORK })],
  ])('stays as typed when the other one is %s', async (_, other) => {
    expect(await add([other()])).toEqual(['Milk']);
  });
  it('stays as typed when the other one has expired without carrying over', async () => {
    expect(await add([milk({ dueDate: yesterday, carryOver: false })], { carryOver: false })).toEqual(['Milk']);
  });
  it('gets a number next to an unfinished task, on any day', async () => {
    expect(await add([milk()])).toEqual(['Milk (01)']);
    act(() => root.unmount()); root = createRoot(host);
    expect(await add([milk({ title: 'milk', dueDate: getTomorrow() })])).toEqual(['Milk (01)']);
  });
  it('gets a number when a finished one comes before the unfinished one', async () => {
    expect(await add([done(), milk()])).toEqual(['Milk (01)']);
  });
  it('counts only unfinished tasks', async () => {
    expect(await add([milk(), milk({ title: 'Milk (01)' }), done({ title: 'Milk (07)' })])).toEqual(['Milk (02)']);
  });
  it('follows the same rule in the full form', async () => {
    expect(await add([milk({ completedOn: [today] })], {}, { quickAdd: false })).toEqual(['Milk']);
    act(() => root.unmount()); root = createRoot(host);
    expect(await add([milk()], {}, { quickAdd: false })).toEqual(['Milk (01)']);
  });
});
