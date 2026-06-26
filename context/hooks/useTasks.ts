/**
 * Hook for managing task CRUD operations
 * Handles creating, updating, deleting tasks, updating task order, and toggling task completion
 */

import { useCallback, useRef, type Dispatch, type SetStateAction, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../../supabaseClient';
import { addToSyncQueue } from '../../db';
import { validateTask, validateTaskListId } from '../../utils/validation';
import { canManageTasks as canManageTasksByRole, canDeleteTasks as canDeleteTasksByRole } from '../../utils/listPermissions';
import { mapAppTaskToSupabaseTask } from '../services/mapperService';
import {
  buildTaskCompletionPatch,
  buildTaskPositionPatches,
  buildTaskSubtasksPatch,
  mergeTaskCompletionOnServer,
  patchTasksOnServer,
} from '../services/taskSyncService';
import { retryWithBackoff } from '../../utils/retry';
import { scheduleTaskReminder, cancelTaskReminder, cancelAllTaskReminders, updateAllTaskReminders } from '../../utils/notifications';
import { doesDateMatchRepeatPattern, isSubtaskForDate } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { addPendingDeletion } from '../services/pendingDeletionsRegistry';
import type { Task, List, SubTask, User } from '../../types';
import type { SupabaseTaskRow } from '../types/supabaseTypes';

/**
 * Hook parameters
 */
interface UseTasksParams {
  /** Current tasks array */
  tasks: Task[];
  /** Setter for tasks state */
  setTasks: Dispatch<SetStateAction<Task[]>>;
  /** Reference to current tasks array (for latest state during rapid updates) */
  tasksRef: RefObject<Task[]>;
  /** Current lists array (needed for listId validation) */
  lists: List[];
  /** Reference to current lists array (needed for listId validation) */
  listsRef: RefObject<List[]>;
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
  /** Reference to current user (used in toggleTaskCompletion) */
  userRef: RefObject<User | null>;
  /** Function to get list role (used for permissions) */
  getListRole: (listId: string, userId: string) => Promise<'view' | 'admin' | 'edit' | null>;
  /** Get list collaborators (for shared list completion mode 'all': participant ids) */
  getListCollaborators: (listId: string, ownerId?: string) => Promise<import('../../types').ListCollaborator[]>;
  /** Called after tasks are successfully synced to server (e.g. to broadcast to other tabs) */
  onTasksSyncedToServer?: (tasks: Task[]) => void;
}

/**
 * Return type for useTasks hook
 */
/** Options for addTask: quickAdd = true keeps duplicate naming " (01)"; false = restore inactive same-name task to new date instead */
export type AddTaskOptions = { quickAdd?: boolean };

interface UseTasksReturn {
  /** Add a new task. When quickAdd is false and a same-name inactive task exists, it is moved to the new date instead of creating "Title (01)". */
  addTask: (taskData: Omit<Task, 'id' | 'completedOn' | 'position' | 'userId'>, options?: AddTaskOptions) => Promise<void>;
  /** Update an existing task */
  updateTask: (task: Task) => Promise<void>;
  /** Update the order of tasks */
  updateTaskOrder: (reorderedTasks: Task[], options?: { skipServerSync?: boolean }) => Promise<void>;
  /** Delete a task */
  deleteTask: (taskId: string) => Promise<void>;
  /** Toggle task completion for a specific date */
  toggleTaskCompletion: (taskId: string, date: string) => Promise<void>;
  /** Skip a task for a specific date (removes it from that date, prevents carryOver) */
  skipTask: (taskId: string, date: string) => Promise<void>;
}

/**
 * Handle API errors (logs error and detects network errors)
 */
const handleApiError = async (error: unknown, contextMessage: string) => {
  if (!error) return;
  const errorMessage = error instanceof Error ? error.message : String(error);
  logger.error(contextMessage, errorMessage, 'useTasks');

  // Check for network errors (CORS, network failures)
  if (
    errorMessage.includes('Failed to fetch') ||
    errorMessage.includes('CORS') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('ERR_FAILED')
  ) {
    logger.warn('Network error detected - operation will be queued for sync', undefined, 'useTasks');
  }
};

/**
 * Return next unique title for the list: "Title" -> "Title (01)", then "Title (02)", etc.
 * Used when user adds a task with the same name as existing one — we create a new task with suffixed name.
 */
function getNextUniqueTitle(baseTitle: string, tasksInList: Task[]): string {
  const base = baseTitle.trim();
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactMatch = tasksInList.some((t) => t.title.trim() === base);
  const pattern = new RegExp(`^${escaped} \\((\\d+)\\)$`);
  const numbers: number[] = [];
  if (exactMatch) numbers.push(0);
  tasksInList.forEach((t) => {
    const m = t.title.trim().match(pattern);
    if (m) numbers.push(parseInt(m[1], 10));
  });
  const next = numbers.length === 0 ? 1 : Math.max(...numbers) + 1;
  return `${base} (${String(next).padStart(2, '0')})`;
}

/**
 * Custom React hook for managing task CRUD operations.
 *
 * @param {UseTasksParams} params - Parameters including tasks state, online status, and utility functions.
 * @returns {UseTasksReturn} - Object containing task manipulation functions.
 */
export const useTasks = ({
  tasks,
  setTasks,
  tasksRef,
  lists,
  listsRef,
  isOnline,
  isMutating,
  setIsMutating,
  updateLastSyncSuccessAt,
  getCurrentUserId,
  userRef,
  getListRole,
  getListCollaborators,
  onTasksSyncedToServer,
}: UseTasksParams): UseTasksReturn => {
  const listSyncPromiseRef = useRef<Map<string, Promise<void>>>(new Map());
  const updateTaskRef = useRef<(task: Task) => Promise<void>>(null!);

  const canManageTasksForList = useCallback(
    async (listId: string, userId: string): Promise<boolean> => {
      const list = listsRef.current?.find((l) => l.id === listId) || lists.find((l) => l.id === listId);
      if (!list) return false;
      const role = await getListRole(listId, userId);
      return canManageTasksByRole(list, userId, role);
    },
    [listsRef, lists, getListRole]
  );

  const canDeleteTasksForList = useCallback(
    async (listId: string, userId: string): Promise<boolean> => {
      const list = listsRef.current?.find((l) => l.id === listId) || lists.find((l) => l.id === listId);
      if (!list) return false;
      const role = await getListRole(listId, userId);
      return canDeleteTasksByRole(list, userId, role);
    },
    [listsRef, lists, getListRole]
  );

  const canToggleTaskCompletionForList = useCallback(
    async (listId: string, userId: string): Promise<boolean> => {
      const list = listsRef.current?.find((l) => l.id === listId) || lists.find((l) => l.id === listId);
      if (!list) return false;
      const role = await getListRole(listId, userId);
      // Toggling task completion uses the same permissions as general task management:
      // owners, admins and editors can toggle; viewers cannot.
      return canManageTasksByRole(list, userId, role);
    },
    [listsRef, lists, getListRole]
  );

  /**
   * Add a new task
   * Uses optimistic updates and handles network errors gracefully
   */
  const addTask = useCallback(
    async (taskData: Omit<Task, 'id' | 'completedOn' | 'position' | 'userId'>, options?: AddTaskOptions): Promise<void> => {
        setIsMutating(true);
        
        const currentUserId = getCurrentUserId();
        if (!currentUserId) {
            logger.error('addTask: No authenticated user - aborting', undefined, 'useTasks');
            setIsMutating(false);
            throw new Error('No authenticated user. Please sign in again.');
        }
        if (!(await canManageTasksForList(taskData.listId, currentUserId))) {
            setIsMutating(false);
            throw new Error('No permission to add tasks to this list');
        }

        // Валидация данных (для новой задачи не требуем id и position)
        logger.debug('Validating task data', taskData, 'useTasks');
        const validation = validateTask(taskData, true);
        if (!validation.valid) {
            logger.error('Task validation failed', { errors: validation.errors, taskData }, 'useTasks');
            setIsMutating(false);
            throw new Error(`Validation failed: ${validation.errors.join(', ')}`);
        }
        logger.debug('Task validation passed', undefined, 'useTasks');
        
        // Проверка существования списка (только если список указан и есть доступные списки)
        // Используем listsRef для проверки, чтобы учесть только что созданные списки
        const currentLists = listsRef.current.length > 0 ? listsRef.current : lists;
        if (taskData.listId && currentLists.length > 0 && !validateTaskListId(taskData.listId, currentLists)) {
            logger.error('Task listId validation failed: list does not exist', {
                listId: taskData.listId,
                availableLists: currentLists.map(l => ({ id: l.id, name: l.name }))
            }, 'useTasks');
            setIsMutating(false);
            throw new Error(`List does not exist. Available lists: ${currentLists.map(l => l.name).join(', ')}`);
        }
        
        // Если списки ещё не загружены, но listId указан - продолжаем (может быть временный список)
        if (taskData.listId && lists.length === 0) {
            logger.warn('Lists not loaded yet, but listId provided', taskData.listId, 'useTasks');
        }
        
        const tasksInList = tasks.filter(t => t.listId === taskData.listId);
        const maxPosition = tasksInList.length > 0 ? Math.max(...tasksInList.map(t => t.position)) : -1;
        
        // Проверка на дубликаты по названию: если такая задача уже есть в списке,
        // создаём новую с суффиксом " (01)", " (02)" и т.д., а не обновляем существующую.
        const existingTask = tasksInList.find(t =>
            t.title.trim().toLowerCase() === taskData.title.trim().toLowerCase()
        );

        if (existingTask) {
            // Сравниваем все поля кроме dueDate и completedOn
            const detailsMatch = (existingTask.details || '') === (taskData.details || '');
            const normalizeSubtasks = (subtasks: SubTask[] | undefined) => {
                if (!subtasks || subtasks.length === 0) return [];
                return subtasks
                    .map(st => ({
                        title: st.title.trim(),
                        details: st.details || '',
                        position: st.position,
                        dueDate: st.dueDate || null,
                        repeat: st.repeat || null,
                        carryOver: st.carryOver ?? true
                    }))
                    .sort((a, b) => a.position - b.position);
            };
            const existingSubtasks = normalizeSubtasks(existingTask.subtasks);
            const newSubtasks = normalizeSubtasks(taskData.subtasks);
            const subtasksMatch = JSON.stringify(existingSubtasks) === JSON.stringify(newSubtasks);
            const repeatMatch = JSON.stringify(existingTask.repeat) === JSON.stringify(taskData.repeat);
            const reminderMatch = (existingTask.reminder || null) === (taskData.reminder || null);
            const carryOverMatch = (existingTask.carryOver ?? true) === (taskData.carryOver ?? true);

            if (detailsMatch && subtasksMatch && repeatMatch && reminderMatch && carryOverMatch) {
                // Quick add: always create new with suffix " (01)". Full form: restore inactive task to new date.
                if (options?.quickAdd) {
                    const uniqueTitle = getNextUniqueTitle(taskData.title.trim(), tasksInList);
                    logger.debug('addTask: Quick add duplicate title, creating new task with unique name', uniqueTitle, 'useTasks');
                    taskData = { ...taskData, title: uniqueTitle };
                } else if (existingTask.dueDate !== taskData.dueDate) {
                    // Full form: same name + same settings + existing is for another date → restore (move to new date)
                    logger.debug('addTask: Restoring inactive same-name task to new date', { id: existingTask.id, newDueDate: taskData.dueDate }, 'useTasks');
                    setIsMutating(false);
                    await updateTaskRef.current({
                        ...existingTask,
                        dueDate: taskData.dueDate,
                        position: maxPosition + 1,
                        updatedAt: new Date().toISOString(),
                    });
                    return;
                } else {
                    const uniqueTitle = getNextUniqueTitle(taskData.title.trim(), tasksInList);
                    logger.debug('addTask: Duplicate title same date, creating new task with unique name', uniqueTitle, 'useTasks');
                    taskData = { ...taskData, title: uniqueTitle };
                }
            } else {
                logger.debug('addTask: Task with same title but different properties, creating new task', undefined, 'useTasks');
            }
        }

        // Создаем новую задачу
        const newTask: Task = {
            id: uuidv4(),
            ...taskData,
            completedOn: [],
            position: maxPosition + 1,
            userId: currentUserId,
            carryOver: taskData.carryOver ?? true,
            updatedAt: new Date().toISOString(),
        };
        
        const previousTasks = tasks;
        setTasks([...tasks, newTask]);
        
        if (isOnline) {
            const supabaseData = mapAppTaskToSupabaseTask(newTask);
            logger.debug('addTask: Sending to Supabase', supabaseData, 'useTasks');
            const { error } = await supabase.from('tasks').insert([supabaseData] as any);
            if (error) {
                logger.error('addTask: Supabase error', error, 'useTasks');
                logger.error('addTask: Error details', {
                    message: error?.message,
                    code: error?.code,
                    details: error?.details,
                    hint: error?.hint
                }, 'useTasks');
                // Если ошибка связана с колонкой reminder, попробуем без неё
                if (error.message && (error.message.includes('reminder') || error.message.includes('column') || error.code === '42703' || error.code === 'PGRST116')) {
                    logger.warn('addTask: Reminder column might not exist in Supabase, retrying without reminder', undefined, 'useTasks');
                    logger.warn('addTask: To fix this, add the "reminder" column to the "tasks" table in Supabase', undefined, 'useTasks');
                    const { reminder, ...dataWithoutReminder } = supabaseData;
                    const { error: retryError } = await supabase.from('tasks').insert([dataWithoutReminder] as any);
                    if (retryError) {
                        await handleApiError(retryError, 'Ошибка создания задачи');
                        await addToSyncQueue({
                            type: 'insert',
                            table: 'tasks',
                            data: dataWithoutReminder
                        });
                        setTasks(previousTasks);
                        setIsMutating(false);
                        throw retryError;
                    } else {
                        logger.debug('addTask: Successfully saved without reminder field', undefined, 'useTasks');
                        updateLastSyncSuccessAt();
                    }
                } else {
                    await handleApiError(error, 'Ошибка создания задачи');
                    // Сохранить в очередь при ошибке
                    await addToSyncQueue({
                        type: 'insert',
                        table: 'tasks',
                        data: supabaseData
                    });
                    setTasks(previousTasks);
                    setIsMutating(false);
                    throw error;
                }
            } else {
                // Успешно создано - обновляем lastSyncSuccessAt
                updateLastSyncSuccessAt();
                // Realtime должен получить событие автоматически, но проверяем через небольшую задержку
                // Если через 1 секунду задача не появилась через Realtime, это нормально (оптимистичное обновление уже применено)
            }
        } else {
            // Офлайн - сохранить в очередь
            await addToSyncQueue({
                type: 'insert',
                table: 'tasks',
                data: mapAppTaskToSupabaseTask(newTask)
            });
        }
        
        // Пересчитать напоминания для всех задач (включая новую) в фоне
        // Используем единый источник правды: updateAllTaskReminders
        (async () => {
            try {
                const currentTasks = [...tasks, newTask];
                const currentLists = listsRef.current && listsRef.current.length > 0 ? listsRef.current : lists;
                await updateAllTaskReminders(currentTasks, currentLists);
            } catch (error) {
                logger.error('Error updating reminders after addTask', error, 'useTasks');
            }
        })();
        
        setIsMutating(false);
        logger.debug('addTask completed successfully', undefined, 'useTasks');
    },
    [tasks, lists, listsRef, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId, canManageTasksForList]
  );

  const updateTask = useCallback(
    async (task: Task): Promise<void> => {
        logger.info('=== updateTask CALLED IN AppContext ===', { 
            id: task.id, 
            title: task.title, 
            dueDate: task.dueDate,
            listId: task.listId,
            repeat: task.repeat,
            completedOn: task.completedOn,
            fullTask: task
        }, 'useTasks');
        logger.debug('updateTask: userRef.current', userRef.current?.id || 'NULL', 'useTasks');
        
        setIsMutating(true);
        
        const previousTasks = tasks;
        const previousTask = tasks.find(t => t.id === task.id);
        const previousDueDate = previousTask?.dueDate;
        
        logger.info('=== BEFORE UPDATE - Previous task state ===', {
            previousDueDate: previousDueDate,
            newDueDate: task.dueDate,
            dueDateChanged: previousDueDate !== task.dueDate
        }, 'useTasks');
        
        setTasks(tasks.map(t => t.id === task.id ? task : t));
        
        const userId = getCurrentUserId();
        if (!userId) {
            logger.error('updateTask: No authenticated user - not syncing to Supabase', undefined, 'useTasks');
            setTasks(previousTasks);
            setIsMutating(false);
            throw new Error('No authenticated user. Please sign in again.');
        }
        if (!(await canManageTasksForList(task.listId, userId))) {
            setTasks(previousTasks);
            setIsMutating(false);
            throw new Error('No permission to update tasks in this list');
        }
        
        // Обновить timestamp для разрешения конфликтов
        const taskWithTimestamp = { ...task, updatedAt: new Date().toISOString() };
        const supabaseData = mapAppTaskToSupabaseTask({ ...taskWithTimestamp, userId });
        logger.info('=== SENDING TO SUPABASE ===', {
            id: supabaseData.id,
            due_date: supabaseData.due_date,
            title: supabaseData.title,
            list_id: supabaseData.list_id,
            repeat: supabaseData.repeat,
            fullSupabaseData: supabaseData
        }, 'useTasks');
        logger.debug('updateTask: Supabase data', supabaseData, 'useTasks');
        
        if (isOnline) {
            logger.debug('updateTask: Sending to Supabase (online)', undefined, 'useTasks');
            try {
                const { error: _retryError, data } = await retryWithBackoff(async () => {
                    // @ts-expect-error - Supabase типизация ограничена для update операций
                    const result = await supabase.from('tasks').update(supabaseData as any).eq('id', task.id).select();
                    if (result.error) throw result.error;
                    return result;
                });
                
                logger.info('=== SUPABASE UPDATE SUCCESS ===', {
                    returnedData: data,
                    returnedDueDate: (data?.[0] as { due_date?: unknown } | undefined)?.due_date,
                    sentDueDate: supabaseData.due_date,
                    dueDateMatch: (data?.[0] as { due_date?: unknown } | undefined)?.due_date === supabaseData.due_date
                }, 'useTasks');
                logger.debug('updateTask: Supabase success, returned', data, 'useTasks');
                // Успешно обновлено - обновляем lastSyncSuccessAt
                updateLastSyncSuccessAt();
                onTasksSyncedToServer?.([taskWithTimestamp]);
            } catch (error: unknown) {
                logger.error('updateTask: Failed after retries', error, 'useTasks');
                logger.error('updateTask: Error details', {
                    message: (error as { message?: string })?.message,
                    code: (error as { code?: string })?.code,
                    details: (error as { details?: string })?.details,
                    hint: (error as { hint?: string })?.hint
                }, 'useTasks');
                // Если ошибка связана с колонкой reminder, попробуем без неё
                const errorObj = error as { message?: string; code?: string };
                if (errorObj?.message && (errorObj.message.includes('reminder') || errorObj.message.includes('column') || errorObj.code === '42703' || errorObj.code === 'PGRST116')) {
                    logger.warn('updateTask: Reminder column might not exist in Supabase, retrying without reminder', undefined, 'useTasks');
                    logger.warn('updateTask: To fix this, add the "reminder" column to the "tasks" table in Supabase', undefined, 'useTasks');
                    const { reminder, ...dataWithoutReminder } = supabaseData;
                    try {
                        // @ts-ignore - Supabase типизация ограничена для update операций
                        const { error: retryError } = await supabase.from('tasks').update(dataWithoutReminder as any).eq('id', task.id);
                        if (retryError) {
                            await handleApiError(retryError, 'Ошибка обновления задачи');
                            await addToSyncQueue({
                                type: 'update',
                                table: 'tasks',
                                data: dataWithoutReminder
                            });
                            setTasks(previousTasks);
                            setIsMutating(false);
                            throw retryError;
                        } else {
                            logger.debug('updateTask: Successfully updated without reminder field', undefined, 'useTasks');
                            updateLastSyncSuccessAt();
                            onTasksSyncedToServer?.([{ ...task, updatedAt: new Date().toISOString() }]);
                        }
                    } catch (retryError) {
                        await handleApiError(retryError, 'Ошибка обновления задачи');
                        await addToSyncQueue({
                            type: 'update',
                            table: 'tasks',
                            data: dataWithoutReminder
                        });
                        setTasks(previousTasks);
                        setIsMutating(false);
                        throw retryError;
                    }
                } else {
                    await handleApiError(error, 'Ошибка обновления задачи');
                    // Сохранить в очередь при ошибке
                    await addToSyncQueue({
                        type: 'update',
                        table: 'tasks',
                        data: supabaseData
                    });
                    setTasks(previousTasks);
                    setIsMutating(false);
                    throw error;
                }
            }
        } else {
            // Офлайн - сохранить в очередь
            logger.debug('updateTask: Offline - saving to sync queue', undefined, 'useTasks');
            await addToSyncQueue({
                type: 'update',
                table: 'tasks',
                data: supabaseData
            });
        }
        
        setIsMutating(false);
        
        // Update reminder notifications in background (non-blocking)
        // This doesn't block the UI from closing
        (async () => {
            try {
                logger.debug('Starting reminder notification update for task (global rebalance)', { 
                    taskId: task.id, 
                    reminder: task.reminder,
                    previousReminder: previousTask?.reminder,
                    previousDueDate: previousTask?.dueDate,
                    newDueDate: task.dueDate,
                    dueDateChanged: previousDueDate !== task.dueDate,
                    reminderChanged: previousTask?.reminder !== task.reminder
                }, 'useTasks');

                // Всегда отменяем старые напоминания для этой задачи (если они были)
                // Это важно даже если reminder был null раньше - на случай если были "висячие" записи
                if (previousTask) {
                    await cancelAllTaskReminders(previousTask.id);
                }

                // Затем пересчитаем напоминания для всех задач (горизонт 30 дней)
                // Используем актуальное состояние tasks после setTasks выше
                const currentTasks = tasks.map(t => (t.id === task.id ? task : t));
                const currentLists = listsRef.current && listsRef.current.length > 0 ? listsRef.current : lists;
                
                // Важно: вызываем updateAllTaskReminders даже если reminder был null/undefined
                // Функция сама проверит, какие задачи имеют reminder
                await updateAllTaskReminders(currentTasks, currentLists);
            } catch (error) {
                logger.error('Error updating task reminder notifications', error, 'useTasks');
            }
        })();
    },
    [tasks, setTasks, lists, listsRef, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId, userRef, canManageTasksForList, onTasksSyncedToServer]
  );


    // Функция для синхронизации порядка задач (батчинг - все изменения одним запросом)
    const syncTaskOrder = useCallback(async (orderedTasks: Task[], updatedAt?: string) => {
        const currentUserId = getCurrentUserId();
        if (orderedTasks.length === 0 || !currentUserId) return;

        const patches = buildTaskPositionPatches(orderedTasks, updatedAt);

        if (isOnline) {
            logger.debug(`Syncing task order: ${patches.length} position patches`, undefined, 'useTasks');
            const { error } = await patchTasksOnServer(patches);
            if (error) {
                await handleApiError(error, 'Ошибка обновления порядка задач');
                for (const patch of patches) {
                    await addToSyncQueue({
                        type: 'update',
                        table: 'tasks',
                        data: patch as unknown as Record<string, unknown>,
                    });
                }
                throw error;
            }
            updateLastSyncSuccessAt();
            logger.debug(`Task order synced: ${patches.length} tasks updated`, undefined, 'useTasks');
        } else {
            for (const patch of patches) {
                await addToSyncQueue({
                    type: 'update',
                    table: 'tasks',
                    data: patch as unknown as Record<string, unknown>,
                });
            }
        }
  }, [isOnline, getCurrentUserId, updateLastSyncSuccessAt]);

  /**
   * Update the order of tasks
   * @param reorderedTasks - An array of tasks in the new desired order
   */
  const updateTaskOrder = useCallback(
    async (reorderedTasks: Task[], options?: { skipServerSync?: boolean }): Promise<void> => {
      if (reorderedTasks.length === 0) return;
      setIsMutating(true);

      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateTaskOrder: No authenticated user - aborting', undefined, 'useTasks');
        setIsMutating(false);
        throw new Error('No authenticated user. Please sign in again.');
      }

      const listId = reorderedTasks[0].listId;
      if (!(await canManageTasksForList(listId, currentUserId))) {
        setIsMutating(false);
        throw new Error('No permission to reorder tasks in this list');
      }

      const now = new Date().toISOString();
      const tasksWithTimestamp = reorderedTasks.map((t) => ({ ...t, updatedAt: now }));

      // Remember full previous state, but on failure we will only roll back positions,
      // keeping other optimistic fields like completedOn so checkbox state stays consistent.
      let previousTasksSnapshot: Task[] = [];
      setTasks((prev) => {
        previousTasksSnapshot = prev;
        const otherTasks = prev.filter((t) => t.listId !== listId);
        const newTasks = [...otherTasks, ...tasksWithTimestamp];
        if (tasksRef.current) tasksRef.current = newTasks;
        return newTasks;
      });

      if (currentUserId && !options?.skipServerSync) {
        const prevPromise = listSyncPromiseRef.current.get(listId) ?? Promise.resolve();
        const ourPromise = prevPromise
          .catch(() => {})
          .then(() => syncTaskOrder(tasksWithTimestamp, now))
          .finally(() => {
            if (listSyncPromiseRef.current.get(listId) === ourPromise) {
              listSyncPromiseRef.current.delete(listId);
            }
          });
        listSyncPromiseRef.current.set(listId, ourPromise);
        try {
          await ourPromise;
          onTasksSyncedToServer?.(tasksWithTimestamp);
        } catch (error) {
          logger.error('updateTaskOrder: Sync failed', error, 'useTasks');

          // Roll back only positions to their previous values.
          // Do NOT roll back other fields (like completedOn), so checkbox completion
          // stays updated even if network sync fails.
          setTasks((current) => {
            const previousPositionById = new Map<string, number | undefined>();
            previousTasksSnapshot.forEach((t) => {
              previousPositionById.set(t.id, t.position);
            });

            const merged = current.map((t) => {
              const prevPos = previousPositionById.get(t.id);
              return prevPos === undefined ? t : { ...t, position: prevPos };
            });

            if (tasksRef.current) tasksRef.current = merged;
            return merged;
          });

          setIsMutating(false);
          throw error;
        }
      }

      setIsMutating(false);
    },
    [setTasks, tasksRef, isOnline, setIsMutating, getCurrentUserId, syncTaskOrder, canManageTasksForList, onTasksSyncedToServer]
  );


  const deleteTask = useCallback(
    async (taskId: string): Promise<void> => {
        setIsMutating(true);
        
        const currentUserId = getCurrentUserId();
        if (!currentUserId) {
            logger.error('deleteTask: No authenticated user - aborting', undefined, 'useTasks');
            setIsMutating(false);
            throw new Error('No authenticated user. Please sign in again.');
        }

        const previousTasks = tasks;
        const taskToDelete = tasks.find(t => t.id === taskId);
        if (taskToDelete && !(await canDeleteTasksForList(taskToDelete.listId, currentUserId))) {
            setIsMutating(false);
            throw new Error('No permission to delete tasks in this list');
        }
        setTasks(tasks.filter(t => t.id !== taskId));
        addPendingDeletion('tasks', taskId);

        // Cancel all reminder notifications for this task
        if (taskToDelete?.reminder) {
            try {
                await cancelAllTaskReminders(taskToDelete.id);
            } catch (error) {
                logger.error('Error cancelling task reminder notifications', error, 'useTasks');
            }
        }
        
        if (currentUserId && taskToDelete) {
            if (isOnline) {
                const { error } = await supabase.from('tasks').delete().eq('id', taskId);
                if (error) {
                    await handleApiError(error, 'Ошибка удаления задачи');
                    // Сохранить в очередь при ошибке
                    await addToSyncQueue({
                        type: 'delete',
                        table: 'tasks',
                        data: { id: taskId }
                    });
                    setTasks(previousTasks);
                    setIsMutating(false);
                    throw error;
                } else {
                    // Успешно удалено - обновляем lastSyncSuccessAt
                    updateLastSyncSuccessAt();
                }
            } else {
                // Офлайн - сохранить в очередь
                await addToSyncQueue({
                    type: 'delete',
                    table: 'tasks',
                    data: { id: taskId }
                });
            }
        }
        
        setIsMutating(false);
    },
    [tasks, setTasks, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId, canDeleteTasksForList]
  );

  /**
   * Toggle task completion for a specific date
   * @param taskId - The ID of the task to toggle
   * @param date - The date for which to toggle completion
   */
  const toggleTaskCompletion = useCallback(
    async (taskId: string, date: string) => {
      logger.debug(
        'toggleTaskCompletion START',
        {
          taskId,
          date,
          userId: userRef.current?.id || null,
          isOnline,
          timestamp: new Date().toISOString(),
        },
        'useTasks'
      );

      const task = tasks.find((t) => t.id === taskId);
      if (!task) {
        logger.warn('toggleTaskCompletion: Task not found', taskId, 'useTasks');
        return;
      }

      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        throw new Error('No authenticated user. Please sign in again.');
      }
      if (!(await canManageTasksForList(task.listId, currentUserId))) {
        throw new Error('No permission to update tasks in this list');
      }

      logger.debug(
        'toggleTaskCompletion: Task found',
        {
          id: task.id,
          title: task.title,
          currentCompletedOn: task.completedOn,
          currentCompletedOnLength: task.completedOn?.length || 0,
        },
        'useTasks'
      );

      const isCompleted = task.completedOn.includes(date);
      let newCompletedOn: string[];
      let updatedSubtasks = task.subtasks || [];
      let newCompletedBy: Record<string, string | string[]> | undefined = task.completedBy;

      if (isCompleted) {
        newCompletedOn = task.completedOn.filter((d) => d !== date);
        // Remove current user from completedBy for this date
        if (task.completedBy) {
          const existing = task.completedBy[date];
          const ids = Array.isArray(existing)
            ? existing.filter((id) => id !== currentUserId)
            : existing === currentUserId
            ? []
            : existing
            ? [existing]
            : [];
          newCompletedBy = { ...task.completedBy };
          if (ids.length === 0) {
            delete newCompletedBy[date];
          } else if (ids.length === 1) {
            newCompletedBy[date] = ids[0];
          } else {
            newCompletedBy[date] = ids;
          }
          if (Object.keys(newCompletedBy).length === 0) newCompletedBy = undefined;
        }

        updatedSubtasks = updatedSubtasks.map((st) => {
          if (isSubtaskForDate(st, task.dueDate, date, task.repeat)) {
            return { ...st, completedOn: st.completedOn.filter((d) => d !== date) };
          }
          return st;
        });
      } else {
        newCompletedOn = [...task.completedOn, date];
        // Mark current user as completer for this date
        const existing = task.completedBy?.[date];
        const ids = Array.isArray(existing)
          ? Array.from(new Set([...existing, currentUserId]))
          : existing
          ? Array.from(new Set([existing, currentUserId]))
          : [currentUserId];
        newCompletedBy = { ...(task.completedBy || {}), [date]: ids.length === 1 ? ids[0] : ids };

        updatedSubtasks = updatedSubtasks.map((st) => {
          if (isSubtaskForDate(st, task.dueDate, date, task.repeat) && !st.completedOn.includes(date)) {
            return { ...st, completedOn: [...st.completedOn, date] };
          }
          return st;
        });
      }

      logger.debug(
        'toggleTaskCompletion: Updating task with',
        {
          taskId: task.id,
          oldCompletedOn: task.completedOn,
          newCompletedOn,
          action: isCompleted ? 'UNCOMPLETE' : 'COMPLETE',
        },
        'useTasks'
      );

      const dateKey = date.slice(0, 10);

      const updatedTask: Task = {
        ...task,
        completedOn: newCompletedOn,
        completedBy: newCompletedBy,
        subtasks: updatedSubtasks,
        ...(!task.repeat && !isCompleted ? { dueDate: dateKey } : {}),
      };

      // Reorder tasks within the list as in original implementation
      const tasksInList = tasks.filter((t) => t.listId === task.listId);
      let reorderedTasks: Task[];

      if (!isCompleted) {
        const otherTasks = tasksInList.filter((t) => t.id !== taskId);
        const sortedOtherTasks = [...otherTasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        reorderedTasks = [...sortedOtherTasks, updatedTask];
      } else {
        const uncompletedTasks = tasksInList.filter(
          (t) => t.id !== taskId && !t.completedOn.includes(date)
        );
        const completedTasks = tasksInList.filter(
          (t) => t.id !== taskId && t.completedOn.includes(date)
        );

        const sortedUncompleted = [...uncompletedTasks].sort(
          (a, b) => (a.position ?? 0) - (b.position ?? 0)
        );
        const sortedCompleted = [...completedTasks].sort(
          (a, b) => (a.position ?? 0) - (b.position ?? 0)
        );

        reorderedTasks = [...sortedUncompleted, updatedTask, ...sortedCompleted];
      }

      const reorderedTasksWithPositions = reorderedTasks.map((t, index) => ({
        ...t,
        position: index,
      }));

      const now = new Date().toISOString();
      const subtasksChanged =
        JSON.stringify(updatedSubtasks) !== JSON.stringify(task.subtasks || []);

      await updateTaskOrder(reorderedTasksWithPositions, { skipServerSync: true });

      if (isOnline) {
        const { error: rpcError } = await mergeTaskCompletionOnServer(
          taskId,
          date,
          currentUserId,
          !isCompleted
        );
        if (rpcError) {
          await handleApiError(rpcError, 'Ошибка обновления выполнения задачи');
          throw rpcError;
        }
        updateLastSyncSuccessAt();

        if (subtasksChanged) {
          const { error: subtasksError } = await patchTasksOnServer([
            buildTaskSubtasksPatch(taskId, updatedSubtasks, now),
          ]);
          if (subtasksError) {
            await handleApiError(subtasksError, 'Ошибка обновления подзадач');
            await addToSyncQueue({
              type: 'update',
              table: 'tasks',
              data: buildTaskSubtasksPatch(taskId, updatedSubtasks, now) as unknown as Record<string, unknown>,
            });
            throw subtasksError;
          }
        }

        await syncTaskOrder(reorderedTasksWithPositions, now);
      } else {
        await addToSyncQueue({
          type: 'update',
          table: 'tasks',
          data: buildTaskCompletionPatch(
            { ...updatedTask, position: task.position, updatedAt: now },
            now
          ) as unknown as Record<string, unknown>,
        });
        await syncTaskOrder(reorderedTasksWithPositions, now);
      }

      logger.debug(
        'toggleTaskCompletion END',
        {
          taskId,
          finalCompletedOn: newCompletedOn,
          success: true,
          reordered: reorderedTasks.length,
        },
        'useTasks'
      );
    },
    [tasks, getCurrentUserId, userRef, isOnline, updateTaskOrder, syncTaskOrder, canManageTasksForList, updateLastSyncSuccessAt]
  );

  /**
   * Skip a task for a specific date
   * Adds the date to skippedOn array, which prevents the task from showing on that date
   * and prevents carryOver from working for that date
   * @param taskId - The ID of the task to skip
   * @param date - The date for which to skip the task
   */
  const skipTask = useCallback(
    async (taskId: string, date: string): Promise<void> => {
      logger.debug('skipTask START', {
        taskId,
        date,
        userId: userRef.current?.id || null,
        isOnline,
        timestamp: new Date().toISOString()
      }, 'useTasks');
      
      const task = tasks.find(t => t.id === taskId);
      if (!task) {
        logger.warn('skipTask: Task not found', taskId, 'useTasks');
        return;
      }
      
      // Add date to skippedOn array (create array if it doesn't exist)
      const currentSkippedOn = task.skippedOn || [];
      if (currentSkippedOn.includes(date)) {
        // Already skipped on this date, nothing to do
        logger.debug('skipTask: Task already skipped on this date', { taskId, date }, 'useTasks');
        return;
      }
      
      const newSkippedOn = [...currentSkippedOn, date];
      const updatedTask: Task = {
        ...task,
        skippedOn: newSkippedOn,
        updatedAt: new Date().toISOString(),
      };
      
      logger.debug('skipTask: Updating task with skippedOn', {
        taskId: task.id,
        oldSkippedOn: currentSkippedOn,
        newSkippedOn: newSkippedOn,
      }, 'useTasks');
      
      // Update task through updateTask function
      await updateTask(updatedTask);
      
      logger.debug('skipTask END', {
        taskId,
        finalSkippedOn: newSkippedOn,
        success: true,
      }, 'useTasks');
    },
    [tasks, updateTask, isOnline, userRef]
  );

  updateTaskRef.current = updateTask;

  return {
    addTask,
    updateTask,
    updateTaskOrder,
    deleteTask,
    toggleTaskCompletion,
    skipTask,
  };
};
