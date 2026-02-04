/**
 * AppContext.tsx - Главный контекст приложения
 * 
 * Рефакторен для улучшения поддерживаемости и тестируемости.
 * Логика вынесена в отдельные хуки (context/hooks/).
 * 
 * См. context/ARCHITECTURE.md для подробного описания архитектуры.
 */

import React, { 
    createContext, 
    useContext, 
    useState, 
    useEffect, 
    useCallback, 
    ReactNode, 
    useRef 
} from 'react';
import { supabase } from '../supabaseClient';
import { Session } from '@supabase/supabase-js';
import { v4 as uuidv4 } from 'uuid';
import type { Task, List, Habit, User, SubTask, ListCollaborator, UserProfile, ListRole } from '../types';
import { addToSyncQueue } from '../db';
import {
    toLocalISOString,
    doesDateMatchRepeatPattern,
    isSubtaskForDate
} from '../utils/dateUtils';
import { updateAllTaskReminders, scheduleTaskReminder } from '../utils/notifications';
import { logger } from '../utils/logger';
// Debounce больше не используется - все операции синхронизируются мгновенно

// Import refactored modules
import {
  mapSupabaseUserToAppUser,
  mapAppTaskToSupabaseTask,
  ensureTaskDefaults,
} from './services/mapperService';
import { saveToCache } from './services/cacheService';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useUiState } from './hooks/useUiState';
import { useDataLoading } from './hooks/useDataLoading';
import { useSync } from './hooks/useSync';
import { useRealtime } from './hooks/useRealtime';
import { useLists } from './hooks/useLists';
import { useTasks } from './hooks/useTasks';
import { useHabits } from './hooks/useHabits';
import { useListCollaboration } from './hooks/useListCollaboration';
import { useSubtasks } from './hooks/useSubtasks';
import { useAuth } from './hooks/useAuth';
import type { UiState } from './types/uiStateTypes';


// ============================================================================
// ТИПЫ КОНТЕКСТА
// ============================================================================


interface StoreContextType {
    user: User | null;
    tasks: Task[];
    lists: List[];
    habits: Habit[];
    defaultListId: string | null;
    isFetching: boolean;
    isMutating: boolean;
    isLoggingOut: boolean;
    syncStatus: 'synced' | 'syncing' | 'offline' | 'error';
    pendingChanges: number;
    lastSyncSuccessAt: number | null;
    signInWithGoogle: () => Promise<{ error: { message: string } | null }>;
    logout: () => Promise<void>;
    addList: (list: Omit<List, 'id' | 'position' | 'userId'> & { color?: string; textColor?: string }) => Promise<List | undefined>;
    updateList: (list: List) => Promise<void>;
    deleteList: (listId: string) => Promise<void>;
    updateListOrder: (listIds: string[]) => Promise<void>;
    addTask: (task: Omit<Task, 'id' | 'completedOn' | 'position' | 'userId'>) => Promise<void>;
    updateTask: (task: Task) => Promise<void>;
    updateTaskOrder: (reorderedTasks: Task[]) => Promise<void>;
    deleteTask: (taskId: string) => Promise<void>;
    toggleTaskCompletion: (taskId: string, date: string) => Promise<void>;
    skipTask: (taskId: string, date: string) => Promise<void>;
    toggleSubtaskCompletion: (taskId: string, subtaskId: string, date: string) => Promise<void>;
    addSubtask: (taskId: string, subtask: Omit<SubTask, 'id' | 'completedOn' | 'position'>) => Promise<void>;
    updateSubtask: (taskId: string, subtask: SubTask) => Promise<void>;
    updateSubtaskOrder: (taskId: string, reorderedSubtasks: SubTask[]) => Promise<void>;
    deleteSubtask: (taskId: string, subtaskId: string) => Promise<void>;
    completeAllTasksInList: (listId: string, date: string) => Promise<void>;
    uncompleteAllTasksInList: (listId: string, date: string) => Promise<void>;
    getTasksByList: (listId: string) => Task[];
    setDefaultListId: (listId: string | null) => Promise<void>;
    updateUser: (updates: { full_name?: string; avatar_url?: string; custom_avatar_url?: string; }) => Promise<void>;
    uploadAvatar: (file: File) => Promise<string | null>;
    uploadTaskImages: (files: File[]) => Promise<string[]>;
    deleteAccount: () => Promise<{ error: { message: string } | null }>;
    uiState: UiState;
    toggleListExpanded: (listId: string) => void;
    setAllListsExpanded: (listIds: string[], expanded: boolean) => void;
    toggleHiddenCompleted: (listId: string) => void;
    setSubtasksHidden: (taskId: string, hidden: boolean) => void;
    addHabit: (habit: Omit<Habit, 'id' | 'completedOn' | 'position' | 'userId'>) => Promise<void>;
    updateHabit: (habit: Habit) => Promise<void>;
    updateHabitOrder: (reorderedHabits: Habit[]) => Promise<void>;
    deleteHabit: (habitId: string) => Promise<void>;
    toggleHabitCompletion: (habitId: string, date: string, index?: number) => Promise<void>;
    updateGoalProgress: (habitId: string, date: string, progress: number) => Promise<void>;
    inviteUser: (listId: string, email: string, role: ListRole) => Promise<ListCollaborator>;
    acceptInvite: (inviteId: string) => Promise<void>;
    declineInvite: (inviteId: string) => Promise<void>;
    updateCollaboratorRole: (listId: string, userId: string, newRole: ListRole) => Promise<void>;
    removeCollaborator: (listId: string, userId: string) => Promise<void>;
    getListCollaborators: (listId: string) => Promise<ListCollaborator[]>;
    getUserInvites: () => Promise<ListCollaborator[]>;
    getListRole: (listId: string, userId: string) => Promise<ListRole | null>;
    getProfileByEmail: (email: string) => Promise<UserProfile | null>;
}

const AppContext = createContext<StoreContextType | undefined>(undefined);


// ============================================================================
// ПРОВАЙДЕР КОНТЕКСТА
// ============================================================================

export const StoreProvider = ({ children }: { children: ReactNode }) => {
    const [tasks, setTasks] = useState<Task[]>([]);
    const [lists, setLists] = useState<List[]>([]);
    const [habits, setHabits] = useState<Habit[]>([]);
    const [defaultListId, setDefaultListIdState] = useState<string | null>(null);
    
    const [isMutating, setIsMutating] = useState(false);
    
    const isOnline = useOnlineStatus();

    const userRef = useRef<User | null>(null);
    const tasksRef = useRef<Task[]>([]);
    const listsRef = useRef<List[]>([]);
    const habitsRef = useRef<Habit[]>([]);
    const sessionRef = useRef<Session | null>(null);
    const dataLoadedRef = useRef(false);
    const isLoadingDataRef = useRef(false);
    
    // Use UI state hook
    const {
      uiState,
      setUiState,
      persistUiState,
      toggleListExpanded,
      setAllListsExpanded,
      toggleHiddenCompleted,
      setSubtasksHidden,
    } = useUiState({
      defaultListId,
      isOnline,
      userRef,
    });

    // Use data loading hook
    const { loadUserData, loadUiStateForUser, carryOverTasks } = useDataLoading();

    // Use sync hook
    const { syncStatus, pendingChanges, lastSyncSuccessAt, syncPendingOperations, updateLastSyncSuccessAt } = useSync({
      isOnline,
      userRef,
    });

    // Use realtime hook
    const { setupRealtimeSubscription, cleanupRealtimeSubscription } = useRealtime({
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
    });

    // Use auth hook
    const { user, isFetching, isLoggingOut, signInWithGoogle, logout, setUser } = useAuth({
      setTasks,
      setLists,
      setHabits,
      setUiState,
      setDefaultListIdState,
      userRef,
      sessionRef,
      dataLoadedRef,
      isLoadingDataRef,
      tasksRef,
      listsRef,
      loadUserData,
      loadUiStateForUser,
      carryOverTasks,
      setupRealtimeSubscription,
      cleanupRealtimeSubscription,
      isOnline,
      saveToCache,
    });
    useEffect(() => { tasksRef.current = tasks; }, [tasks]);
    useEffect(() => { listsRef.current = lists; }, [lists]);
    useEffect(() => { habitsRef.current = habits; }, [habits]);

    // Утилита: есть ли сейчас активная Supabase-сессия
    const getCurrentUserId = useCallback(() => {
        return sessionRef.current?.user?.id || userRef.current?.id || null;
    }, []);

    // Helper function for API error handling
    const handleApiError = useCallback(async (error: unknown, contextMessage: string) => {
        if (!error) return;
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error(contextMessage, errorMessage, 'AppContext');

        // Check for network errors (CORS, network failures)
        if (
            errorMessage.includes('Failed to fetch') ||
            errorMessage.includes('CORS') ||
            errorMessage.includes('NetworkError') ||
            errorMessage.includes('ERR_FAILED')
        ) {
            logger.warn('Network error detected - operation will be queued for sync', undefined, 'AppContext');
        }
    }, []);

    // Use list collaboration hook
    const {
      inviteUser,
      acceptInvite,
      declineInvite,
      updateCollaboratorRole,
      removeCollaborator,
      getListCollaborators,
      getUserInvites,
      getListRole,
      getProfileByEmail,
    } = useListCollaboration({
      isOnline,
      userRef,
      updateLastSyncSuccessAt,
    });

    // Use lists hook (with collaboration permissions)
    const { addList, updateList, deleteList, updateListOrder } = useLists({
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
    });

    // Use tasks hook (must be called before useSubtasks, which depends on updateTask)
    const { addTask, updateTask, updateTaskOrder, deleteTask, toggleTaskCompletion, skipTask } = useTasks({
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
    });

    // Use habits hook
    const { addHabit, updateHabit, updateHabitOrder, deleteHabit, toggleHabitCompletion, updateGoalProgress } = useHabits({
      habits,
      setHabits,
      isOnline,
      isMutating,
      setIsMutating,
      updateLastSyncSuccessAt,
      getCurrentUserId,
      userRef,
    });

    const hasSession = () => !!getCurrentUserId();

    // Сохраняем кэш при каждом изменении данных (только для авторизованного пользователя)
    useEffect(() => {
        if (user && (lists.length > 0 || tasks.length > 0) && hasSession()) {
            saveToCache(user.id, lists, tasks, uiState);
        }
    }, [user, lists, tasks, uiState, hasSession]);



    // ========================================================================
    // REALTIME ПОДПИСКА ДЛЯ СИНХРОНИЗАЦИИ МЕЖДУ УСТРОЙСТВАМИ
    // ========================================================================
    // Realtime hook is used above (useRealtime)

    // ========================================================================
    // СИНХРОНИЗАЦИЯ ОЧЕРЕДИ
    // ========================================================================
    // Sync hook is used above (useSync)
    // Additional sync trigger when app loads (after data is loaded)
    useEffect(() => {
        if (user && isOnline && !isFetching && dataLoadedRef.current) {
            syncPendingOperations().catch((error) => logger.error('syncPendingOperations failed', error, 'AppContext'));
        }
    }, [user, isOnline, isFetching, syncPendingOperations]);

    // ========================================================================
    // ПРОВЕРКА ИЗМЕНЕНИЙ ДЛЯ НАДЁЖНОЙ СИНХРОНИЗАЦИИ
    // ========================================================================

    // Периодическая проверка удалена - полагаемся только на Realtime для мгновенной синхронизации
    // Проверка при восстановлении фокуса/видимости остаётся ниже

    // Проверка изменений при возврате фокуса
    useEffect(() => {
        if (!user || !isOnline) return;

        const handleVisibilityChange = async () => {
            if (document.visibilityState === 'visible') {
                const currentUserId = userRef.current?.id;
                if (!currentUserId) return;


                try {
                    let serverLists: List[] = [];
                    let serverTasks: Task[] = [];
                    try {
                        const result = await loadUserData(currentUserId);
                        serverLists = result.lists;
                        serverTasks = result.tasks;
                    } catch (error) {
                        logger.error('Visibility check: loadUserData failed', error, 'AppContext');
                        // Продолжаем с пустыми массивами, чтобы не сломать логику сравнения
                        return;
                    }

                    // Сравнить и обновить задачи
                    setTasks(prev => {
                        const serverTasksMap = new Map(serverTasks.map(t => [t.id, t]));
                        const updatedTasks = prev.map(localTask => {
                            const serverTask = serverTasksMap.get(localTask.id);
                            if (!serverTask) return localTask;

                            const localCompletedOn = (localTask.completedOn || []).sort();
                            const serverCompletedOn = (serverTask.completedOn || []).sort();
                            const completedOnChanged = JSON.stringify(localCompletedOn) !== JSON.stringify(serverCompletedOn);

                            if (completedOnChanged) {
                                logger.debug('Focus check: completedOn changed', {
                                    taskId: localTask.id,
                                    local: localCompletedOn,
                                    server: serverCompletedOn
                                }, 'AppContext');
                            }

                            if (completedOnChanged || JSON.stringify(localTask) !== JSON.stringify(serverTask)) {
                                return ensureTaskDefaults(serverTask);
                            }
                            return localTask;
                        });

                        const localTaskIds = new Set(prev.map(t => t.id));
                        const newTasks = serverTasks.filter(t => !localTaskIds.has(t.id));
                        if (newTasks.length > 0) {
                            return [...updatedTasks, ...newTasks.map(ensureTaskDefaults)];
                        }

                        return updatedTasks;
                    });

                    // Сравнить и обновить списки
                    setLists(prev => {
                        const serverListsMap = new Map(serverLists.map(l => [l.id, l]));
                        const updatedLists = prev.map(localList => {
                            const serverList = serverListsMap.get(localList.id);
                            if (!serverList) return localList;
                            if (JSON.stringify(localList) !== JSON.stringify(serverList)) {
                                return serverList;
                            }
                            return localList;
                        });

                        const localListIds = new Set(prev.map(l => l.id));
                        const newLists = serverLists.filter(l => !localListIds.has(l.id));
                        if (newLists.length > 0) {
                            return [...updatedLists, ...newLists];
                        }

                        return updatedLists;
                    });

                } catch (error) {
                    logger.error('Focus check error', error, 'AppContext');
                }
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [user, isOnline, loadUserData]);



    // ========================================================================
    // ГЛАВНАЯ ИНИЦИАЛИЗАЦИЯ
    // ========================================================================
    // Auth hook is used above (useAuth) - handles initialization and onAuthStateChange

    // Проверка изменений при возврате фокуса

    // ========================================================================
    // МЕТОДЫ АВТОРИЗАЦИИ
    // ========================================================================
    // Auth hook is used above (useAuth)

    // ========================================================================
    // МЕТОДЫ ДЛЯ РАБОТЫ СО СПИСКАМИ
    // ========================================================================
    // Lists hook is used above (useLists)
    // Tasks hook is used above (useTasks)
    // ========================================================================
    // МЕТОДЫ ДЛЯ РАБОТЫ С ПОДЗАДАЧАМИ
    // ========================================================================

    // Use subtasks hook (must be called after updateTask is defined)
    const { addSubtask, updateSubtask, deleteSubtask, updateSubtaskOrder, toggleSubtaskCompletion } = useSubtasks({
      tasks,
      setTasks,
      updateTask,
      getCurrentUserId,
    });

    // МАССОВЫЕ ОПЕРАЦИИ
    // ========================================================================

    const completeAllTasksInList = async (listId: string, date: string) => {
        setIsMutating(true);
        
        const currentUserId = getCurrentUserId();
        if (!currentUserId) {
            logger.error('completeAllTasksInList: No authenticated user - aborting', undefined, 'AppContext');
            setIsMutating(false);
            throw new Error('No authenticated user. Please sign in again.');
        }

        const previousTasks = tasks;
        const updatedTasks = tasks.map(t => {
            if (t.listId === listId && !t.completedOn.includes(date)) {
                const updatedSubtasks = (t.subtasks || []).map(st => {
                    if (isSubtaskForDate(st, t.dueDate, date, t.repeat) && !st.completedOn.includes(date)) {
                        return { ...st, completedOn: [...st.completedOn, date] };
                    }
                    return st;
                });
                return { ...t, completedOn: [...t.completedOn, date], subtasks: updatedSubtasks };
            }
            return t;
        });
        
        setTasks(updatedTasks);
        
        if (currentUserId) {
            const tasksToUpdate = updatedTasks.filter(t => t.listId === listId && t.completedOn.includes(date));
            const updates = tasksToUpdate.map(mapAppTaskToSupabaseTask);
            if (isOnline) {
                const { error } = await supabase.from('tasks').upsert(updates as any);
                if (error) {
                    await handleApiError(error, 'Ошибка выполнения всех задач');
                    // Сохранить в очередь при ошибке
                    for (const update of updates) {
                        await addToSyncQueue({
                            type: 'update',
                            table: 'tasks',
                            data: update
                        });
                    }
                    setTasks(previousTasks);
                    setIsMutating(false);
                    throw error;
                } else {
                    // Успешно обновлено - обновляем lastSyncSuccessAt
                    updateLastSyncSuccessAt();
                }
            } else {
                // Офлайн - сохранить в очередь
                for (const update of updates) {
                    await addToSyncQueue({
                        type: 'update',
                        table: 'tasks',
                        data: update as unknown as Record<string, unknown>
                    });
                }
            }
        }
        
        setIsMutating(false);
    };

    const uncompleteAllTasksInList = async (listId: string, date: string) => {
        setIsMutating(true);
        
        const currentUserId = getCurrentUserId();
        if (!currentUserId) {
            logger.error('uncompleteAllTasksInList: No authenticated user - aborting', undefined, 'AppContext');
            setIsMutating(false);
            throw new Error('No authenticated user. Please sign in again.');
        }

        const previousTasks = tasks;
        const updatedTasks = tasks.map(t => {
            if (t.listId === listId && t.completedOn.includes(date)) {
                const updatedSubtasks = (t.subtasks || []).map(st => {
                    if (isSubtaskForDate(st, t.dueDate, date, t.repeat) && st.completedOn.includes(date)) {
                        return { ...st, completedOn: st.completedOn.filter(d => d !== date) };
                    }
                    return st;
                });
                return { ...t, completedOn: t.completedOn.filter(d => d !== date), subtasks: updatedSubtasks };
            }
            return t;
        });
        
        setTasks(updatedTasks);
        
        if (currentUserId) {
            const tasksToUpdate = updatedTasks.filter(t => t.listId === listId);
            const updates = tasksToUpdate.map(mapAppTaskToSupabaseTask);
            if (isOnline) {
                const { error } = await supabase.from('tasks').upsert(updates as any);
                if (error) {
                    await handleApiError(error, 'Ошибка снятия выполнения');
                    // Сохранить в очередь при ошибке
                    for (const update of updates) {
                        await addToSyncQueue({
                            type: 'update',
                            table: 'tasks',
                            data: update
                        });
                    }
                    setTasks(previousTasks);
                    setIsMutating(false);
                    throw error;
                } else {
                    // Успешно обновлено - обновляем lastSyncSuccessAt
                    updateLastSyncSuccessAt();
                }
            } else {
                // Офлайн - сохранить в очередь
                for (const update of updates) {
                    await addToSyncQueue({
                        type: 'update',
                        table: 'tasks',
                        data: update as unknown as Record<string, unknown>
                    });
                }
            }
        }
        
        setIsMutating(false);
    };

    // ========================================================================
    // УТИЛИТЫ
    // ========================================================================

    const getTasksByList = (listId: string) => tasks.filter(t => t.listId === listId);

    const setDefaultListId = async (listId: string | null) => {
        setDefaultListIdState(listId);
        
        // Сохраняем в Supabase через ui_state
        if (userRef.current) {
            // Получаем текущий uiState для сохранения вместе с defaultListId
            const currentUiState = uiState;
            await persistUiState(currentUiState, listId);
        }
    };

    // ========================================================================
    // УПРАВЛЕНИЕ ПРОФИЛЕМ
    // ========================================================================

    const updateUser = async (updates: { full_name?: string; avatar_url?: string; custom_avatar_url?: string }) => {
        if (!userRef.current) {
            logger.error('updateUser: No user', undefined, 'AppContext');
            return;
        }
        
        logger.debug('updateUser: Updating with', updates, 'AppContext');
        const { data, error } = await supabase.auth.updateUser({ 
            data: updates 
        });
        if (error) {
            logger.error('updateUser: Error', error, 'AppContext');
            await handleApiError(error, 'Ошибка обновления профиля');
        } else if (data.user) {
            logger.debug('updateUser: Supabase user updated, user_metadata', data.user.user_metadata, 'AppContext');
            const updatedAppUser = mapSupabaseUserToAppUser(data.user);
            logger.debug('updateUser: Success, new picture', updatedAppUser.picture, 'AppContext');
            setUser(updatedAppUser);
            userRef.current = updatedAppUser;
            
            // Принудительно обновляем сессию, чтобы изменения сохранились
            const { data: { session } } = await supabase.auth.getSession();
            if (session) {
                sessionRef.current = session;
                logger.debug('updateUser: Session refreshed', undefined, 'AppContext');
            }
        }
    };

    const compressAndResizeImage = (
        file: File, 
        maxWidth: number = 256, 
        maxHeight: number = 256, 
        quality: number = 0.85
    ): Promise<{ blob: Blob; mimeType: string; extension: string }> => {
        return new Promise((resolve, reject) => {
            // Проверяем поддержку WebP
            const supportsWebP = (() => {
                const canvas = document.createElement('canvas');
                canvas.width = 1;
                canvas.height = 1;
                return canvas.toDataURL('image/webp').indexOf('data:image/webp') === 0;
            })();
            
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let width = img.width;
                    let height = img.height;
                    
                    // Сохраняем пропорции при изменении размера
                    if (width > height) {
                        if (width > maxWidth) {
                            height = (height * maxWidth) / width;
                            width = maxWidth;
                        }
                    } else {
                        if (height > maxHeight) {
                            width = (width * maxHeight) / height;
                            height = maxHeight;
                        }
                    }
                    
                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    
                    if (!ctx) {
                        reject(new Error('Canvas error'));
                        return;
                    }
                    
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(img, 0, 0, width, height);
                    
                    // Используем WebP если поддерживается, иначе JPEG
                    const mimeType = supportsWebP ? 'image/webp' : 'image/jpeg';
                    const extension = supportsWebP ? 'webp' : 'jpg';
                    
                    canvas.toBlob(
                        (blob) => {
                            if (blob) {
                                resolve({ blob, mimeType, extension });
                            } else {
                                reject(new Error('Blob error'));
                            }
                        },
                        mimeType,
                        quality
                    );
                };
                img.onerror = () => reject(new Error('Image load error'));
                img.src = e.target?.result as string;
            };
            reader.onerror = () => reject(new Error('File read error'));
            reader.readAsDataURL(file);
        });
    };

    const uploadAvatar = async (file: File) => {
        if (!userRef.current) {
            logger.error('uploadAvatar: No user', undefined, 'AppContext');
            return null;
        }
        
        try {
            logger.debug('uploadAvatar: Starting upload', undefined, 'AppContext');
            const { blob, mimeType, extension } = await compressAndResizeImage(file, 256, 256, 0.85);
            logger.debug(`uploadAvatar: Compressed to ${extension.toUpperCase()}, size: ${(blob.size / 1024).toFixed(2)} KB`, undefined, 'AppContext');
            
            const compressedFile = new File(
                [blob], 
                file.name.replace(/\.[^/.]+$/, `.${extension}`), 
                { type: mimeType, lastModified: Date.now() }
            );
            
            const fileName = `${uuidv4()}.${extension}`;
            const filePath = `${userRef.current.id}/${fileName}`;
            
            logger.debug('uploadAvatar: Uploading to storage', { filePath, mimeType }, 'AppContext');
            const { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, compressedFile, {
                contentType: mimeType,
                upsert: true, // Перезаписываем, если файл уже существует
            });
            
            if (uploadError) {
                logger.error('uploadAvatar: Upload error', uploadError, 'AppContext');
                await handleApiError(uploadError, 'Ошибка загрузки аватарки');
                return null;
            }
            
            logger.debug('uploadAvatar: Getting public URL', undefined, 'AppContext');
            const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
            const publicUrl = urlData.publicUrl;
            
            if (!publicUrl) {
                logger.error('uploadAvatar: Failed to get public URL', undefined, 'AppContext');
                return null;
            }
            
            logger.debug('uploadAvatar: Updating user profile with URL', publicUrl, 'AppContext');
            // Обновляем custom_avatar_url в профиле пользователя
            // updateUser автоматически обновит локальное состояние через mapSupabaseUserToAppUser
            await updateUser({ custom_avatar_url: publicUrl });
            
            // Проверяем, что обновление прошло успешно
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user?.user_metadata?.custom_avatar_url === publicUrl) {
                logger.debug('uploadAvatar: User metadata confirmed updated', undefined, 'AppContext');
            } else {
                logger.warn('uploadAvatar: User metadata might not be updated yet', undefined, 'AppContext');
            }
            
            logger.debug('uploadAvatar: Success', undefined, 'AppContext');
            return publicUrl;
        } catch (err) {
            logger.error('uploadAvatar failed', err, 'AppContext');
            await handleApiError(err, 'Ошибка загрузки аватарки');
            return null;
        }
    };

    const uploadTaskImages = async (files: File[]): Promise<string[]> => {
        if (!userRef.current) {
            logger.error('uploadTaskImages: No user', undefined, 'AppContext');
            return [];
        }
        
        if (files.length === 0) {
            return [];
        }
        
        try {
            logger.debug('uploadTaskImages: Starting upload', { count: files.length }, 'AppContext');
            const uploadedUrls: string[] = [];
            
            // Import compression utility
            const { compressAndResizeImage } = await import('../utils/imageCompression');
            
            // Upload all files
            for (let i = 0; i < files.length; i++) {
                const file = files[i];
                try {
                    // Compress image (max 1200x1200, quality 0.85)
                    const { blob, mimeType, extension } = await compressAndResizeImage(file, 1200, 1200, 0.85);
                    logger.debug(`uploadTaskImages: Compressed image ${i + 1} to ${extension.toUpperCase()}, size: ${(blob.size / 1024).toFixed(2)} KB`, undefined, 'AppContext');
                    
                    const compressedFile = new File(
                        [blob],
                        file.name.replace(/\.[^/.]+$/, `.${extension}`),
                        { type: mimeType, lastModified: Date.now() }
                    );
                    
                    const fileName = `${uuidv4()}.${extension}`;
                    const filePath = `${userRef.current.id}/tasks/${fileName}`;
                    
                    logger.debug('uploadTaskImages: Uploading to storage', { filePath, mimeType, index: i + 1 }, 'AppContext');
                    const { error: uploadError, data: uploadData } = await supabase.storage.from('task-images').upload(filePath, compressedFile, {
                        contentType: mimeType,
                        upsert: false,
                    });
                    
                    if (uploadError) {
                        logger.error('uploadTaskImages: Upload error', { error: uploadError, filePath, index: i + 1, errorCode: (uploadError as { statusCode?: number })?.statusCode, errorMessage: uploadError.message }, 'AppContext');
                        continue; // Skip this file and continue with others
                    }
                    
                    if (uploadData) {
                        logger.debug('uploadTaskImages: Upload successful', { path: uploadData.path, index: i + 1 }, 'AppContext');
                    }
                    
                    logger.debug('uploadTaskImages: Getting public URL', { filePath }, 'AppContext');
                    const { data: urlData } = supabase.storage.from('task-images').getPublicUrl(filePath);
                    const publicUrl = urlData?.publicUrl;
                    
                    if (publicUrl) {
                        uploadedUrls.push(publicUrl);
                        logger.debug('uploadTaskImages: Image uploaded successfully', { url: publicUrl, index: i + 1 }, 'AppContext');
                    } else {
                        logger.error('uploadTaskImages: Failed to get public URL', { filePath, urlData }, 'AppContext');
                    }
                } catch (err) {
                    logger.error(`uploadTaskImages: Failed to upload image ${i + 1}`, err, 'AppContext');
                    // Continue with next image
                }
            }
            
            logger.debug('uploadTaskImages: Completed', { uploaded: uploadedUrls.length, total: files.length }, 'AppContext');
            return uploadedUrls;
        } catch (err) {
            logger.error('uploadTaskImages failed', err, 'AppContext');
            return [];
        }
    };

    const deleteAccount = async () => {
        logger.debug('deleteAccount', undefined, 'AppContext');
        
        try {
            if (userRef.current) {
                await supabase.from('tasks').delete().eq('user_id', userRef.current.id);
                await supabase.from('lists').delete().eq('user_id', userRef.current.id);
            }
            
            await logout();
            
            return { error: null };
        } catch (err) {
            logger.error('deleteAccount failed', err, 'AppContext');
            return { error: err };
        }
    };

    // ========================================================================
    // SERVICE WORKER MESSAGE HANDLING
    // ========================================================================
    // Note: This useEffect is placed after all function declarations to avoid "before initialization" errors
    
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;

        const handleMessage = async (event: MessageEvent) => {
            const { type, taskId, dueDate } = event.data || {};

            if (type === 'TASK_COMPLETED_FROM_NOTIFICATION' || type === 'MARK_TASK_COMPLETE') {
                if (taskId) {
                    // Используем dueDate из сообщения или текущую дату
                    const targetDate = dueDate || toLocalISOString(new Date());
                    const task = tasksRef.current.find(t => t.id === taskId);
                    if (task && !task.completedOn.includes(targetDate)) {
                        logger.debug('📬 Service Worker: Marking task as complete from notification', { taskId, targetDate });
                        const taskToToggle = tasksRef.current.find(t => t.id === taskId);
                        if (taskToToggle) {
                            const isCompleted = taskToToggle.completedOn.includes(targetDate);
                            const newCompletedOn = isCompleted
                                ? taskToToggle.completedOn.filter(d => d !== targetDate)
                                : [...taskToToggle.completedOn, targetDate];
                            const updatedTask = { ...taskToToggle, completedOn: newCompletedOn };
                            await updateTask(updatedTask);
                            // Update reminders after task completion
                            const updatedTasks = tasksRef.current.map(t => 
                                t.id === taskId ? updatedTask : t
                            );
                            updateAllTaskReminders(updatedTasks, listsRef.current).catch(err => {
                                logger.error('Error updating task reminders', err, 'AppContext');
                            });
                        }
                    }
                }
            } else if (type === 'CHECK_TASK_COMPLETION_REQUEST') {
                // Service Worker is asking if task is completed
                const { taskId, dueDate, checkId } = event.data;
                const task = tasksRef.current.find(t => t.id === taskId);
                const isCompleted = task ? task.completedOn.includes(dueDate) : false;
                
                // Send response back to service worker
                if (navigator.serviceWorker.controller) {
                    navigator.serviceWorker.controller.postMessage({
                        type: 'CHECK_TASK_COMPLETION',
                        checkId,
                        isCompleted,
                        taskId,
                        dueDate
                    });
                }
            } else if (type === 'NOTIFICATION_SHOWN') {
                // Service Worker showed a notification - schedule next one for repeating tasks
                const { taskId, dueDate } = event.data;
                const task = tasksRef.current.find(t => t.id === taskId);
                
                if (task && task.repeat && task.reminder) {
                    logger.debug('Notification shown for repeating task, scheduling next one', { taskId, dueDate }, 'AppContext');
                    
                    // Find next date that matches repeat pattern
                    const today = new Date();
                    for (let i = 1; i <= 30; i++) {
                        const checkDate = new Date(today);
                        checkDate.setDate(checkDate.getDate() + i);
                        const checkDateStr = checkDate.toISOString().split('T')[0];
                        
                        if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                            // Check if task is not completed on that date
                            if (!task.completedOn.includes(checkDateStr)) {
                                await scheduleTaskReminder(task.id, task.title, checkDateStr, task.reminder);
                                logger.debug('Scheduled next notification for repeating task', { taskId, nextDate: checkDateStr }, 'AppContext');
                                break;
                            }
                        }
                    }
                }
            }
        };

        navigator.serviceWorker.addEventListener('message', handleMessage);
        
        // Request Service Worker to check for missed notifications when app loads
        if (navigator.serviceWorker.controller) {
            setTimeout(() => {
                navigator.serviceWorker.controller?.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
            }, 3000); // Wait 3 seconds after app loads to check
        }
        
        // Request notification check when app becomes visible (user returns to app)
        const handleVisibilityChange = () => {
            if (!document.hidden && navigator.serviceWorker.controller) {
                logger.debug('App became visible, requesting notification check', undefined, 'AppContext');
                navigator.serviceWorker.controller.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
            }
        };
        
        // Request notification check when page is about to be unloaded (user closes tab/app)
        const handleBeforeUnload = () => {
            if (navigator.serviceWorker.controller) {
                logger.debug('App is closing, requesting final notification check', undefined, 'AppContext');
                // Use sendBeacon or immediate postMessage for reliability
                try {
                    navigator.serviceWorker.controller.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
                } catch (error) {
                    logger.warn('Could not send notification check on unload', error, 'AppContext');
                }
            }
        };
        
        // Request notification check when app goes to background (mobile)
        const handleBlur = () => {
            if (navigator.serviceWorker.controller) {
                logger.debug('App went to background, requesting notification check', undefined, 'AppContext');
                navigator.serviceWorker.controller.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
            }
        };
        
        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('beforeunload', handleBeforeUnload);
        window.addEventListener('blur', handleBlur);
        
        // Also periodically request check while app is open (every 2 minutes)
        // This ensures notifications are checked even if Service Worker periodic check fails
        const periodicCheckInterval = setInterval(() => {
            if (!document.hidden && navigator.serviceWorker.controller) {
                navigator.serviceWorker.controller.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
            }
        }, 120000); // Every 2 minutes
        
        return () => {
            navigator.serviceWorker.removeEventListener('message', handleMessage);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            window.removeEventListener('blur', handleBlur);
            clearInterval(periodicCheckInterval);
        };
    }, [updateTask]);

    // РЕНДЕР
    // ========================================================================

    const value: StoreContextType = {
        user,
        tasks,
        lists,
        habits,
        defaultListId,
        isFetching,
        isMutating,
        isLoggingOut,
        syncStatus,
        pendingChanges,
        lastSyncSuccessAt,
        signInWithGoogle,
        logout,
        addList,
        updateList,
        deleteList,
        updateListOrder,
        addTask,
        updateTask,
        updateTaskOrder,
        deleteTask,
        toggleTaskCompletion,
        skipTask,
        toggleSubtaskCompletion,
        addSubtask,
        updateSubtask,
        updateSubtaskOrder,
        deleteSubtask,
        completeAllTasksInList,
        uncompleteAllTasksInList,
        getTasksByList,
        setDefaultListId,
        updateUser,
        uploadAvatar,
        uploadTaskImages,
        deleteAccount,
        uiState,
        toggleListExpanded,
        setAllListsExpanded,
        toggleHiddenCompleted,
        setSubtasksHidden,
        addHabit,
        updateHabit,
        updateHabitOrder,
        deleteHabit,
        toggleHabitCompletion,
        updateGoalProgress,
        inviteUser,
        acceptInvite,
        declineInvite,
        updateCollaboratorRole,
        removeCollaborator,
        getListCollaborators,
        getUserInvites,
        getListRole,
        getProfileByEmail,
    };

    return (
        <AppContext.Provider value={value}>
            {children}
        </AppContext.Provider>
    );
    };

// ============================================================================
// ХУК ДЛЯ ИСПОЛЬЗОВАНИЯ КОНТЕКСТА
// ============================================================================

export const useStore = (): StoreContextType => {
    const context = useContext(AppContext);
    if (!context) {
        throw new Error('useStore должен использоваться внутри StoreProvider');
    }
    return context;
};
