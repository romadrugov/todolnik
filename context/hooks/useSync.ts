/**
 * Hook for managing sync queue synchronization
 * Handles automatic synchronization of pending operations with retry logic and status tracking
 */

import { useState, useEffect, useCallback, type RefObject } from 'react';
import { supabase } from '../../supabaseClient';
import { getSyncQueue, removeFromSyncQueue, updateSyncQueueOperation } from '../../db';
import { logger } from '../../utils/logger';
import type { User } from '../../types';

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
  /** Function to update lastSyncSuccessAt timestamp (used by CRUD operations) */
  updateLastSyncSuccessAt: () => void;
}

/**
 * Batch size for processing sync operations in parallel
 */
const BATCH_SIZE = 5;

/**
 * Maximum number of retries before removing an operation from the queue
 */
const MAX_RETRIES = 3;

/**
 * Interval for checking and syncing pending operations (in milliseconds)
 */
const SYNC_INTERVAL = 2000;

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
export const useSync = ({ isOnline, userRef }: UseSyncParams): UseSyncReturn => {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [pendingChanges, setPendingChanges] = useState(0);
  const [lastSyncSuccessAt, setLastSyncSuccessAt] = useState<number | null>(null);

  /**
   * Synchronize pending operations from the sync queue
   * Processes operations in batches for better performance
   */
  const syncPendingOperations = useCallback(async () => {
    // Check if online and user is authenticated
    if (!isOnline || !userRef.current) {
      setSyncStatus('offline');
      const queue = await getSyncQueue();
      setPendingChanges(queue.length);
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

    // Split queue into batches for parallel processing
    const batches: typeof queue[] = [];
    for (let i = 0; i < queue.length; i += BATCH_SIZE) {
      batches.push(queue.slice(i, i + BATCH_SIZE));
    }

    // Process batches sequentially, operations within each batch in parallel
    for (const batch of batches) {
      await Promise.allSettled(
        batch.map(async (operation) => {
          try {
            let error: { message: string } | null = null;

            switch (operation.type) {
              case 'insert':
                // @ts-ignore - Supabase typing doesn't support dynamic table access
                const { error: insertError } = await (supabase as any)
                  .from(operation.table)
                  .insert([operation.data as any]);
                error = insertError ? { message: insertError.message || 'Insert failed' } : null;
                break;

              case 'update':
                if (operation.table === 'ui_state') {
                  // @ts-ignore - Supabase typing doesn't support dynamic table access
                  const { error: updateError } = await (supabase as any)
                    .from(operation.table)
                    .upsert([operation.data as any]);
                  error = updateError ? { message: updateError.message || 'Update failed' } : null;
                } else {
                  // @ts-ignore - Supabase typing doesn't support dynamic table access
                  const { error: updateError } = await (supabase as any)
                    .from(operation.table)
                    .update(operation.data as any)
                    .eq('id', (operation.data as { id: string }).id);
                  error = updateError ? { message: updateError.message || 'Update failed' } : null;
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
                  error = { message: 'Delete requires id or (list_id + user_id for list_collaborators)' };
                  break;
                }
                const { error: deleteError } = await deleteQuery;
                error = deleteError ? { message: deleteError.message || 'Delete failed' } : null;
                break;
              }
            }

            if (error) {
              // Increment retry counter
              const updatedOp = { ...operation, retries: operation.retries + 1 };
              if (updatedOp.retries >= MAX_RETRIES) {
                // Remove after max retries
                logger.error('Operation failed after 3 retries, removing', operation, 'useSync');
                await removeFromSyncQueue(operation.id);
                return { success: false, operation };
              } else {
                // Update operation with new retry count
                await updateSyncQueueOperation(updatedOp);
                return { success: false, operation };
              }
            } else {
              // Success - remove from queue
              await removeFromSyncQueue(operation.id);
              logger.debug('Synced operation', { type: operation.type, table: operation.table, id: operation.id }, 'useSync');
              setLastSyncSuccessAt(Date.now());
              return { success: true, operation };
            }
          } catch (error) {
            logger.error('Failed to sync operation', error, 'useSync');
            return { success: false, operation, error };
          }
        })
      );

      // Update status after each batch
      const remainingAfterBatch = await getSyncQueue();
      setPendingChanges(remainingAfterBatch.length);
    }

    // Final status check after processing all batches
    const remaining = await getSyncQueue();
    setPendingChanges(remaining.length);
    
    if (remaining.length === 0) {
      setSyncStatus('synced');
    } else {
      setSyncStatus('error');
    }
  }, [isOnline, userRef]);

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

  // Periodic synchronization when user is online and authenticated
  useEffect(() => {
    if (!isOnline || !userRef.current) return;

    let syncInterval: NodeJS.Timeout | null = null;

    const checkAndSync = async () => {
      const queue = await getSyncQueue();
      if (queue.length > 0) {
        setSyncStatus('syncing');
        await syncPendingOperations();
      }
    };

    // Check immediately on mount
    checkAndSync();

    // Check periodically if there are pending operations
    const startInterval = async () => {
      const queue = await getSyncQueue();
      if (queue.length > 0) {
        syncInterval = setInterval(checkAndSync, SYNC_INTERVAL);
      }
    };

    startInterval();

    return () => {
      if (syncInterval) clearInterval(syncInterval);
    };
  }, [isOnline, userRef, syncPendingOperations]);

  // Update status when online status changes
  useEffect(() => {
    const updateStatus = async () => {
      const queue = await getSyncQueue();
      setPendingChanges(queue.length);
      
      if (!isOnline) {
        setSyncStatus('offline');
      } else if (queue.length > 0) {
        if (syncStatus !== 'syncing') {
          setSyncStatus('syncing');
          // Sync immediately if there are pending operations
          syncPendingOperations().catch((error) => 
            logger.error('syncPendingOperations failed', error, 'useSync')
          );
        }
      } else {
        setSyncStatus('synced');
      }
    };
    
    // Update status immediately when online status changes
    updateStatus();
  }, [isOnline, syncStatus, syncPendingOperations]);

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
    lastSyncSuccessAt,
    syncPendingOperations,
    updateLastSyncSuccessAt,
  };
};

