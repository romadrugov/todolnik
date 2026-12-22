/**
 * Cache service for storing and retrieving user data from localStorage
 * Provides caching functionality with version control and freshness checks
 */

import type { List, Task, Habit } from '../../types';
import { logger } from '../../utils/logger';

/**
 * Cache key in localStorage
 */
const CACHE_KEY = 'todolnik_cache';

/**
 * Key for list IDs the user has left (unsubscribed) — we never re-show these until re-invited
 */
const LEFT_LISTS_KEY = 'todolnik_left_list_ids';

/**
 * Keep v2 for the additive optional habits field so older task snapshots remain usable
 */
const CACHE_VERSION = 2;

/**
 * Maximum age for cache to be considered "fresh" (30 seconds)
 * Freshness is diagnostic; both fresh and stale snapshots are revalidated in the background
 */
const CACHE_FRESH_THRESHOLD = 30 * 1000; // 30 seconds

/**
 * UI State interface (local to this file)
 */
interface UiState {
  expandedLists: Record<string, boolean>;
  hiddenCompletedLists: Record<string, boolean>;
  hiddenSubtasks: Record<string, boolean>;
}

/**
 * Default UI state
 */
const defaultUiState: UiState = {
  expandedLists: {},
  hiddenCompletedLists: {},
  hiddenSubtasks: {},
};

/**
 * Cache data structure
 */
export interface CacheData {
  version: number;
  userId: string;
  lists: List[];
  tasks: Task[];
  /** Absent in legacy snapshots; an empty array is a known empty habit list. */
  habits?: Habit[];
  uiState: UiState;
  timestamp: number;
}

/**
 * Save user data to localStorage cache
 * @param userId - User ID
 * @param lists - Array of lists
 * @param tasks - Array of tasks
 * @param uiState - UI state object
 * @param habits - Complete habit snapshot; omitting preserves any existing snapshot
 */
export const saveToCache = (userId: string, lists: List[], tasks: Task[], uiState: UiState, habits?: Habit[]): void => {
  try {
    const previous = habits === undefined ? loadFromCache(userId) : null;
    const data: CacheData = {
      version: CACHE_VERSION,
      userId,
      lists,
      tasks,
      habits: habits ?? previous?.habits,
      uiState,
      timestamp: Date.now()
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch (e) {
    logger.error('Cache save failed', e, 'cacheService');
  }
};

/**
 * Load cached data from localStorage
 * @param userId - User ID to load cache for
 * @param requireFresh - If true, only return cache if it's fresh (< 30 seconds old)
 * @returns Cached data with freshness flag, or null if cache doesn't exist or is invalid
 */
export const loadFromCache = (
  userId: string,
  requireFresh: boolean = false
): { userId: string; lists: List[]; tasks: Task[]; habits?: Habit[]; uiState: UiState; isFresh: boolean } | null => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) {
      return null;
    }

    const data: CacheData = JSON.parse(raw);

    // Check version and user ID match
    if (data.version !== CACHE_VERSION || data.userId !== userId) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    const age = Date.now() - data.timestamp;

    // A stale snapshot remains useful for immediate/offline display; always revalidate.
    const isFresh = age < CACHE_FRESH_THRESHOLD;

    // If fresh cache is required but cache is stale, return null
    if (requireFresh && !isFresh) {
      return null;
    }

    const leftIds = new Set(getLeftListIds(userId));
    const lists = (data.lists ?? []).filter((l) => !leftIds.has(l.id));
    const tasks = (data.tasks ?? []).filter((t) => !t.listId || !leftIds.has(t.listId));

    return {
      userId,
      lists,
      tasks,
      habits: Array.isArray(data.habits) ? data.habits : undefined,
      uiState: data.uiState || defaultUiState,
      isFresh
    };
  } catch (e) {
    localStorage.removeItem(CACHE_KEY);
    return null;
  }
};

/**
 * Clear all cached data from localStorage
 */
export const clearCache = (): void => {
  localStorage.removeItem(CACHE_KEY);
  // Do not clear LEFT_LISTS_KEY so that after re-login the user still does not see left lists
};

/**
 * Get list IDs the user has left (unsubscribed). These lists must never be shown again until re-invited.
 */
export const getLeftListIds = (userId: string): string[] => {
  try {
    const raw = localStorage.getItem(LEFT_LISTS_KEY);
    if (!raw) return [];
    const data: Record<string, string[]> = JSON.parse(raw);
    return data[userId] ?? [];
  } catch {
    return [];
  }
};

/**
 * Mark a list as left so it is never re-shown (until re-invited).
 */
export const addLeftListId = (userId: string, listId: string): void => {
  try {
    const raw = localStorage.getItem(LEFT_LISTS_KEY);
    const data: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    const listIds = data[userId] ?? [];
    if (!listIds.includes(listId)) {
      data[userId] = [...listIds, listId];
      localStorage.setItem(LEFT_LISTS_KEY, JSON.stringify(data));
    }
  } catch (e) {
    logger.error('addLeftListId failed', e, 'cacheService');
  }
};

/**
 * Remove a list from left list (e.g. when user is re-invited).
 */
export const removeLeftListId = (userId: string, listId: string): void => {
  try {
    const raw = localStorage.getItem(LEFT_LISTS_KEY);
    if (!raw) return;
    const data: Record<string, string[]> = JSON.parse(raw);
    const listIds = (data[userId] ?? []).filter((id) => id !== listId);
    if (listIds.length === 0) {
      delete data[userId];
    } else {
      data[userId] = listIds;
    }
    localStorage.setItem(LEFT_LISTS_KEY, JSON.stringify(data));
  } catch (e) {
    logger.error('removeLeftListId failed', e, 'cacheService');
  }
};

