const CACHE_NAME = 'todolnik-cache-v0-16-1'; // Версия обновляется автоматически из package.json при сборке

const URLS_TO_CACHE = [
  '/',
  '/index.html',
  '/favicon-32.png',
  '/favicon-192.png',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        return cache.addAll(URLS_TO_CACHE).catch(error => {
          console.error('Error caching files:', error);
          // If some files fail to cache, continue anyway
          // Return a promise that resolves to allow installation to complete
          return Promise.resolve();
        });
      })
      .catch(error => {
        console.error('Error opening cache:', error);
        // Allow installation to continue even if cache fails
        return Promise.resolve();
      })
  );
  // Skip waiting to activate immediately - this helps ensure notifications work
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames.map(cacheName => {
            if (cacheWhitelist.indexOf(cacheName) === -1) {
              return caches.delete(cacheName).catch(error => {
                console.error(`Error deleting cache ${cacheName}:`, error);
                // Continue even if deletion fails
                return Promise.resolve();
              });
            }
            return Promise.resolve();
          })
        );
      })
      .then(() => {
        // Open notification database on activation
        return openNotificationDBSW().then(db => {
          db.close();
          return Promise.resolve();
        }).catch(error => {
          console.error('Error opening notification DB on activate:', error);
          return Promise.resolve();
        });
      })
      .then(() => self.clients.claim())
      .catch(error => {
        console.error('Error during service worker activation:', error);
        // Still try to claim clients even if cache cleanup fails
        return self.clients.claim();
      })
  );
  
  // Check notifications immediately on activation (after DB is ready)
  // This will catch any missed notifications when Service Worker wakes up
  // Use waitUntil to ensure check completes before Service Worker can be suspended
  event.waitUntil(
    Promise.all([
      // Check notifications immediately
      new Promise((resolve) => {
        setTimeout(() => {
          checkAndShowNotifications()
            .then(() => {
              resolve();
            })
            .catch(error => {
              console.error('Error checking notifications on activation:', error);
              resolve(); // Resolve anyway to allow activation to complete
            });
        }, 500); // Very short delay for faster activation
      }),
      // Also check all Web Alarms and reschedule if needed
      new Promise(async (resolve) => {
        if ('alarms' in self) {
          try {
            const allAlarms = await self.alarms.getAll();
            
            // Check if any alarms should have fired
            const now = Date.now();
            for (const alarm of allAlarms) {
              if (alarm.scheduledTime <= now) {
                // Alarm should have fired - trigger it manually
                const event = new Event('alarm');
                event.alarm = alarm;
                self.dispatchEvent(event);
              }
            }
          } catch (error) {
            // Silently ignore alarm check errors
          }
        }
        resolve();
      })
    ])
  );
  
  // Restart periodic check on activation (in case it was stopped)
  startPeriodicCheck();
  
  // Also register background sync for more reliable delivery when app is closed
  if ('sync' in self.registration) {
    // Register background sync that will trigger when browser decides to sync
    // This helps ensure notifications are checked even when app is closed
    self.registration.sync.register('check-notifications-background').catch(() => {
      // Silently ignore registration errors
    });
  }
});

// Check notifications on any fetch event (helps keep Service Worker alive and check notifications)
// This is especially important on mobile where Service Worker may be suspended
// We check on a small percentage of requests to avoid performance impact
let lastFetchCheck = 0;
self.addEventListener('fetch', event => {
  // CRITICAL: On Android, Service Worker wakes up on fetch events
  // Use this opportunity to check notifications aggressively
  // Check at most once per 10 seconds to balance performance and reliability
  const now = Date.now();
  if (!isChecking && (now - lastFetchCheck > 10000)) {
    lastFetchCheck = now;
    // Check in background (non-blocking) but use waitUntil to keep SW alive
    event.waitUntil(
      checkAndShowNotifications().catch(() => {
        // Ignore errors - this is a background check
      })
    );
  }
  
  const { request } = event;
  const requestUrl = new URL(request.url);

  // CRITICAL: Always bypass cache for Supabase requests (auth, data, realtime)
  // This ensures OAuth callbacks and session management work correctly
  if (requestUrl.origin.includes('supabase.co')) {
    event.respondWith(fetch(request));
    return;
  }
  
  // Ignore non-GET requests
  if (request.method !== 'GET') {
    event.respondWith(fetch(request));
    return;
  }

  // Don't intercept requests to localhost in development
  if (requestUrl.hostname === 'localhost' || requestUrl.hostname === '127.0.0.1') {
    event.respondWith(fetch(request));
    return;
  }
  
  // CRITICAL: Check for OAuth tokens in the request URL hash or search params
  // If present, always fetch fresh to allow Supabase to process the token
  // CRITICAL FIX: Also check search params, as some OAuth flows use query params instead of hash
  const requestHash = requestUrl.hash || '';
  const requestSearch = requestUrl.search || '';
  if (requestHash.includes('access_token') || requestHash.includes('type=recovery') ||
      requestSearch.includes('access_token') || requestSearch.includes('type=recovery')) {
    // CRITICAL: Never cache OAuth callbacks - always fetch fresh
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then(response => {
          // Don't cache the response
          return response;
        })
        .catch(() => {
          // Even on error, don't use cache for OAuth callbacks
          return fetch(request, { cache: 'no-store' });
        })
    );
    return;
  }

  // For navigation requests (app shell), use network-first with cache fallback to avoid stale bundles and keep auth/session fresh
  if (request.mode === 'navigate') {
    // CRITICAL: Never cache pages with OAuth tokens in URL - they must be processed fresh
    // CRITICAL FIX: Check both hash and search params for OAuth tokens
    const url = new URL(request.url);
    const hasAccessToken = url.hash.includes('access_token') || url.hash.includes('type=recovery') ||
                          url.search.includes('access_token') || url.search.includes('type=recovery');
    
    if (hasAccessToken) {
      // OAuth callback - always fetch fresh, never use cache
      // CRITICAL: Use cache: 'no-store' to prevent any caching
      event.respondWith(
        fetch(request, { cache: 'no-store' })
          .then(response => {
            // Don't cache OAuth callbacks - return fresh response
            return response;
          })
          .catch(() => {
            // Even on error, don't use cache for OAuth callbacks
            return fetch(request, { cache: 'no-store' });
          })
      );
      return;
    }
    
    // Normal navigation - network-first with cache fallback
    event.respondWith(
      fetch(request)
        .then(response => {
          return caches.open(CACHE_NAME).then(cache => {
            cache.put(request, response.clone()).catch(() => {});
            return response;
          });
        })
        .catch(() => {
          return caches.match(request).then(cached => cached || caches.match('/index.html'));
        })
    );
    return;
  }

  // Stale-while-revalidate for assets and CDN resources
  event.respondWith(
    caches.open(CACHE_NAME)
      .then(cache => {
        return cache.match(request).then(response => {
          const fetchPromise = fetch(request)
            .then(networkResponse => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(request, networkResponse.clone()).catch(() => {});
              }
              return networkResponse;
            })
            .catch(() => {
              if (response) return response;
              return new Response('Network error', { status: 408, statusText: 'Request Timeout' });
            });
          return response || fetchPromise;
        });
      })
      .catch(() => {
        return fetch(request).catch(() => {
          return new Response('Service unavailable', { status: 503, statusText: 'Service Unavailable' });
        });
      })
  );
});

// ============================================================================
// NOTIFICATION HANDLING
// ============================================================================

// DB version must match client (notifications.ts). Bump when schema changes.
const NOTIFICATION_DB_VERSION = 100001;

function openNotificationDBSW() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('todolnikNotifications', NOTIFICATION_DB_VERSION);
    
    request.onerror = () => {
      console.error('Error opening notification DB:', request.error);
      reject(request.error);
    };
    
    request.onsuccess = () => {
      resolve(request.result);
    };
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('scheduledNotifications')) {
        const store = db.createObjectStore('scheduledNotifications', { keyPath: 'id' });
        store.createIndex('taskId', 'taskId', { unique: false });
        store.createIndex('scheduledFor', 'scheduledFor', { unique: false });
      }
      if (!db.objectStoreNames.contains('taskCompletionCache')) {
        const cacheStore = db.createObjectStore('taskCompletionCache', { keyPath: 'key' });
        cacheStore.createIndex('taskId', 'taskId', { unique: false });
      }
    };
  });
}

// Handle Web Alarms API events (if available)
if ('alarms' in self) {
  self.addEventListener('alarm', event => {
    const { taskId, taskTitle, dueDate, listName, time } = event.alarm.data || {};
    
    if (taskId && taskTitle) {
      // Show notification immediately when alarm fires
      showNotification(taskId, taskTitle, dueDate, listName, time).catch(error => {
        console.error('Error showing notification from alarm:', error);
      });
      
      // Also check all notifications to catch any missed ones
      checkAndShowNotifications().catch((error) => {
        console.error('Error checking notifications after alarm:', error);
      });
    }
  });
}

// Handle messages from the client
self.addEventListener('message', event => {
  const { type, data } = event.data;

  if (type === 'SCHEDULE_NOTIFICATION') {
    // Store in IndexedDB and try to use Web Alarms API
    scheduleNotification(data);
  } else if (type === 'CANCEL_NOTIFICATION') {
    cancelNotification(data.notificationId);
    
    // Also cancel Web Alarm if it exists
    if ('alarms' in self) {
      self.alarms.clear(data.notificationId).catch((error) => {
        console.warn('Error clearing Web Alarm for notification:', data.notificationId, error);
      });
    }
  } else if (type === 'CHECK_TASK_COMPLETION') {
    // Response from client about task completion status
    handleTaskCompletionCheck(data);
    // Update activity time when we get responses
    lastActivityTime = Date.now();
  } else if (type === 'CHECK_NOTIFICATIONS_NOW') {
    // Update activity time on manual check requests
    lastActivityTime = Date.now();
    // Client requests immediate check for notifications
    // Check immediately and restart periodic check
    checkAndShowNotifications()
      .catch(error => {
        console.error('Error checking notifications on request:', error);
      })
      .finally(() => {
        // Also restart periodic check to ensure continuous checking
        if (!checkTimeout) {
          startPeriodicCheck();
        }
      });
  }
});

async function scheduleNotification(data) {
  const { taskId, taskTitle, dueDate, reminderTime, scheduledFor, listId, listName, time } = data;
  const notificationId = `${taskId}-${dueDate}-${reminderTime}`;

  try {
    const db = await openNotificationDBSW();
    
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(['scheduledNotifications'], 'readwrite');
      const store = transaction.objectStore('scheduledNotifications');
      const request = store.put({
        id: notificationId,
        taskId,
        taskTitle,
        dueDate,
        reminderTime,
        listId,
        listName,
        time,
        scheduledFor,
        createdAt: new Date().toISOString()
      });
      request.onsuccess = () => resolve(undefined);
      request.onerror = () => reject(request.error);
    });
    
    db.close();
    
    // CRITICAL: Try to use Web Alarms API if available (works even when SW is suspended)
    // This is the most reliable way to schedule notifications on Android
    if ('alarms' in self) {
      try {
        const scheduledTime = new Date(scheduledFor).getTime();
        const now = Date.now();
        const delay = scheduledTime - now;
        
        // Only create alarm for future times (positive delay)
        if (delay > 0 && delay < 30 * 24 * 60 * 60 * 1000) { // Within 30 days
          await self.alarms.create(notificationId, {
            scheduledTime: scheduledTime,
            data: {
              taskId,
              taskTitle,
              dueDate,
              listName,
              time
            }
          });
        }
      } catch (alarmError) {
        console.warn('Error creating Web Alarm for notification:', notificationId, alarmError);
      }
    }
    
    // Check if notification should be shown immediately (past time or very soon)
    const scheduledTime = new Date(scheduledFor).getTime();
    const now = Date.now();
    const delay = scheduledTime - now;
    
    // If time has passed or is very soon (< 5 minutes), check immediately
    // This ensures notifications show even if SW was suspended
    if (delay < 5 * 60 * 1000) {
      // Check immediately for past/soon notifications
      checkAndShowNotifications().catch((error) => {
        console.warn('Error in immediate notification check:', error);
      });
    }
  } catch (error) {
    console.error('Error scheduling notification:', error);
  }
}

async function cancelNotification(notificationId) {
  try {
    const db = await openNotificationDBSW();
    
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(['scheduledNotifications'], 'readwrite');
      const store = transaction.objectStore('scheduledNotifications');
      const request = store.delete(notificationId);
      request.onsuccess = () => resolve(undefined);
      request.onerror = () => {
        // If notification doesn't exist, that's okay
        if (request.error?.name === 'NotFoundError') {
          resolve(undefined);
        } else {
          reject(request.error);
        }
      };
    });
    
    db.close();
    
    // Also cancel Web Alarm if it exists
    if ('alarms' in self) {
      try {
        await self.alarms.clear(notificationId);
      } catch (alarmError) {
        console.warn('Error clearing Web Alarm during cancelNotification:', notificationId, alarmError);
      }
    }
  } catch (error) {
    console.error('Error cancelling notification:', error);
  }
}

// Store for pending completion checks
const pendingCompletionChecks = new Map();

// Cache task completion status in IndexedDB. If store is missing (old DB), skip cache so notification still shows.
async function getCachedCompletionStatus(taskId, dueDate) {
  try {
    const db = await openNotificationDBSW();
    if (!db.objectStoreNames.contains('taskCompletionCache')) {
      db.close();
      return null;
    }
    const key = `${taskId}-${dueDate}`;
    const result = await new Promise((resolve, reject) => {
      const tx = db.transaction(['taskCompletionCache'], 'readonly');
      const req = tx.objectStore('taskCompletionCache').get(key);
      req.onsuccess = () => {
        const data = req.result;
        if (data && Date.now() - data.timestamp < 24 * 60 * 60 * 1000) {
          resolve(data.isCompleted);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch (error) {
    console.warn('[SW] Error reading completion cache:', error);
    return null;
  }
}

async function setCachedCompletionStatus(taskId, dueDate, isCompleted) {
  try {
    const db = await openNotificationDBSW();
    if (!db.objectStoreNames.contains('taskCompletionCache')) {
      db.close();
      return;
    }
    const key = `${taskId}-${dueDate}`;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['taskCompletionCache'], 'readwrite');
      tx.objectStore('taskCompletionCache').put({
        key,
        taskId,
        dueDate,
        isCompleted,
        timestamp: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (error) {
    console.warn('[SW] Error writing completion cache:', error);
  }
}

async function checkTaskCompletion(taskId, dueDate) {
  // First check cache
  const cached = await getCachedCompletionStatus(taskId, dueDate);
  if (cached !== null) {
    return cached;
  }
  
  // Cache miss - query client
  return new Promise((resolve) => {
    const checkId = `${taskId}-${dueDate}-${Date.now()}`;
    pendingCompletionChecks.set(checkId, resolve);
    
    // Request completion status from client
    self.clients.matchAll().then(clients => {
      if (clients.length === 0) {
        // No clients - assume not completed
        resolve(false);
        pendingCompletionChecks.delete(checkId);
        return;
      }
      
      clients.forEach(client => {
        client.postMessage({
          type: 'CHECK_TASK_COMPLETION_REQUEST',
          taskId,
          dueDate,
          checkId
        });
      });
      
      // Timeout after 2 seconds
      setTimeout(() => {
        if (pendingCompletionChecks.has(checkId)) {
          resolve(false); // Assume not completed if no response
          pendingCompletionChecks.delete(checkId);
        }
      }, 2000);
    });
  });
}

function handleTaskCompletionCheck(data) {
  if (!data) {
    return;
  }
  const { checkId, isCompleted, taskId, dueDate } = data;
  if (!checkId) {
    return;
  }
  const resolver = pendingCompletionChecks.get(checkId);
  if (resolver) {
    resolver(isCompleted);
    pendingCompletionChecks.delete(checkId);
    // Cache the result for future use
    if (taskId && dueDate) {
      setCachedCompletionStatus(taskId, dueDate, isCompleted).catch(() => {
        // Ignore cache errors
      });
    }
  }
}

async function showNotification(taskId, taskTitle, dueDate, listName, time) {
  // Check if task is completed before showing (with timeout to avoid blocking)
  let isCompleted = false;
  try {
    // Timeout aligned with client response timeout (2s) to reduce false positives for completed tasks
    isCompleted = await Promise.race([
      checkTaskCompletion(taskId, dueDate),
      new Promise(resolve => setTimeout(() => resolve(false), 2000))
    ]);
  } catch (error) {
    isCompleted = false;
  }
  
  if (isCompleted) {
    return;
  }
  
  // Skip showing if permission was revoked (e.g. in browser settings)
  if (typeof self.Notification !== 'undefined' && self.Notification.permission === 'denied') {
    console.warn('[SW] Notification permission denied, skipping show');
    return;
  }
  
  // Формируем текст уведомления
  const notificationTitle = taskTitle;
  // An early reminder says when the task itself is
  const notificationBody = time
    ? `At ${time}${listName ? `, from «${listName}»` : ''}`
    : listName 
    ? `Don't forget to complete this task from «${listName}»`
    : "Don't forget to complete this task";
  
  // Notification options with actions
  const notificationOptions = {
    body: notificationBody,
    icon: '/icon-192.png', // Fallback to default if icon not found
    // Не указываем badge - убираем иконку с буквой Т
    tag: `task-reminder-${taskId}-${dueDate}`,
    requireInteraction: false,
    silent: false,
    vibrate: [200, 100, 200], // Vibration pattern for mobile
    renotify: true,
    data: {
      taskId,
      taskTitle,
      dueDate,
      type: 'task-reminder'
    },
    // Action buttons for quick actions (supported on most modern browsers)
    actions: [
      {
        action: 'mark-complete',
        title: '✅ Done',
      },
      {
        action: 'open-app',
        title: '📋 Open',
      }
    ]
  };

  try {
    if (!self.registration) {
      throw new Error('Service Worker registration not available');
    }
    await self.registration.showNotification(notificationTitle, notificationOptions);
  } catch (error) {
    console.error('Error showing notification:', error);
    // Do not re-throw so periodic check continues; permission may have been revoked
  }
}

// Handle notification clicks and action buttons
self.addEventListener('notificationclick', event => {
  event.notification.close();

  const { taskId, taskTitle, type } = event.notification.data || {};
  const action = event.action;

  if (action === 'mark-complete') {
    // Mark task as complete from action button
    const { dueDate } = event.notification.data || {};
    event.waitUntil(
      markTaskComplete(taskId, dueDate)
        .then(() => {
          // Open pages save it right away
          return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
            clients.forEach(client => {
              client.postMessage({
                type: 'TASK_COMPLETED_FROM_NOTIFICATION',
                taskId,
                dueDate
              });
            });
          });
        })
        .catch(error => {
          console.error('Error marking task complete:', error);
        })
    );
  } else {
    // Open the app when notification is clicked (default action or 'open-app' button)
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        .then(clients => {
          // Focus existing window if available
          if (clients.length > 0) {
            const client = clients[0];
            // Navigate to tasks view if needed
            if (client.url && !client.url.includes('#tasks')) {
              return client.navigate('/#tasks').then(() => client.focus());
            }
            return client.focus();
          }
          // Open new window if no existing windows
          return self.clients.openWindow('/#tasks');
        })
        .catch(error => {
          console.error('Error opening app:', error);
          // Fallback: try to open without hash
          return self.clients.openWindow('/');
        })
    );
  }
});

// Only the app can save to the server. Without an open page the tick waits here for the next start
// (see readNotedCompletions in utils/notifications.ts).
async function markTaskComplete(taskId, dueDate) {
  await setCachedCompletionStatus(taskId, dueDate, true);
  const db = await openNotificationDBSW();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['taskCompletionCache'], 'readwrite');
      tx.objectStore('taskCompletionCache').put({ key: `noted-${taskId}-${dueDate}`, isNoted: true, taskId, dueDate, timestamp: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Function to check and show notifications
/** Evening summary: no task behind it, so there is nothing to mark as done. */
async function showCheckin(record) {
  if (typeof self.Notification !== 'undefined' && self.Notification.permission === 'denied') return;
  await self.registration.showNotification(record.taskTitle, {
    body: record.body,
    icon: '/icon-192.png',
    tag: 'evening-checkin',
    data: { type: 'checkin' }
  });
}

async function checkAndShowNotifications() {
  // Prevent concurrent checks (but allow if check is taking too long)
  if (isChecking) {
    return;
  }
  
  try {
    isChecking = true;
    const now = new Date();
    const nowTime = now.getTime();
    
    // Get all scheduled notifications using native IndexedDB API
    let db;
    try {
      db = await openNotificationDBSW();
    } catch (dbError) {
      console.error('Failed to open notification DB:', dbError);
      return; // Skip this check if DB can't be opened
    }
    
    let notifications;
    try {
      notifications = await new Promise((resolve, reject) => {
        const transaction = db.transaction(['scheduledNotifications'], 'readonly');
        const store = transaction.objectStore('scheduledNotifications');
        const request = store.getAll();
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          console.error('Error getting notifications from DB:', request.error);
          reject(request.error);
        };
      });
    } catch (getError) {
      console.error('Error getting notifications:', getError);
      db.close();
      return;
    }
    
    db.close();
    
    // Check all notifications (not just today) to catch any missed ones
    // Use larger grace period (5 minutes) to catch notifications that were missed while SW was suspended
    const GRACE_PERIOD = 5 * 60 * 1000; // 5 minutes grace period for missed notifications
    const MAX_AGE = 60 * 60 * 1000; // Don't show notifications older than 1 hour
    const notificationsToShow = notifications.filter(notification => {
      const scheduledFor = new Date(notification.scheduledFor);
      const scheduledTime = scheduledFor.getTime();
      // Show if scheduled time has passed (with grace period for missed notifications)
      // But don't show if notification is too old (more than 1 hour past)
      const oneHourAgo = nowTime - MAX_AGE;
      return scheduledTime <= nowTime + GRACE_PERIOD && scheduledTime > oneHourAgo;
    });
    
    if (notificationsToShow.length === 0) {
      consecutiveMisses++;
    } else {
      consecutiveMisses = 0;
      lastActivityTime = Date.now();
    }
    
    for (const notification of notificationsToShow) {
      const scheduledFor = new Date(notification.scheduledFor);
      if (scheduledFor > now) continue;

      try {
        if (notification.type === 'checkin') await showCheckin(notification);
        else await showNotification(notification.taskId, notification.taskTitle, notification.dueDate, notification.listName, notification.time);
      } catch (showError) {
        console.error('[SW] Error showing notification:', showError);
        continue;
      }

      // Remove from IndexedDB after showing
      try {
        const deleteDb = await openNotificationDBSW();
        await new Promise((resolve, reject) => {
          const transaction = deleteDb.transaction(['scheduledNotifications'], 'readwrite');
          const store = transaction.objectStore('scheduledNotifications');
          const request = store.delete(notification.id);
          request.onsuccess = () => resolve(undefined);
          request.onerror = () => reject(request.error);
        });
        deleteDb.close();

        const clients = await self.clients.matchAll();
        clients.forEach(client => {
          client.postMessage({
            type: 'NOTIFICATION_SHOWN',
            taskId: notification.taskId,
            dueDate: notification.dueDate
          });
        });
      } catch (deleteError) {
        console.error('Error deleting notification from DB:', deleteError);
      }
    }
  } catch (error) {
    console.error('Error checking notifications:', error);
    // Don't let errors stop the periodic check - continue trying
  } finally {
    isChecking = false;
  }
}

// Check notifications periodically (when Service Worker is active)
// Use setTimeout with recursion instead of setInterval for better reliability on mobile
// Adaptive interval: more frequent when active, less frequent in background to save battery
let checkTimeout = null;
let isChecking = false; // Prevent concurrent checks
let lastActivityTime = Date.now();
let consecutiveMisses = 0; // Track how many checks found no notifications

// Adaptive check interval: 15s when active, up to 60s when idle
function getCheckInterval() {
  const timeSinceActivity = Date.now() - lastActivityTime;
  // If we've been idle for > 5 minutes, check less frequently
  if (timeSinceActivity > 5 * 60 * 1000) {
    return Math.min(60000, 15000 + consecutiveMisses * 5000); // Max 60s
  }
  // Active: check every 15 seconds
  return 15000;
}

function scheduleNextCheck() {
  // Clear any existing timeout
  if (checkTimeout) {
    clearTimeout(checkTimeout);
  }
  
  const interval = getCheckInterval();
  checkTimeout = setTimeout(() => {
    if (!isChecking) {
      isChecking = true;
      const checkPromise = checkAndShowNotifications()
        .then(() => {
          // Reset misses if we found notifications
          consecutiveMisses = 0;
          lastActivityTime = Date.now();
        })
        .catch(error => {
          console.error('Error in periodic check:', error);
        })
        .finally(() => {
          isChecking = false;
          scheduleNextCheck();
        });
      
      // Extend Service Worker lifetime during check
      if (self.registration && self.registration.active) {
        self.clients.matchAll().then(() => {
          // This helps keep SW alive
        });
      }
    } else {
      scheduleNextCheck();
    }
  }, interval);
}

function startPeriodicCheck() {
  // Start first check immediately
  if (!isChecking) {
    isChecking = true;
    checkAndShowNotifications()
      .catch(error => {
        console.error('Error in initial check:', error);
      })
      .finally(() => {
        isChecking = false;
        scheduleNextCheck();
      });
  } else {
    scheduleNextCheck();
  }
}

// Start periodic check when Service Worker loads
startPeriodicCheck();

// Use Background Sync API for reliable notification delivery
if ('sync' in self.registration) {
  self.addEventListener('sync', event => {
    if (event.tag === 'check-notifications' || event.tag === 'check-notifications-background') {
      event.waitUntil(
        checkAndShowNotifications()
          .then(() => {
            // Restart periodic check after sync
            if (!checkTimeout) {
              startPeriodicCheck();
            }
          })
          .catch(error => {
            console.error('Error in background sync check:', error);
          })
      );
      
      // Re-register sync for next time (browser may not auto-register)
      // This ensures continuous background checking
      setTimeout(() => {
        if ('sync' in self.registration) {
          self.registration.sync.register('check-notifications-background').catch((error) => {
            console.warn('Error re-registering background sync for notifications:', error);
          });
        }
      }, 1000);
    }
  });
  
  // Try to register a sync event for notifications
  // This will be called when the browser decides to sync
  try {
    // Register both tags for redundancy
    self.registration.sync.register('check-notifications').catch((error) => {
      console.warn('Error registering sync (check-notifications):', error);
    });
    self.registration.sync.register('check-notifications-background').catch((error) => {
      console.warn('Error registering sync (check-notifications-background):', error);
    });
  } catch (err) {
    // Silently ignore API availability errors
  }
}

// Register periodic sync for notifications (experimental API)
// This is the most reliable way to check notifications when app is closed
if ('periodicSync' in self.registration) {
  self.addEventListener('periodicsync', event => {
    if (event.tag === 'check-notifications-periodic') {
      event.waitUntil(
        checkAndShowNotifications().catch(error => {
          console.error('Error in periodic sync check:', error);
        })
      );
    }
  });
  
  // Try to register periodic sync
  // This works even when app is closed and provides the most reliable delivery
  try {
    self.registration.periodicSync.register('check-notifications-periodic', {
      minInterval: 30 * 1000 // 30 seconds minimum interval for more frequent checks
    }).catch((error) => {
      console.warn('Error registering periodicSync for notifications:', error);
    });
  } catch (err) {
    // Silently ignore API availability errors
  }
}
