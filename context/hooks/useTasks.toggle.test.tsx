import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import type { List, Task, User } from '../../types';
import { getToday, getYesterday } from '../../utils/dateUtils';
import { mergeTaskCompletionOnServer, patchTasksOnServer } from '../services/taskSyncService';
import { addToSyncQueue } from '../../db';
import { useTasks } from './useTasks';

vi.mock('../../db', () => ({ addToSyncQueue: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../supabaseClient', () => ({ supabase: {} }));
vi.mock('../../utils/notifications', () => ({
  scheduleTaskReminder: vi.fn(), cancelTaskReminder: vi.fn(), cancelAllTaskReminders: vi.fn(), updateAllTaskReminders: vi.fn(),
}));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));
vi.mock('../services/taskSyncService', async original => ({
  ...await original<object>(), mergeTaskCompletionOnServer: vi.fn().mockResolvedValue({ error: null }), patchTasksOnServer: vi.fn().mockResolvedValue({ error: null }),
}));

const today = getToday();
const yesterday = getYesterday();
const lists = [{ id: 'home', name: 'home', userId: 'me', ownerId: 'me' }] as List[];

beforeEach(() => { vi.clearAllMocks(); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });

/** Ticks a task that is due today, for the given day. */
async function tick(date: string, isOnline: boolean) {
  const root = createRoot(document.createElement('div'));
  let toggle!: ReturnType<typeof useTasks>['toggleTaskCompletion'];
  function Harness() {
    const [tasks, setTasks] = useState<Task[]>([{ id: 'milk', title: 'milk', listId: 'home', dueDate: today, completedOn: [], repeat: null, position: 0, carryOver: true, userId: 'me' }]);
    toggle = useTasks({
      tasks, setTasks, tasksRef: useRef(tasks), lists, listsRef: useRef(lists), isOnline, isMutating: false, setIsMutating: vi.fn(),
      updateLastSyncSuccessAt: vi.fn(), getCurrentUserId: () => 'me', userRef: useRef({ id: 'me' } as User), getListRole: async () => null, getListCollaborators: async () => [],
    }).toggleTaskCompletion;
    return null;
  }
  act(() => root.render(<Harness />));
  await act(() => toggle('milk', date));
  act(() => root.unmount());
}
const dueSent = () => vi.mocked(patchTasksOnServer).mock.calls.flatMap(([patches]) => patches).filter(patch => 'due_date' in patch);

it('saves the day of the tick as the due day, so that the task is not due again after a reload', async () => {
  await tick(yesterday, true);
  expect(mergeTaskCompletionOnServer).toHaveBeenCalledWith('milk', yesterday, 'me', true);
  expect(dueSent()).toEqual([{ id: 'milk', due_date: yesterday }]);
});
it('sends no day when it does not change', async () => {
  await tick(today, true);
  expect(dueSent()).toEqual([]);
});
it('queues the day together with the tick while offline', async () => {
  await tick(yesterday, false);
  expect(addToSyncQueue).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ completed_on: [yesterday], due_date: yesterday }) }));
});
