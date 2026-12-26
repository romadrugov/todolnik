// Utility functions for scheduling and managing task reminder notifications

import type { Task } from '../types';
import { isReminderDay, toLocalISOString } from './dateUtils';
import { reminderMoment, taskTime } from './taskTime';
import { logger } from './logger';
import { nativeReminders } from './nativeReminders';
import { nativeWidgets } from './nativeWidgets';
import { remindersAllowed } from './notificationSettings';
import type { CheckinRecord } from './eveningCheckin';

export interface NotificationData {
  taskId: string;
  taskTitle: string;
  dueDate: string;
  reminderTime: string; // HH:mm format
  listId?: string;
  listName?: string;
  /** 'HH:mm' of the task, only for a reminder that comes earlier. */
  time?: string;
}

/**
 * Schedule a notification for a task reminder
 * @param taskId - ID of the task
 * @param taskTitle - Title of the task
 * @param dueDate - Due date in YYYY-MM-DD format
 * @param reminderTime - Time in HH:mm format (e.g., "14:30")
 * @param listId - Optional ID of the list
 * @param listName - Optional name of the list
 * @param time - Time of the task itself, which can be later than its reminder
 */
export async function scheduleTaskReminder(
  taskId: string,
  taskTitle: string,
  dueDate: string,
  reminderTime: string,
  listId?: string,
  listName?: string,
  time?: string | null
): Promise<void> {
  if (nativeReminders) return nativeReminders.add({ id: taskId, title: taskTitle, dueDate, reminder: reminderTime, time, listId, completedOn: [] }, dueDate, listName);
  logger.debug('scheduleTaskReminder called', { taskId, taskTitle, dueDate, reminderTime }, 'notifications');
  
  if (!remindersAllowed()) return;

  if (!('Notification' in window)) {
    logger.warn('Notifications API not available in this browser', undefined, 'notifications');
    return;
  }
  
  // Request permission if not granted
  if (Notification.permission === 'default') {
    logger.debug('Requesting notification permission', undefined, 'notifications');
    const permission = await Notification.requestPermission();
    logger.debug('Notification permission result', permission, 'notifications');
    if (permission !== 'granted') {
      logger.warn('Notification permission denied', permission, 'notifications');
      return;
    }
  } else if (Notification.permission !== 'granted') {
    logger.warn('Notification permission not granted', Notification.permission, 'notifications');
    return;
  }
  
  logger.debug('Notification permission granted, proceeding with scheduling', undefined, 'notifications');

  if (!('serviceWorker' in navigator)) {
    logger.warn('Service Worker not available', undefined, 'notifications');
    return;
  }

  logger.debug('Service Worker API available, getting registration', undefined, 'notifications');

  try {
    logger.debug('Waiting for service worker to be ready', undefined, 'notifications');
    // Register service worker if not already registered
    const registration = await navigator.serviceWorker.ready;
    logger.debug('Service worker ready', { 
      active: !!registration.active, 
      installing: !!registration.installing,
      waiting: !!registration.waiting 
    }, 'notifications');

    if (!registration.active) {
      logger.error('Service worker is not active!', undefined, 'notifications');
      return;
    }

    logger.debug('Service worker is active, proceeding with scheduling', undefined, 'notifications');

    // Parse reminder time (HH:mm)
    logger.debug('Parsing reminder time', reminderTime, 'notifications');
    const [hours, minutes] = reminderTime.split(':').map(Number);
    logger.debug('Parsed reminder time', { hours, minutes, reminderTime }, 'notifications');
    
    // Get today's date in **local** timezone
    const today = new Date();
    const todayStr = toLocalISOString(today);
    logger.debug('Today (local)', { todayStr, now: today.toISOString() }, 'notifications');
    
    // Treat incoming dueDate as already normalized local date (YYYY-MM-DD)
    const dueDateStr = dueDate;
    logger.debug('Due date (local)', { dueDate, dueDateStr }, 'notifications');
    
    // Create notification time for the due date in **local** timezone
    const notificationDate = reminderMoment({ reminder: reminderTime, time }, dueDateStr);
    logger.debug('Initial notification date', { 
      notificationDate: notificationDate.toISOString(),
      hours, 
      minutes 
    }, 'notifications');
    
    const delay = notificationDate.getTime() - Date.now();
    logger.debug('Calculated delay', { 
      delay, 
      delayMs: delay, 
      delayMinutes: delay / 1000 / 60,
      delayHours: delay / 1000 / 60 / 60,
      notificationDate: notificationDate.toISOString(),
      now: Date.now()
    }, 'notifications');

    // Don't schedule if delay is too large (more than 30 days)
    // NOTE: We allow negative delay (past time) - SW will show it immediately if within grace period
    const maxDelay = 30 * 24 * 60 * 60 * 1000; // 30 days
    if (delay > maxDelay) {
      logger.warn('Task reminder not scheduled: delay is too large', { delay, delayDays: delay / 1000 / 60 / 60 / 24, maxDelay, maxDelayDays: maxDelay / 1000 / 60 / 60 / 24 }, 'notifications');
      return;
    }
    
    // For negative delay (time already passed), still schedule but SW will handle showing it
    // This is important for cases where user sets reminder for time that just passed
    if (delay < 0) {
      logger.debug('Task reminder scheduled for past time - SW will show immediately if within grace period', { delay, notificationDate: notificationDate.toISOString(), now: new Date().toISOString() }, 'notifications');
      // Continue to schedule - SW's checkAndShowNotifications will handle it
    }

    const own = taskTime({ reminder: reminderTime, time });
    const earlyFor = own?.before ? own.time : undefined;

    // Store notification data in IndexedDB for service worker to access
    const notificationData: NotificationData = {
      taskId,
      taskTitle,
      dueDate,
      reminderTime,
      listId,
      listName,
      time: earlyFor,
    };

    // Use IndexedDB to store scheduled notifications
    logger.debug('Opening IndexedDB to store notification', undefined, 'notifications');
    const db = await openNotificationDB();
    logger.debug('IndexedDB opened, storing notification data', undefined, 'notifications');
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(['scheduledNotifications'], 'readwrite');
      const store = transaction.objectStore('scheduledNotifications');
      const notificationRecord = {
        id: `${taskId}-${dueDate}-${reminderTime}`,
        taskId,
        taskTitle,
        dueDate,
        reminderTime,
        listId,
        listName,
        time: earlyFor,
        scheduledFor: notificationDate.toISOString(),
        createdAt: new Date().toISOString(),
      };
      logger.debug('Storing notification record', notificationRecord, 'notifications');
      const request = store.put(notificationRecord);
      request.onsuccess = () => {
        logger.debug('Notification stored in IndexedDB successfully', undefined, 'notifications');
        resolve();
      };
      request.onerror = () => {
        logger.error('Error storing notification in IndexedDB', request.error, 'notifications');
        reject(request.error);
      };
    });
    db.close();
    logger.debug('IndexedDB closed', undefined, 'notifications');

    // Send message to service worker to schedule notification
    logger.debug('Preparing message for service worker', undefined, 'notifications');
    const messageData = {
      type: 'SCHEDULE_NOTIFICATION',
      data: {
        ...notificationData,
        scheduledFor: notificationDate.toISOString(),
        delay,
      },
    };
    logger.debug('Message data to send', messageData, 'notifications');
    
    if (registration.active) {
      logger.debug('Service worker is active, sending message', undefined, 'notifications');
      registration.active.postMessage(messageData);
      logger.debug('Message sent to service worker successfully', undefined, 'notifications');
      
      // Request immediate check for notifications (especially important for past/soon times)
      // This ensures notification shows even if SW was suspended
      setTimeout(() => {
        if (registration.active) {
          registration.active.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
        }
      }, 500); // Reduced delay for faster response
    } else {
      logger.error('Service worker is not active, cannot send message', undefined, 'notifications');
      return;
    }

    logger.info('Task reminder scheduled successfully', {
      taskId,
      taskTitle,
      notificationDate: notificationDate.toISOString(),
      delay: delay / 1000 / 60, // minutes
      delayMs: delay,
      reminderTime
    }, 'notifications');
  } catch (error) {
    logger.error('Error scheduling task reminder', error, 'notifications');
    logger.error('Error details', {
      taskId,
      taskTitle,
      dueDate,
      reminderTime,
      error: error instanceof Error ? error.message : String(error)
    }, 'notifications');
  }
}

/**
 * Cancel a scheduled notification for a task
 */
export async function cancelTaskReminder(
  taskId: string,
  dueDate: string,
  reminderTime: string
): Promise<void> {
  if (nativeReminders) return nativeReminders.cancel(taskId, dueDate);
  if (!('serviceWorker' in navigator)) {
    logger.warn('Service Worker not available for cancelling reminder', undefined, 'notifications');
    return;
  }

  try {
    logger.debug('Cancelling task reminder', { taskId, dueDate, reminderTime }, 'notifications');
    const registration = await navigator.serviceWorker.ready;
    const notificationId = `${taskId}-${dueDate}-${reminderTime}`;
    logger.debug('Notification ID to cancel', notificationId, 'notifications');

    // Remove from IndexedDB
    logger.debug('Opening IndexedDB to cancel notification', undefined, 'notifications');
    const db = await openNotificationDB();
    logger.debug('IndexedDB opened, deleting notification', undefined, 'notifications');
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(['scheduledNotifications'], 'readwrite');
      const store = transaction.objectStore('scheduledNotifications');
      const request = store.delete(notificationId);
      request.onsuccess = () => {
        logger.debug('Notification deleted from IndexedDB', undefined, 'notifications');
        resolve();
      };
      request.onerror = () => {
        // If notification doesn't exist, that's okay - just log and continue
        if (request.error?.name === 'NotFoundError') {
          logger.debug('Notification not found in IndexedDB (may have been already deleted)', undefined, 'notifications');
          resolve();
        } else {
          logger.error('Error deleting notification from IndexedDB', request.error, 'notifications');
          reject(request.error);
        }
      };
    });
    db.close();
    logger.debug('IndexedDB closed', undefined, 'notifications');

    // Send message to service worker to cancel notification
    if (registration.active) {
      logger.debug('Sending cancel message to service worker', undefined, 'notifications');
      registration.active.postMessage({
        type: 'CANCEL_NOTIFICATION',
        data: { notificationId },
      });
      logger.debug('Cancel message sent to service worker', undefined, 'notifications');
    } else {
      logger.warn('Service worker is not active, cannot send cancel message', undefined, 'notifications');
    }

    logger.debug('Task reminder cancelled successfully', { taskId, notificationId }, 'notifications');
  } catch (error) {
    logger.error('Error cancelling task reminder', error, 'notifications');
    logger.error('Error details', {
      taskId,
      dueDate,
      reminderTime,
      error: error instanceof Error ? error.message : String(error),
      errorName: error instanceof Error ? error.name : 'Unknown'
    }, 'notifications');
    // Don't throw - just log the error, as cancellation is not critical
  }
}

/**
 * Cancel **all** scheduled notifications for a given task.
 * This is used when a task is updated/removed so, что в IndexedDB и SW
 * не оставались «висячие» напоминания для старых дат/версий.
 */
export async function cancelAllTaskReminders(taskId: string): Promise<void> {
  if (nativeReminders) return nativeReminders.cancel(taskId);
  if (!('serviceWorker' in navigator)) {
    logger.warn('Service Worker not available for cancelling all reminders', undefined, 'notifications');
    return;
  }

  try {
    logger.debug('Cancelling ALL task reminders for task', { taskId }, 'notifications');

    const db = await openNotificationDB();
    const notificationsForTask = await new Promise<any[]>((resolve, reject) => {
      const transaction = db.transaction(['scheduledNotifications'], 'readonly');
      const store = transaction.objectStore('scheduledNotifications');
      let request: IDBRequest;

      try {
        const index = store.index('taskId');
        request = index.getAll(taskId);
      } catch (err) {
        // If index is missing for some reason, fall back to full scan
        logger.warn('taskId index missing, falling back to full scan', undefined, 'notifications');
        request = store.getAll();
      }

      request.onsuccess = () => {
        const result = request.result || [];
        if (Array.isArray(result) && result.length > 0 && 'taskId' in result[0]) {
          resolve(result.filter((n: any) => n.taskId === taskId));
        } else {
          resolve([]);
        }
      };
      request.onerror = () => reject(request.error);
    });
    db.close();

    logger.debug('Found notifications to cancel for task', { taskId, count: notificationsForTask.length }, 'notifications');

    for (const notification of notificationsForTask) {
      await cancelTaskReminder(notification.taskId, notification.dueDate, notification.reminderTime);
    }
  } catch (error) {
    logger.error('Error cancelling ALL task reminders', error, 'notifications');
  }
}

/**
 * Update listName in all scheduled notifications for a given list.
 * Call when a list is renamed so notification body stays correct.
 */
export async function updateListNameInScheduledNotifications(
  listId: string,
  newListName: string
): Promise<void> {
  if (nativeReminders) return nativeReminders.renameList(listId, newListName);
  try {
    const db = await openNotificationDB();
    const all = await new Promise<any[]>((resolve, reject) => {
      const tx = db.transaction(['scheduledNotifications'], 'readonly');
      const req = tx.objectStore('scheduledNotifications').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    const forList = all.filter((n: any) => n.listId === listId);
    if (forList.length === 0) {
      db.close();
      return;
    }
    const rwTx = db.transaction(['scheduledNotifications'], 'readwrite');
    const store = rwTx.objectStore('scheduledNotifications');
    for (const n of forList) {
      store.put({ ...n, listName: newListName });
    }
    await new Promise<void>((resolve, reject) => {
      rwTx.oncomplete = () => resolve();
      rwTx.onerror = () => reject(rwTx.error);
    });
    db.close();
    logger.debug('Updated listName in scheduled notifications', { listId, count: forList.length }, 'notifications');
  } catch (error) {
    logger.error('Error updating list name in scheduled notifications', error, 'notifications');
  }
}

/**
 * Cancel all scheduled notifications for tasks that belong to the given list.
 * Call when a list is deleted.
 */
export async function cancelNotificationsForList(listId: string): Promise<void> {
  if (nativeReminders) return nativeReminders.cancelList(listId);
  if (!('serviceWorker' in navigator)) return;
  try {
    const db = await openNotificationDB();
    const all = await new Promise<any[]>((resolve, reject) => {
      const tx = db.transaction(['scheduledNotifications'], 'readonly');
      const req = tx.objectStore('scheduledNotifications').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const forList = all.filter((n: any) => n.listId === listId);
    for (const n of forList) {
      await cancelTaskReminder(n.taskId, n.dueDate, n.reminderTime);
    }
    if (forList.length > 0) {
      logger.debug('Cancelled notifications for list', { listId, count: forList.length }, 'notifications');
    }
  } catch (error) {
    logger.error('Error cancelling notifications for list', error, 'notifications');
  }
}

/**
 * Update all scheduled notifications for tasks
 * This should be called when tasks are loaded or updated
 */
export async function updateAllTaskReminders(
  tasks: Array<Pick<Task, 'id' | 'title' | 'dueDate' | 'completedOn'> & Partial<Pick<Task, 'reminder' | 'time' | 'repeat' | 'skippedOn' | 'listId'>>>,
  lists?: Array<{ id: string; name: string }>
): Promise<void> {
  if (nativeReminders) return nativeReminders.replaceTasks(tasks, lists);
  logger.debug('updateAllTaskReminders called', { tasksCount: tasks.length }, 'notifications');
  
  if (!('Notification' in window)) {
    logger.warn('updateAllTaskReminders: Notifications API not available', undefined, 'notifications');
    return;
  }
  
  if (Notification.permission !== 'granted') {
    logger.warn('updateAllTaskReminders: Notification permission not granted', Notification.permission, 'notifications');
    return;
  }

  const today = new Date();
  const todayStr = toLocalISOString(today);
  logger.debug('updateAllTaskReminders: Today (local) is', todayStr, 'notifications');

  // Cancel all existing notifications
  const db = await openNotificationDB();
  const allNotifications = await new Promise<any[]>((resolve, reject) => {
    const transaction = db.transaction(['scheduledNotifications'], 'readonly');
    const store = transaction.objectStore('scheduledNotifications');
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  
  logger.debug('updateAllTaskReminders: Found existing notifications to cancel', { count: allNotifications.length }, 'notifications');
  
  for (const notification of allNotifications) {
    if (notification.type === 'checkin') continue;
    await cancelTaskReminder(notification.taskId, notification.dueDate, notification.reminderTime);
  }

  // Turned off on this device: everything scheduled earlier is cancelled above.
  if (!remindersAllowed()) return;

  // Schedule new notifications for ближайший горизонт (например, 30 дней)
  const HORIZON_DAYS = 30;
  let scheduledCount = 0;
  let skippedCount = 0;
  
  for (const task of tasks) {
    if (!task.reminder) {
      skippedCount++;
      continue;
    }

    logger.debug('Processing task with reminder', {
      taskId: task.id,
      title: task.title,
      reminder: task.reminder,
      repeat: task.repeat ?? null,
    }, 'notifications');

    for (let offset = 0; offset < HORIZON_DAYS; offset++) {
      const date = new Date(today);
      date.setDate(date.getDate() + offset);
      const dateStr = toLocalISOString(date);

      if (!isReminderDay(task, dateStr)) continue;

      // Find list name if lists are provided
      const listName = lists && task.listId ? lists.find(l => l.id === task.listId)?.name : undefined;
      await scheduleTaskReminder(task.id, task.title, dateStr, task.reminder, task.listId, listName, task.time);
      scheduledCount++;
      logger.debug('Scheduled notification for date', { taskId: task.id, dateStr, repeating: !!task.repeat }, 'notifications');
    }
  }

  logger.info('updateAllTaskReminders completed', {
    totalTasks: tasks.length,
    scheduled: scheduledCount,
    skipped: skippedCount,
    horizonDays: HORIZON_DAYS
  }, 'notifications');
  
  // Request Service Worker to check for any missed notifications
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration.active) {
        setTimeout(() => {
          registration.active?.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
        }, 2000);
      }
    } catch (error) {
      logger.warn('Could not request notification check', error, 'notifications');
    }
  }
}

/** After a tick: the reminder of a done day is taken off, that of a day opened again is put back unless its time has passed. */
export async function followCompletion(
  task: Pick<Task, 'id' | 'title' | 'dueDate' | 'completedOn' | 'skippedOn' | 'repeat' | 'reminder' | 'time' | 'listId'>,
  date: string,
  listName?: string
): Promise<void> {
  if (!task.reminder || (!nativeReminders && (!('Notification' in window) || Notification.permission !== 'granted'))) return;
  if (task.completedOn.includes(date)) {
    // A one-off task done late may have been scheduled for another day.
    await (task.repeat ? cancelTaskReminder(task.id, date, task.reminder) : cancelAllTaskReminders(task.id));
  } else if (isReminderDay(task, date) && reminderMoment(task, date).getTime() > Date.now()) {
    await scheduleTaskReminder(task.id, task.title, date, task.reminder, task.listId, listName, task.time);
  }
}

let checkinWrite: Promise<void> = Promise.resolve();
/** Replaces the scheduled evening check-ins; an empty list turns them off. Calls run one after another. */
export function replaceCheckins(records: CheckinRecord[]): Promise<void> {
  if (nativeReminders) return nativeReminders.replaceCheckins(records);
  checkinWrite = checkinWrite.then(async () => {
    const db = await openNotificationDB();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(['scheduledNotifications'], 'readwrite');
        const store = transaction.objectStore('scheduledNotifications');
        const request = store.getAll();
        request.onsuccess = () => {
          for (const record of request.result) if (record.type === 'checkin') store.delete(record.id);
          for (const record of records) store.put(record);
        };
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }).catch(error => logger.error('Error updating evening check-ins', error, 'notifications'));
  return checkinWrite;
}

/** Shows a notification right away. Returns false when the browser cannot show it. */
export async function showTestNotification(): Promise<boolean> {
  if (nativeReminders) return nativeReminders.showTest();
  if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active) return false;
    await registration.showNotification('todolnik', {
      body: 'Notifications work on this device',
      icon: '/icon-192.png',
      tag: 'test',
      data: { type: 'test' },
    });
    return true;
  } catch (error) {
    logger.error('Error showing test notification', error, 'notifications');
    return false;
  }
}

/** A task ticked by the button of its notification, or in a widget of the Android app, where the tick can also be taken off.
 * The service worker or the phone keeps it until the app saves it. */
export type NotedCompletion = { taskId: string; dueDate: string; isDone?: boolean };
const NOTED_FOR = 7 * 24 * 60 * 60 * 1000;

export async function readNotedCompletions(): Promise<NotedCompletion[]> {
  if (nativeReminders) {
    const { marks } = await nativeWidgets?.readTaskMarks() ?? { marks: [] };
    return [...await nativeReminders.readNoted(), ...marks.map(({ taskId, dueDate, isDone }): NotedCompletion => ({ taskId, dueDate, ...(!isDone && { isDone }) }))];
  }
  if (!('indexedDB' in window) || !('serviceWorker' in navigator)) return [];
  try {
    const db = await openNotificationDB();
    try {
      return await new Promise((resolve, reject) => {
        const noted: NotedCompletion[] = [];
        const transaction = db.transaction(['taskCompletionCache'], 'readwrite');
        const store = transaction.objectStore('taskCompletionCache');
        const request = store.getAll();
        request.onsuccess = () => {
          for (const record of request.result) {
            if (!record.isNoted) continue;
            // Its task is gone, or belongs to another account.
            if (Date.now() - record.timestamp > NOTED_FOR) store.delete(record.key);
            else noted.push({ taskId: record.taskId, dueDate: record.dueDate });
          }
        };
        transaction.oncomplete = () => resolve(noted);
        transaction.onerror = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  } catch (error) {
    logger.error('Error reading completions from notifications', error, 'notifications');
    return [];
  }
}

export async function forgetNotedCompletion({ taskId, dueDate, isDone = true }: NotedCompletion): Promise<void> {
  if (nativeReminders) {
    if (isDone) await nativeReminders.forgetNoted(taskId, dueDate);
    return nativeWidgets?.forgetTaskMark({ taskId, dueDate, isDone });
  }
  try {
    const db = await openNotificationDB();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(['taskCompletionCache'], 'readwrite');
        transaction.objectStore('taskCompletionCache').delete(`noted-${taskId}-${dueDate}`);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  } catch (error) {
    logger.error('Error removing a completion from notifications', error, 'notifications');
  }
}

// Must match service-worker.js NOTIFICATION_DB_VERSION so both create the same schema
const NOTIFICATION_DB_VERSION = 100001;

/**
 * Open IndexedDB for notifications
 * Handles version conflicts by deleting and recreating the database if needed
 */
function openNotificationDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const targetVersion = NOTIFICATION_DB_VERSION;
    const request = indexedDB.open('todolnikNotifications', targetVersion);

    request.onerror = () => {
      const error = request.error;
      logger.error('Error opening notification DB', error, 'notifications');
      logger.error('Error details', {
        name: (error as any)?.name,
        message: (error as any)?.message,
        error
      }, 'notifications');
      
      // If version error, try to delete and recreate
      if (error && (error as any).name === 'VersionError') {
        logger.debug('Version conflict detected, deleting old database and recreating', undefined, 'notifications');
        const deleteRequest = indexedDB.deleteDatabase('todolnikNotifications');
        
        deleteRequest.onsuccess = () => {
          logger.debug('Old database deleted successfully, creating new one', undefined, 'notifications');
          // Retry opening with new version after a short delay to ensure deletion is complete
          setTimeout(() => {
            const retryRequest = indexedDB.open('todolnikNotifications', targetVersion);
            
            retryRequest.onsuccess = () => {
              const db = retryRequest.result;
              // Object store should be created in onupgradeneeded
              logger.debug('Notification DB opened successfully after recreation', undefined, 'notifications');
              resolve(db);
            };
            
            retryRequest.onerror = () => {
              logger.error('Error opening notification DB after retry', retryRequest.error, 'notifications');
              reject(retryRequest.error);
            };
            
            retryRequest.onupgradeneeded = (event) => {
              logger.debug('Creating new notification DB structure', undefined, 'notifications');
              const db = (event.target as IDBOpenDBRequest).result;
              if (!db.objectStoreNames.contains('scheduledNotifications')) {
                const store = db.createObjectStore('scheduledNotifications', { keyPath: 'id' });
                store.createIndex('taskId', 'taskId', { unique: false });
                store.createIndex('scheduledFor', 'scheduledFor', { unique: false });
              }
              if (!db.objectStoreNames.contains('taskCompletionCache')) {
                const cacheStore = db.createObjectStore('taskCompletionCache', { keyPath: 'key' });
                cacheStore.createIndex('taskId', 'taskId', { unique: false });
              }
              logger.debug('Notification DB structure created', undefined, 'notifications');
            };
          }, 100);
        };
        
        deleteRequest.onerror = () => {
          logger.error('Error deleting old database', deleteRequest.error, 'notifications');
          reject(deleteRequest.error);
        };
        
        deleteRequest.onblocked = () => {
          logger.warn('Database deletion blocked - close other tabs', undefined, 'notifications');
          // Still try to reject after a timeout
          setTimeout(() => {
            reject(new Error('Database deletion blocked - please close other tabs'));
          }, 1000);
        };
        
        return;
      }
      
      reject(error);
    };
    
    request.onsuccess = () => {
      const db = request.result;
      // Check if object store exists, if not, we need to upgrade
      if (!db.objectStoreNames.contains('scheduledNotifications') || !db.objectStoreNames.contains('taskCompletionCache')) {
        logger.debug('Object store missing, closing and reopening with upgrade', undefined, 'notifications');
        db.close();
        const upgradeRequest = indexedDB.open('todolnikNotifications', targetVersion + 1);
        upgradeRequest.onupgradeneeded = (event) => {
          const upgradeDb = (event.target as IDBOpenDBRequest).result;
          if (!upgradeDb.objectStoreNames.contains('scheduledNotifications')) {
            const store = upgradeDb.createObjectStore('scheduledNotifications', { keyPath: 'id' });
            store.createIndex('taskId', 'taskId', { unique: false });
            store.createIndex('scheduledFor', 'scheduledFor', { unique: false });
          }
          if (!upgradeDb.objectStoreNames.contains('taskCompletionCache')) {
            const cacheStore = upgradeDb.createObjectStore('taskCompletionCache', { keyPath: 'key' });
            cacheStore.createIndex('taskId', 'taskId', { unique: false });
          }
        };
        upgradeRequest.onsuccess = () => {
          logger.debug('Notification DB opened successfully after upgrade', undefined, 'notifications');
          resolve(upgradeRequest.result);
        };
        upgradeRequest.onerror = () => reject(upgradeRequest.error);
        return;
      }
      logger.debug('Notification DB opened successfully', undefined, 'notifications');
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      logger.debug('Notification DB upgrade needed', (event.target as IDBOpenDBRequest & { version?: number }).version, 'notifications');
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('scheduledNotifications')) {
        const store = db.createObjectStore('scheduledNotifications', { keyPath: 'id' });
        store.createIndex('taskId', 'taskId', { unique: false });
        store.createIndex('scheduledFor', 'scheduledFor', { unique: false });
      }
      if (!db.objectStoreNames.contains('taskCompletionCache')) {
        const cacheStore = db.createObjectStore('taskCompletionCache', { keyPath: 'key' });
        cacheStore.createIndex('taskId', 'taskId', { unique: false });
      }
      logger.debug('Notification DB object store(s) created', undefined, 'notifications');
    };
    
    request.onblocked = () => {
      logger.warn('Notification DB upgrade blocked - close other tabs', undefined, 'notifications');
    };
  });
}


