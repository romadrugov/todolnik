/**
 * Hook for data loading functions (user data, UI state, task carry-over)
 * These functions handle loading data from Supabase with retry logic and error handling
 */

import { useCallback } from 'react';
import { supabase } from '../../supabaseClient';
import {
  mapSupabaseTaskToAppTask,
  mapSupabaseListToAppList,
  mapSupabaseHabitToAppHabit,
  mapSupabaseUiStateToAppState,
  getDefaultListIdFromUiState,
  ensureTaskDefaults,
  mapAppTaskToSupabaseTask,
} from '../services/mapperService';
import type {
  SupabaseTaskRow,
  SupabaseListRow,
  SupabaseHabitRow,
  SupabaseListCollaboratorRow,
  SupabaseUserProfileRow,
} from '../types/supabaseTypes';
import type { Task, List, Habit } from '../../types';
import type { UiState } from '../types/uiStateTypes';
import { defaultUiState } from '../types/uiStateTypes';
import { toLocalISOString, doesDateMatchRepeatPattern, isPlainDueSatisfiedByCompletions, isRepeatCycleSkipped, isRepeatOccurrenceClearedForDay } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { isHabitCompletionOperation } from '../../utils/habitProgress';
import { applyPendingOperations, mergeQueueSnapshots } from '../services/pendingOperations';
import { saveLocalListCollaborators, saveLocalUserProfiles, getSyncQueue } from '../../db';

/** From this day on, ticking a one-off task also saves the day as its due date (web 0.19.0). */
const TICK_MOVES_DUE_SINCE = '2026-12-25';

function maxCompletedOnDate(completedOn: string[] | undefined): string | null {
  const parts = (completedOn ?? [])
    .map((c) => (c || '').slice(0, 10))
    .filter((c) => c.length === 10);
  if (parts.length === 0) return null;
  return parts.reduce((a, b) => (a >= b ? a : b));
}

/**
 * Load user lists, tasks, and habits from Supabase with retry logic and timeout handling
 * Loads lists, tasks, and habits in parallel for better performance
 * 
 * @param userId - User ID to load data for
 * @returns Promise with loaded lists, tasks, and habits
 */
export const loadUserData = async (userId: string): Promise<{ lists: List[]; tasks: Task[]; habits: Habit[] }> => {
  try {
    // Check if Supabase client is available
    if (!supabase) {
      logger.error('loadUserData: Supabase client is not available!', undefined, 'useDataLoading');
      throw new Error('Supabase client unavailable');
    }

    /**
     * Execute query with retry and timeout
     * @param queryFn - Function that returns a promise with query result
     * @param queryName - Name for logging
     * @param maxRetries - Maximum number of retry attempts (default: 2)
     * @param timeoutMs - Timeout for each attempt in milliseconds (default: 10000)
     */
    const executeQueryWithRetry = async <T = unknown>(
      queryFn: () => Promise<{ data: T | null; error: { message: string } | null }>,
      queryName: string,
      maxRetries: number = 2,
      timeoutMs: number = 10000
    ): Promise<{ data: T | null; error: { message: string } | null }> => {
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        let queryStartTime = Date.now(); // Declared outside try to be available in catch
        try {
          // Verify that query is actually created
          let queryPromise: Promise<{ data: T | null; error: { message: string } | null }>;
          try {
            queryPromise = queryFn();
            if (!queryPromise || typeof queryPromise.then !== 'function') {
              throw new Error('Query function did not return a promise');
            }
          } catch (queryError: unknown) {
            logger.error(`${queryName}: Query creation error`, queryError, 'useDataLoading');
            throw queryError;
          }

          // Create timeout promise
          const timeoutPromise = new Promise<never>((_, reject) => {
            setTimeout(() => {
              const elapsed = Date.now() - queryStartTime;
              reject(new Error(`Query timeout after ${elapsed}ms`));
            }, timeoutMs);
          });

          const result = await Promise.race([queryPromise, timeoutPromise]);
          return result;
        } catch (error: unknown) {
          if (attempt === maxRetries) {
            logger.error(`${queryName}: All retries exhausted`, undefined, 'useDataLoading');
            const errorMessage = error instanceof Error ? error.message : 'Request failed after retries';
            return { data: null, error: { message: errorMessage } };
          }
          // Exponential backoff: 500ms, 1000ms
          await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
        }
      }
      return { data: null, error: { message: 'All retries exhausted' } };
    };

    // Edits that may be sent while the requests below are in flight.
    const queueBeforeLoad = await getSyncQueue();

    // Load lists (own + shared)
    const listsPromise = (async () => {
      try {
        const result = await executeQueryWithRetry(
          async () => {
            const ownLists = await supabase
              .from('lists')
              .select('id, name, color, position, user_id, owner_id')
              .or(`owner_id.eq.${userId},user_id.eq.${userId}`)
              .order('position', { ascending: true });

            if (ownLists.error) {
              return ownLists;
            }

            const { data: collabRows, error: collabError } = await supabase
              .from('list_collaborators')
              .select('list_id')
              .eq('user_id', userId)
              .eq('status', 'accepted');

            if (collabError || !collabRows || collabRows.length === 0) {
              return ownLists;
            }

            const collabListIds = Array.from(new Set(collabRows.map((r: { list_id: string }) => r.list_id)));
            const sharedLists = await supabase
              .from('lists')
              .select('id, name, color, position, user_id, owner_id')
              .in('id', collabListIds);

            if (sharedLists.error) {
              logger.warn('loadUserData: shared lists query failed', { error: sharedLists.error, collabListIds }, 'useDataLoading');
              return ownLists;
            }
            if (collabListIds.length > 0 && (!sharedLists.data || sharedLists.data.length === 0)) {
              logger.warn('loadUserData: shared lists empty (RLS may block)', { collabListIds }, 'useDataLoading');
            }

            const merged = [
              ...(ownLists.data || []),
              ...(sharedLists.data || []),
            ];
            // De-dupe by id
            const deduped = Array.from(new Map(merged.map((l: SupabaseListRow) => [l.id, l])).values());
            return { data: deduped, error: null };
          },
          'loadUserData: Lists query',
          2,
          10000 // Increased to 10 seconds
        );

        return result;
      } catch (err) {
        logger.error('Error loading lists', err, 'useDataLoading');
        return { data: null, error: { message: err instanceof Error ? err.message : 'Unknown error' } };
      }
    })();

    // Query habits
    const habitsPromise = (async () => {
      try {
        const result = await executeQueryWithRetry(
          async () => {
            const queryResult = await supabase.from('habits').select('*').eq('user_id', userId).order('position', { ascending: true });
            return queryResult;
          },
          'loadUserData: Habits query',
          2,
          10000 // Increased to 10 seconds
        );
        return result;
      } catch (err) {
        logger.error('Error loading habits', err, 'useDataLoading');
        return { data: null, error: { message: err instanceof Error ? err.message : 'Unknown error' } };
      }
    })();

    // Load lists, tasks, and habits in parallel with timeout
    const promiseAllStartTime = Date.now();

    // Add timeout for Promise.all (increased to 30 seconds, as each attempt can take up to 10 sec)
    let dataTimeoutId: ReturnType<typeof setTimeout> | undefined;
    const dataTimeout = new Promise<never>((_, reject) => {
      dataTimeoutId = setTimeout(() => {
        const elapsed = Date.now() - promiseAllStartTime;
        logger.error(`loadUserData: Data loading timeout after ${elapsed}ms`, undefined, 'useDataLoading', {
          fingerprint: 'load_user_data_parallel_timeout',
          context: {
            phase: 'lists_and_habits_parallel',
            timeoutBudgetMs: 30000,
            elapsedMs: elapsed,
            perQueryTimeoutMs: 10000,
            maxRetriesPerQuery: 2,
            documentVisibility: typeof document !== 'undefined' ? document.visibilityState : 'unknown',
            navigatorOnLine: typeof navigator !== 'undefined' ? navigator.onLine : null,
            likelyTimerThrottle: elapsed > 35000,
          },
        });
        reject(new Error(`Data loading timeout after ${elapsed}ms`));
      }, 30000);
    });

    let listsResult: { data: SupabaseListRow[] | null; error: { message: string } | null } | null = null;
    let tasksResult: { data: SupabaseTaskRow[] | null; error: { message: string } | null } | null = null;
    let habitsResult: { data: SupabaseHabitRow[] | null; error: { message: string } | null } | null = null;
    try {
      [listsResult, habitsResult] = await Promise.race([
        Promise.all([listsPromise, habitsPromise]),
        dataTimeout,
      ]) as [
        { data: SupabaseListRow[] | null; error: { message: string } | null },
        { data: SupabaseHabitRow[] | null; error: { message: string } | null }
      ];
      clearTimeout(dataTimeoutId);
    } catch (timeoutError) {
      logger.error('loadUserData: Promise.all timeout or error', timeoutError, 'useDataLoading', {
        fingerprint: 'load_user_data_promise_all_failed',
        context: { phase: 'lists_and_habits_parallel' },
      });

      const singleRequestTimeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Single request timeout')), 12000); // Increased to 12 seconds
      });

      try {
        listsResult = await Promise.race([listsPromise, singleRequestTimeout]);
      } catch (e) {
        logger.error('loadUserData: Lists request failed', e, 'useDataLoading');
        listsResult = { error: { message: 'Request timeout' }, data: [] };
      }

      try {
        habitsResult = await Promise.race([habitsPromise, singleRequestTimeout]);
      } catch (e) {
        logger.error('loadUserData: Habits request failed', e, 'useDataLoading');
        habitsResult = { error: { message: 'Request timeout' }, data: [] };
      }
    }

    // Fetch tasks AFTER lists so we can scope by list_id
    try {
      const listIds = (listsResult?.data || []).map((l) => l.id);
      if (listIds.length > 0) {
        const tasksQuery = await executeQueryWithRetry(
          async () => supabase.from('tasks').select('*').in('list_id', listIds).order('position', { ascending: true }),
          'loadUserData: Tasks query',
          2,
          10000
        );
        tasksResult = tasksQuery as { data: SupabaseTaskRow[] | null; error: { message: string } | null };
      } else {
        tasksResult = { data: [], error: null };
      }
    } catch (err) {
      logger.error('Error loading tasks', err, 'useDataLoading');
      tasksResult = { data: null, error: { message: err instanceof Error ? err.message : 'Unknown error' } };
    }

    // Check errors, but don't return empty data immediately - try to fix first
    if (listsResult && listsResult.error) {
      logger.error('Error loading lists', listsResult.error, 'useDataLoading');
      // Don't return empty data immediately - maybe there's data from tasksResult
    }

    if (tasksResult && tasksResult.error) {
      logger.error('Error loading tasks', tasksResult.error, 'useDataLoading');
      // If error is related to reminder, try without it
      const errorMessage = tasksResult.error.message || '';
      if (errorMessage.includes('42703') || errorMessage.includes('reminder') || errorMessage.includes('column')) {
        try {
          const tasksResultWithoutReminder = await Promise.race([
            supabase.from('tasks').select('*').order('position', { ascending: true }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Retry timeout')), 5000)),
          ]);
          if (tasksResultWithoutReminder.error) {
            logger.error('Error loading tasks (without reminder)', tasksResultWithoutReminder.error, 'useDataLoading');
          } else if (tasksResult) {
            tasksResult.data = tasksResultWithoutReminder.data;
            tasksResult.error = null;
          }
        } catch (retryError) {
          logger.error('loadUserData: Retry failed', retryError, 'useDataLoading');
        }
      }
    }

    // A failed request is not an authoritative empty collection. Keep the last
    // complete snapshot rather than deleting locally displayed data on a network error.
    if (!listsResult || listsResult.error || !tasksResult || tasksResult.error || !habitsResult || habitsResult.error) {
      throw new Error('Unable to load a complete user data snapshot');
    }

    const pendingOperations = mergeQueueSnapshots(queueBeforeLoad, await getSyncQueue());
    const loadedLists = applyPendingOperations(listsResult.data || [], pendingOperations, 'lists')
      .map(mapSupabaseListToAppList);
    const loadedTasks = applyPendingOperations(tasksResult.data || [], pendingOperations, 'tasks')
      .map(mapSupabaseTaskToAppTask).map(ensureTaskDefaults);
    const loadedHabits = (habitsResult?.data || []).map(mapSupabaseHabitToAppHabit);

    let listsWithShared: List[] = loadedLists;

    // Load collaborators and profiles for offline use
    try {
      const listIds = loadedLists.map((l) => l.id);
      const collaboratorRows: SupabaseListCollaboratorRow[] = [];

      if (listIds.length > 0) {
        const { data: collabData, error: collabError } = await supabase
          .from('list_collaborators')
          .select('*')
          .in('list_id', listIds);

        if (!collabError && collabData) {
          collaboratorRows.push(...(collabData as SupabaseListCollaboratorRow[]));
        }
      }

      // Also fetch pending invites for current user
      const { data: inviteData, error: inviteError } = await supabase
        .from('list_collaborators')
        .select('*')
        .eq('user_id', userId)
        .eq('status', 'pending');

      if (!inviteError && inviteData) {
        collaboratorRows.push(...(inviteData as SupabaseListCollaboratorRow[]));
      }

      const profileIds = new Set<string>(collaboratorRows.map((c) => c.user_id));
      loadedLists.forEach((l) => {
        if (l.ownerId) profileIds.add(l.ownerId);
      });

      let profileMap = new Map<string, { avatar_url: string | null }>();
      if (profileIds.size > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from('user_profiles')
          .select('*')
          .in('id', Array.from(profileIds));

        if (!profilesError && profilesData) {
          const rows = profilesData as SupabaseUserProfileRow[];
          rows.forEach((p) => {
            profileMap.set(p.id, { avatar_url: p.avatar_url ?? null });
          });
          await saveLocalUserProfiles(
            rows.map((p) => ({
              id: p.id,
              email: p.email,
              fullName: p.full_name ?? null,
              avatarUrl: p.avatar_url ?? null,
            }))
          );
        }
      }

      if (collaboratorRows.length > 0) {
        await saveLocalListCollaborators(
          collaboratorRows.map((c) => ({
            id: c.id,
            listId: c.list_id,
            userId: c.user_id,
            role: c.role,
            invitedBy: c.invited_by,
            status: c.status,
            createdAt: c.created_at,
            updatedAt: c.updated_at,
          }))
        );
      }

      listsWithShared = loadedLists.map((list) => {
        const ownerId = list.ownerId ?? undefined;
        const acceptedRows = collaboratorRows.filter((r) => r.list_id === list.id && r.status === 'accepted');
        const acceptedUserIds = acceptedRows.map((r) => r.user_id);
        const hasCollaborators = acceptedUserIds.length > 0;
        const sharedIds = Array.from(new Set([ownerId, ...acceptedUserIds].filter((id): id is string => id != null)));
        const sharedWithAvatars = hasCollaborators
          ? sharedIds.map((uid) => ({
              userId: uid,
              avatarUrl: profileMap.get(uid)?.avatar_url ?? null,
            }))
          : undefined;
        const collaborators = acceptedRows.map((r) => ({
          id: r.id,
          listId: r.list_id,
          userId: r.user_id,
          role: r.role as 'view' | 'admin' | 'edit',
          invitedBy: r.invited_by,
          status: r.status as 'pending' | 'accepted' | 'declined',
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        }));
        return {
          ...list,
          isShared: hasCollaborators,
          sharedWithAvatars,
          collaborators: collaborators.length > 0 ? collaborators : undefined,
        };
      });
    } catch (collabLoadError) {
      logger.warn('loadUserData: failed to load collaborators/profiles', collabLoadError, 'useDataLoading');
    }

    // A restart while offline progress is queued must not reload an older server count.
    const pendingCompletions = new Map((await getSyncQueue())
      .filter(op => isHabitCompletionOperation(op) && op.data.user_id === userId)
      .map(op => [String(op.data.id), op.data]));
    const habitsWithPending = loadedHabits.map(habit => {
      const patch = pendingCompletions.get(habit.id);
      return patch ? {
        ...habit,
        completedOn: patch.completed_on as string[],
        currentProgress: (patch.current_progress as Habit['currentProgress']) ?? habit.currentProgress,
        healthWaterEvents: (patch.health_water_events as Habit['healthWaterEvents']) ?? habit.healthWaterEvents,
        currentStreak: (patch.current_streak as number | undefined) ?? habit.currentStreak,
        bestStreak: (patch.best_streak as number | undefined) ?? habit.bestStreak,
      } : habit;
    });
    return { lists: listsWithShared, tasks: loadedTasks, habits: habitsWithPending };
  } catch (error) {
    logger.error('loadUserData EXCEPTION', error, 'useDataLoading');
    throw error;
  }
};

/**
 * Load UI state for user from Supabase
 * 
 * @param userId - User ID to load UI state for
 * @returns Promise with UI state and default list ID
 */
export const loadUiStateForUser = async (userId: string): Promise<{ uiState: UiState; defaultListId: string | null }> => {
  try {
    const { data, error } = await supabase.from('ui_state').select('*').eq('user_id', userId).maybeSingle();
    if (error && error.code !== 'PGRST116') {
      logger.error('Error loading ui_state', error, 'useDataLoading');
      return { uiState: defaultUiState, defaultListId: null };
    }
    if (!data) return { uiState: defaultUiState, defaultListId: null };
    const uiState = mapSupabaseUiStateToAppState(data);
    const defaultListId = getDefaultListIdFromUiState(data);
    return { uiState, defaultListId };
  } catch (error) {
    logger.error('loadUiState EXCEPTION', error, 'useDataLoading');
    return { uiState: defaultUiState, defaultListId: null };
  }
};

/**
 * Carry over incomplete tasks to today (runs once per day)
 * Transfers tasks that were not completed on their due date to today
 * 
 * @param userId - User ID
 * @param _isMounted - Function to check if component is still mounted (unused, kept for API compatibility)
 * @param _updateTasks - Callback to update tasks state (unused, realtime will handle updates)
 */
export const carryOverTasks = async (
  userId: string,
  _isMounted: () => boolean,
  _updateTasks: (updater: (prev: Task[]) => Task[]) => void
): Promise<void> => {
  const today = toLocalISOString(new Date());
  const lastVisit = localStorage.getItem('lastVisitDate');

  // IMPORTANT: Only perform carry-over if last visit was not today
  // This prevents multiple carry-overs within the same day
  if (lastVisit === today) {
    return;
  }

  try {
    // Load list IDs the user has access to (own + shared), same logic as loadUserData
    const ownLists = await supabase
      .from('lists')
      .select('id')
      .or(`owner_id.eq.${userId},user_id.eq.${userId}`);
    if (ownLists.error) {
      logger.error('carryOverTasks: failed to load own lists', ownLists.error, 'useDataLoading');
      return;
    }
    const ownListIds = (ownLists.data || []).map((r: { id: string }) => r.id);

    const { data: collabRows } = await supabase
      .from('list_collaborators')
      .select('list_id')
      .eq('user_id', userId)
      .eq('status', 'accepted');
    const sharedListIds = Array.from(new Set((collabRows || []).map((r: { list_id: string }) => r.list_id)));
    const listIds = Array.from(new Set([...ownListIds, ...sharedListIds]));

    const { data: serverTasks, error } = listIds.length > 0
      ? await supabase.from('tasks').select('*').in('list_id', listIds)
      : { data: [], error: null };

    if (error || !serverTasks) {
      return;
    }

    const allTasks = serverTasks.map(mapSupabaseTaskToAppTask);

    /**
     * If due_date ran ahead of any completion day while overdue, snap back to last completion (shopping-style).
     * Only for old rows: since then a tick moves due_date too, so a later one means that the task was brought back.
     */
    const healedTasks = allTasks.map((task) => {
      if (task.repeat || task.carryOver === false) return task;
      const maxC = maxCompletedOnDate(task.completedOn);
      if (!maxC) return task;
      const due = (task.dueDate || '').slice(0, 10);
      if (due.length === 10 && due > maxC && due < today && due < TICK_MOVES_DUE_SINCE) {
        return { ...task, dueDate: maxC };
      }
      return task;
    });

    const tasksToUpdate: Task[] = [];
    const upsertTask = (t: Task) => {
      const i = tasksToUpdate.findIndex((x) => x.id === t.id);
      if (i >= 0) tasksToUpdate[i] = t;
      else tasksToUpdate.push(t);
    };

    for (let i = 0; i < healedTasks.length; i++) {
      if (healedTasks[i].dueDate !== allTasks[i].dueDate) {
        upsertTask(healedTasks[i]);
      }
    }

    for (const task of healedTasks) {
      if (task.carryOver === false) continue;

      const wasSkippedOnDueDate = task.skippedOn?.includes(task.dueDate);
      if (!task.repeat && wasSkippedOnDueDate) continue;
      if (isRepeatCycleSkipped(task, today)) continue;

      const dueCleared = isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn);

      // IMPORTANT: Transfer task to today if:
      // 1. Task is not repeating
      // 2. Task dueDate is in the past (including yesterday)
      // 3. Task was not completed on or after its dueDate (late completion counts)
      // This works every day, as we check task.dueDate < today
      if (!task.repeat && task.dueDate < today && !dueCleared) {
        const updatedSubtasks = (task.subtasks || []).map((st) => {
          if (st.carryOver === false) return st;

          // IMPORTANT: If subtask doesn't have its own dueDate, it uses parent task's dueDate
          // When parent task is transferred to today, subtask should also get dueDate = today
          // to be displayed correctly on today's date
          if (!st.dueDate) {
            // Subtask uses parent task's dueDate
            const wasSubtaskClearedOnParentDue = st.repeat
              ? st.completedOn.includes(task.dueDate)
              : isPlainDueSatisfiedByCompletions(task.dueDate, st.completedOn);
            if (!wasSubtaskClearedOnParentDue) {
              // Subtask was not completed, transfer it to today
              return { ...st, dueDate: today };
            }
            return st;
          }

          // If subtask has its own dueDate
          const stDueDate = st.dueDate;
          const wasSubtaskCleared = st.repeat
            ? st.completedOn.includes(stDueDate)
            : isPlainDueSatisfiedByCompletions(stDueDate, st.completedOn);

          // If subtask was not completed on its dueDate and its dueDate is in the past, transfer to today
          if (stDueDate < today && !wasSubtaskCleared) {
            return { ...st, dueDate: today };
          }

          return st;
        });

        upsertTask({ ...task, dueDate: today, subtasks: updatedSubtasks });
      }

      if (task.repeat) {
        // Normalize dueDate to a plain date string for comparisons
        const taskDueDate = (task.dueDate || '').slice(0, 10);

        // CRITICAL FIX: Do not auto-carry repeating tasks whose start date (dueDate)
        // is today or in the future.
        //
        // New repeating tasks are often created with dueDate set to a future
        // occurrence (e.g. next Wednesday). Previously, we looked backwards
        // for the "last scheduled date" purely by pattern and treated it as
        // missed, even if taskDueDate was in the future. That caused brand new
        // weekly tasks to be auto-moved to "today" and then carried over to
        // non-pattern days (Mon/Tue) before their first real occurrence.
        //
        // By requiring taskDueDate < today, we ensure carry-over for repeating
        // tasks only starts after their configured start date.
        if (!taskDueDate || taskDueDate >= today) {
          continue;
        }

        // CRITICAL FIX: Check if task was manually moved to a date that doesn't match the pattern.
        // If dueDate doesn't match the pattern, task was manually moved and should NOT be auto-carried over.
        // This prevents tasks from appearing every day after being moved.
        const dueDateMatchesPattern = doesDateMatchRepeatPattern(taskDueDate, task.repeat);
        
        // If task was manually moved to a date that doesn't match the pattern, don't auto-carry over.
        // The task should stay on the moved date until user manually moves it again or completes it.
        if (!dueDateMatchesPattern) {
          // Task was manually moved - don't auto-carry over
          continue;
        }
        
        // Find the last scheduled date before today that matches the repeat pattern
        // Check up to 14 days back to catch weekly repeating tasks
        let lastScheduledDate: string | null = null;
        for (let i = 1; i <= 14; i++) {
          const checkDate = new Date();
          checkDate.setDate(checkDate.getDate() - i);
          const checkDateStr = toLocalISOString(checkDate);
          
          if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
            lastScheduledDate = checkDateStr;
            break; // Found the most recent scheduled date
          }
        }
        
        // CRITICAL: Check if task was skipped on the last scheduled date
        // If skipped, don't carry over (task was intentionally skipped for that date)
        const wasSkippedOnLastScheduled = lastScheduledDate && task.skippedOn && task.skippedOn.includes(lastScheduledDate);
        if (wasSkippedOnLastScheduled) continue;
        
        // If we found a scheduled date in the past and task wasn't completed on that date, transfer to today
        if (lastScheduledDate && lastScheduledDate >= taskDueDate &&
            !isRepeatOccurrenceClearedForDay(task, lastScheduledDate, task.repeat)) {
          // Update subtasks for repeating tasks too
          const updatedSubtasks = (task.subtasks || []).map((st) => {
            if (st.carryOver === false) return st;
            const stDueDate = st.dueDate || taskDueDate;
            
            // For repeating subtasks, find their last scheduled date
            if (st.repeat) {
              let stLastScheduledDate: string | null = null;
              for (let i = 1; i <= 14; i++) {
                const checkDate = new Date();
                checkDate.setDate(checkDate.getDate() - i);
                const checkDateStr = toLocalISOString(checkDate);
                
                if (doesDateMatchRepeatPattern(checkDateStr, st.repeat)) {
                  stLastScheduledDate = checkDateStr;
                  break;
                }
              }
              
              if (stLastScheduledDate && !st.completedOn.includes(stLastScheduledDate)) {
                // For repeating subtasks, update dueDate to today
                return { ...st, dueDate: today };
              }
            } else {
              // For non-repeating subtasks, check if transfer is needed
              if (
                stDueDate < today &&
                !isPlainDueSatisfiedByCompletions(stDueDate, st.completedOn)
              ) {
                return { ...st, dueDate: today };
              }
            }
            return st;
          });

          upsertTask({ ...task, dueDate: today, subtasks: updatedSubtasks });
        }
      }
    }

    if (tasksToUpdate.length > 0) {
      // Convert tasks to Supabase format
      const supabaseUpdates = tasksToUpdate.map(ensureTaskDefaults).map((t) => mapAppTaskToSupabaseTask(t));
      const { error: upsertError } = await supabase.from('tasks').upsert(supabaseUpdates as any);
      if (upsertError) {
        logger.error('carryOver: Error saving tasks', upsertError, 'useDataLoading');
      } else {
        // Apply carried-over tasks to local state immediately so UI shows correct dueDates
        // without waiting for Realtime (which may be delayed or not yet connected)
        if (_isMounted()) {
          _updateTasks((prev) => {
            const byId = new Map(prev.map((t) => [t.id, t]));
            for (const t of tasksToUpdate) {
              byId.set(t.id, t);
            }
            return Array.from(byId.values());
          });
        }
        localStorage.setItem('lastVisitDate', today);
      }
    } else {
      // No tasks to carry over — still mark visit so we don't re-run today
      localStorage.setItem('lastVisitDate', today);
    }
  } catch (error) {
    logger.error('carryOver error', error, 'useDataLoading');
  }
};

/**
 * Hook that returns data loading functions
 * These functions are stable and don't depend on component state
 */
export const useDataLoading = () => {
  // Functions are exported directly, but wrapped in hook for consistency
  // and potential future state dependencies
  return {
    loadUserData,
    loadUiStateForUser,
    carryOverTasks,
  };
};
