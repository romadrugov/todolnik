// Utility functions for scheduling and managing task reminder notifications

import { RepeatConfig } from '../types';
import { doesDateMatchRepeatPattern } from './dateUtils';
import { logger } from './logger';

export interface NotificationData {
  taskId: string;
  taskTitle: string;
  dueDate: string;
  reminderTime: string; // HH:mm format
  listId?: string;
  listName?: string;
}

/**
 * Schedule a notification for a task reminder
 * @param taskId - ID of the task
 * @param taskTitle - Title of the task
 * @param dueDate - Due date in YYYY-MM-DD format
 * @param reminderTime - Time in HH:mm format (e.g., "14:30")
 * @param listId - Optional ID of the list
 * @param listName - Optional name of the list
 */
export async function scheduleTaskReminder(
  taskId: string,
  taskTitle: string,
  dueDate: string,
  reminderTime: string,
  listId?: string,
  listName?: string
): Promise<void> {
  logger.debug('scheduleTaskReminder called', { taskId, taskTitle, dueDate, reminderTime }, 'notifications');
  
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
    
    // Get today's date
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];
    logger.debug('Today', { todayStr, now: today.toISOString() }, 'notifications');
    
    // Parse dueDate
    const dueDateObj = new Date(`${dueDate}T12:00:00.000Z`);
    const dueDateStr = dueDateObj.toISOString().split('T')[0];
    logger.debug('Due date', { dueDate, dueDateStr, dueDateObj: dueDateObj.toISOString() }, 'notifications');
    
    // Create notification time for the due date
    const notificationDate = new Date(dueDateObj);
    notificationDate.setHours(hours, minutes, 0, 0);
    logger.debug('Initial notification date', { 
      notificationDate: notificationDate.toISOString(),
      hours, 
      minutes 
    }, 'notifications');
    
    // If dueDate is in the past, don't schedule
    if (dueDateStr < todayStr) {
      logger.debug('Task reminder not scheduled: dueDate is in the past', { dueDate, dueDateStr, todayStr }, 'notifications');
      return;
    }

    // If dueDate is today and time has already passed, schedule for tomorrow
    if (dueDateStr === todayStr && notificationDate < today) {
      logger.debug('Time has passed today, scheduling for tomorrow', undefined, 'notifications');
      notificationDate.setDate(notificationDate.getDate() + 1);
      logger.debug('New notification date (tomorrow)', notificationDate.toISOString(), 'notifications');
    }

    const delay = notificationDate.getTime() - Date.now();
    logger.debug('Calculated delay', { 
      delay, 
      delayMs: delay, 
      delayMinutes: delay / 1000 / 60,
      delayHours: delay / 1000 / 60 / 60,
      notificationDate: notificationDate.toISOString(),
      now: Date.now()
    }, 'notifications');

    // Don't schedule if delay is negative or too large (more than 30 days)
    const maxDelay = 30 * 24 * 60 * 60 * 1000; // 30 days
    if (delay < 0) {
      logger.warn('Task reminder not scheduled: delay is negative', { delay, notificationDate: notificationDate.toISOString(), now: new Date().toISOString() }, 'notifications');
      return;
    }
    if (delay > maxDelay) {
      logger.warn('Task reminder not scheduled: delay is too large', { delay, delayDays: delay / 1000 / 60 / 60 / 24, maxDelay, maxDelayDays: maxDelay / 1000 / 60 / 60 / 24 }, 'notifications');
      return;
    }

    // Store notification data in IndexedDB for service worker to access
    const notificationData: NotificationData = {
      taskId,
      taskTitle,
      dueDate,
      reminderTime,
      listId,
      listName,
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
      
      // Also request immediate check for missed notifications
      setTimeout(() => {
        if (registration.active) {
          registration.active.postMessage({ type: 'CHECK_NOTIFICATIONS_NOW' });
        }
      }, 2000);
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
 * Update all scheduled notifications for tasks
 * This should be called when tasks are loaded or updated
 */
export async function updateAllTaskReminders(
  tasks: Array<{ id: string; title: string; dueDate: string; reminder?: string | null; completedOn: string[]; repeat?: RepeatConfig | null; listId?: string }>,
  lists?: Array<{ id: string; name: string }>
): Promise<void> {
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
  const todayStr = today.toISOString().split('T')[0];
  logger.debug('updateAllTaskReminders: Today is', todayStr, 'notifications');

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
    await cancelTaskReminder(notification.taskId, notification.dueDate, notification.reminderTime);
  }

  // Schedule new notifications ONLY for today
  let scheduledCount = 0;
  let skippedCount = 0;
  
  for (const task of tasks) {
    if (!task.reminder) {
      skippedCount++;
      continue;
    }

    logger.debug('Processing task with reminder', { taskId: task.id, title: task.title, reminder: task.reminder }, 'notifications');

    // Check if task should have notification today
    let shouldScheduleToday = false;
    let dueDateForToday = todayStr;

    if (!task.repeat) {
      // For non-repeating tasks: schedule only if dueDate is today
      const dueDateStr = task.dueDate;
      const dueDateObj = new Date(`${dueDateStr}T12:00:00.000Z`);
      const dueDateOnly = dueDateObj.toISOString().split('T')[0];
      
      if (dueDateOnly === todayStr) {
        shouldScheduleToday = true;
        dueDateForToday = dueDateOnly;
      }
    } else {
      // For repeating tasks: schedule only if today matches the repeat pattern
      if (doesDateMatchRepeatPattern(todayStr, task.repeat)) {
        shouldScheduleToday = true;
        dueDateForToday = todayStr;
      }
    }

    if (shouldScheduleToday) {
      // Check if task is not completed today
      if (!task.completedOn.includes(dueDateForToday)) {
        // Find list name if lists are provided
        const listName = lists && task.listId ? lists.find(l => l.id === task.listId)?.name : undefined;
        await scheduleTaskReminder(task.id, task.title, dueDateForToday, task.reminder, task.listId, listName);
        scheduledCount++;
        logger.debug('Scheduled notification for today', task.title, 'notifications');
      } else {
        logger.debug('Skipping task - already completed today', undefined, 'notifications');
        skippedCount++;
      }
    } else {
      skippedCount++;
    }
  }

  logger.info('updateAllTaskReminders completed', {
    totalTasks: tasks.length,
    scheduled: scheduledCount,
    skipped: skippedCount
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

/**
 * Open IndexedDB for notifications
 * Handles version conflicts by deleting and recreating the database if needed
 */
function openNotificationDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Use a very high version number (100000) to ensure we can open any existing database
    // This avoids version conflicts with any existing database (including Dexie's auto-incrementing versions)
    const targetVersion = 100000;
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
              const store = db.createObjectStore('scheduledNotifications', { keyPath: 'id' });
              store.createIndex('taskId', 'taskId', { unique: false });
              store.createIndex('scheduledFor', 'scheduledFor', { unique: false });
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
      if (!db.objectStoreNames.contains('scheduledNotifications')) {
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
      
      // Delete old object stores if they exist (for clean migration)
      if (db.objectStoreNames.contains('scheduledNotifications')) {
        db.deleteObjectStore('scheduledNotifications');
      }
      
      // Create new object store
      const store = db.createObjectStore('scheduledNotifications', { keyPath: 'id' });
      store.createIndex('taskId', 'taskId', { unique: false });
      store.createIndex('scheduledFor', 'scheduledFor', { unique: false });
      logger.debug('Notification DB object store created', undefined, 'notifications');
    };
    
    request.onblocked = () => {
      logger.warn('Notification DB upgrade blocked - close other tabs', undefined, 'notifications');
    };
  });
}


