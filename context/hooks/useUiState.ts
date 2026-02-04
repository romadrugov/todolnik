/**
 * Hook for managing UI state (expanded lists, hidden completed tasks, hidden subtasks)
 * Handles state persistence to Supabase with offline queue support
 */

import { useState, useCallback, type RefObject } from 'react';
import { supabase } from '../../supabaseClient';
import { addToSyncQueue } from '../../db';
import { logger } from '../../utils/logger';
import type { User } from '../../types';
import type { UiState } from '../types/uiStateTypes';
import { defaultUiState } from '../types/uiStateTypes';

/**
 * Hook parameters
 */
interface UseUiStateParams {
  /** Current default list ID (used when persisting state) */
  defaultListId: string | null;
  /** Whether the device is currently online */
  isOnline: boolean;
  /** Reference to the current user */
  userRef: RefObject<User | null>;
}

/**
 * Return type for useUiState hook
 */
interface UseUiStateReturn {
  /** Current UI state */
  uiState: UiState;
  /** Set UI state directly (without persistence) - used for initialization from loaded data */
  setUiState: (state: UiState) => void;
  /** Persist UI state to Supabase (or sync queue if offline) */
  persistUiState: (state: UiState, defaultListIdToSave?: string | null) => Promise<void>;
  /** Update UI state with automatic persistence */
  updateUiState: (updater: (prev: UiState) => UiState) => void;
  /** Toggle expanded/collapsed state for a list */
  toggleListExpanded: (listId: string) => void;
  /** Set expanded state for multiple lists at once */
  setAllListsExpanded: (listIds: string[], expanded: boolean) => void;
  /** Toggle hidden completed tasks for a list */
  toggleHiddenCompleted: (listId: string) => void;
  /** Set subtasks visibility for a task */
  setSubtasksHidden: (taskId: string, hidden: boolean) => void;
}

/**
 * Hook for managing UI state with automatic persistence
 * 
 * @param defaultListId - Current default list ID (used when persisting state)
 * @param isOnline - Whether the device is currently online
 * @param userRef - Reference to the current user
 * @returns UI state and management functions
 */
export const useUiState = ({
  defaultListId,
  isOnline,
  userRef,
}: UseUiStateParams): UseUiStateReturn => {
  const [uiState, setUiState] = useState<UiState>(defaultUiState);

  /**
   * Persist UI state to Supabase (or sync queue if offline/error)
   * 
   * @param state - UI state to persist
   * @param defaultListIdToSave - Optional default list ID to save (if not provided, uses current defaultListId)
   */
  const persistUiState = useCallback(
    async (state: UiState, defaultListIdToSave?: string | null) => {
      if (!userRef.current) return;

      const payload: Record<string, unknown> = {
        user_id: userRef.current.id,
        expanded_lists: state.expandedLists,
        hidden_completed_lists: state.hiddenCompletedLists,
        hidden_subtasks: state.hiddenSubtasks,
        updated_at: new Date().toISOString(),
      };

      // If defaultListIdToSave is provided, use it; otherwise use current defaultListId
      // If neither is set, explicitly set null to reset
      if (defaultListIdToSave !== undefined) {
        payload.default_list_id = defaultListIdToSave;
      } else if (defaultListId !== null && defaultListId !== undefined) {
        payload.default_list_id = defaultListId;
      } else {
        payload.default_list_id = null;
      }

      if (isOnline) {
        const { error } = await supabase.from('ui_state').upsert([payload] as any);
        if (error) {
          logger.error('Error saving ui_state', error, 'useUiState');
          // Save to sync queue on error
          await addToSyncQueue({
            type: 'update',
            table: 'ui_state',
            data: payload,
          });
        }
      } else {
        // Offline - save to sync queue
        await addToSyncQueue({
          type: 'update',
          table: 'ui_state',
          data: payload,
        });
      }
    },
    [defaultListId, isOnline, userRef]
  );

  /**
   * Update UI state with automatic persistence
   * 
   * @param updater - Function that takes previous state and returns new state
   */
  const updateUiState = useCallback(
    (updater: (prev: UiState) => UiState) => {
      setUiState((prev) => {
        const next = updater(prev);
        persistUiState(next).catch((error) =>
          logger.error('persistUiState failed', error, 'useUiState')
        );
        return next;
      });
    },
    [persistUiState]
  );

  /**
   * Toggle expanded/collapsed state for a list
   * Default state is expanded (true), so first toggle collapses it
   * 
   * @param listId - ID of the list to toggle
   */
  const toggleListExpanded = useCallback(
    (listId: string) => {
      updateUiState((prev) => ({
        ...prev,
        expandedLists: {
          ...prev.expandedLists,
          [listId]: !(prev.expandedLists[listId] ?? true),
        },
      }));
    },
    [updateUiState]
  );

  /**
   * Set expanded state for multiple lists at once
   * 
   * @param listIds - Array of list IDs to update
   * @param expanded - Whether lists should be expanded (true) or collapsed (false)
   */
  const setAllListsExpanded = useCallback(
    (listIds: string[], expanded: boolean) => {
      updateUiState((prev) => {
        const newExpandedLists = { ...prev.expandedLists };
        // Update all lists at once
        listIds.forEach((listId) => {
          newExpandedLists[listId] = expanded;
        });
        return {
          ...prev,
          expandedLists: newExpandedLists,
        };
      });
    },
    [updateUiState]
  );

  /**
   * Toggle hidden completed tasks for a list
   * Default state is visible (false), so first toggle hides them
   * 
   * @param listId - ID of the list to toggle
   */
  const toggleHiddenCompleted = useCallback(
    (listId: string) => {
      updateUiState((prev) => ({
        ...prev,
        hiddenCompletedLists: {
          ...prev.hiddenCompletedLists,
          [listId]: !(prev.hiddenCompletedLists[listId] ?? false),
        },
      }));
    },
    [updateUiState]
  );

  /**
   * Set subtasks visibility for a task
   * 
   * @param taskId - ID of the task
   * @param hidden - Whether subtasks should be hidden (true) or visible (false)
   */
  const setSubtasksHidden = useCallback(
    (taskId: string, hidden: boolean) => {
      updateUiState((prev) => ({
        ...prev,
        hiddenSubtasks: {
          ...prev.hiddenSubtasks,
          [taskId]: hidden,
        },
      }));
    },
    [updateUiState]
  );

  return {
    uiState,
    setUiState,
    persistUiState,
    updateUiState,
    toggleListExpanded,
    setAllListsExpanded,
    toggleHiddenCompleted,
    setSubtasksHidden,
  };
};

