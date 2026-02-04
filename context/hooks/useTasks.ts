/**
 * Hook for managing task CRUD operations
 * Handles creating, updating, deleting tasks, updating task order, and toggling task completion
 */

import { useCallback, type Dispatch, type SetStateAction, type RefObject } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../../supabaseClient';
import { addToSyncQueue } from '../../db';
import { validateTask, validateTaskListId } from '../../utils/validation';
import { mapAppTaskToSupabaseTask } from '../services/mapperService';
import { retryWithBackoff } from '../../utils/retry';
import { scheduleTaskReminder, cancelTaskReminder } from '../../utils/notifications';
import { doesDateMatchRepeatPattern, isSubtaskForDate } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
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
}

/**
 * Return type for useTasks hook
 */
interface UseTasksReturn {
  /** Add a new task */
  addTask: (taskData: Omit<Task, 'id' | 'completedOn' | 'position' | 'userId'>) => Promise<void>;
  /** Update an existing task */
  updateTask: (task: Task) => Promise<void>;
  /** Update the order of tasks */
  updateTaskOrder: (reorderedTasks: Task[]) => Promise<void>;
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
 * Custom React hook for managing task CRUD operations.
 *
 * @param {UseTasksParams} params - Parameters including tasks state, online status, and utility functions.
 * @returns {UseTasksReturn} - Object containing task manipulation functions.
 */
export const useTasks = ({
  tasks,
  setTasks,
  lists,
  listsRef,
  isOnline,
  isMutating,
  setIsMutating,
  updateLastSyncSuccessAt,
  getCurrentUserId,
  userRef,
  getListRole,
}: UseTasksParams): UseTasksReturn => {
  const canManageTasksForList = useCallback(
    async (listId: string, userId: string): Promise<boolean> => {
      const list = listsRef.current?.find((l) => l.id === listId) || lists.find((l) => l.id === listId);
      if (!list) return false;
      if (list.ownerId === userId || list.userId === userId) return true;
      const role = await getListRole(listId, userId);
      return role === 'admin' || role === 'edit';
    },
    [listsRef, lists, getListRole]
  );

  const canDeleteTasksForList = useCallback(
    async (listId: string, userId: string): Promise<boolean> => {
      const list = listsRef.current?.find((l) => l.id === listId) || lists.find((l) => l.id === listId);
      if (!list) return false;
      if (list.ownerId === userId || list.userId === userId) return true;
      const role = await getListRole(listId, userId);
      return role === 'edit';
    },
    [listsRef, lists, getListRole]
  );
  /**
   * Add a new task
   * Uses optimistic updates and handles network errors gracefully
   */
  const addTask = useCallback(
    async (taskData: Omit<Task, 'id' | 'completedOn' | 'position' | 'userId'>): Promise<void> => {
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
        
        // Проверка на дубликаты: ищем задачу с таким же названием в том же списке
        const existingTask = tasksInList.find(t => 
            t.title.trim().toLowerCase() === taskData.title.trim().toLowerCase()
        );
        
        if (existingTask) {
            // Сравниваем все поля кроме dueDate и completedOn
            const detailsMatch = (existingTask.details || '') === (taskData.details || '');
            
            // Сравнение подзадач: нормализуем и сравниваем по содержимому (без учета id и completedOn)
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
            
            // Если отличается только датой - восстанавливаем существующую задачу
            if (detailsMatch && subtasksMatch && repeatMatch && reminderMatch && carryOverMatch) {
                logger.debug('addTask: Found duplicate task, restoring on new date', existingTask.id, 'useTasks');
                
                // Обновляем дату и убираем completedOn для новой даты
                const updatedTask: Task = {
                    ...existingTask,
                    dueDate: taskData.dueDate,
                    completedOn: existingTask.completedOn.filter(d => d !== taskData.dueDate), // Убираем completedOn для новой даты
                    updatedAt: new Date().toISOString(),
                };
                
                const previousTasks = tasks;
                setTasks(tasks.map(t => t.id === existingTask.id ? updatedTask : t));
                
                if (isOnline) {
                    const supabaseData = mapAppTaskToSupabaseTask(updatedTask);
                    logger.debug('addTask: Updating existing task in Supabase', supabaseData, 'useTasks');
                    // @ts-ignore - Supabase типизация ограничена для update операций
                    const { error } = await (supabase as any).from('tasks').update({
                        due_date: supabaseData.due_date,
                        completed_on: supabaseData.completed_on,
                        updated_at: supabaseData.updated_at
                    } as any).eq('id', existingTask.id);
                    
                    if (error) {
                        logger.error('addTask: Supabase update error', error, 'useTasks');
                        await handleApiError(error, 'Ошибка обновления задачи');
                        await addToSyncQueue({
                            type: 'update',
                            table: 'tasks',
                            data: supabaseData
                        });
                        setTasks(previousTasks);
                        setIsMutating(false);
                        throw error;
                    } else {
                        updateLastSyncSuccessAt();
                    }
                } else {
                    // Офлайн - сохранить в очередь
                    await addToSyncQueue({
                        type: 'update',
                        table: 'tasks',
                        data: mapAppTaskToSupabaseTask(updatedTask)
                    });
                }
                
                setIsMutating(false);
                return; // Выходим, не создавая новую задачу
            } else {
                logger.debug('addTask: Task with same title but different properties, creating new task', undefined, 'useTasks');
            }
        }
        
        // Создаем новую задачу (либо дубликата нет, либо он отличается чем-то кроме даты)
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
        
        // Schedule reminder notification ONLY for today if enabled
        if (newTask.reminder) {
            try {
                const today = new Date();
                const todayStr = today.toISOString().split('T')[0];
                
                let shouldScheduleToday = false;
                let dueDateForToday = todayStr;
                
                if (newTask.repeat) {
                    // For repeating tasks: schedule only if today matches the repeat pattern
                    if (doesDateMatchRepeatPattern(todayStr, newTask.repeat)) {
                        shouldScheduleToday = true;
                        dueDateForToday = todayStr;
                    }
                } else {
                    // For non-repeating tasks: schedule only if dueDate is today
                    if (newTask.dueDate === todayStr) {
                        shouldScheduleToday = true;
                        dueDateForToday = newTask.dueDate;
                    }
                }
                
                if (shouldScheduleToday && !newTask.completedOn.includes(dueDateForToday)) {
                    await scheduleTaskReminder(newTask.id, newTask.title, dueDateForToday, newTask.reminder);
                }
            } catch (error) {
                logger.error('Error scheduling task reminder', error, 'useTasks');
            }
        }
        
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
                // Realtime должен получить событие автоматически и обновить локальное состояние
                // Оптимистичное обновление уже применено выше, Realtime подтвердит через событие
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
                logger.debug('Starting reminder notification update for task', { 
                    taskId: task.id, 
                    reminder: task.reminder,
                    previousDueDate: previousTask?.dueDate,
                    newDueDate: task.dueDate,
                    dueDateChanged: previousDueDate !== task.dueDate
                }, 'useTasks');
                
                const today = new Date();
                const todayStr = today.toISOString().split('T')[0];
                
                // Cancel old notifications if reminder was removed, changed, or dueDate changed
                if (previousTask?.reminder) {
                    logger.debug('Cancelling old notifications for task', { 
                        taskId: previousTask.id, 
                        previousDueDate: previousTask.dueDate,
                        newDueDate: task.dueDate
                    }, 'useTasks');
                    
                    // Cancel all old notifications for this task
                    if (previousTask.repeat) {
                        // For repeating tasks, cancel notifications for the next 30 days
                        for (let i = 0; i < 30; i++) {
                            const checkDate = new Date(today);
                            checkDate.setDate(checkDate.getDate() + i);
                            const checkDateStr = checkDate.toISOString().split('T')[0];
                            if (doesDateMatchRepeatPattern(checkDateStr, previousTask.repeat)) {
                                await cancelTaskReminder(previousTask.id, checkDateStr, previousTask.reminder);
                            }
                        }
                    } else {
                        // For non-repeating tasks, cancel notification on the old dueDate
                        await cancelTaskReminder(previousTask.id, previousTask.dueDate, previousTask.reminder);
                    }
                }
                
                // Schedule new notifications if reminder is enabled
                if (task.reminder) {
                    logger.debug('Scheduling notifications for task with reminder', { 
                        taskId: task.id, 
                        reminder: task.reminder,
                        dueDate: task.dueDate,
                        isRepeating: !!task.repeat
                    }, 'useTasks');
                    
                    if (task.repeat) {
                        // For repeating tasks: schedule for dates that match the repeat pattern
                        // Schedule for the next 30 days
                        for (let i = 0; i < 30; i++) {
                            const checkDate = new Date(today);
                            checkDate.setDate(checkDate.getDate() + i);
                            const checkDateStr = checkDate.toISOString().split('T')[0];
                            
                            // Only schedule if date matches pattern and task is not completed on that date
                            if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                                if (!task.completedOn.includes(checkDateStr)) {
                                    logger.debug('Scheduling reminder for repeating task', { 
                                        taskId: task.id, 
                                        date: checkDateStr 
                                    }, 'useTasks');
                                    await scheduleTaskReminder(task.id, task.title, checkDateStr, task.reminder);
                                }
                            }
                        }
                    } else {
                        // For non-repeating tasks: schedule only if dueDate is today or in the future
                        if (task.dueDate >= todayStr) {
                            // Only schedule if task is not completed on the dueDate
                            if (!task.completedOn.includes(task.dueDate)) {
                                logger.debug('Scheduling reminder for non-repeating task', { 
                                    taskId: task.id, 
                                    dueDate: task.dueDate 
                                }, 'useTasks');
                                await scheduleTaskReminder(task.id, task.title, task.dueDate, task.reminder);
                            } else {
                                logger.debug('Task already completed on dueDate, skipping notification', { 
                                    dueDate: task.dueDate 
                                }, 'useTasks');
                            }
                        } else {
                            logger.debug('Task dueDate is in the past, skipping notification', { 
                                dueDate: task.dueDate 
                            }, 'useTasks');
                        }
                    }
                } else {
                    logger.debug('No reminder set for task, skipping notification scheduling', undefined, 'useTasks');
                }
            } catch (error) {
                logger.error('Error updating task reminder notifications', error, 'useTasks');
            }
        })();
    },
    [tasks, setTasks, isOnline, setIsMutating, updateLastSyncSuccessAt, getCurrentUserId, userRef, canManageTasksForList]
  );


    // Функция для синхронизации порядка задач (батчинг - все изменения одним запросом)
    const syncTaskOrder = useCallback(async (updates: SupabaseTaskRow[]) => {
        const currentUserId = getCurrentUserId();
        if (updates.length === 0 || !currentUserId) return;
        
        if (isOnline) {
            // Батчинг: отправляем все изменения одним запросом upsert
            logger.debug(`Syncing task order: ${updates.length} tasks in one batch`, undefined, 'useTasks');
            const { error } = await supabase.from('tasks').upsert(updates as any);
            if (error) {
                await handleApiError(error, 'Ошибка обновления порядка задач');
                // Сохранить в очередь при ошибке
                for (const update of updates) {
                    await addToSyncQueue({
                        type: 'update',
                        table: 'tasks',
                        data: update as unknown as Record<string, unknown>
                    });
                }
                throw error;
            } else {
                // Успешно обновлено - обновляем lastSyncSuccessAt
                updateLastSyncSuccessAt();
                logger.debug(`Task order synced: ${updates.length} tasks updated`, undefined, 'useTasks');
                // Realtime получит события автоматически для каждого обновления
            }
        } else {
            // Офлайн - сохранить в очередь
            for (const update of updates) {
                await addToSyncQueue({
                    type: 'update',
                    table: 'tasks',
                    data: update as any
                });
            }
        }
  }, [isOnline, getCurrentUserId, updateLastSyncSuccessAt]);

  /**
   * Update the order of tasks
   * @param reorderedTasks - An array of tasks in the new desired order
   */
  const updateTaskOrder = useCallback(
    async (reorderedTasks: Task[]): Promise<void> => {
        if (reorderedTasks.length === 0) return;
        setIsMutating(true);
        
        const currentUserId = getCurrentUserId();
        if (!currentUserId) {
            logger.error('updateTaskOrder: No authenticated user - aborting', undefined, 'useTasks');
            setIsMutating(false);
            throw new Error('No authenticated user. Please sign in again.');
        }

        const previousTasks = tasks;
        const listId = reorderedTasks[0].listId;
        const otherTasks = tasks.filter(t => t.listId !== listId);
        if (!(await canManageTasksForList(listId, currentUserId))) {
            setIsMutating(false);
            throw new Error('No permission to reorder tasks in this list');
        }
        
        setTasks([...otherTasks, ...reorderedTasks]);
        
        if (currentUserId) {
            const updates = reorderedTasks.map(t => mapAppTaskToSupabaseTask({ ...t, userId: currentUserId }));
            // Мгновенная синхронизация без задержки
            try {
                await syncTaskOrder(updates);
            } catch (error) {
                logger.error('updateTaskOrder: Sync failed', error, 'useTasks');
                // Восстанавливаем предыдущее состояние при ошибке
                setTasks(previousTasks);
                setIsMutating(false);
                throw error;
            }
        }
        
        setIsMutating(false);
    },
    [tasks, setTasks, isOnline, setIsMutating, getCurrentUserId, syncTaskOrder, canManageTasksForList]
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
        
        // Cancel all reminder notifications for this task
        if (taskToDelete?.reminder) {
            try {
                if (taskToDelete.repeat) {
                    const today = new Date();
                    for (let i = 0; i < 30; i++) {
                        const checkDate = new Date(today);
                        checkDate.setDate(checkDate.getDate() + i);
                        const checkDateStr = checkDate.toISOString().split('T')[0];
                        if (doesDateMatchRepeatPattern(checkDateStr, taskToDelete.repeat)) {
                            await cancelTaskReminder(taskToDelete.id, checkDateStr, taskToDelete.reminder);
                        }
                    }
                } else {
                    await cancelTaskReminder(taskToDelete.id, taskToDelete.dueDate, taskToDelete.reminder);
                }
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
        logger.debug('toggleTaskCompletion START', {
            taskId,
            date,
            userId: userRef.current?.id || null,
            isOnline,
            timestamp: new Date().toISOString()
        }, 'useTasks');
        
        const task = tasks.find(t => t.id === taskId);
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
        
        logger.debug('toggleTaskCompletion: Task found', {
            id: task.id,
            title: task.title,
            currentCompletedOn: task.completedOn,
            currentCompletedOnLength: task.completedOn?.length || 0
        }, 'useTasks');
        
        const isCompleted = task.completedOn.includes(date);
        let newCompletedOn: string[];
        let updatedSubtasks = task.subtasks || [];
        
        if (isCompleted) {
            newCompletedOn = task.completedOn.filter(d => d !== date);
            updatedSubtasks = updatedSubtasks.map(st => {
                if (isSubtaskForDate(st, task.dueDate, date, task.repeat)) {
                    return { ...st, completedOn: st.completedOn.filter(d => d !== date) };
                }
                return st;
            });
        } else {
            newCompletedOn = [...task.completedOn, date];
            updatedSubtasks = updatedSubtasks.map(st => {
                if (isSubtaskForDate(st, task.dueDate, date, task.repeat) && !st.completedOn.includes(date)) {
                    return { ...st, completedOn: [...st.completedOn, date] };
                }
                return st;
            });
        }
        
        logger.debug('toggleTaskCompletion: Updating task with', {
            taskId: task.id,
            oldCompletedOn: task.completedOn,
            newCompletedOn: newCompletedOn,
            action: isCompleted ? 'UNCOMPLETE' : 'COMPLETE'
        }, 'useTasks');
        
        const updatedTask = { ...task, completedOn: newCompletedOn, subtasks: updatedSubtasks };
        
        // CRITICAL FIX: Reorder tasks BEFORE updating to avoid multiple updates
        // Get all tasks in the same list
        const tasksInList = tasks.filter(t => t.listId === task.listId);
        
        // Determine new order based on completion status
        let reorderedTasks: Task[];
        
        if (!isCompleted) {
            // Task was just completed - move it to the very end
            const otherTasks = tasksInList.filter(t => t.id !== taskId);
            const sortedOtherTasks = [...otherTasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
            reorderedTasks = [...sortedOtherTasks, updatedTask];
        } else {
            // Task was uncompleted - move it to the end of uncompleted tasks
            const uncompletedTasks = tasksInList.filter(t => 
                t.id !== taskId && !t.completedOn.includes(date)
            );
            const completedTasks = tasksInList.filter(t => 
                t.id !== taskId && t.completedOn.includes(date)
            );
            
            // Sort each group by position to preserve relative order
            const sortedUncompleted = [...uncompletedTasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
            const sortedCompleted = [...completedTasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
            
            // Put uncompleted task at the end of uncompleted group
            reorderedTasks = [...sortedUncompleted, updatedTask, ...sortedCompleted];
        }
        
        // Update positions
        const reorderedTasksWithPositions = reorderedTasks.map((t, index) => ({
            ...t,
            position: index
        }));
        
        // Update all tasks in one batch to avoid multiple Realtime events
        if (reorderedTasksWithPositions.length > 0) {
            await updateTaskOrder(reorderedTasksWithPositions);
        }
        
        logger.debug('toggleTaskCompletion END', {
            taskId,
            finalCompletedOn: newCompletedOn,
            success: true,
            reordered: reorderedTasks.length
        }, 'useTasks');
    },
    [tasks, setTasks, isOnline, setIsMutating, getCurrentUserId, userRef, updateTaskOrder, canManageTasksForList]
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

  return {
    addTask,
    updateTask,
    updateTaskOrder,
    deleteTask,
    toggleTaskCompletion,
    skipTask,
  };
};
