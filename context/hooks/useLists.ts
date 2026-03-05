/**
 * Hook for managing list CRUD operations
 * Handles creating, updating, deleting lists and updating list order
 */

import { useCallback, type Dispatch, type SetStateAction, type RefObject } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../../supabaseClient';
import { addToSyncQueue } from '../../db';
import { validateList } from '../../utils/validation';
import { canEditList as canEditListByRole } from '../../utils/listPermissions';
import { mapAppListToSupabaseList } from '../services/mapperService';
import { updateListNameInScheduledNotifications, cancelNotificationsForList } from '../../utils/notifications';
import type { List, Task, User } from '../../types';
import type { SupabaseListRow } from '../types/supabaseTypes';
import { logger } from '../../utils/logger';
import { addPendingDeletion, addPendingDeletions } from '../services/pendingDeletionsRegistry';
import type { UiState } from '../types/uiStateTypes';

/**
 * Hook parameters
 */
interface UseListsParams {
  /** Current lists array */
  lists: List[];
  /** Setter for lists state */
  setLists: Dispatch<SetStateAction<List[]>>;
  /** Current tasks array (needed for deleteList) */
  tasks: Task[];
  /** Setter for tasks state (needed for deleteList) */
  setTasks: Dispatch<SetStateAction<Task[]>>;
  /** Whether the device is currently online */
  isOnline: boolean;
  /** Whether mutations are in progress */
  isMutating: boolean;
  /** Setter for isMutating state */
  setIsMutating: Dispatch<SetStateAction<boolean>>;
  /** Function to update lastSyncSuccessAt timestamp */
  updateLastSyncSuccessAt: () => void;
  /** Function to get current user ID */
  getCurrentUserId: () => string | null;
  /** Current default list ID (needed for deleteList) */
  defaultListId: string | null;
  /** Setter for default list ID state (needed for deleteList) */
  setDefaultListIdState: Dispatch<SetStateAction<string | null>>;
  /** Function to persist UI state (needed for deleteList) */
  persistUiState: (state: UiState, defaultListId: string | null) => Promise<void>;
  /** Current UI state (needed for deleteList) */
  uiState: UiState;
  /** Reference to current user (needed for deleteList) */
  userRef: RefObject<User | null>;
  /** Function to get list role (used for permissions) */
  getListRole: (listId: string, userId: string) => Promise<'view' | 'admin' | 'edit' | null>;
}

/**
 * Return type for useLists hook
 */
interface UseListsReturn {
  /** Create a new list */
  addList: (listData: Omit<List, 'id' | 'position' | 'userId'> & { color?: string; textColor?: string }) => Promise<List | undefined>;
  /** Update an existing list */
  updateList: (list: List) => Promise<void>;
  /** Delete a list and its tasks */
  deleteList: (listId: string) => Promise<void>;
  /** Update the order of lists */
  updateListOrder: (listIds: string[]) => Promise<void>;
}

/**
 * Handle API errors (logs error and detects network errors)
 */
const handleApiError = async (error: unknown, contextMessage: string) => {
  if (!error) return;
  const errorMessage = error instanceof Error ? error.message : String(error);
  logger.error(contextMessage, errorMessage, 'useLists');

  // Check for network errors (CORS, network failures)
  if (
    errorMessage.includes('Failed to fetch') ||
    errorMessage.includes('CORS') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('ERR_FAILED')
  ) {
    logger.warn('Network error detected - operation will be queued for sync', undefined, 'useLists');
  }
};

/**
 * Hook for managing list CRUD operations
 * 
 * Provides functions for creating, updating, deleting lists and updating list order.
 * Handles optimistic updates, error handling, offline queue, and network error recovery.
 * 
 * @param params - Hook parameters
 * @returns List CRUD functions
 */
export const useLists = ({
  lists,
  setLists,
  tasks,
  setTasks,
  isOnline,
  isMutating,
  setIsMutating,
  updateLastSyncSuccessAt,
  getCurrentUserId,
  defaultListId,
  setDefaultListIdState,
  persistUiState,
  uiState,
  userRef,
  getListRole,
}: UseListsParams): UseListsReturn => {
  const canEditList = useCallback(
    async (list: List): Promise<boolean> => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) return false;
      const role = await getListRole(list.id, currentUserId);
      return canEditListByRole(list, currentUserId, role);
    },
    [getCurrentUserId, getListRole]
  );
  /**
   * Create a new list
   * Uses optimistic updates and handles network errors gracefully
   */
  const addList = useCallback(
    async (listData: Omit<List, 'id' | 'position' | 'userId'> & { color?: string; textColor?: string }): Promise<List | undefined> => {
      setIsMutating(true);

      // Validate data (for new list we don't require id and position)
      const validation = validateList(listData, true);
      if (!validation.valid) {
        logger.error('List validation failed', validation.errors, 'useLists');
        setIsMutating(false);
        throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
      }

      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('addList: No authenticated user - aborting', undefined, 'useLists');
        setIsMutating(false);
        throw new Error('No authenticated user. Please sign in again.');
      }

      const maxPosition = lists.length > 0 ? Math.max(...lists.map((l) => l.position)) : -1;
      const newList: List = {
        id: uuidv4(),
        name: listData.name,
        color: listData.color || 'bg-primary-container-light dark:bg-primary-container-dark',
        textColor: listData.textColor || 'text-on-primary-container-light dark:text-on-primary-container-dark',
        position: maxPosition + 1,
        userId: currentUserId,
        ownerId: currentUserId,
      };

      const previousLists = lists;
      setLists([...lists, newList]);

      if (isOnline) {
        try {
          const { error } = await supabase.from('lists').insert([mapAppListToSupabaseList({ ...newList, userId: currentUserId })] as any);
          if (error) {
            await handleApiError(error, 'Error creating list');

            // Create more understandable error message
            const errorMessage = error.message || String(error);
            const isNetworkError =
              errorMessage.includes('Failed to fetch') ||
              errorMessage.includes('CORS') ||
              errorMessage.includes('NetworkError') ||
              errorMessage.includes('ERR_FAILED');

            // Save to queue on error
            await addToSyncQueue({
              type: 'insert',
              table: 'lists',
              data: mapAppListToSupabaseList(newList),
            });

            // On network error DON'T rollback state - list remains locally
            // This allows continuing with task creation
            if (isNetworkError) {
              logger.debug('Network error - keeping list in local state for task creation', undefined, 'useLists');
              setIsMutating(false);
              // Return list so task creation can continue
              return newList;
            } else {
              // Other errors - rollback state
              setLists(previousLists);
              setIsMutating(false);
              throw new Error(`Failed to create list: ${errorMessage}`);
            }
          } else {
            // Successfully created - update lastSyncSuccessAt
            updateLastSyncSuccessAt();
          }
        } catch (networkError: unknown) {
          // Catch network errors (CORS, fetch failures)
          const errorMessage = networkError instanceof Error ? networkError.message : String(networkError);
          const isNetworkError =
            errorMessage.includes('Failed to fetch') ||
            errorMessage.includes('CORS') ||
            errorMessage.includes('NetworkError') ||
            errorMessage.includes('ERR_FAILED');

          if (isNetworkError) {
            await handleApiError(networkError, 'Network error creating list');
            // Save to queue on network error
            await addToSyncQueue({
              type: 'insert',
              table: 'lists',
              data: mapAppListToSupabaseList(newList),
            });
            // DON'T rollback state - list remains locally
            logger.debug('Network error - keeping list in local state for task creation', undefined, 'useLists');
            setIsMutating(false);
            // Return list so task creation can continue
            return newList;
          }
          // Other errors - rollback state
          setLists(previousLists);
          setIsMutating(false);
          throw networkError;
        }
      } else {
        // Offline - save to queue
        await addToSyncQueue({
          type: 'insert',
          table: 'lists',
          data: mapAppListToSupabaseList(newList),
        });
      }

      setIsMutating(false);
      return newList;
    },
    [lists, setLists, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId]
  );

  /**
   * Update an existing list
   * Uses optimistic updates and handles errors
   */
  const updateList = useCallback(
    async (list: List): Promise<void> => {
      setIsMutating(true);

      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateList: No authenticated user - aborting', undefined, 'useLists');
        setIsMutating(false);
        throw new Error('No authenticated user. Please sign in again.');
      }
      if (!(await canEditList(list))) {
        setIsMutating(false);
        throw new Error('No permission to edit this list');
      }

      const previousLists = lists;
      setLists(lists.map((l) => (l.id === list.id ? list : l)));

      if (isOnline) {
        const { error } = await supabase
          .from('lists')
          // @ts-ignore - Supabase typing is limited for update operations
          .update(mapAppListToSupabaseList({ ...list, userId: currentUserId, ownerId: list.ownerId ?? currentUserId }) as any)
          .eq('id', list.id);
        if (error) {
          await handleApiError(error, 'Error updating list');
          // Save to queue on error
          await addToSyncQueue({
            type: 'update',
            table: 'lists',
            data: mapAppListToSupabaseList(list),
          });
          setLists(previousLists);
          setIsMutating(false);
          throw error;
        } else {
          // Successfully updated - update lastSyncSuccessAt
          updateLastSyncSuccessAt();
        }
      } else {
        // Offline - save to queue
        await addToSyncQueue({
          type: 'update',
          table: 'lists',
          data: mapAppListToSupabaseList(list),
        });
      }

      // Update listName in scheduled task notifications when list is renamed
      const prevList = previousLists.find((l) => l.id === list.id);
      if (prevList && prevList.name !== list.name) {
        updateListNameInScheduledNotifications(list.id, list.name).catch((err) =>
          logger.warn('Failed to update list name in notifications', err, 'useLists')
        );
      }

      setIsMutating(false);
    },
    [lists, setLists, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId, canEditList]
  );

  /**
   * Function to sync list order (batching - all changes in one request)
   */
  const syncListOrder = useCallback(
    async (updates: SupabaseListRow[]): Promise<void> => {
      const currentUserId = getCurrentUserId();
      if (updates.length === 0 || !currentUserId) return;

      if (isOnline) {
        // Batching: send all changes in one upsert request
        logger.debug(`Syncing list order: ${updates.length} lists in one batch`, undefined, 'useLists');
        const { error } = await supabase.from('lists').upsert(updates as any);
        if (error) {
          await handleApiError(error, 'Error updating list order');
          // Save to queue on error
          for (const update of updates) {
            await addToSyncQueue({
              type: 'update',
              table: 'lists',
              data: update as unknown as Record<string, unknown>,
            });
          }
          throw error;
        } else {
          // Successfully updated - update lastSyncSuccessAt
          updateLastSyncSuccessAt();
          logger.debug(`List order synced: ${updates.length} lists updated`, undefined, 'useLists');
          // Realtime will receive events automatically for each update
        }
      } else {
        // Offline - save to queue
        for (const update of updates) {
          await addToSyncQueue({
            type: 'update',
            table: 'lists',
            data: update as any,
          });
        }
      }
    },
    [isOnline, getCurrentUserId, updateLastSyncSuccessAt]
  );

  /**
   * Update the order of lists
   * Uses optimistic updates and syncs order via batch update
   */
  const updateListOrder = useCallback(
    async (listIds: string[]): Promise<void> => {
      if (listIds.length === 0) return;
      setIsMutating(true);

      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateListOrder: No authenticated user - aborting', undefined, 'useLists');
        setIsMutating(false);
        throw new Error('No authenticated user. Please sign in again.');
      }

      const previousLists = lists;
      const reorderedLists = listIds.map((id, index) => {
        const list = lists.find((l) => l.id === id);
        if (!list) throw new Error(`List ${id} not found`);
        return { ...list, position: index };
      });

      setLists(reorderedLists);

      if (currentUserId) {
        const updates = reorderedLists.map((list) => mapAppListToSupabaseList({ ...list, userId: currentUserId }));
        // Instant synchronization without delay
        try {
          await syncListOrder(updates);
        } catch (error) {
          logger.error('updateListOrder: Sync failed', error, 'useLists');
          // Restore previous state on error
          setLists(previousLists);
          setIsMutating(false);
          throw error;
        }
      }

      setIsMutating(false);
    },
    [lists, setLists, setIsMutating, getCurrentUserId, syncListOrder]
  );

  /**
   * Delete a list and its tasks
   * Uses optimistic updates and handles errors
   */
  const deleteList = useCallback(
    async (listId: string): Promise<void> => {
      setIsMutating(true);

      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('deleteList: No authenticated user - aborting', undefined, 'useLists');
        setIsMutating(false);
        throw new Error('No authenticated user. Please sign in again.');
      }

      const previousLists = lists;
      const previousTasks = tasks;
      const listToDelete = lists.find((l) => l.id === listId);
      if (listToDelete && !(await canEditList(listToDelete))) {
        setIsMutating(false);
        throw new Error('No permission to delete this list');
      }

      setLists(lists.filter((l) => l.id !== listId));
      setTasks(tasks.filter((t) => t.listId !== listId));
      addPendingDeletion('lists', listId);
      const taskIdsInList = tasks.filter((t) => t.listId === listId).map((t) => t.id);
      if (taskIdsInList.length > 0) {
        addPendingDeletions('tasks', taskIdsInList);
      }

      // Cancel all scheduled notifications for tasks that were in this list
      cancelNotificationsForList(listId).catch((err) =>
        logger.warn('Failed to cancel notifications for deleted list', err, 'useLists')
      );

      // If the deleted list was selected as default, reset defaultListId
      if (defaultListId === listId) {
        setDefaultListIdState(null);
        if (userRef.current) {
          persistUiState(uiState, null).catch((error) => logger.error('persistUiState failed', error, 'useLists'));
        }
      }

      if (currentUserId && listToDelete) {
        if (isOnline) {
          // First delete tasks
          const { error: tasksError } = await supabase.from('tasks').delete().eq('list_id', listId);
          if (tasksError) {
            await handleApiError(tasksError, 'Error deleting list tasks');
            // Save to queue on error
            await addToSyncQueue({
              type: 'delete',
              table: 'tasks',
              data: { list_id: listId },
            });
            setLists(previousLists);
            setTasks(previousTasks);
            setIsMutating(false);
            return;
          }

          // Then delete list
          const { error } = await supabase.from('lists').delete().eq('id', listId);
          if (error) {
            await handleApiError(error, 'Error deleting list');
            // Save to queue on error
            await addToSyncQueue({
              type: 'delete',
              table: 'lists',
              data: { id: listId },
            });
            setLists(previousLists);
            setTasks(previousTasks);
            setIsMutating(false);
            throw error;
          } else {
            // Successfully deleted - update lastSyncSuccessAt
            updateLastSyncSuccessAt();
          }
        } else {
          // Offline - save operations to queue
          // Delete tasks
          const tasksToDelete = tasks.filter((t) => t.listId === listId);
          for (const task of tasksToDelete) {
            await addToSyncQueue({
              type: 'delete',
              table: 'tasks',
              data: { id: task.id },
            });
          }
          // Delete list
          await addToSyncQueue({
            type: 'delete',
            table: 'lists',
            data: { id: listId },
          });
        }
      }

      setIsMutating(false);
    },
    [lists, setLists, tasks, setTasks, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId, defaultListId, setDefaultListIdState, persistUiState, uiState, userRef, canEditList]
  );

  return {
    addList,
    updateList,
    deleteList,
    updateListOrder,
  };
};
