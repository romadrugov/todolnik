import { isHabitCompletionOperation, nextHabitCompletions, withHabitCompletion, type HabitCompletionAction, type PendingHabitCompletion } from '../../utils/habitProgress';
/**
 * Hook for managing habit CRUD operations
 * Handles creating, updating, deleting habits, updating habit order, and toggling habit completion
 */

import { useCallback, useRef, type Dispatch, type SetStateAction, type RefObject } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../../supabaseClient';
import { addToSyncQueue, queueHabitCompletion, getSyncQueue, removeFromSyncQueue } from '../../db';
import { mapAppHabitToSupabaseHabit } from '../services/mapperService';
import { retryWithBackoff } from '../../utils/retry';
import { logger } from '../../utils/logger';
import { addPendingDeletion } from '../services/pendingDeletionsRegistry';
import type { Habit, User, SyncOperation } from '../../types';
import type { SupabaseHabitRow } from '../types/supabaseTypes';
import { getToday, getYesterday, toLocalISOString } from '../../utils/dateUtils';

/**
 * Hook parameters
 */
interface UseHabitsParams {
  pendingHabitCompletions: Map<string, PendingHabitCompletion>;
  habitsRef: RefObject<Habit[]>;
  syncPendingOperations: () => Promise<void>;
  /** Current habits array */
  habits: Habit[];
  /** Setter for habits state */
  setHabits: Dispatch<SetStateAction<Habit[]>>;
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
  /** Reference to current user */
  userRef: RefObject<User | null>;
}

/**
 * Return type for useHabits hook
 */
interface UseHabitsReturn {
  /** Add a new habit */
  addHabit: (habitData: Omit<Habit, 'id' | 'completedOn' | 'position' | 'userId'>) => Promise<void>;
  /** Update an existing habit */
  updateHabit: (habit: Habit) => Promise<void>;
  /** Update the order of habits */
  updateHabitOrder: (reorderedHabits: Habit[]) => Promise<void>;
  /** Delete a habit */
  deleteHabit: (habitId: string) => Promise<void>;
  /** Toggle habit completion for a specific date */
  toggleHabitCompletion: (habitId: string, date: string, index?: HabitCompletionAction) => Promise<void>;
  /** Update goal progress for a specific date */
  updateGoalProgress: (habitId: string, date: string, progress: number) => Promise<void>;
}

/**
 * Calculate streak for Avoid habits (days without completion)
 * Returns current streak and best streak
 * Only counts days from startDate to today
 */
const calculateAvoidStreak = (habit: Habit): { currentStreak: number; bestStreak: number } => {
  const today = getToday();
  const yesterday = getYesterday();
  
  // Parse dates in local time to avoid timezone issues
  const [startYear, startMonth, startDay] = habit.startDate.split('-').map(Number);
  const startDateObj = new Date(startYear, startMonth - 1, startDay);
  startDateObj.setHours(0, 0, 0, 0);
  
  // For Avoid habits, streak counts from startDate to yesterday (today hasn't passed yet)
  const [yesterdayYear, yesterdayMonth, yesterdayDay] = yesterday.split('-').map(Number);
  const yesterdayDateObj = new Date(yesterdayYear, yesterdayMonth - 1, yesterdayDay);
  yesterdayDateObj.setHours(0, 0, 0, 0);
  
  // Get all dates from startDate to yesterday (not including today)
  const allDates: string[] = [];
  const currentDate = new Date(startDateObj);
  while (currentDate <= yesterdayDateObj) {
    allDates.push(toLocalISOString(new Date(currentDate)));
    currentDate.setDate(currentDate.getDate() + 1);
  }
  
  // For Avoid habits, streak = consecutive days WITHOUT slip (without completion)
  // If today has a slip, streak is 0
  let currentStreak = 0;
  let bestStreak = habit.bestStreak || 0;
  let tempStreak = 0;
  
  // Check if today has a slip - if yes, streak is 0
  if (habit.completedOn.includes(today)) {
    currentStreak = 0;
  } else {
    // Count backwards from yesterday to find current streak
    // allDates already contains dates from startDate to yesterday (not including today)
    for (let i = allDates.length - 1; i >= 0; i--) {
      const date = allDates[i];
      const isSlipped = habit.completedOn.includes(date);
      
      if (!isSlipped) {
        // Day is not slipped (good for Avoid habit)
        currentStreak++;
      } else {
        // Day was slipped (bad for Avoid habit) - streak is broken
        break;
      }
    }
  }
  
  // Now find best streak by going through all dates
  tempStreak = 0;
  for (let i = 0; i < allDates.length; i++) {
    const date = allDates[i];
    const isCompleted = habit.completedOn.includes(date);
    
    if (!isCompleted) {
      // Day is not completed - continue streak
      tempStreak++;
    } else {
      // Day is completed - streak broken, update best if needed
      if (tempStreak > bestStreak) {
        bestStreak = tempStreak;
      }
      tempStreak = 0;
    }
  }
  
  // Check if final tempStreak is better than bestStreak
  if (tempStreak > bestStreak) {
    bestStreak = tempStreak;
  }
  
  // Update best streak if current streak is better
  if (currentStreak > bestStreak) {
    bestStreak = currentStreak;
  }
  
  return { currentStreak, bestStreak };
};

const handleApiError = async (error: unknown, contextMessage: string) => {
  if (!error) return;
  const errorMessage = error instanceof Error ? error.message : String(error);
  logger.error(contextMessage, errorMessage, 'useHabits');

  // Check for network errors (CORS, network failures)
  if (
    errorMessage.includes('Failed to fetch') ||
    errorMessage.includes('CORS') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('ERR_FAILED')
  ) {
    logger.warn('Network error detected - operation will be queued for sync', undefined, 'useHabits');
  }
};

/**
 * Custom React hook for managing habit CRUD operations.
 *
 * @param {UseHabitsParams} params - Parameters including habits state, online status, and utility functions.
 * @returns {UseHabitsReturn} - Object containing habit manipulation functions.
 */
export const useHabits = ({
  habits,
  habitsRef,
  pendingHabitCompletions,
  syncPendingOperations,
  setHabits,
  isOnline,
  isMutating,
  setIsMutating,
  updateLastSyncSuccessAt,
  getCurrentUserId,
  userRef,
}: UseHabitsParams): UseHabitsReturn => {
  // Online writes must still work when IndexedDB is blocked, full, or has an
  // incompatible schema. Serialize the fallback writes as well as the queue.
  const directWrites = useRef(new Map<string, Promise<void>>());
  const persistDirectly = useCallback(async (operation: SyncOperation) => {
    const id = String(operation.data.id);
    const userId = String(operation.data.user_id);
    const key = userId + ':' + id;
    const previous = directWrites.current.get(key) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      if (getCurrentUserId() !== userId) throw new Error('Habit account changed');
      const write = async () => {
        // An older failed local write must never replace a newer optimistic value.
        if (pendingHabitCompletions.get(id)?.operationId !== operation.id) return;
        const older = (await getSyncQueue()).filter(op =>
          op.table === 'habits' && op.type === 'update' &&
          op.data.id === id && op.data.user_id === userId &&
          isHabitCompletionOperation(op) && op.timestamp <= operation.timestamp);
        const { id: _id, user_id: _userId, ...patch } = operation.data;
        const data = await retryWithBackoff(async () => {
          const { data, error } = await supabase.from('habits')
            .update(patch).eq('id', id).eq('user_id', userId).select('updated_at').maybeSingle();
          if (error) throw error;
          if (!data) throw new Error('Habit completion row not found');
          return data;
        });
        for (const op of older) await removeFromSyncQueue(op.id);
        const pending = pendingHabitCompletions.get(id);
        if (pending?.operationId === operation.id && getCurrentUserId() === userId) {
          const apply = (h: Habit) => h.id === id
            ? { ...withHabitCompletion(h, pending.habit), updatedAt: data.updated_at ?? h.updatedAt } : h;
          habitsRef.current = habitsRef.current.map(apply);
          pendingHabitCompletions.delete(id);
          setHabits(prev => prev.map(apply));
        }
        updateLastSyncSuccessAt();
      };
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        await navigator.locks.request('todolnik-sync', write);
      } else {
        await write();
      }
    });
    directWrites.current.set(key, next);
    try { await next; }
    finally { if (directWrites.current.get(key) === next) directWrites.current.delete(key); }
  }, [getCurrentUserId, habitsRef, pendingHabitCompletions, setHabits, updateLastSyncSuccessAt]);
  /**
   * Add a new habit
   * Uses optimistic updates and handles network errors gracefully
   */
  const addHabit = useCallback(
    async (habitData: Omit<Habit, 'id' | 'completedOn' | 'position' | 'userId'>) => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('addHabit: No authenticated user - aborting', undefined, 'useHabits');
        throw new Error('No authenticated user. Please sign in again.');
      }

      if (isMutating) {
        logger.warn('addHabit: Already mutating, skipping', undefined, 'useHabits');
        return;
      }

      setIsMutating(true);

      // Generate ID and set position
      const newHabitId = uuidv4();
      const maxPosition = habits.length > 0 ? Math.max(...habits.map((h) => h.position)) : -1;
      const newPosition = maxPosition + 1;

      const newHabit: Habit = {
        ...habitData,
        id: newHabitId,
        completedOn: [],
        position: newPosition,
        userId: currentUserId,
      };

      // Optimistic update
      setHabits((prev) => [...prev, newHabit]);

      try {
        if (isOnline) {
          const supabaseHabit = mapAppHabitToSupabaseHabit(newHabit);
          const { error } = await retryWithBackoff(async () => {
            return await supabase.from('habits').insert([supabaseHabit]);
          });

          if (error) {
            // Rollback optimistic update
            setHabits((prev) => prev.filter((h) => h.id !== newHabitId));
            await handleApiError(error, 'Failed to create habit');
            throw error;
          }

          updateLastSyncSuccessAt();
        } else {
          // Offline - add to sync queue
          await addToSyncQueue({
            type: 'insert',
            table: 'habits',
            data: mapAppHabitToSupabaseHabit(newHabit) as unknown as Record<string, unknown>,
          });
        }
      } catch (error) {
        // Rollback optimistic update
        setHabits((prev) => prev.filter((h) => h.id !== newHabitId));
        await handleApiError(error, 'Failed to create habit');
        throw error;
      } finally {
        setIsMutating(false);
      }
    },
    [habits, isOnline, isMutating, setIsMutating, getCurrentUserId, setHabits, updateLastSyncSuccessAt]
  );

  /**
   * Update an existing habit
   */
  const updateHabit = useCallback(
    async (habit: Habit) => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateHabit: No authenticated user - aborting', undefined, 'useHabits');
        throw new Error('No authenticated user. Please sign in again.');
      }

      if (isMutating) {
        logger.warn('updateHabit: Already mutating, skipping', undefined, 'useHabits');
        return;
      }

      setIsMutating(true);

      // Store previous state for rollback
      const previousHabits = habits;
      const previousHabit = previousHabits.find((h) => h.id === habit.id);

      // Optimistic update
      setHabits((prev) => prev.map((h) => (h.id === habit.id ? habit : h)));

      try {
        if (isOnline) {
          const supabaseHabit = mapAppHabitToSupabaseHabit(habit);
          const { error } = await retryWithBackoff(async () => {
            return await supabase.from('habits').upsert([supabaseHabit]);
          });

          if (error) {
            // Rollback optimistic update
            if (previousHabit) {
              setHabits((prev) => prev.map((h) => (h.id === habit.id ? previousHabit : h)));
            } else {
              setHabits((prev) => prev.filter((h) => h.id !== habit.id));
            }
            await handleApiError(error, 'Failed to update habit');
            throw error;
          }

          updateLastSyncSuccessAt();
        } else {
          // Offline - add to sync queue
          await addToSyncQueue({
            type: 'update',
            table: 'habits',
            data: mapAppHabitToSupabaseHabit(habit) as unknown as Record<string, unknown>,
          });
        }
      } catch (error) {
        // Rollback optimistic update
        if (previousHabit) {
          setHabits((prev) => prev.map((h) => (h.id === habit.id ? previousHabit : h)));
        } else {
          setHabits((prev) => prev.filter((h) => h.id !== habit.id));
        }
        await handleApiError(error, 'Failed to update habit');
        throw error;
      } finally {
        setIsMutating(false);
      }
    },
    [habits, isOnline, isMutating, setIsMutating, getCurrentUserId, setHabits, updateLastSyncSuccessAt]
  );

  /**
   * Update the order of habits
   */
  const updateHabitOrder = useCallback(
    async (reorderedHabits: Habit[]) => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateHabitOrder: No authenticated user - aborting', undefined, 'useHabits');
        throw new Error('No authenticated user. Please sign in again.');
      }

      if (isMutating) {
        logger.warn('updateHabitOrder: Already mutating, skipping', undefined, 'useHabits');
        return;
      }

      setIsMutating(true);

      // Store previous state for rollback
      const previousHabits = habits;

      // Update positions based on new order
      const habitsWithNewPositions = reorderedHabits.map((habit, index) => ({
        ...habit,
        position: index,
      }));

      // Optimistic update
      setHabits(habitsWithNewPositions);

      try {
        if (isOnline) {
          const updates = habitsWithNewPositions.map(mapAppHabitToSupabaseHabit);
          const { error } = await retryWithBackoff(async () => {
            return await supabase.from('habits').upsert(updates);
          });

          if (error) {
            // Rollback optimistic update
            setHabits(previousHabits);
            await handleApiError(error, 'Failed to update habit order');
            throw error;
          }

          updateLastSyncSuccessAt();
        } else {
          // Offline - add to sync queue
          for (const habit of habitsWithNewPositions) {
            await addToSyncQueue({
              type: 'update',
              table: 'habits',
              data: mapAppHabitToSupabaseHabit(habit) as unknown as Record<string, unknown>,
            });
          }
        }
      } catch (error) {
        // Rollback optimistic update
        setHabits(previousHabits);
        await handleApiError(error, 'Failed to update habit order');
        throw error;
      } finally {
        setIsMutating(false);
      }
    },
    [habits, isOnline, isMutating, setIsMutating, getCurrentUserId, setHabits, updateLastSyncSuccessAt]
  );

  /**
   * Delete a habit
   */
  const deleteHabit = useCallback(
    async (habitId: string) => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('deleteHabit: No authenticated user - aborting', undefined, 'useHabits');
        throw new Error('No authenticated user. Please sign in again.');
      }

      if (isMutating) {
        logger.warn('deleteHabit: Already mutating, skipping', undefined, 'useHabits');
        return;
      }

      setIsMutating(true);

      // Store previous state for rollback
      const previousHabits = habits;
      const habitToDelete = previousHabits.find((h) => h.id === habitId);

      // Optimistic update
      setHabits((prev) => prev.filter((h) => h.id !== habitId));
      addPendingDeletion('habits', habitId);

      try {
        if (isOnline) {
          const { error } = await retryWithBackoff(async () => {
            return await supabase.from('habits').delete().eq('id', habitId);
          });

          if (error) {
            // Rollback optimistic update
            if (habitToDelete) {
              setHabits((prev) => [...prev, habitToDelete].sort((a, b) => a.position - b.position));
            }
            await handleApiError(error, 'Failed to delete habit');
            throw error;
          }

          updateLastSyncSuccessAt();
        } else {
          // Offline - add to sync queue
          await addToSyncQueue({
            type: 'delete',
            table: 'habits',
            data: { id: habitId } as unknown as Record<string, unknown>,
          });
        }
      } catch (error) {
        // Rollback optimistic update
        if (habitToDelete) {
          setHabits((prev) => [...prev, habitToDelete].sort((a, b) => a.position - b.position));
        }
        await handleApiError(error, 'Failed to delete habit');
        throw error;
      } finally {
        setIsMutating(false);
      }
    },
    [habits, isOnline, isMutating, setIsMutating, getCurrentUserId, setHabits, updateLastSyncSuccessAt]
  );

  /**
   * Toggle habit completion for a specific date
   * For habits with dailyCount > 1, index parameter is used to toggle individual checkboxes
   * @param habitId - Habit ID
   * @param date - Date string (YYYY-MM-DD)
   * @param index - Optional index for habits with multiple daily completions (0-based)
   */
  const toggleHabitCompletion = useCallback(
    async (habitId: string, date: string, index?: HabitCompletionAction) => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) return;
      const pending = pendingHabitCompletions.get(habitId);
      const local = habitsRef.current.find(h => h.id === habitId) ?? habits.find(h => h.id === habitId);
      if (!local || (local.userId && local.userId !== currentUserId)) return;
      const habit = pending?.habit.userId === currentUserId
        ? withHabitCompletion(local, pending.habit) : local;
      const completedOn = nextHabitCompletions(habit, date, index);
      if (completedOn === habit.completedOn) return;

      let updatedHabit: Habit = { ...habit, completedOn, userId: currentUserId };
      if (habit.type === 'avoid' && !habit.challengeMode) {
        updatedHabit = { ...updatedHabit, ...calculateAvoidStreak(updatedHabit) };
      }
      const operationId = uuidv4();
      // This ref-backed snapshot is updated synchronously, even within one React
      // render or while a preceding network write is still in flight.
      pendingHabitCompletions.set(habitId, { operationId, habit: updatedHabit });
      habitsRef.current = habitsRef.current.map(h => h.id === habitId ? withHabitCompletion(h, updatedHabit) : h);
      setHabits(prev => prev.map(h => h.id === habitId ? withHabitCompletion(h, updatedHabit) : h));

      const operation: SyncOperation = {
          id: operationId, type: 'update', table: 'habits', timestamp: Date.now(), retries: 0,
          data: {
            id: habitId, user_id: currentUserId, completed_on: completedOn,
            ...(updatedHabit.currentStreak === undefined ? {} : { current_streak: updatedHabit.currentStreak }),
            ...(updatedHabit.bestStreak === undefined ? {} : { best_streak: updatedHabit.bestStreak }),
          },
      };
      try {
        try {
          await queueHabitCompletion(operation);
        } catch (storageError) {
          logger.warn('Habit queue unavailable; trying direct server save', storageError, 'useHabits');
          if (!isOnline) throw storageError;
          await persistDirectly(operation);
          return;
        }
        // The durable sync queue serializes writes per habit, regardless of connectivity.
        // Never roll back an optimistic value because a network request is slow.
        if (isOnline) void syncPendingOperations().catch(error =>
          logger.error('Habit completion sync failed; queued for retry', error, 'useHabits'));
      } catch (error) {
        logger.error('Could not persist habit completion', error, 'useHabits');
        if (pendingHabitCompletions.get(habitId)?.operationId === operationId) {
          if (pending) pendingHabitCompletions.set(habitId, pending);
          else pendingHabitCompletions.delete(habitId);
          habitsRef.current = habitsRef.current.map(h => h.id === habitId ? withHabitCompletion(h, habit) : h);
          setHabits(prev => prev.map(h => h.id === habitId ? withHabitCompletion(h, habit) : h));
        }
        throw error;
      }
    },
    [habits, habitsRef, pendingHabitCompletions, isOnline, getCurrentUserId, setHabits, syncPendingOperations, persistDirectly]
  );

  /**
   * Update goal progress for a specific date
   * Updates currentProgress and marks as completed if progress >= goalTarget
   */
  const updateGoalProgress = useCallback(
    async (habitId: string, date: string, progress: number) => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateGoalProgress: No authenticated user - aborting', undefined, 'useHabits');
        throw new Error('No authenticated user. Please sign in again.');
      }

      if (isMutating) {
        logger.warn('updateGoalProgress: Already mutating, skipping', undefined, 'useHabits');
        return;
      }

      setIsMutating(true);

      // Store previous state for rollback
      const previousHabits = habits;
      const habit = previousHabits.find((h) => h.id === habitId);

      if (!habit) {
        logger.error('updateGoalProgress: Habit not found', { habitId }, 'useHabits');
        setIsMutating(false);
        return;
      }

      if (habit.approach !== 'goal' || !habit.goalTarget) {
        logger.error('updateGoalProgress: Habit is not goal-based', { habitId }, 'useHabits');
        setIsMutating(false);
        return;
      }

      // Update currentProgress
      const updatedProgress = habit.currentProgress || {};
      updatedProgress[date] = progress;

      // Check if goal is completed
      // For Do habits: completed when progress >= goalTarget
      // For Avoid habits: completed (success) when progress <= goalTarget (reached or under limit)
      // For Avoid habits: failed (slip) when progress > goalTarget (exceeded limit)
      const isCompleted = habit.type === 'do'
        ? progress >= habit.goalTarget
        : progress <= habit.goalTarget; // For Avoid: success if at or under limit
      const wasCompleted = habit.completedOn.includes(date);

      // Update completedOn
      let updatedCompletedOn: string[];
      if (habit.type === 'do') {
        // For Do habits: add to completedOn when goal is met
        if (isCompleted && !wasCompleted) {
          updatedCompletedOn = [...habit.completedOn, date];
        } else if (!isCompleted && wasCompleted) {
          updatedCompletedOn = habit.completedOn.filter((d) => d !== date);
        } else {
          updatedCompletedOn = habit.completedOn;
        }
      } else {
        // For Avoid habits: add to completedOn only when limit is EXCEEDED (slip)
        // progress === goalTarget is success (reached limit), not a slip
        // progress > goalTarget is a slip (exceeded limit)
        const isSlip = progress > habit.goalTarget;
        if (isSlip && !wasCompleted) {
          updatedCompletedOn = [...habit.completedOn, date];
        } else if (!isSlip && wasCompleted) {
          updatedCompletedOn = habit.completedOn.filter((d) => d !== date);
        } else {
          updatedCompletedOn = habit.completedOn;
        }
      }

      const updatedHabit: Habit = {
        ...habit,
        currentProgress: updatedProgress,
        completedOn: updatedCompletedOn,
      };

      // Optimistic update
      setHabits((prev) => prev.map((h) => (h.id === habitId ? updatedHabit : h)));

      try {
        if (isOnline) {
          const supabaseHabit = mapAppHabitToSupabaseHabit(updatedHabit);
          const { error } = await retryWithBackoff(async () => {
            return await supabase.from('habits').upsert([supabaseHabit]);
          });

          if (error) {
            // Rollback optimistic update
            setHabits(previousHabits);
            await handleApiError(error, 'Failed to update goal progress');
            throw error;
          }

          updateLastSyncSuccessAt();
        } else {
          // Offline - add to sync queue
          await addToSyncQueue({
            type: 'update',
            table: 'habits',
            data: mapAppHabitToSupabaseHabit(updatedHabit) as unknown as Record<string, unknown>,
          });
        }
      } catch (error) {
        // Rollback optimistic update
        setHabits(previousHabits);
        await handleApiError(error, 'Failed to update goal progress');
        throw error;
      } finally {
        setIsMutating(false);
      }
    },
    [habits, isOnline, isMutating, setIsMutating, getCurrentUserId, setHabits, updateLastSyncSuccessAt]
  );

  return {
    addHabit,
    updateHabit,
    updateHabitOrder,
    deleteHabit,
    toggleHabitCompletion,
    updateGoalProgress,
  };
};
