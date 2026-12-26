import 'fake-indexeddb/auto';
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Task } from '../../types';
import { readNotedCompletions } from '../../utils/notifications';
import { useNotedCompletions } from './useNotedCompletions';

vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));

const task = (id: string, change: Partial<Task> = {}): Task =>
  ({ id, title: id, listId: 'home', dueDate: '2026-12-21', completedOn: [], repeat: null, position: 0, carryOver: true, userId: 'me', ...change });
/** What the service worker leaves when no page is open. */
const note = async (taskId: string, timestamp = Date.now(), dueDate = '2026-12-21') => {
  await readNotedCompletions();
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('todolnikNotifications');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  await new Promise<void>(resolve => {
    const transaction = db.transaction(['taskCompletionCache'], 'readwrite');
    transaction.objectStore('taskCompletionCache').put({ key: `noted-${taskId}-${dueDate}`, isNoted: true, taskId, dueDate, timestamp });
    transaction.oncomplete = () => resolve();
  });
  db.close();
};

let root: ReturnType<typeof createRoot>;
let worker: EventTarget;
let tasks: Task[], setTasks: (tasks: Task[]) => void;
const toggle = vi.fn();
function Harness({ initial, isLoaded = true }: { initial: Task[]; isLoaded?: boolean }) {
  const [state, setState] = useState(initial);
  [tasks, setTasks] = [state, setState];
  // From the tasks of this render, as in the store: a second tick at the same time would undo the first one.
  useNotedCompletions(state, async (id, date) => {
    await toggle(id, date);
    setState(state.map(item => item.id === id ? { ...item, completedOn: [...item.completedOn, date] } : item));
  }, isLoaded);
  return null;
}
const settle = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 100); }));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  worker = new EventTarget();
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
  toggle.mockReset().mockResolvedValue(undefined);
  root = createRoot(document.createElement('div'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  Reflect.deleteProperty(navigator, 'serviceWorker');
  indexedDB.deleteDatabase('todolnikNotifications');
});

it('saves the ticks made while the app was closed, once the tasks are loaded', async () => {
  await note('milk');
  await note('bread');
  await act(async () => root.render(<Harness initial={[]} />));
  await settle();
  expect(toggle).not.toHaveBeenCalled();
  await act(async () => setTasks([task('milk'), task('bread'), task('other')]));
  await settle();
  expect(tasks.map(item => item.completedOn)).toEqual([['2026-12-21'], ['2026-12-21'], []]);
  expect(await readNotedCompletions()).toEqual([]);
});
it('waits with the tasks of the last time on the screen until the server has answered', async () => {
  await note('milk');
  await act(async () => root.render(<Harness initial={[task('milk')]} isLoaded={false} />));
  await settle();
  expect(toggle).not.toHaveBeenCalled();
  await act(async () => root.render(<Harness initial={[]} />));
  await settle();
  expect(tasks[0].completedOn).toEqual(['2026-12-21']);
});
it('does not take back a tick that is there already', async () => {
  await note('milk');
  await act(async () => root.render(<Harness initial={[task('milk', { completedOn: ['2026-12-22'] })]} />));
  await settle();
  expect(toggle).not.toHaveBeenCalled();
  expect(await readNotedCompletions()).toEqual([]);
});
it('keeps a tick that could not be saved, and forgets one after a week', async () => {
  toggle.mockRejectedValue(new Error('refused'));
  await note('milk');
  await note('gone', Date.now() - 8 * 24 * 60 * 60 * 1000);
  await act(async () => root.render(<Harness initial={[task('milk'), task('gone')]} />));
  await settle();
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(await readNotedCompletions()).toEqual([{ taskId: 'milk', dueDate: '2026-12-21' }]);
});
it('ticks at once in an open app, and only once for two messages', async () => {
  await act(async () => root.render(<Harness initial={[task('milk')]} />));
  await settle();
  await act(async () => {
    for (const type of ['MARK_TASK_COMPLETE', 'TASK_COMPLETED_FROM_NOTIFICATION'])
      worker.dispatchEvent(new MessageEvent('message', { data: { type, taskId: 'milk', dueDate: '2026-12-21' } }));
  });
  await settle();
  expect(toggle).toHaveBeenCalledTimes(1);
  expect(tasks[0].completedOn).toEqual(['2026-12-21']);
});
