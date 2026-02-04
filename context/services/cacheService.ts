/**
 * Cache service for storing and retrieving user data from localStorage
 * Provides caching functionality with version control and freshness checks
 */

import type { List, Task } from '../../types';
import { logger } from '../../utils/logger';

/**
 * Cache key in localStorage
 */
const CACHE_KEY = 'todolnik_cache';

/**
 * Current cache version - increment when cache structure changes
 */
const CACHE_VERSION = 2;

/**
 * Maximum age for cache to be considered "fresh" (30 seconds)
 * Fresh cache can be displayed immediately without server update
 */
const CACHE_FRESH_THRESHOLD = 30 * 1000; // 30 seconds

/**
 * Maximum age for cache to be stored (24 hours)
 * Cache older than this will be deleted
 */
const CACHE_MAX_AGE = 24 * 60 * 60 * 1000; // 24 hours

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
  uiState: UiState;
  timestamp: number;
}

/**
 * Save user data to localStorage cache
 * @param userId - User ID
 * @param lists - Array of lists
 * @param tasks - Array of tasks
 * @param uiState - UI state object
 */
export const saveToCache = (userId: string, lists: List[], tasks: Task[], uiState: UiState): void => {
  try {
    const data: CacheData = {
      version: CACHE_VERSION,
      userId,
      lists,
      tasks,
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
): { lists: List[]; tasks: Task[]; uiState: UiState; isFresh: boolean } | null => {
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

    // Delete cache older than 24 hours
    if (age > CACHE_MAX_AGE) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    const isFresh = age < CACHE_FRESH_THRESHOLD;

    // If fresh cache is required but cache is stale, return null
    if (requireFresh && !isFresh) {
      return null;
    }

    return {
      lists: data.lists,
      tasks: data.tasks,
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
};

