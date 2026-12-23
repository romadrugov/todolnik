import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncOperation } from '../../types';
import { loadUserData } from './useDataLoading';

const mocks = vi.hoisted(() => ({ respond: vi.fn(), error: vi.fn(), queue: vi.fn() }));
vi.mock('../../utils/logger', () => ({
  logger: { error: mocks.error, warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../db', () => ({
  getSyncQueue: mocks.queue,
  saveLocalUserProfiles: vi.fn(),
  saveLocalListCollaborators: vi.fn(),
}));
vi.mock('../../supabaseClient', () => ({
  supabase: {
    from: (table: string) => {
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'or', 'eq', 'in', 'order']) query[method] = () => query;
      query.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
        mocks.respond(table).then(resolve, reject);
      return query;
    },
  },
}));

beforeEach(() => {
  mocks.error.mockReset();
  mocks.queue.mockReset().mockResolvedValue([]);
  mocks.respond.mockReset().mockResolvedValue({ data: [], error: null });
});

describe('loadUserData timeout', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('does not report a timeout after a successful load', async () => {
    await expect(loadUserData('u')).resolves.toMatchObject({ lists: [], tasks: [], habits: [] });
    await vi.advanceTimersByTimeAsync(60000);
    const timeoutLogs = mocks.error.mock.calls
      .filter(([message]) => String(message).includes('Data loading timeout'));
    expect(timeoutLogs).toHaveLength(0);
  });
});

describe('loadUserData with edits still in the sync queue', () => {
  const date = '2026-12-23';
  const op = (id: string, fields: Partial<SyncOperation>): SyncOperation => ({
    id, type: 'update', table: 'tasks', timestamp: 1, retries: 0, data: {}, ...fields,
  });
  const completion = op('done', {
    data: { id: 't1', completed_on: [date], completed_by: { [date]: 'u' } },
  });
  const position = op('move', { timestamp: 2, data: { id: 't1', position: 5 } });

  beforeEach(() => {
    const rows: Record<string, unknown[]> = {
      lists: [{ id: 'l1', name: 'List', color: 'c', position: 0, user_id: 'u', owner_id: 'u' }],
      tasks: [
        { id: 't1', title: 'One', list_id: 'l1', due_date: date, completed_on: [], position: 0 },
        { id: 't2', title: 'Two', list_id: 'l1', due_date: date, completed_on: [], position: 1 },
      ],
    };
    mocks.respond.mockImplementation(async (table: string) => ({ data: rows[table] ?? [], error: null }));
  });

  it('keeps an offline completion when the read overtakes the queue', async () => {
    mocks.queue.mockResolvedValue([completion, position]);
    const { tasks } = await loadUserData('u');
    expect(tasks[0]).toMatchObject({ title: 'One', completedOn: [date], completedBy: { [date]: 'u' }, position: 5 });
    expect(tasks[1].completedOn).toEqual([]);
  });

  it('keeps it when the queue is sent while the read is in flight', async () => {
    mocks.queue.mockResolvedValueOnce([completion]).mockResolvedValue([]);
    const { tasks } = await loadUserData('u');
    expect(tasks[0].completedOn).toEqual([date]);
  });

  it('applies repeated edits in the order they were made', async () => {
    const undone = op('undone', { timestamp: 3, data: { id: 't1', completed_on: [] } });
    mocks.queue.mockResolvedValueOnce([completion, undone]).mockResolvedValue([undone]);
    const { tasks } = await loadUserData('u');
    expect(tasks[0].completedOn).toEqual([]);
  });

  it('keeps queued new tasks and lists, and does not bring back queued deletions', async () => {
    mocks.queue.mockResolvedValue([
      op('list', { type: 'insert', table: 'lists', data: { id: 'l2', name: 'New', color: 'c' } }),
      op('add', { type: 'insert', data: { id: 't3', title: 'Three', list_id: 'l2', due_date: date } }),
      op('remove', { type: 'delete', data: { id: 't2' } }),
      op('missing', { data: { id: 'gone', position: 1 } }),
    ]);
    const { lists, tasks } = await loadUserData('u');
    expect(lists.map((l) => l.id)).toEqual(['l1', 'l2']);
    expect(tasks.map((t) => t.id)).toEqual(['t1', 't3']);
  });
});
