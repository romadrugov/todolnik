import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const warn = vi.hoisted(() => vi.fn());
vi.mock('./logger', () => ({ logger: { error: vi.fn(), warn, info: vi.fn(), debug: vi.fn() } }));

const STORES: Record<string, string[]> = {
  tasks: ['listId', 'dueDate'],
  lists: ['name'],
  habits: ['userId', 'startDate'],
  syncQueue: ['timestamp', 'table', 'type'],
  syncFailedQueue: ['timestamp', 'userId', 'failedAt', 'retryable'],
  listCollaborators: ['listId', 'userId', 'status'],
  userProfiles: ['email'],
};
const queuedOp = {
  id: 'old', type: 'update', table: 'tasks', timestamp: 1, retries: 0, data: { id: 't', title: 'stale' },
};
const failedOp = { ...queuedOp, id: 'old-failed', userId: 'u', lastError: 'x', failedAt: 1, retryable: true };

/** Create the database as an earlier build left it. Dexie multiplies versions by 10. */
const createExistingDb = (version: number, withOps = true, skipStores: string[] = []) =>
  new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('todolnikDB', version * 10);
    request.onupgradeneeded = () => {
      for (const [name, indexes] of Object.entries(STORES)) {
        if (skipStores.includes(name)) continue;
        const store = request.result.createObjectStore(name, { keyPath: 'id' });
        indexes.forEach((index) => store.createIndex(index, index));
        if (name === 'tasks') store.put({ id: 't', listId: 'l', title: 'kept' });
        if (withOps && name === 'syncQueue') store.put(queuedOp);
        if (withOps && name === 'syncFailedQueue') store.put(failedOp);
      }
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  });

const newOp = { type: 'insert' as const, table: 'tasks' as const, data: { id: 'new' } };

describe('local database upgrade to version 28', () => {
  beforeEach(() => {
    vi.resetModules();
    warn.mockReset();
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  const openApp = async () => {
    const { default: Dexie } = await import('dexie');
    const { default: FDBKeyRange } = await import('fake-indexeddb/lib/FDBKeyRange');
    Dexie.dependencies.indexedDB = indexedDB;
    Dexie.dependencies.IDBKeyRange = FDBKeyRange as unknown as typeof IDBKeyRange;
    return import('../db');
  };

  it('opens a version 27 database, keeps its data and queues offline edits again', async () => {
    await createExistingDb(27, false);
    const db = await openApp();
    await db.addToSyncQueue(newOp);
    expect((await db.getSyncQueue()).map((op) => op.data.id)).toEqual(['new']);
    expect(await db.getLocalTasks()).toHaveLength(1);
  });

  it('parks edits stuck in version 27 so neither sync nor retry can send them', async () => {
    await createExistingDb(27);
    const db = await openApp();
    expect(await db.getSyncQueue()).toEqual([]);
    expect(await db.getFailedSyncQueueCount('u')).toBe(0);
    expect(await db.requeueAllFailedSyncOperations('u')).toBe(0);
    const parked = await db.getFailedSyncQueue(db.PARKED_SYNC_OWNER);
    expect(parked.map((op) => op.id).sort()).toEqual(['old', 'old-failed']);
    expect(parked.find((op) => op.id === 'old')?.data).toEqual(queuedOp.data);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Parked'), { queued: 1, failed: 1 }, 'db'));
  });

  it('leaves pending edits of a working version 26 database in the queue', async () => {
    await createExistingDb(26);
    const db = await openApp();
    expect((await db.getSyncQueue()).map((op) => op.id)).toEqual(['old']);
    expect(await db.getFailedSyncQueueCount('u')).toBe(1);
  });

  it('upgrades a version 25 database that has no failed queue', async () => {
    await createExistingDb(25, true, ['syncFailedQueue']);
    const db = await openApp();
    expect((await db.getSyncQueue()).map((op) => op.id)).toEqual(['old']);
    expect(await db.getFailedSyncQueueCount('u')).toBe(0);
  });

  it('opens a version 27 database that has no failed queue', async () => {
    await createExistingDb(27, true, ['syncFailedQueue']);
    const db = await openApp();
    expect(await db.getSyncQueue()).toEqual([]);
    expect(await db.getFailedSyncQueue(db.PARKED_SYNC_OWNER)).toHaveLength(1);
  });

  it('creates a new database', async () => {
    const db = await openApp();
    await db.addToSyncQueue(newOp);
    expect(await db.getSyncQueue()).toHaveLength(1);
  });
});
