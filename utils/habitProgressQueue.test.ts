import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncOperation } from '../types';
import {
  queueHabitCompletion, getSyncQueue, clearSyncQueue, clearFailedSyncQueue,
  updateSyncQueueOperation, moveToFailedSyncQueue, getFailedSyncQueueCount,
  removeFromSyncQueue,
} from '../db';

vi.mock('./logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } }));

const date = '2026-12-21';
const makeOp = (id: string, habit: string, count: number): SyncOperation => ({
  id, table: 'habits', type: 'update', timestamp: 1000, retries: 0,
  data: { id: habit, user_id: 'u', completed_on: Array(count).fill(date) },
});

describe('durable habit completion queue', () => {
  beforeEach(async () => { await clearSyncQueue(); await clearFailedSyncQueue(); });
  it('atomically coalesces a burst to the newest count per habit, keeping others', async () => {
    await Promise.all([
      ...Array.from({length:5}, (_,i) => queueHabitCompletion(makeOp('water-'+i, 'water', i+1))),
      queueHabitCompletion(makeOp('other-1','other',1)),
    ]);
    const queue = await getSyncQueue();
    expect(queue.map(o => o.id).sort()).toEqual(['other-1','water-4']);
    expect(queue.find(o => o.data.id === 'water')?.data.completed_on).toEqual(Array(5).fill(date));
  });
  it('cannot restore or delete the latest snapshot when an older in-flight write fails or succeeds', async () => {
    const old = makeOp('old','water',1);
    await queueHabitCompletion(old);
    await queueHabitCompletion(makeOp('new','water',5));
    await updateSyncQueueOperation({...old, retries: 1});
    await moveToFailedSyncQueue(old, {lastError:'network', retryable:true, userId:'u'});
    await removeFromSyncQueue(old.id);
    expect(await getFailedSyncQueueCount('u')).toBe(0);
    expect((await getSyncQueue()).map(o => o.id)).toEqual(['new']);
  });
});
