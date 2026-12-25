/**
 * Hook for managing sync queue synchronization
 * Handles automatic synchronization of pending operations with retry logic and status tracking
 */

import { useState, useEffect, useCallback, useRef, type RefObject } from 'react';
import { supabase } from '../../supabaseClient';
import { isSyncOperationPending, getSyncQueue, removeFromSyncQueue, updateSyncQueueOperation, moveToFailedSyncQueue, getFailedSyncQueueCount, requeueAllFailedSyncOperations } from '../../db';
import { logger } from '../../utils/logger';
import { getSyncErrorMessage, isAlreadySaved, isRetryableError } from '../../utils/retry';
import { groupSyncQueueByEntity } from '../../utils/syncQueueGrouping';
import { upsertTaskPatchesOnServer } from '../services/taskSyncService';
import { isHabitCompletionOperation } from '../../utils/habitProgress';
import type { User, SyncOperation } from '../../types';

/**
 * Sync status type
 */
export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'error';

/**
 * Hook parameters
 */
interface UseSyncParams {
  /** Whether the device is currently online */
  isOnline: boolean;
  onHabitCompletionSynced: (operation: SyncOperation, updatedAt?: string) => void;
  /** Reference to the current user */
  userRef: RefObject<User | null>;
}

/**
 * Return type for useSync hook
 */
interface UseSyncReturn {
  /** Current sync status */
  syncStatus: SyncStatus;
  /** Number of pending changes in the sync queue */
  pendingChanges: number;
  /** Timestamp of the last successful sync */
  lastSyncSuccessAt: number | null;
  /** Function to manually trigger synchronization */
  syncPendingOperations: () => Promise<void>;
  /** Number of operations that need user attention (failed DLQ) */
  failedSyncCount: number;
  /** Re-queue failed operations and attempt sync again */
  retryFailedSyncOperations: () => Promise<void>;
  /** Function to update lastSyncSuccessAt timestamp (used by CRUD operations) */
  updateLastSyncSuccessAt: () => void;
}

/**
 * Batch size for processing independent entity groups in parallel (CR-3).
 */
const BATCH_SIZE = 5;

/**
 * How long retryable operations stay in the active queue before moving to DLQ.
 */
const RETRYABLE_TIME_CAP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Interval for checking and syncing pending operations (in milliseconds)
 */
const SYNC_INTERVAL = 2000;

/**
 * Web Locks API name — serializes sync flush across tabs of the same origin.
 */
const SYNC_LOCK_NAME = 'todolnik-sync';

/**
 * Hook for managing sync queue synchronization
 * 
 * Automatically synchronizes pending operations when:
 * - Network comes back online
 * - User is authenticated and online
 * - Pending operations exist in the queue
 * 
 * @param params - Hook parameters
 * @returns Sync state and functions
 */
export const useSync = ({ isOnline, userRef, onHabitCompletionSynced }: UseSyncParams): UseSyncReturn => {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [pendingChanges, setPendingChanges] = useState(0);
  const [failedSyncCount, setFailedSyncCount] = useState(0);
  const [lastSyncSuccessAt, setLastSyncSuccessAt] = useState<number | null>(null);

  /** In-flight flush in this tab — concurrent callers await the same promise (CR-1). */
  const flushInFlightRef = useRef<Promise<void> | null>(null);

  const refreshFailedSyncCount = useCallback(async () => {
    const userId = userRef.current?.id;
    if (!userId) {
      setFailedSyncCount(0);
      return 0;
    }
    const count = await getFailedSyncQueueCount(userId);
    setFailedSyncCount(count);
    return count;
  }, [userRef]);

  const updateQueueStatus = useCallback(async () => {
    const queue = await getSyncQueue();
    const failedCount = await refreshFailedSyncCount();
    setPendingChanges(queue.length);

    if (!isOnline) {
      setSyncStatus('offline');
    } else if (failedCount > 0 || queue.length > 0) {
      setSyncStatus('error');
    } else {
      setSyncStatus('synced');
    }
  }, [isOnline, refreshFailedSyncCount]);

  const handleSyncFailure = useCallback(
    async (operation: SyncOperation, syncError: unknown) => {
      const userId = userRef.current?.id;
      if (!userId) return;

      const retryable = isRetryableError(syncError);
      const errorMessage = getSyncErrorMessage(syncError);

      if (!retryable) {
        await moveToFailedSyncQueue(operation, { lastError: errorMessage, retryable: false, userId });
        return;
      }

      const age = Date.now() - operation.timestamp;
      if (age >= RETRYABLE_TIME_CAP_MS) {
        await moveToFailedSyncQueue(operation, {
          lastError: `${errorMessage} (exceeded ${RETRYABLE_TIME_CAP_MS / (24 * 60 * 60 * 1000)}d retry window)`,
          retryable: true,
          userId,
        });
        return;
      }

      const updatedOp = { ...operation, retries: operation.retries + 1 };
      await updateSyncQueueOperation(updatedOp);
    },
    [userRef]
  );

  /**
   * One pass over the current sync queue (no cross-call mutex — caller must serialize).
   */
  const executeSyncFlush = useCallback(async () => {
    if (!isOnline || !userRef.current) {
      setSyncStatus('offline');
      const queue = await getSyncQueue();
      setPendingChanges(queue.length);
      await refreshFailedSyncCount();
      return;
    }

    const queue = await getSyncQueue();
    if (queue.length === 0) {
      setSyncStatus('synced');
      setPendingChanges(0);
      return;
    }

    setSyncStatus('syncing');
    setPendingChanges(queue.length);

    const processSyncOperation = async (operation: SyncOperation) => {
      let syncError: unknown = null;
      let habitUpdatedAt: string | undefined;
      const isHabitCompletion = isHabitCompletionOperation(operation);
      if (isHabitCompletion && !(await isSyncOperationPending(operation.id))) return;
      if (isHabitCompletion && operation.data.user_id !== userRef.current?.id) return;

      switch (operation.type) {
        case 'insert': {
          // @ts-ignore - Supabase typing doesn't support dynamic table access
          const { error: insertError } = await (supabase as any)
            .from(operation.table)
            .insert([operation.data as any]);
          syncError = isAlreadySaved(insertError) ? null : insertError;
          break;
        }

        case 'update':
          if (operation.table === 'ui_state') {
            // @ts-ignore - Supabase typing doesn't support dynamic table access
            const { error: updateError } = await (supabase as any)
              .from(operation.table)
              .upsert([operation.data as any]);
            syncError = updateError;
          } else if (isHabitCompletion) {
            const { id, user_id, ...patch } = operation.data;
            const { data, error } = await (supabase as any).from('habits')
              .update(patch).eq('id', String(id)).eq('user_id', String(user_id)).select('*').maybeSingle();
            syncError = error ?? (data ? null : { message: 'Habit completion row not found' });
            habitUpdatedAt = data?.updated_at ?? undefined;
          } else if (operation.table === 'tasks') {
            const raw = operation.data as Record<string, unknown>;
            if (!raw.id || typeof raw.id !== 'string') {
              syncError = { message: 'Task update missing id' };
              break;
            }
            const { error: taskError } = await upsertTaskPatchesOnServer([raw]);
            syncError = taskError;
          } else {
            const raw = operation.data as Record<string, unknown>;
            const id = raw.id;
            if (!id || typeof id !== 'string') {
              syncError = { message: `Update on ${operation.table} missing id` };
              break;
            }
            const { id: _id, ...patch } = raw;
            // @ts-ignore - Supabase typing doesn't support dynamic table access
            const { error: updateError } = await (supabase as any)
              .from(operation.table)
              .update(patch)
              .eq('id', id);
            syncError = updateError;
          }
          break;

        case 'delete': {
          const delData = operation.data as { id?: string; list_id?: string; user_id?: string };
          let deleteQuery = supabase.from(operation.table).delete();
          if (operation.table === 'list_collaborators' && delData.list_id != null && delData.user_id != null) {
            deleteQuery = deleteQuery.eq('list_id', delData.list_id).eq('user_id', delData.user_id);
          } else if (delData.id != null) {
            deleteQuery = deleteQuery.eq('id', delData.id);
          } else {
            syncError = { message: 'Delete requires id or (list_id + user_id for list_collaborators)' };
            break;
          }
          const { error: deleteError } = await deleteQuery;
          syncError = deleteError;
          break;
        }
      }

      if (syncError) {
        await handleSyncFailure(operation, syncError);
        return;
      }

      await removeFromSyncQueue(operation.id);
      if (isHabitCompletion) onHabitCompletionSynced(operation, habitUpdatedAt);
      logger.debug('Synced operation', { type: operation.type, table: operation.table, id: operation.id }, 'useSync');
      setLastSyncSuccessAt(Date.now());
    };

    const entityGroups = groupSyncQueueByEntity(queue);

    for (let i = 0; i < entityGroups.length; i += BATCH_SIZE) {
      const batch = entityGroups.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (entityOps) => {
          for (const operation of entityOps) {
            try {
              await processSyncOperation(operation);
            } catch (error) {
              logger.error('Failed to sync operation', error, 'useSync');
              await handleSyncFailure(operation, error);
            }
          }
        })
      );

      const remainingAfterBatch = await getSyncQueue();
      setPendingChanges(remainingAfterBatch.length);
    }

    await updateQueueStatus();
  }, [isOnline, userRef, handleSyncFailure, updateQueueStatus, refreshFailedSyncCount, onHabitCompletionSynced]);

  const runFlushWithLock = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      await navigator.locks.request(SYNC_LOCK_NAME, executeSyncFlush);
    } else {
      await executeSyncFlush();
    }
  }, [executeSyncFlush]);

  /**
   * Synchronize pending operations from the sync queue.
   * Serialized per tab (shared in-flight promise) and across tabs (Web Lock).
   */
  const syncPendingOperations = useCallback(async () => {
    if (flushInFlightRef.current) {
      return flushInFlightRef.current;
    }

    const promise = (async () => {
      await runFlushWithLock();

      // Ops enqueued while this flush ran — one extra pass under the same lock chain.
      if (isOnline && userRef.current) {
        const remaining = await getSyncQueue();
        if (remaining.length > 0) {
          await runFlushWithLock();
        }
      }
    })();

    flushInFlightRef.current = promise;
    try {
      await promise;
    } finally {
      flushInFlightRef.current = null;
    }
  }, [isOnline, userRef, runFlushWithLock]);

  const retryFailedSyncOperations = useCallback(async () => {
    const userId = userRef.current?.id;
    if (!userId) return;

    const requeued = await requeueAllFailedSyncOperations(userId);
    await refreshFailedSyncCount();
    if (requeued > 0) {
      await syncPendingOperations();
    }
  }, [userRef, refreshFailedSyncCount, syncPendingOperations]);

  // Immediate synchronization when network comes back online
  useEffect(() => {
    const handleOnline = async () => {
      logger.debug('Network online - syncing pending operations immediately', undefined, 'useSync');
      setSyncStatus('syncing');
      await syncPendingOperations();
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncPendingOperations]);

  // Periodic synchronization when online; auth may initialize after this effect.
  useEffect(() => {
    if (!isOnline) return;

    let syncInterval: ReturnType<typeof setInterval> | null = null;

    const checkAndSync = async () => {
      if (!userRef.current) return;
      const queue = await getSyncQueue();
      if (queue.length > 0) {
        setSyncStatus('syncing');
        await syncPendingOperations();
      }
    };

    // Check immediately on mount
    checkAndSync();

    // Always check while online: the queue can become nonempty after mount,
    // including when a rapid habit completion is queued during an active flush.
    syncInterval = setInterval(checkAndSync, SYNC_INTERVAL);

    return () => {
      if (syncInterval) clearInterval(syncInterval);
    };
  }, [isOnline, userRef, syncPendingOperations]);

  // Update status when online status changes (do not depend on syncStatus — avoids re-trigger loops)
  useEffect(() => {
    let cancelled = false;

    const updateStatus = async () => {
      const queue = await getSyncQueue();
      const failedCount = await refreshFailedSyncCount();
      if (cancelled) return;

      setPendingChanges(queue.length);

      if (!isOnline) {
        setSyncStatus('offline');
      } else if (failedCount > 0) {
        setSyncStatus('error');
      } else if (queue.length > 0) {
        setSyncStatus('syncing');
        syncPendingOperations().catch((error) =>
          logger.error('syncPendingOperations failed', error, 'useSync')
        );
      } else {
        setSyncStatus('synced');
      }
    };

    updateStatus();
    return () => {
      cancelled = true;
    };
  }, [isOnline, syncPendingOperations, refreshFailedSyncCount]);

  /**
   * Update lastSyncSuccessAt timestamp
   * Used by CRUD operations to update timestamp after successful operations
   */
  const updateLastSyncSuccessAt = useCallback(() => {
    setLastSyncSuccessAt(Date.now());
  }, []);

  return {
    syncStatus,
    pendingChanges,
    failedSyncCount,
    lastSyncSuccessAt,
    syncPendingOperations,
    retryFailedSyncOperations,
    updateLastSyncSuccessAt,
  };
};

