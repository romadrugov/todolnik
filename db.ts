import Dexie, { Table } from 'dexie';
import type { Task, List, Habit, SyncOperation, FailedSyncOperation, ListCollaborator, UserProfile } from './types';
import { logger } from './utils/logger';
import { isHabitCompletionOperation } from './utils/habitProgress';

/**
 * Owner given to operations parked by the version 28 upgrade. It matches no real
 * user, so they are kept on the device but never sent or offered for retry.
 */
export const PARKED_SYNC_OWNER = 'parked-before-v28';

// We extend Dexie to get type-safety for our tables.
export class TodolnikDB extends Dexie {
  tasks!: Table<Task>;
  lists!: Table<List>;
  habits!: Table<Habit>;
  syncQueue!: Table<SyncOperation>;
  syncFailedQueue!: Table<FailedSyncOperation>;
  listCollaborators!: Table<ListCollaborator>;
  userProfiles!: Table<UserProfile>;

  constructor() {
    super('todolnikDB');
    try {
      // Use version 22 to match existing database version
      // If database already exists with a higher version, Dexie will handle it
      (this as Dexie).version(25).stores({
        tasks: 'id, listId, dueDate', // Primary key 'id', and indexes for listId and dueDate
        lists: 'id, name',             // Primary key 'id', and index for name
        habits: 'id, userId, startDate', // Primary key 'id', indexes for userId and startDate
        syncQueue: 'id, timestamp, table, type', // Primary key 'id', indexes for timestamp, table, and type
        listCollaborators: 'id, listId, userId, status, [listId+userId]',
        userProfiles: 'id, email'
      });
      (this as Dexie).version(26).stores({
        tasks: 'id, listId, dueDate',
        lists: 'id, name',
        habits: 'id, userId, startDate',
        syncQueue: 'id, timestamp, table, type',
        syncFailedQueue: 'id, timestamp, userId, failedAt, retryable',
        listCollaborators: 'id, listId, userId, status, [listId+userId]',
        userProfiles: 'id, email'
      });

      // A build that is not in git raised some browsers to version 27, and later
      // builds that asked for 26 could not open the database there. Never declare a
      // version lower than one already released.
      let cameThroughV27 = false;
      (this as Dexie).version(27).stores({}).upgrade(() => {
        // Runs only for databases older than 27, which stayed usable all along.
        cameThroughV27 = true;
      });
      (this as Dexie).version(28).stores({}).upgrade(async (tx) => {
        if (cameThroughV27) return;
        // Queues in a version 27 database froze when it became unreadable. Sending
        // them now could overwrite newer server data, so park them instead.
        const queued: SyncOperation[] = await tx.table('syncQueue').toArray();
        const failed: FailedSyncOperation[] = await tx.table('syncFailedQueue').toArray();
        if (queued.length + failed.length === 0) return;

        await tx.table('syncFailedQueue').bulkPut([
          ...failed.map((op) => ({ ...op, userId: PARKED_SYNC_OWNER })),
          ...queued.map((op) => ({
            ...op,
            lastError: 'Parked: queued before the local database became unreadable',
            failedAt: Date.now(),
            retryable: false,
            userId: PARKED_SYNC_OWNER,
          })),
        ]);
        await tx.table('syncQueue').clear();
        // Outside the upgrade transaction: the logger makes network requests.
        setTimeout(() => {
          logger.warn('Parked stale sync operations during local database upgrade', {
            queued: queued.length,
            failed: failed.length,
          }, 'db');
        }, 0);
      });
    } catch (error) {
      logger.error('Failed to initialize IndexedDB schema', error, 'db');
      throw error;
    }
  }
}

// Create a single instance of the database to be used throughout the app.
// Wrap in try-catch to handle cases where IndexedDB is not available
let db: TodolnikDB;
let dbInitialized = false;

try {
  db = new TodolnikDB();
  dbInitialized = true;
} catch (error) {
  logger.error('Failed to create IndexedDB instance', error, 'db');
  // Create a dummy instance that will fail gracefully
  // This prevents the app from crashing, but operations will return empty results
  db = {} as TodolnikDB;
}

// Helper function to check if DB is available
const isDbAvailable = () => {
  if (!dbInitialized) {
    logger.warn('IndexedDB is not available. Local data operations will be skipped', undefined, 'db');
    return false;
  }
  return true;
};

// --- TASKS ---
export const getLocalTasks = async (): Promise<Task[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.tasks.toArray();
  } catch (error) {
    logger.error('Failed to get local tasks from IndexedDB', error, 'db');
    return [];
  }
};

export const saveLocalTasks = async (tasks: Task[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    // Get all existing task IDs
    const existingTaskIds = new Set(await db.tasks.toCollection().primaryKeys());
    // Get new task IDs
    const newTaskIds = new Set(tasks.map(t => t.id));
    
    // Delete tasks that are not in the new array
    const tasksToDelete = Array.from(existingTaskIds).filter(id => !newTaskIds.has(String(id)));
    if (tasksToDelete.length > 0) {
      await db.tasks.bulkDelete(tasksToDelete.map(id => String(id)));
    }
    
    // Upsert new/updated tasks
    if (tasks.length > 0) {
      await db.tasks.bulkPut(tasks);
    }
  } catch (error) {
    logger.error('Failed to save local tasks to IndexedDB', error, 'db');
    // Don't throw - allow app to continue without local storage
  }
};

export const clearLocalTasks = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.tasks.clear();
  } catch (error) {
    logger.error('Failed to clear local tasks from IndexedDB', error, 'db');
  }
};

// --- LISTS ---
export const getLocalLists = async (): Promise<List[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.lists.toArray();
  } catch (error) {
    logger.error('Failed to get local lists from IndexedDB', error, 'db');
    return [];
  }
};

export const saveLocalLists = async (lists: List[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    // Get all existing list IDs
    const existingListIds = new Set(await db.lists.toCollection().primaryKeys());
    // Get new list IDs
    const newListIds = new Set(lists.map(l => l.id));
    
    // Delete lists that are not in the new array
    const listsToDelete = Array.from(existingListIds).filter(id => !newListIds.has(String(id)));
    if (listsToDelete.length > 0) {
      await db.lists.bulkDelete(listsToDelete.map(id => String(id)));
    }
    
    // Upsert new/updated lists
    if (lists.length > 0) {
      await db.lists.bulkPut(lists);
    }
  } catch (error) {
    logger.error('Failed to save local lists to IndexedDB', error, 'db');
    // Don't throw - allow app to continue without local storage
  }
};

export const clearLocalLists = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.lists.clear();
  } catch (error) {
    logger.error('Failed to clear local lists from IndexedDB', error, 'db');
  }
};

// --- HABITS ---
export const getLocalHabits = async (): Promise<Habit[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.habits.toArray();
  } catch (error) {
    logger.error('Failed to get local habits from IndexedDB', error, 'db');
    return [];
  }
};

export const saveLocalHabits = async (habits: Habit[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    // Get all existing habit IDs
    const existingHabitIds = new Set(await db.habits.toCollection().primaryKeys());
    // Get new habit IDs
    const newHabitIds = new Set(habits.map(h => h.id));
    
    // Delete habits that are not in the new array
    const habitsToDelete = Array.from(existingHabitIds).filter(id => !newHabitIds.has(String(id)));
    if (habitsToDelete.length > 0) {
      await db.habits.bulkDelete(habitsToDelete.map(id => String(id)));
    }
    
    // Upsert new/updated habits
    if (habits.length > 0) {
      await db.habits.bulkPut(habits);
    }
  } catch (error) {
    logger.error('Failed to save local habits to IndexedDB', error, 'db');
    // Don't throw - allow app to continue without local storage
  }
};

export const clearLocalHabits = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.habits.clear();
  } catch (error) {
    logger.error('Failed to clear local habits from IndexedDB', error, 'db');
  }
};

// --- LIST COLLABORATORS ---
export const getLocalListCollaborators = async (listId: string): Promise<ListCollaborator[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.table('listCollaborators').where('listId').equals(listId).toArray();
  } catch (error) {
    logger.error('Failed to get local list collaborators', error, 'db');
    return [];
  }
};

export const getLocalListCollaborator = async (
  listId: string,
  userId: string
): Promise<ListCollaborator | undefined> => {
  if (!isDbAvailable()) return undefined;
  try {
    return await db
      .table('listCollaborators')
      .where('[listId+userId]')
      .equals([listId, userId])
      .first();
  } catch (error) {
    logger.error('Failed to get local list collaborator', error, 'db');
    return undefined;
  }
};

export const getLocalUserInvites = async (userId: string): Promise<ListCollaborator[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db
      .table('listCollaborators')
      .where('userId')
      .equals(userId)
      .filter((c) => c.status === 'pending')
      .toArray();
  } catch (error) {
    logger.error('Failed to get local user invites', error, 'db');
    return [];
  }
};

export const saveLocalListCollaborators = async (collaborators: ListCollaborator[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('listCollaborators').bulkPut(collaborators);
  } catch (error) {
    logger.error('Failed to save local list collaborators', error, 'db');
  }
};

/** Replace all collaborators for a list (e.g. after fetch). Removes stale rows so owner sees correct list after someone leaves. */
export const replaceLocalListCollaboratorsForList = async (listId: string, collaborators: ListCollaborator[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    const existing = await db.table('listCollaborators').where('listId').equals(listId).toArray();
    for (const row of existing) {
      await db.table('listCollaborators').delete(row.id);
    }
    if (collaborators.length > 0) {
      await db.table('listCollaborators').bulkPut(collaborators);
    }
  } catch (error) {
    logger.error('Failed to replace local list collaborators', error, 'db');
  }
};

export const removeLocalListCollaboratorById = async (id: string): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('listCollaborators').delete(id);
  } catch (error) {
    logger.error('Failed to remove local list collaborator', error, 'db');
  }
};

export const clearLocalListCollaborators = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('listCollaborators').clear();
  } catch (error) {
    logger.error('Failed to clear local list collaborators', error, 'db');
  }
};

// --- USER PROFILES ---
export const getLocalUserProfileById = async (userId: string): Promise<UserProfile | undefined> => {
  if (!isDbAvailable()) return undefined;
  try {
    return await db.table('userProfiles').get(userId);
  } catch (error) {
    logger.error('Failed to get local user profile by id', error, 'db');
    return undefined;
  }
};

export const getLocalUserProfileByEmail = async (email: string): Promise<UserProfile | undefined> => {
  if (!isDbAvailable()) return undefined;
  try {
    return await db.table('userProfiles').where('email').equals(email).first();
  } catch (error) {
    logger.error('Failed to get local user profile by email', error, 'db');
    return undefined;
  }
};

export const saveLocalUserProfiles = async (profiles: UserProfile[]): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('userProfiles').bulkPut(profiles);
  } catch (error) {
    logger.error('Failed to save local user profiles', error, 'db');
  }
};

export const clearLocalUserProfiles = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('userProfiles').clear();
  } catch (error) {
    logger.error('Failed to clear local user profiles', error, 'db');
  }
};

// --- SYNC QUEUE ---
export const addToSyncQueue = async (operation: Omit<SyncOperation, 'id' | 'timestamp' | 'retries'>): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    // Use crypto.randomUUID if available, otherwise fallback to timestamp-based ID
    const generateId = () => {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
      }
      return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    };
    
    const syncOp: SyncOperation = {
      id: generateId(),
      timestamp: Date.now(),
      retries: 0,
      ...operation
    };
    await db.table('syncQueue').add(syncOp);
    logger.debug('Added to sync queue', { type: syncOp.type, table: syncOp.table, id: syncOp.id }, 'db');
  } catch (error) {
    logger.error('Failed to add to sync queue', error, 'db');
  }
};

/** Persist the latest completion snapshot atomically. An older in-flight
 * operation has its own ID, so its acknowledgement cannot delete this one. */
export async function queueHabitCompletion(operation: SyncOperation): Promise<void> {
  if (!isDbAvailable()) throw new Error('Local habit progress storage unavailable');
  await db.transaction('rw', db.syncQueue, db.syncFailedQueue, async () => {
    const sameHabit = (op: SyncOperation) =>
      isHabitCompletionOperation(op) && op.data.id === operation.data.id &&
      op.data.user_id === operation.data.user_id;
    const queued = await db.syncQueue.where('table').equals('habits').toArray();
    const failed = await db.syncFailedQueue.where('userId').equals(String(operation.data.user_id)).toArray();
    const replaced = queued.filter(sameHabit);
    const timestamp = Math.max(operation.timestamp, ...queued.map(op => op.timestamp + 1));
    await db.syncQueue.bulkDelete(replaced.map(op => op.id));
    await db.syncFailedQueue.bulkDelete(failed.filter(sameHabit).map(op => op.id));
    await db.syncQueue.add({ ...operation, timestamp });
  });
}

export const isSyncOperationPending = async (id: string): Promise<boolean> =>
  isDbAvailable() && !!(await db.syncQueue.get(id));

export const getSyncQueue = async (): Promise<SyncOperation[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.table('syncQueue').orderBy('timestamp').toArray();
  } catch (error: any) {
    // Handle version errors gracefully - database might be in transition
    if (error?.name === 'VersionError' || error?.name === 'DatabaseClosedError') {
      logger.warn('Database version mismatch, sync queue unavailable', { 
        errorName: error.name, 
        message: error.message 
      }, 'db');
      return [];
    }
    logger.error('Failed to get sync queue', error, 'db');
    return [];
  }
};

export const removeFromSyncQueue = async (id: string): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('syncQueue').delete(id);
    logger.debug('Removed from sync queue', id, 'db');
  } catch (error) {
    logger.error('Failed to remove from sync queue', error, 'db');
  }
};

export const updateSyncQueueOperation = async (operation: SyncOperation): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    if (isHabitCompletionOperation(operation)) {
      // Do not resurrect a progress snapshot superseded while it was in flight.
      await db.syncQueue.update(operation.id, operation);
    } else {
      await db.table('syncQueue').put(operation);
    }
  } catch (error) {
    logger.error('Failed to update sync queue operation', error, 'db');
  }
};

export const clearSyncQueue = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.table('syncQueue').clear();
    logger.debug('Sync queue cleared', undefined, 'db');
  } catch (error) {
    logger.error('Failed to clear sync queue', error, 'db');
  }
};

// --- FAILED SYNC QUEUE (DLQ) ---

export const moveToFailedSyncQueue = async (
  operation: SyncOperation,
  meta: { lastError: string; retryable: boolean; userId: string }
): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    const failed: FailedSyncOperation = {
      ...operation,
      lastError: meta.lastError,
      failedAt: Date.now(),
      retryable: meta.retryable,
      userId: meta.userId,
    };
    await db.transaction('rw', db.syncQueue, db.syncFailedQueue, async () => {
      if (isHabitCompletionOperation(operation) && !(await db.syncQueue.get(operation.id))) return;
      await db.syncFailedQueue.put(failed);
      await db.syncQueue.delete(operation.id);
    });
    logger.warn('Moved operation to failed sync queue', {
      id: operation.id,
      table: operation.table,
      type: operation.type,
      retryable: meta.retryable,
    }, 'db');
  } catch (error) {
    logger.error('Failed to move operation to failed sync queue', error, 'db');
  }
};

export const getFailedSyncQueue = async (userId: string): Promise<FailedSyncOperation[]> => {
  if (!isDbAvailable()) return [];
  try {
    return await db.syncFailedQueue.where('userId').equals(userId).sortBy('failedAt');
  } catch (error) {
    logger.error('Failed to get failed sync queue', error, 'db');
    return [];
  }
};

export const getFailedSyncQueueCount = async (userId: string): Promise<number> => {
  if (!isDbAvailable()) return 0;
  try {
    return await db.syncFailedQueue.where('userId').equals(userId).count();
  } catch (error) {
    logger.error('Failed to count failed sync queue', error, 'db');
    return 0;
  }
};

export const requeueAllFailedSyncOperations = async (userId: string): Promise<number> => {
  if (!isDbAvailable()) return 0;
  try {
    const failed = await getFailedSyncQueue(userId);
    if (failed.length === 0) return 0;

    await db.transaction('rw', db.syncQueue, db.syncFailedQueue, async () => {
      for (const op of failed) {
        if (isHabitCompletionOperation(op) && !(await db.syncFailedQueue.get(op.id))) continue;
        const { lastError: _lastError, failedAt: _failedAt, retryable: _retryable, userId: _userId, ...syncOp } = op;
        await db.syncQueue.put({
          ...syncOp,
          retries: 0,
          timestamp: Date.now(),
        });
        await db.syncFailedQueue.delete(op.id);
      }
    });

    logger.info('Requeued failed sync operations', { count: failed.length }, 'db');
    return failed.length;
  } catch (error) {
    logger.error('Failed to requeue failed sync operations', error, 'db');
    return 0;
  }
};

export const clearFailedSyncQueue = async (): Promise<void> => {
  if (!isDbAvailable()) return;
  try {
    await db.syncFailedQueue.clear();
    logger.debug('Failed sync queue cleared', undefined, 'db');
  } catch (error) {
    logger.error('Failed to clear failed sync queue', error, 'db');
  }
};

export const preservePendingSyncForUser = async (userId: string): Promise<number> => {
  if (!isDbAvailable()) return 0;
  try {
    const queue = await getSyncQueue();
    if (queue.length === 0) return 0;

    await db.transaction('rw', db.syncQueue, db.syncFailedQueue, async () => {
      for (const operation of queue) {
        const failed: FailedSyncOperation = {
          ...operation,
          lastError: 'Signed out before sync completed',
          failedAt: Date.now(),
          retryable: true,
          userId,
        };
        if (isHabitCompletionOperation(operation) && !(await db.syncQueue.get(operation.id))) continue;
        await db.syncFailedQueue.put(failed);
        await db.syncQueue.delete(operation.id);
      }
    });

    logger.info('Preserved pending sync operations for user', { userId, count: queue.length }, 'db');
    return queue.length;
  } catch (error) {
    logger.error('Failed to preserve pending sync operations', error, 'db');
    return 0;
  }
};

export interface ClearLocalDataOptions {
  /** Keep sync queues so unsynced edits survive logout / token issues (CR-4). */
  preserveSync?: boolean;
}

// --- UTILITY ---
// Clears cached user content from IndexedDB. Sync queues are preserved by default.
/** Drops unsent changes of a deleted account; other accounts on this device keep theirs. */
export const discardPendingSyncForUser = async (userId: string): Promise<void> => {
  if (!isDbAvailable()) return;
  await clearSyncQueue();
  await db.syncFailedQueue.filter(operation => operation.userId === userId).delete();
};

export const clearLocalData = async (options: ClearLocalDataOptions = {}): Promise<void> => {
  const preserveSync = options.preserveSync ?? true;
  if (!isDbAvailable()) return;
  try {
    const clears: Promise<void>[] = [
      clearLocalTasks(),
      clearLocalLists(),
      clearLocalHabits(),
      clearLocalListCollaborators(),
      clearLocalUserProfiles(),
    ];
    if (!preserveSync) {
      clears.push(clearSyncQueue(), clearFailedSyncQueue());
    }
    await Promise.all(clears);
  } catch (error) {
    logger.error('Failed to clear local data from IndexedDB', error, 'db');
  }
};
