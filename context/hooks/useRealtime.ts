/**
 * Hook for managing Supabase Realtime subscriptions
 * Handles real-time synchronization of tasks, lists, habits, and UI state between devices
 */

import { useCallback, useRef, type Dispatch, type SetStateAction, type RefObject } from 'react';
import { supabase } from '../../supabaseClient';
import {
  mapSupabaseTaskToAppTask,
  mapSupabaseListToAppList,
  mapSupabaseHabitToAppHabit,
  mapSupabaseUiStateToAppState,
  getDefaultListIdFromUiState,
  ensureTaskDefaults,
} from '../services/mapperService';
import { updateAllTaskReminders } from '../../utils/notifications';
import { logger } from '../../utils/logger';
import type { Task, List, Habit, User } from '../../types';
import type { UiState } from '../types/uiStateTypes';
import type { SupabaseTaskRow, SupabaseListRow, SupabaseHabitRow, SupabaseListCollaboratorRow } from '../types/supabaseTypes';
import { removeLocalListCollaboratorById, saveLocalListCollaborators } from '../../db';

/**
 * Hook parameters
 */
interface UseRealtimeParams {
  /** Setter for tasks state */
  setTasks: Dispatch<SetStateAction<Task[]>>;
  /** Setter for lists state */
  setLists: Dispatch<SetStateAction<List[]>>;
  /** Setter for habits state */
  setHabits: Dispatch<SetStateAction<Habit[]>>;
  /** Setter for UI state */
  setUiState: Dispatch<SetStateAction<UiState>>;
  /** Setter for default list ID state */
  setDefaultListIdState: Dispatch<SetStateAction<string | null>>;
  /** Reference to current tasks array */
  tasksRef: RefObject<Task[]>;
  /** Reference to current lists array */
  listsRef: RefObject<List[]>;
  /** Reference to current habits array */
  habitsRef: RefObject<Habit[]>;
  /** Reference to current user */
  userRef: RefObject<User | null>;
  /** Whether mutations are in progress (prevents update loops) */
  isMutating: boolean;
  /** Current default list ID */
  defaultListId: string | null;
  /** Function to load user data from Supabase */
  loadUserData: (userId: string) => Promise<{ lists: List[]; tasks: Task[]; habits: Habit[] }>;
}

/**
 * Return type for useRealtime hook
 */
interface UseRealtimeReturn {
  /** Setup realtime subscription for a user */
  setupRealtimeSubscription: (userId: string) => void;
  /** Cleanup realtime subscription */
  cleanupRealtimeSubscription: () => void;
}

/**
 * Hook for managing Supabase Realtime subscriptions
 * 
 * Provides real-time synchronization of tasks, lists, habits, and UI state.
 * Handles reconnection logic with exponential backoff and heartbeat checks.
 * 
 * @param params - Hook parameters
 * @returns Realtime subscription functions
 */
export const useRealtime = ({
  setTasks,
  setLists,
  setHabits,
  setUiState,
  setDefaultListIdState,
  tasksRef,
  listsRef,
  habitsRef,
  userRef,
  isMutating,
  defaultListId,
  loadUserData,
}: UseRealtimeParams): UseRealtimeReturn => {
  const realtimeChannelRef = useRef<any>(null);
  const realtimeUserIdRef = useRef<string | null>(null);
  const realtimeReconnectAttemptsRef = useRef<number>(0);
  const realtimeReconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastRealtimeEventTimestampRef = useRef<number>(Date.now());

  /**
   * Setup realtime subscription for a user
   * Subscribes to changes in tasks, lists, habits, and ui_state tables
   */
  const setupRealtimeSubscription = useCallback(
    (userId: string) => {
      // Avoid double subscription for same user
      if (realtimeUserIdRef.current === userId && realtimeChannelRef.current) {
        return;
      }

      // Cleanup existing subscription if any
      if (realtimeChannelRef.current) {
        supabase.removeChannel(realtimeChannelRef.current);
        realtimeChannelRef.current = null;
        realtimeUserIdRef.current = null;
      }

      // Save timestamp for checking missed events on reconnect
      const reconnectTimestamp = lastRealtimeEventTimestampRef.current;

      const channel = supabase
        .channel(`user-${userId}-changes`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'tasks',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            // Update timestamp of last event
            lastRealtimeEventTimestampRef.current = Date.now();

            if (payload.eventType === 'INSERT') {
              const newTask = ensureTaskDefaults(mapSupabaseTaskToAppTask(payload.new as SupabaseTaskRow));
              setTasks((prev) => {
                if (prev.some((t) => t.id === newTask.id)) return prev;
                const updated = [...prev, newTask];
                // Update notification reminders after task insert
                updateAllTaskReminders(updated, listsRef.current || []).catch((err) => {
                  logger.error('Error updating task reminders', err, 'useRealtime');
                });
                return updated;
              });
            } else if (payload.eventType === 'UPDATE') {
              const updatedTask = ensureTaskDefaults(mapSupabaseTaskToAppTask(payload.new as SupabaseTaskRow));
              logger.info(
                '=== REALTIME UPDATE RECEIVED ===',
                {
                  taskId: updatedTask.id,
                  title: updatedTask.title,
                  dueDate: updatedTask.dueDate,
                  listId: updatedTask.listId,
                  repeat: updatedTask.repeat,
                  skippedOn: updatedTask.skippedOn,
                  payloadSkippedOn: (payload.new as any)?.skipped_on,
                  fullTask: updatedTask,
                  payloadNew: payload.new,
                },
                'useRealtime'
              );

              setTasks((prev) => {
                const existing = prev.find((t) => t.id === updatedTask.id);
                if (!existing) {
                  logger.info('=== REALTIME: Task not found locally, adding ===', { taskId: updatedTask.id }, 'useRealtime');
                  return [...prev, updatedTask];
                }

                logger.info(
                  '=== REALTIME: Comparing with local task ===',
                  {
                    existingDueDate: existing.dueDate,
                    updatedDueDate: updatedTask.dueDate,
                    dueDateChanged: existing.dueDate !== updatedTask.dueDate,
                    existingTitle: existing.title,
                    updatedTitle: updatedTask.title,
                    existingSkippedOn: existing.skippedOn,
                    updatedSkippedOn: updatedTask.skippedOn,
                    skippedOnChanged: JSON.stringify((existing.skippedOn || []).sort()) !== JSON.stringify((updatedTask.skippedOn || []).sort()),
                  },
                  'useRealtime'
                );

                // Check if important fields changed (not just position)
                const importantFieldsChanged =
                  existing.title !== updatedTask.title ||
                  existing.details !== updatedTask.details ||
                  existing.dueDate !== updatedTask.dueDate ||
                  existing.listId !== updatedTask.listId ||
                  existing.reminder !== updatedTask.reminder ||
                  JSON.stringify(existing.repeat) !== JSON.stringify(updatedTask.repeat) ||
                  JSON.stringify((existing.completedOn || []).sort()) !==
                    JSON.stringify((updatedTask.completedOn || []).sort()) ||
                  JSON.stringify((existing.skippedOn || []).sort()) !==
                    JSON.stringify((updatedTask.skippedOn || []).sort()) ||
                  JSON.stringify(existing.subtasks) !== JSON.stringify(updatedTask.subtasks);

                // Check if position changed
                const positionChanged = existing.position !== updatedTask.position;

                // If only position changed and important fields didn't change,
                // and we're in the middle of mutation (reordering),
                // skip update to avoid loops
                if (!importantFieldsChanged && positionChanged && isMutating) {
                  // Skip position update during mutation - this is our own change
                  return prev;
                }

                // If nothing changed, skip update
                if (!importantFieldsChanged && !positionChanged) {
                  return prev;
                }

                // Check if reminder-related fields changed
                const reminderFieldsChanged =
                  existing.reminder !== updatedTask.reminder ||
                  existing.dueDate !== updatedTask.dueDate ||
                  JSON.stringify(existing.repeat) !== JSON.stringify(updatedTask.repeat) ||
                  JSON.stringify((existing.completedOn || []).sort()) !==
                    JSON.stringify((updatedTask.completedOn || []).sort());

                // Force update all task fields (last-write-wins)
                const updated = prev.map((t) => {
                  if (t.id === updatedTask.id) {
                    logger.info(
                      '=== REALTIME: Applying update to local task ===',
                      {
                        taskId: t.id,
                        oldDueDate: t.dueDate,
                        newDueDate: updatedTask.dueDate,
                        dueDateChanged: t.dueDate !== updatedTask.dueDate,
                      },
                      'useRealtime'
                    );
                    return updatedTask; // Full replacement for guaranteed sync
                  }
                  return t;
                });

                logger.info(
                  '=== REALTIME: Update applied, final task state ===',
                  {
                    taskId: updatedTask.id,
                    finalDueDate: updated.find((t) => t.id === updatedTask.id)?.dueDate,
                    title: updated.find((t) => t.id === updatedTask.id)?.title,
                  },
                  'useRealtime'
                );

                // Update notification reminders ONLY if reminder-related fields changed
                // This prevents unnecessary Service Worker calls on every position update
                if (reminderFieldsChanged) {
                  updateAllTaskReminders(updated, listsRef.current || []).catch((err) => {
                    logger.error('Error updating task reminders', err, 'useRealtime');
                  });
                }

                return updated;
              });
            } else if (payload.eventType === 'DELETE') {
              const deletedId = (payload.old as any).id;
              setTasks((prev) => prev.filter((t) => t.id !== deletedId));
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'lists',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            // Update timestamp of last event
            lastRealtimeEventTimestampRef.current = Date.now();

            if (payload.eventType === 'INSERT') {
              const newList = mapSupabaseListToAppList(payload.new as SupabaseListRow);
              setLists((prev) => {
                if (prev.some((l) => l.id === newList.id)) return prev;
                return [...prev, newList];
              });
            } else if (payload.eventType === 'UPDATE') {
              const updatedList = mapSupabaseListToAppList(payload.new as SupabaseListRow);
              setLists((prev) => prev.map((l) => (l.id === updatedList.id ? updatedList : l)));
            } else if (payload.eventType === 'DELETE') {
              const deletedId = (payload.old as any).id;
              setLists((prev) => prev.filter((l) => l.id !== deletedId));
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'list_collaborators',
          },
          async (payload) => {
            lastRealtimeEventTimestampRef.current = Date.now();

            const currentUserId = userRef.current?.id;
            if (!currentUserId) return;

            if (payload.eventType === 'DELETE') {
              const deleted = payload.old as { id?: string; user_id?: string; list_id?: string } | null;
              if (deleted?.id) {
                await removeLocalListCollaboratorById(deleted.id);
              }
              if (deleted?.user_id === currentUserId && deleted?.list_id) {
                setLists((prev) => prev.filter((l) => l.id !== deleted.list_id));
                setTasks((prev) => prev.filter((t) => t.listId !== deleted.list_id));
              }
              return;
            }

            const row = payload.new as SupabaseListCollaboratorRow;
            if (row?.id) {
              await saveLocalListCollaborators([
                {
                  id: row.id,
                  listId: row.list_id,
                  userId: row.user_id,
                  role: row.role,
                  invitedBy: row.invited_by,
                  status: row.status,
                  createdAt: row.created_at,
                  updatedAt: row.updated_at,
                },
              ]);
            }

            if (row?.user_id === currentUserId) {
              if (row.status === 'accepted') {
                const fresh = await loadUserData(currentUserId);
                setLists(fresh.lists);
                setTasks(fresh.tasks);
                setHabits(fresh.habits);
              } else if (row.status !== 'accepted' && row.list_id) {
                setLists((prev) => prev.filter((l) => l.id !== row.list_id));
                setTasks((prev) => prev.filter((t) => t.listId !== row.list_id));
              }
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'habits',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            // Update timestamp of last event
            lastRealtimeEventTimestampRef.current = Date.now();

            logger.info('Realtime habit event received', { eventType: payload.eventType, habitId: (payload.new as SupabaseHabitRow)?.id || (payload.old as any)?.id }, 'useRealtime');

            if (payload.eventType === 'INSERT') {
              const newHabit = mapSupabaseHabitToAppHabit(payload.new as SupabaseHabitRow);
              logger.info('Realtime habit INSERT', { habitId: newHabit.id, title: newHabit.title }, 'useRealtime');
              setHabits((prev) => {
                if (prev.some((h) => h.id === newHabit.id)) return prev;
                return [...prev, newHabit];
              });
            } else if (payload.eventType === 'UPDATE') {
              const updatedHabit = mapSupabaseHabitToAppHabit(payload.new as SupabaseHabitRow);
              logger.info(
                '=== REALTIME HABIT UPDATE RECEIVED ===',
                {
                  habitId: updatedHabit.id,
                  title: updatedHabit.title,
                  type: updatedHabit.type,
                  completedOn: updatedHabit.completedOn,
                },
                'useRealtime'
              );

              setHabits((prev) => {
                const existing = prev.find((h) => h.id === updatedHabit.id);
                if (!existing) {
                  logger.info('=== REALTIME: Habit not found locally, adding ===', { habitId: updatedHabit.id }, 'useRealtime');
                  return [...prev, updatedHabit];
                }

                // Check if important fields changed (not just position)
                const importantFieldsChanged =
                  existing.title !== updatedHabit.title ||
                  existing.details !== updatedHabit.details ||
                  existing.type !== updatedHabit.type ||
                  existing.startDate !== updatedHabit.startDate ||
                  existing.dailyCount !== updatedHabit.dailyCount ||
                  existing.color !== updatedHabit.color ||
                  existing.textColor !== updatedHabit.textColor ||
                  existing.challengeMode !== updatedHabit.challengeMode ||
                  existing.challengeDays !== updatedHabit.challengeDays ||
                  existing.currentStreak !== updatedHabit.currentStreak ||
                  existing.bestStreak !== updatedHabit.bestStreak ||
                  JSON.stringify((existing.completedOn || []).sort()) !==
                    JSON.stringify((updatedHabit.completedOn || []).sort());

                // Check if position changed
                const positionChanged = existing.position !== updatedHabit.position;

                // If only position changed and important fields didn't change,
                // and we're in the middle of mutation (reordering),
                // skip update to avoid loops
                if (!importantFieldsChanged && positionChanged && isMutating) {
                  // Skip position update during mutation - this is our own change
                  return prev;
                }

                // If nothing changed, skip update
                if (!importantFieldsChanged && !positionChanged) {
                  return prev;
                }

                // Force update all habit fields (last-write-wins)
                const updated = prev.map((h) => {
                  if (h.id === updatedHabit.id) {
                    logger.info(
                      '=== REALTIME: Applying update to local habit ===',
                      {
                        habitId: h.id,
                        oldTitle: h.title,
                        newTitle: updatedHabit.title,
                        oldCompletedOn: h.completedOn,
                        newCompletedOn: updatedHabit.completedOn,
                      },
                      'useRealtime'
                    );
                    return updatedHabit; // Full replacement for guaranteed sync
                  }
                  return h;
                });

                logger.info(
                  '=== REALTIME: Habit update applied, final state ===',
                  {
                    habitId: updatedHabit.id,
                    finalTitle: updatedHabit.title,
                    finalCompletedOn: updatedHabit.completedOn,
                  },
                  'useRealtime'
                );

                return updated;
              });
            } else if (payload.eventType === 'DELETE') {
              const deletedId = (payload.old as any).id;
              setHabits((prev) => prev.filter((h) => h.id !== deletedId));
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'ui_state',
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            // Update timestamp of last event
            lastRealtimeEventTimestampRef.current = Date.now();
            if (payload.new) {
              setUiState(mapSupabaseUiStateToAppState(payload.new));
              // Update defaultListId when ui_state changes via realtime
              const newDefaultListId = getDefaultListIdFromUiState(payload.new);
              if (newDefaultListId !== defaultListId) {
                setDefaultListIdState(newDefaultListId);
              }
            }
          }
        )
        .subscribe((status, err) => {
          logger.info('Realtime subscription status', { status, userId, hasError: !!err, error: err }, 'useRealtime');

          const scheduleReconnect = () => {
            // Clear previous timeout if exists
            if (realtimeReconnectTimeoutRef.current) {
              clearTimeout(realtimeReconnectTimeoutRef.current);
            }

            // Exponential backoff: 1s, 2s, 4s, 8s, max 8s
            const delay = Math.min(1000 * Math.pow(2, realtimeReconnectAttemptsRef.current), 8000);
            realtimeReconnectAttemptsRef.current += 1;

            realtimeReconnectTimeoutRef.current = setTimeout(() => {
              if (userRef.current?.id === userId && realtimeUserIdRef.current === userId) {
                setupRealtimeSubscription(userId);
              }
              realtimeReconnectTimeoutRef.current = null;
            }, delay);
          };

          if (err) {
            logger.error('Realtime subscription error', err, 'useRealtime');
            scheduleReconnect();
          }

          if (status === 'SUBSCRIBED') {
            logger.info('Realtime subscription successful', { userId, channel: `user-${userId}-changes` }, 'useRealtime');
            // Reset retry counter on successful connection
            realtimeReconnectAttemptsRef.current = 0;
            if (realtimeReconnectTimeoutRef.current) {
              clearTimeout(realtimeReconnectTimeoutRef.current);
              realtimeReconnectTimeoutRef.current = null;
            }

            // Setup heartbeat to check connection health
            const heartbeatInterval = setInterval(() => {
              if (realtimeChannelRef.current && realtimeUserIdRef.current === userId) {
                const timeSinceLastEvent = Date.now() - lastRealtimeEventTimestampRef.current;
                // If more than 60 seconds passed without events, check connection
                if (timeSinceLastEvent > 60000) {
                  // Check channel state
                  const channelState = (realtimeChannelRef.current as any).state;
                  if (channelState !== 'joined' && channelState !== 'joining') {
                    scheduleReconnect();
                  }
                }
              } else {
                clearInterval(heartbeatInterval);
              }
            }, 30000); // Check every 30 seconds

            // Save interval ID for cleanup
            (channel as any)._heartbeatInterval = heartbeatInterval;

            // Check if we missed events during reconnection
            // If more than 5 seconds passed since last event, request updates
            const timeSinceLastEvent = Date.now() - lastRealtimeEventTimestampRef.current;
            if (timeSinceLastEvent > 5000 && reconnectTimestamp < lastRealtimeEventTimestampRef.current) {
              // Request fresh data to check for missed changes
              const currentUserId = userRef.current?.id;
              if (currentUserId) {
                loadUserData(currentUserId)
                  .then(({ lists: serverLists, tasks: serverTasks, habits: serverHabits }) => {
                    // Compare and update only if there are differences
                    setTasks((prev) => {
                      const serverTasksMap = new Map(serverTasks.map((t) => [t.id, t]));
                      const updated = prev.map((local) => {
                        const server = serverTasksMap.get(local.id);
                        return server && JSON.stringify(local) !== JSON.stringify(server)
                          ? ensureTaskDefaults(server as Task)
                          : local;
                      });
                      const newTasks = serverTasks.filter((t) => !prev.some((p) => p.id === t.id));
                      return newTasks.length > 0 ? [...updated, ...newTasks.map(ensureTaskDefaults)] : updated;
                    });
                    setLists((prev) => {
                      const serverListsMap = new Map(serverLists.map((l) => [l.id, l]));
                      const updated = prev.map((local) => {
                        const server = serverListsMap.get(local.id);
                        return server && JSON.stringify(local) !== JSON.stringify(server) ? server : local;
                      });
                      const newLists = serverLists.filter((l) => !prev.some((p) => p.id === l.id));
                      return newLists.length > 0 ? [...updated, ...newLists] : updated;
                    });
                    setHabits((prev) => {
                      const serverHabitsMap = new Map(serverHabits.map((h) => [h.id, h]));
                      const updated = prev.map((local) => {
                        const server = serverHabitsMap.get(local.id);
                        return server && JSON.stringify(local) !== JSON.stringify(server) ? server : local;
                      });
                      const newHabits = serverHabits.filter((h) => !prev.some((p) => p.id === h.id));
                      return newHabits.length > 0 ? [...updated, ...newHabits] : updated;
                    });
                  })
                  .catch((err) => logger.error('Failed to check for missed events', err, 'useRealtime'));
              }
            }
          } else if (status === 'CHANNEL_ERROR') {
            logger.error('Realtime channel error', undefined, 'useRealtime');
            scheduleReconnect();
          } else if (status === 'TIMED_OUT') {
            scheduleReconnect();
          } else if (status === 'CLOSED') {
            // Reconnect only if user is still active
            if (userRef.current?.id === userId && realtimeUserIdRef.current === userId) {
              scheduleReconnect();
            }
          }
        });

      realtimeChannelRef.current = channel;
      realtimeUserIdRef.current = userId;
    },
    [setTasks, setLists, setHabits, setUiState, setDefaultListIdState, tasksRef, listsRef, habitsRef, userRef, isMutating, defaultListId, loadUserData]
  );

  /**
   * Cleanup realtime subscription
   * Removes channel, clears intervals and timeouts
   */
  const cleanupRealtimeSubscription = useCallback(() => {
    if (realtimeChannelRef.current) {
      // Clear heartbeat interval if exists
      const channel = realtimeChannelRef.current as any;
      if (channel._heartbeatInterval) {
        clearInterval(channel._heartbeatInterval);
      }
      supabase.removeChannel(realtimeChannelRef.current);
      realtimeChannelRef.current = null;
      realtimeUserIdRef.current = null;
    }
    // Clear reconnect timeout
    if (realtimeReconnectTimeoutRef.current) {
      clearTimeout(realtimeReconnectTimeoutRef.current);
      realtimeReconnectTimeoutRef.current = null;
    }
    realtimeReconnectAttemptsRef.current = 0;
  }, []);

  return {
    setupRealtimeSubscription,
    cleanupRealtimeSubscription,
  };
};
