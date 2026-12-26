import { viewUrl } from '../../utils/navigation';
import { unifiedHomeEnabled } from '../../utils/unifiedHome';
/**
 * Hook for managing authentication
 * Handles sign in, sign out, session initialization, and OAuth callback processing
 */

import { useState, useEffect, useRef, useCallback, type Dispatch, type SetStateAction, type RefObject } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase } from '../../supabaseClient';
import { isNativeTodolnik, signInWithGoogleOnAndroid } from '../../utils/nativeOAuth';
import { clearLocalData, preservePendingSyncForUser } from '../../db';
import { mapSupabaseUserToAppUser } from '../services/mapperService';
import { loadFromCache, clearCache, getLeftListIds } from '../services/cacheService';
import { nativeReminders } from '../../utils/nativeReminders';
import { updateAllTaskReminders } from '../../utils/notifications';
import { logger } from '../../utils/logger';
import type { User, Task, List, Habit } from '../../types';
import type { UiState } from '../types/uiStateTypes';
import { defaultUiState } from '../types/uiStateTypes';

/** Upsert current user into user_profiles so invite-by-email and shared lists show the same avatar as in the app. Fire-and-forget. */
function ensureUserProfile(user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> }): void {
  const email = user.email ?? '';
  const fullName = (user.user_metadata?.full_name as string | undefined) ?? null;
  const customAvatar = user.user_metadata?.custom_avatar_url as string | undefined;
  const oauthAvatar = user.user_metadata?.avatar_url as string | undefined;
  const avatarUrl = customAvatar ?? oauthAvatar ?? null;
  supabase
    .from('user_profiles')
    .upsert(
      {
        id: user.id,
        email,
        full_name: fullName,
        avatar_url: avatarUrl,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    .then(({ error }) => {
      if (error) logger.error('ensureUserProfile failed', error, 'useAuth');
    })
    .catch((e) => logger.error('ensureUserProfile error', e, 'useAuth'));
}

/**
 * Hook parameters
 */
interface UseAuthParams {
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
  /** Reference to current user */
  userRef: RefObject<User | null>;
  /** Reference to current session */
  sessionRef: RefObject<Session | null>;
  /** Reference to data loaded flag */
  dataLoadedRef: RefObject<boolean>;
  /** Reference to data loading flag */
  isLoadingDataRef: RefObject<boolean>;
  /** Reference to current tasks array */
  tasksRef: RefObject<Task[]>;
  /** Reference to current lists array */
  listsRef: RefObject<List[]>;
  /** Function to load user data from Supabase */
  loadUserData: (userId: string) => Promise<{ lists: List[]; tasks: Task[]; habits: Habit[] }>;
  /** Function to load UI state for user */
  loadUiStateForUser: (userId: string) => Promise<{ uiState: UiState; defaultListId: string | null }>;
  /** Function to carry over tasks */
  carryOverTasks: (
    userId: string,
    isMounted: () => boolean,
    updateTasks: (updater: (prev: Task[]) => Task[]) => void
  ) => Promise<void>;
  /** Function to setup realtime subscription */
  setupRealtimeSubscription: (userId: string) => void;
  /** Function to cleanup realtime subscription */
  cleanupRealtimeSubscription: () => void;
  /** Whether the device is currently online */
  isOnline: boolean;
  /** Function to save data to cache */
  saveToCache: (userId: string, lists: List[], tasks: Task[], uiState: UiState, habits?: Habit[]) => void;
}

/**
 * Return type for useAuth hook
 */
export type InitialDataStatus = 'loading' | 'ready' | 'error';

interface UseAuthReturn {
  /** Current user */
  user: User | null;
  /** Whether data is being fetched */
  isFetching: boolean;
  initialDataStatus: InitialDataStatus;
  hasDataSnapshot: boolean;
  /** Whether logout is in progress */
  isLoggingOut: boolean;
  /** Sign in with Google */
  signInWithGoogle: () => Promise<{ error: { message: string } | null }>;
  /** Logout */
  logout: () => Promise<void>;
  /** Set user (for internal updates, e.g., updateUser) */
  setUser: Dispatch<SetStateAction<User | null>>;
}

/**
 * Custom React hook for managing authentication.
 *
 * Handles user authentication, session initialization, OAuth callbacks, and sign out.
 * Manages user state, loading states, and integrates with data loading and realtime subscriptions.
 *
 * @param {UseAuthParams} params - Parameters including state setters, refs, and utility functions.
 * @returns {UseAuthReturn} - Object containing user state and authentication functions.
 */
export const useAuth = ({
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
}: UseAuthParams): UseAuthReturn => {
  const [user, setUser] = useState<User | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [dataState, setDataState] = useState<{ userId: string; status: InitialDataStatus; hasSnapshot: boolean } | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isLoggingOutRef = useRef(false);

  useEffect(() => {
    isLoggingOutRef.current = isLoggingOut;
  }, [isLoggingOut]);

  const finalizeLocalSignOut = useCallback(async (userId: string | undefined) => {
    if (userId) {
      await preservePendingSyncForUser(userId);
    }
    cleanupRealtimeSubscription();
    setUser(null);
    userRef.current = null;
    sessionRef.current = null;
    setTasks([]);
    setLists([]);
    setHabits([]);
    setDataState(null);
    setUiState(defaultUiState);
    setDefaultListIdState(null);
    // The phone would go on showing the tasks of this account.
    void nativeReminders?.replaceTasks([]);
    clearCache();
    dataLoadedRef.current = false;
    setIsFetching(false);
    await clearLocalData({ preserveSync: true });
  }, [
    cleanupRealtimeSubscription,
    setTasks,
    setLists,
    setHabits,
    setUiState,
    setDefaultListIdState,
    userRef,
    sessionRef,
    dataLoadedRef,
  ]);

  // Update userRef when user state changes
  useEffect(() => {
    userRef.current = user;
  }, [user, userRef]);

  // Initialize authentication
  useEffect(() => {
    let mounted = true;

    type LoadedData = { lists: List[]; tasks: Task[]; habits: Habit[]; uiState: UiState; defaultListId: string | null };
    let activeLoad: { userId: string; promise: Promise<LoadedData> } | null = null;

    const restoreCachedHabits = (cached: NonNullable<ReturnType<typeof loadFromCache>>) => {
      if (mounted && cached.userId === userRef.current?.id && cached.habits !== undefined) {
        setHabits(cached.habits);
        setDataState(previous => previous?.userId === cached.userId && previous.status === 'ready'
          ? previous : { userId: cached.userId, status: 'loading', hasSnapshot: true });
      }
    };

    const performLoad = async (userId: string): Promise<LoadedData> => {
      isLoadingDataRef.current = true;

      try {
        // Run carryOverTasks in background (non-blocking) - don't wait for it
        if (isOnline) {
          carryOverTasks(
            userId,
            () => mounted,
            (updater) => {
              if (mounted) {
                setTasks(updater);
              }
            }
          ).catch((e) => {
            logger.error('carryOverTasks error (background)', e, 'useAuth');
            // Continue even if carryOverTasks fails
          });
        }

        // Load data immediately without waiting for carryOverTasks
        let timeout: ReturnType<typeof setTimeout> | undefined;
        const [userData, loadedUiStateData] = await Promise.race([
          Promise.all([loadUserData(userId), loadUiStateForUser(userId)]),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error('Initial data loading timed out')), 45000);
          }),
        ]).finally(() => clearTimeout(timeout)) as [{ lists: List[]; tasks: Task[]; habits: Habit[] }, { uiState: UiState; defaultListId: string | null }];
        const { lists: loadedLists, tasks: loadedTasks, habits: loadedHabits } = userData;
        const { uiState: loadedUiState, defaultListId: loadedDefaultListId } = loadedUiStateData;

        const leftIds = new Set(getLeftListIds(userId));
        const lists = loadedLists.filter((l) => !leftIds.has(l.id));
        const tasks = loadedTasks.filter((t) => !t.listId || !leftIds.has(t.listId));

        if (mounted && userRef.current?.id === userId) {
          setTasks(tasks);
          setLists(lists);
          setHabits(loadedHabits);
          saveToCache(userId, lists, tasks, loadedUiState, loadedHabits);
          setDataState({ userId, status: 'ready', hasSnapshot: true });
        }

        return { lists, tasks, habits: loadedHabits, uiState: loadedUiState, defaultListId: loadedDefaultListId };
      } catch (error) {
        if (mounted && userRef.current?.id === userId) {
          setDataState(previous => previous?.userId === userId && previous.hasSnapshot
            ? { ...previous, status: 'ready' } : { userId, status: 'error', hasSnapshot: false });
        }
        throw error;
      } finally {
        isLoadingDataRef.current = false;
      }
    };

    const loadData = (userId: string): Promise<LoadedData> => {
      if (activeLoad?.userId === userId) return activeLoad.promise;
      const promise = performLoad(userId).finally(() => {
        if (activeLoad?.promise === promise) activeLoad = null;
      });
      activeLoad = { userId, promise };
      return promise;
    };

    // Native OAuth returns to an already-mounted WebView. On the first sign-in,
    // initialize() has usually finished without a session, so SIGNED_IN must
    // explicitly hydrate the user's data. Deferring outside onAuthStateChange is
    // important: awaiting Supabase Auth calls from that callback can deadlock.
    // The web/PWA sign-in path is intentionally unchanged.
    let nativeHydrationTimer: ReturnType<typeof setTimeout> | null = null;
    let nativeHydrationUserId: string | null = null;

    const scheduleNativePostLoginHydration = (userId: string): void => {
      if (!isNativeTodolnik || nativeHydrationUserId === userId) return;
      nativeHydrationUserId = userId;

      nativeHydrationTimer = setTimeout(() => {
        nativeHydrationTimer = null;
        void (async () => {
          try {
            if (!mounted || isLoggingOutRef.current) return;

            // Run after Supabase has finished persisting the new PKCE session.
            const { data: { session }, error: sessionError } = await supabase.auth.getSession();
            if (sessionError || session?.user.id !== userId) {
              throw sessionError ?? new Error('Native session not ready after Google sign-in');
            }
            if (!mounted || userRef.current?.id !== userId || isLoggingOutRef.current) return;

            logger.info('Native sign-in: loading tasks, lists and habits', undefined, 'useAuth');
            setIsFetching(true);

            // loadData is the same canonical loading path used on app restart.
            // It also populates tasks/lists/habits and the offline cache.
            const { lists, tasks, habits, uiState, defaultListId } = await loadData(userId);
            if (!mounted || userRef.current?.id !== userId || isLoggingOutRef.current) return;

            setUiState(uiState);
            if (defaultListId !== undefined) setDefaultListIdState(defaultListId);
            dataLoadedRef.current = true;
            setupRealtimeSubscription(userId);
            setIsFetching(false);
            logger.info('Native sign-in: initial data loaded', {
              lists: lists.length, tasks: tasks.length, habits: habits.length,
            }, 'useAuth');
          } catch (error) {
            logger.error('Native sign-in: initial data load failed', error, 'useAuth');
            if (mounted && userRef.current?.id === userId) setIsFetching(false);
          } finally {
            nativeHydrationUserId = null;
          }
        })();
      }, 0);
    };

    const initialize = async () => {
      // CRITICAL: Capture URL IMMEDIATELY before any processing
      const initialHref = window.location.href;
      const initialHash = window.location.hash;

      // CRITICAL for PWA: Check if this is an OAuth callback first
      // Check BOTH hash and full URL, as Supabase might use different mechanisms
      const hash = initialHash;
      const hasAccessTokenInHash = hash.includes('access_token');
      const hasAccessTokenInUrl = initialHref.includes('access_token');
      const hasRecovery = hash.includes('type=recovery') || initialHref.includes('type=recovery');
      const isOAuthCallback = hasAccessTokenInHash || hasAccessTokenInUrl || hasRecovery;

      // If we detect tokens in URL but not in hash, they might be in a different format
      if (hasAccessTokenInUrl && !hasAccessTokenInHash) {
        logger.error('AUTH: Tokens in URL but NOT in hash!', initialHref, 'useAuth');
      }

      if (isOAuthCallback) {
        // Set fetching state
        if (mounted) {
          setIsFetching(true);
        }

        // Variable to store found session
        let foundSession: Session | null = null;

        // CRITICAL: Try to explicitly parse and set session from URL hash
        // This is a fallback if detectSessionInUrl doesn't work
        try {
          // IMPORTANT: Use the INITIAL hash captured at start, not current hash
          // (hash might have been modified by other code)
          const hashToParse = initialHash;

          // CRITICAL FIX: Handle double hash format like #tasks#access_token=...
          // Supabase adds tokens to existing hash instead of replacing it
          let hashWithoutHash = hashToParse.startsWith('#') ? hashToParse.substring(1) : hashToParse;

          // Check if there's a second # (like tasks#access_token=...)
          const secondHashIndex = hashWithoutHash.indexOf('#');

          if (secondHashIndex !== -1) {
            // Extract only the part after the second #
            hashWithoutHash = hashWithoutHash.substring(secondHashIndex + 1);
          }

          // Try different parsing methods
          let hashParams: URLSearchParams;
          try {
            hashParams = new URLSearchParams(hashWithoutHash);
          } catch (e) {
            logger.error('OAuth callback: Error creating URLSearchParams', e, 'useAuth');
            // Try parsing manually
            const params: Record<string, string> = {};
            hashWithoutHash.split('&').forEach(pair => {
              const [key, value] = pair.split('=');
              if (key && value) {
                params[decodeURIComponent(key)] = decodeURIComponent(value);
              }
            });
            // Create URLSearchParams from manual parsing
            const manualParams = new URLSearchParams();
            Object.entries(params).forEach(([k, v]) => manualParams.set(k, v));
            hashParams = manualParams;
          }

          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');

          if (accessToken && refreshToken) {
            // CRITICAL: Try setSession multiple times if needed
            let sessionSetSuccessfully = false;
            let lastSessionError: unknown = null;

            for (let attempt = 1; attempt <= 3; attempt++) {
              const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });

              if (sessionError) {
                lastSessionError = sessionError;
                if (attempt < 3) {
                  await new Promise(resolve => setTimeout(resolve, 200));
                  continue;
                }
              } else if (sessionData?.session?.user) {
                // CRITICAL: Verify session is actually set by calling getSession() multiple times
                let verified = false;
                for (let verifyAttempt = 1; verifyAttempt <= 3; verifyAttempt++) {
                  await new Promise(resolve => setTimeout(resolve, 100 * verifyAttempt));

                  const { data: { session: verifySession }, error: verifyError } = await supabase.auth.getSession();
                  if (verifyError) {
                    logger.error('OAuth: Error verifying session', verifyError, 'useAuth');
                  } else if (verifySession?.user) {
                    foundSession = verifySession;
                    verified = true;

                    // Double-check: verify session is persisted
                    const { data: { session: doubleCheckSession } } = await supabase.auth.getSession();
                    if (doubleCheckSession?.user?.id === verifySession.user.id) {
                      sessionSetSuccessfully = true;
                      break;
                    }
                  }
                }

                if (verified) {
                  break;
                } else {
                  foundSession = sessionData.session;
                  sessionSetSuccessfully = true;
                  break;
                }
              }
            }

            if (!sessionSetSuccessfully && lastSessionError) {
              logger.error('OAuth: Failed to set session after all attempts', lastSessionError, 'useAuth');
            }
          }
        } catch (parseError) {
          logger.error('OAuth: Error parsing URL hash', parseError, 'useAuth');
        }

        // If explicit setSession didn't work, try polling getSession()
        if (!foundSession?.user) {
          const isMobilePoll = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
          let attempts = 0;
          const maxAttempts = isMobilePoll ? 50 : 30; // More retries on mobile

          while (attempts < maxAttempts && !foundSession?.user) {
            const delay = attempts === 0 ? (isMobilePoll ? 100 : 50) : Math.min(50 * (attempts + 1), isMobilePoll ? 2000 : 1500);
            await new Promise(resolve => setTimeout(resolve, delay));

            // Check if user was set by onAuthStateChange
            if (userRef.current) {
              if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery')) {
                window.history.replaceState({}, '', viewUrl('tasks', unifiedHomeEnabled()));
              }
              return;
            }

            // Try to get session
            const { data: { session: currentSession }, error } = await supabase.auth.getSession();

            if (!error && currentSession?.user) {
              foundSession = currentSession;
              break;
            }
            attempts++;
          }
        }

        if (!foundSession?.user) {
          logger.error('OAuth: Session not found after all attempts', undefined, 'useAuth');
          return;
        }
        sessionRef.current = foundSession;
        ensureUserProfile(foundSession.user);
        const appUser = mapSupabaseUserToAppUser(foundSession.user);
        if (mounted) {
          setUser(appUser);
          userRef.current = appUser;
        }

        // CRITICAL: Only clean up URL AFTER confirming session is fully established and persisted
        // CRITICAL FIX for PWA/mobile: Wait longer to ensure session is fully processed and persisted
        // On mobile devices, localStorage operations can be slower, so we need more time
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
        const waitTime = isMobile ? 1200 : 500; // Longer wait on mobile for PWA (was 800)
        await new Promise(resolve => setTimeout(resolve, waitTime));

        // Multiple verification checks before cleaning URL
        // CRITICAL FIX: More attempts on mobile devices and PWA (was 8/5)
        const maxChecks = isMobile ? 12 : 5;
        let sessionStillValid = false;
        let lastValidSession: Session | null = null;
        for (let check = 1; check <= maxChecks; check++) {
          const { data: { session: verifySession }, error: verifyError } = await supabase.auth.getSession();
          if (verifyError) {
            logger.error(`OAuth callback: Error verifying session (check ${check})`, verifyError, 'useAuth');
            await new Promise(resolve => setTimeout(resolve, isMobile ? 200 : 150));
            continue;
          }
          if (verifySession?.user?.id === foundSession.user.id) {
            sessionStillValid = true;
            lastValidSession = verifySession;
            // CRITICAL: Also verify token is not expired
            if (verifySession.expires_at) {
              const expiresAt = verifySession.expires_at * 1000;
              const now = Date.now();
              if (expiresAt <= now) {
                logger.error('OAuth callback: Session token already expired!', undefined, 'useAuth');
                sessionStillValid = false;
                break;
              }
            }
            break;
          } else {
            // Longer delay on mobile
            await new Promise(resolve => setTimeout(resolve, isMobile ? 200 : 150));
          }
        }

        if (!sessionStillValid || !lastValidSession) {
          logger.error('OAuth callback: Session lost or invalid after processing!', undefined, 'useAuth');
          if (mounted) {
            setUser(null);
            userRef.current = null;
            sessionRef.current = null;
            setIsFetching(false);
          }
          return;
        }

        // Update sessionRef with verified session
        sessionRef.current = lastValidSession;

        // Final check before cleaning URL - with additional delay on mobile
        await new Promise(resolve => setTimeout(resolve, isMobile ? 300 : 200));
        const { data: { session: finalVerify }, error: finalError } = await supabase.auth.getSession();
        if (finalError) {
          logger.error('OAuth callback: Error in final verification', finalError, 'useAuth');
          if (mounted) {
            setUser(null);
            userRef.current = null;
            sessionRef.current = null;
            setIsFetching(false);
          }
          return;
        }
        if (finalVerify?.user?.id === foundSession.user.id) {
          // CRITICAL: Verify token is still valid
          if (finalVerify.expires_at) {
            const expiresAt = finalVerify.expires_at * 1000;
            const now = Date.now();
            if (expiresAt <= now) {
              logger.error('OAuth callback: Final session token expired!', undefined, 'useAuth');
              if (mounted) {
                setUser(null);
                userRef.current = null;
                sessionRef.current = null;
                setIsFetching(false);
              }
              return;
            }
          }
          if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery')) {
            window.history.replaceState({}, '', viewUrl('tasks', unifiedHomeEnabled()));
            logger.debug('OAuth callback: URL cleaned successfully', { userId: finalVerify.user.id }, 'useAuth');
          }
        } else {
          logger.warn('OAuth callback: Final verification failed, keeping URL hash', undefined, 'useAuth');
        }

        // Load data
        const cached = loadFromCache(foundSession.user.id, false);
        const freshCached = cached && cached.isFresh ? cached : null;

        if (freshCached && mounted) {
          setLists(freshCached.lists);
          setTasks(freshCached.tasks);
          restoreCachedHabits(freshCached);
          setUiState(freshCached.uiState || defaultUiState);
          updateAllTaskReminders(freshCached.tasks, freshCached.lists).catch(err => {
            logger.error('Error updating task reminders', err, 'useAuth');
          });
          dataLoadedRef.current = true;
          setIsFetching(false);
        } else if (cached && !cached.isFresh) {
          setLists(cached.lists);
          setTasks(cached.tasks);
          restoreCachedHabits(cached);
          setUiState(cached.uiState || defaultUiState);
          updateAllTaskReminders(cached.tasks, cached.lists).catch(err => {
            logger.error('Error updating task reminders', err, 'useAuth');
          });
          dataLoadedRef.current = true;
          setIsFetching(false);
        } else {
          setIsFetching(true);
        }

        try {
          const { lists: loadedLists, tasks: loadedTasks, habits: loadedHabits, uiState: loadedUiState, defaultListId: loadedDefaultListId } = await loadData(foundSession.user.id);
          if (mounted) {
            if (loadedLists.length > 0 || loadedTasks.length > 0 || loadedHabits.length > 0) {
              setLists(loadedLists);
              setTasks(loadedTasks);
              setHabits(loadedHabits);
              setUiState(loadedUiState);
            }
            if (loadedDefaultListId !== undefined && loadedDefaultListId !== null) {
              setDefaultListIdState(loadedDefaultListId);
            }
            dataLoadedRef.current = true;
            setIsFetching(false);
            setupRealtimeSubscription(foundSession.user.id);
            logger.info('OAuth callback: Complete', { lists: loadedLists.length, tasks: loadedTasks.length }, 'useAuth');
          }
        } catch (error) {
          logger.error('OAuth callback: loadData failed', error, 'useAuth');
          if (mounted && cached) {
            dataLoadedRef.current = true;
            setIsFetching(false);
            setupRealtimeSubscription(foundSession.user.id);
          } else if (mounted) {
            setIsFetching(false);
          }
        }

        return;
      }

      const { data: { session }, error } = await supabase.auth.getSession();

      if (error || !session?.user) {
        logger.error('getSession error or no session user', error, 'useAuth');
        if (mounted) {
          // Явно очищаем состояние авторизации и realtime
          setUser(null);
          userRef.current = null;
          sessionRef.current = null;
          cleanupRealtimeSubscription();
          setIsFetching(false);
        }
        return;
      }

      // Use this for the rest of the flow; may be updated after refresh when token was expired
      let effectiveSession = session;

      // CRITICAL FIX: Verify session is still valid by checking token expiration
      // This prevents using expired sessions that might still be in storage
      if (session.expires_at) {
        const expiresAt = session.expires_at * 1000; // Convert to milliseconds
        const now = Date.now();
        const timeUntilExpiry = expiresAt - now;
        
        // If token expires in less than 5 minutes, try to refresh it
        if (timeUntilExpiry < 5 * 60 * 1000 && timeUntilExpiry > 0) {
          logger.debug('Session token expiring soon, attempting refresh', { 
            expiresIn: Math.round(timeUntilExpiry / 1000) + 's' 
          }, 'useAuth');
          try {
            const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession(session);
            if (refreshError) {
              logger.error('Failed to refresh expiring session', refreshError, 'useAuth');
              // If refresh fails, clear session and logout
              if (mounted) {
                setUser(null);
                userRef.current = null;
                sessionRef.current = null;
                cleanupRealtimeSubscription();
                setIsFetching(false);
              }
              return;
            }
            if (refreshData?.session) {
              effectiveSession = refreshData.session;
              sessionRef.current = refreshData.session;
              ensureUserProfile(refreshData.session.user);
              const appUser = mapSupabaseUserToAppUser(refreshData.session.user);
              setUser(appUser);
              userRef.current = appUser;
              logger.debug('Session refreshed successfully', { userId: appUser.id }, 'useAuth');
            }
          } catch (refreshErr) {
            logger.error('Error during session refresh', refreshErr, 'useAuth');
            // If refresh fails, clear session and logout
            if (mounted) {
              setUser(null);
              userRef.current = null;
              sessionRef.current = null;
              cleanupRealtimeSubscription();
              setIsFetching(false);
            }
            return;
          }
        } else if (timeUntilExpiry <= 0) {
          // Token already expired - try refresh once before clearing (fixes "daily logout" on mobile)
          logger.warn('Session token already expired, attempting refresh before clearing', {
            expiredBy: Math.round(-timeUntilExpiry / 1000) + 's'
          }, 'useAuth');
          try {
            const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession(session);
            if (!refreshError && refreshData?.session?.user) {
              effectiveSession = refreshData.session;
              sessionRef.current = refreshData.session;
              ensureUserProfile(refreshData.session.user);
              const appUser = mapSupabaseUserToAppUser(refreshData.session.user);
              if (mounted) {
                setUser(appUser);
                userRef.current = appUser;
              }
              logger.info('Session restored after refresh (was expired)', { userId: appUser.id }, 'useAuth');
            } else {
              if (refreshError) {
                logger.error('Failed to refresh expired session', refreshError, 'useAuth');
              }
              if (mounted) {
                setUser(null);
                userRef.current = null;
                sessionRef.current = null;
                cleanupRealtimeSubscription();
                setIsFetching(false);
              }
              return;
            }
          } catch (refreshErr) {
            logger.error('Error during expired session refresh', refreshErr, 'useAuth');
            if (mounted) {
              setUser(null);
              userRef.current = null;
              sessionRef.current = null;
              cleanupRealtimeSubscription();
              setIsFetching(false);
            }
            return;
          }
        }
      }

      // На этом этапе effectiveSession.user гарантированно есть
      sessionRef.current = effectiveSession;
      ensureUserProfile(effectiveSession.user);
      const appUser = mapSupabaseUserToAppUser(effectiveSession.user);

      if (mounted) {
        setUser(appUser);
        userRef.current = appUser;
      }

      // Загружаем кэш (свежий и устаревший) для использования как fallback
      const cached = loadFromCache(effectiveSession.user.id, false); // requireFresh = false - загружаем любой кэш
      const freshCached = cached && cached.isFresh ? cached : null;

      // Если есть свежий кэш - показываем сразу, но всё равно обновляем в фоне
      if (freshCached && mounted) {
        setLists(freshCached.lists);
        setTasks(freshCached.tasks);
        restoreCachedHabits(freshCached);
        setUiState(freshCached.uiState || defaultUiState);
        // Update notification reminders after loading from cache
        updateAllTaskReminders(freshCached.tasks).catch(err => {
          logger.error('Error updating task reminders', err, 'useAuth');
        });
        dataLoadedRef.current = true;
        setIsFetching(false);
      } else if (cached && !cached.isFresh) {
        // Кэш устарел - показываем его как fallback, но обновим свежими данными
        setLists(cached.lists);
        setTasks(cached.tasks);
        restoreCachedHabits(cached);
        setUiState(cached.uiState || defaultUiState);
        // Update notification reminders after loading from cache
        updateAllTaskReminders(cached.tasks).catch(err => {
          logger.error('Error updating task reminders', err, 'useAuth');
        });
        dataLoadedRef.current = true;
        setIsFetching(false); // Cached tasks can be shown while server data refreshes
      } else {
        // Нет кэша - показываем индикатор загрузки
        setIsFetching(true);
      }

      // Всегда загружаем свежие данные с сервера
      try {
        const { lists: loadedLists, tasks: loadedTasks, habits: loadedHabits, uiState: loadedUiState, defaultListId: loadedDefaultListId } = await loadData(effectiveSession.user.id);

        if (mounted) {
          // Всегда обновляем свежими данными, если они есть
          if (loadedLists.length > 0 || loadedTasks.length > 0 || loadedHabits.length > 0) {
            setLists(loadedLists);
            setTasks(loadedTasks);
            setHabits(loadedHabits);
            setUiState(loadedUiState);
            // Update notification reminders after loading tasks
            updateAllTaskReminders(loadedTasks, loadedLists).catch(err => {
              logger.error('Error updating task reminders', err, 'useAuth');
            });
          } else if (cached) {
            // Если свежих данных нет, но есть кэш (свежий или устаревший) - оставляем кэш
            // Данные уже установлены выше, если был кэш
          }
          // Загружаем defaultListId из сервера (может быть null, что тоже валидно)
          if (loadedDefaultListId !== undefined) {
            setDefaultListIdState(loadedDefaultListId);
          }
          dataLoadedRef.current = true;

          setupRealtimeSubscription(effectiveSession.user.id);
          setIsFetching(false);
        }
      } catch (error) {
        logger.error('initialize: loadData failed', error, 'useAuth');
        if (mounted) {
          // Если загрузка не удалась, используем кэш как fallback (даже устаревший)
          if (cached) {
            // The snapshot is already displayed; do not roll back local edits.
            // Update notification reminders after loading from cache
            updateAllTaskReminders(cached.tasks).catch(err => {
              logger.error('Error updating task reminders', err, 'useAuth');
            });
            dataLoadedRef.current = true;
          }
          setupRealtimeSubscription(effectiveSession.user.id);
          setIsFetching(false);
        }
      }
    };

    // CRITICAL: Set up onAuthStateChange BEFORE calling initialize
    // This ensures we catch INITIAL_SESSION and SIGNED_IN events properly
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) {
        return;
      }

      // Token refresh failed — transient; keep local data and in-memory state (CR-4).
      if (event === 'TOKEN_REFRESHED' && !session) {
        logger.warn(
          'Token refresh failed — keeping local data until explicit sign-out',
          { userId: userRef.current?.id },
          'useAuth'
        );
        sessionRef.current = null;
        cleanupRealtimeSubscription();
        setIsFetching(false);
        return;
      }

      // Handle INITIAL_SESSION - if session exists, treat it like SIGNED_IN
      if (event === 'INITIAL_SESSION') {
        // Check if this is an OAuth callback
        const hash = window.location.hash;
        const isOAuthCallback = hash.includes('access_token') || hash.includes('type=recovery');

        if (isOAuthCallback && !session?.user) {
          logger.debug('INITIAL_SESSION: OAuth callback detected but no session yet, trying to set session explicitly', undefined, 'useAuth');

          // Try to explicitly set session from URL hash
          try {
            let hashWithoutHash = hash.startsWith('#') ? hash.substring(1) : hash;

            // CRITICAL FIX: Handle double hash format like #tasks#access_token=...
            const secondHashIndex = hashWithoutHash.indexOf('#');
            if (secondHashIndex !== -1) {
              // Extract only the part after the second #
              hashWithoutHash = hashWithoutHash.substring(secondHashIndex + 1);
            }

            const hashParams = new URLSearchParams(hashWithoutHash);
            const accessToken = hashParams.get('access_token');
            const refreshToken = hashParams.get('refresh_token');

            if (accessToken && refreshToken) {
              // CRITICAL: Try setSession multiple times if needed
              let sessionSetSuccessfully = false;
              let newSession: Session | null = null;

              for (let attempt = 1; attempt <= 3; attempt++) {
                const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                });

                if (sessionError) {
                  logger.error(`INITIAL_SESSION: Error setting session (attempt ${attempt})`, sessionError, 'useAuth');
                  if (attempt === 3) {
                    // Wait for SIGNED_IN event
                    return;
                  }
                  await new Promise(resolve => setTimeout(resolve, 200));
                  continue;
                } else if (sessionData?.session?.user) {
                  // CRITICAL: Verify session is actually set by calling getSession() multiple times
                  let verified = false;
                  for (let verifyAttempt = 1; verifyAttempt <= 3; verifyAttempt++) {
                    await new Promise(resolve => setTimeout(resolve, 100 * verifyAttempt));

                    const { data: { session: verifySession }, error: verifyError } = await supabase.auth.getSession();
                    if (verifyError) {
                      logger.error(`INITIAL_SESSION: Error verifying session (attempt ${verifyAttempt})`, verifyError, 'useAuth');
                    } else if (verifySession?.user) {
                      newSession = verifySession; // Use verified session
                      verified = true;

                      // Double-check: verify session is persisted
                      const { data: { session: doubleCheckSession } } = await supabase.auth.getSession();
                      if (doubleCheckSession?.user?.id === verifySession.user.id) {
                        sessionSetSuccessfully = true;
                        break;
                      }
                    }
                  }

                  if (verified) {
                    break;
                  } else {
                    newSession = sessionData.session; // Fallback to setSession result
                    sessionSetSuccessfully = true;
                    break;
                  }
                } else {
                  if (attempt === 3) {
                    // Wait for SIGNED_IN event
                    return;
                  }
                }
              }

              if (sessionSetSuccessfully && newSession?.user) {
                sessionRef.current = newSession;
                const appUser = mapSupabaseUserToAppUser(newSession.user);
                setUser(appUser);
                userRef.current = appUser;

                // CRITICAL: Only clean up URL AFTER confirming session is fully established
                // CRITICAL FIX for PWA/mobile: Wait longer to ensure session is persisted
                const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
                const waitTime = isMobile ? 800 : 500; // Longer wait on mobile for PWA
                await new Promise(resolve => setTimeout(resolve, waitTime));

                // Multiple verification checks before cleaning URL
                const maxChecks = isMobile ? 8 : 5;
                let sessionStillValid = false;
                let lastValidSession: Session | null = null;
                for (let check = 1; check <= maxChecks; check++) {
                  const { data: { session: verifySession }, error: verifyError } = await supabase.auth.getSession();
                  if (verifyError) {
                    logger.error(`INITIAL_SESSION: Error verifying session (check ${check})`, verifyError, 'useAuth');
                    await new Promise(resolve => setTimeout(resolve, isMobile ? 200 : 150));
                    continue;
                  }
                  if (verifySession?.user?.id === newSession.user.id) {
                    // CRITICAL: Verify token is not expired
                    if (verifySession.expires_at) {
                      const expiresAt = verifySession.expires_at * 1000;
                      const now = Date.now();
                      if (expiresAt <= now) {
                        logger.error('INITIAL_SESSION: Session token already expired!', undefined, 'useAuth');
                        break;
                      }
                    }
                    sessionStillValid = true;
                    lastValidSession = verifySession;
                    break;
                  } else {
                    await new Promise(resolve => setTimeout(resolve, isMobile ? 200 : 150));
                  }
                }

                if (!sessionStillValid || !lastValidSession) {
                  logger.error('INITIAL_SESSION: Session lost or invalid after processing!', undefined, 'useAuth');
                  if (mounted) {
                    setUser(null);
                    userRef.current = null;
                    sessionRef.current = null;
                    setIsFetching(false);
                  }
                  return;
                }

                // Update sessionRef with verified session
                sessionRef.current = lastValidSession;

                // Final verification before cleaning URL - with additional delay on mobile
                await new Promise(resolve => setTimeout(resolve, isMobile ? 300 : 200));
                const { data: { session: finalCheck }, error: finalError } = await supabase.auth.getSession();
                if (finalError) {
                  logger.error('INITIAL_SESSION: Error in final verification', finalError, 'useAuth');
                  if (mounted) {
                    setUser(null);
                    userRef.current = null;
                    sessionRef.current = null;
                    setIsFetching(false);
                  }
                  return;
                }
                if (finalCheck?.user?.id === newSession.user.id) {
                  // CRITICAL: Verify token is still valid
                  if (finalCheck.expires_at) {
                    const expiresAt = finalCheck.expires_at * 1000;
                    const now = Date.now();
                    if (expiresAt <= now) {
                      logger.error('INITIAL_SESSION: Final session token expired!', undefined, 'useAuth');
                      if (mounted) {
                        setUser(null);
                        userRef.current = null;
                        sessionRef.current = null;
                        setIsFetching(false);
                      }
                      return;
                    }
                  }
                  if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery')) {
                    window.history.replaceState({}, '', viewUrl('tasks', unifiedHomeEnabled()));
                    logger.debug('INITIAL_SESSION: URL cleaned successfully', { userId: finalCheck.user.id }, 'useAuth');
                  }
                } else {
                  logger.warn('INITIAL_SESSION: Final verification failed, keeping URL hash', undefined, 'useAuth');
                }

                // Load data
                const cached = loadFromCache(newSession.user.id, false);
                const freshCached = cached && cached.isFresh ? cached : null;

                if (freshCached && mounted) {
                  setLists(freshCached.lists);
                  setTasks(freshCached.tasks);
                  restoreCachedHabits(freshCached);
                  setUiState(freshCached.uiState || defaultUiState);
                  updateAllTaskReminders(freshCached.tasks).catch(err => {
                    logger.error('Error updating task reminders', err, 'useAuth');
                  });
                  dataLoadedRef.current = true;
                  setIsFetching(false);
                } else if (cached && !cached.isFresh) {
                  setLists(cached.lists);
                  setTasks(cached.tasks);
                  restoreCachedHabits(cached);
                  setUiState(cached.uiState || defaultUiState);
                  updateAllTaskReminders(cached.tasks).catch(err => {
                    logger.error('Error updating task reminders', err, 'useAuth');
                  });
                  dataLoadedRef.current = true;
                  setIsFetching(false);
                } else if (!dataLoadedRef.current) {
                  setIsFetching(true);
                }

                try {
                  const { lists: loadedLists, tasks: loadedTasks, habits: loadedHabits, uiState: loadedUiState, defaultListId: loadedDefaultListId } = await loadData(newSession.user.id);
                  if (mounted) {
                    if (loadedLists.length > 0 || loadedTasks.length > 0 || loadedHabits.length > 0) {
                      logger.debug('INITIAL_SESSION: Fresh data loaded, updating state', undefined, 'useAuth');
                      setLists(loadedLists);
                      setTasks(loadedTasks);
                      setHabits(loadedHabits);
                      setUiState(loadedUiState);
                    } else if (cached) {
                    }
                    if (loadedDefaultListId !== undefined) {
                      setDefaultListIdState(loadedDefaultListId);
                    }
                    dataLoadedRef.current = true;
                    setIsFetching(false);

                    setupRealtimeSubscription(newSession.user.id);
                  }
                } catch (error) {
                  logger.error('INITIAL_SESSION: loadData failed', error, 'useAuth');
                  if (mounted && cached) {
                    dataLoadedRef.current = true;
                    setIsFetching(false);
                    setupRealtimeSubscription(newSession.user.id);
                  } else if (mounted) {
                    setIsFetching(false);
                  }
                }

                return; // Don't process again below
              } else {
                return;
              }
            } else {
              return;
            }
          } catch (parseError) {
            logger.error('INITIAL_SESSION: Error parsing URL hash', parseError, 'useAuth');
            return;
          }
        }

        if (session?.user) {
          if (isOAuthCallback) {
            const cleanUrl = viewUrl('tasks', unifiedHomeEnabled());
            window.history.replaceState({}, '', cleanUrl);
            logger.debug('URL cleaned to', cleanUrl, 'useAuth');
          }

          sessionRef.current = session;
          ensureUserProfile(session.user);
          const appUser = mapSupabaseUserToAppUser(session.user);
          setUser(appUser);
          userRef.current = appUser;

          // Load data (same logic as SIGNED_IN)
          const cached = loadFromCache(session.user.id, false);
          const freshCached = cached && cached.isFresh ? cached : null;

          // ALWAYS show cache immediately if available (fresh or stale) for instant display
          if (cached && mounted) {
            if (freshCached) {
              logger.debug('INITIAL_SESSION: Using fresh cache for instant display', undefined, 'useAuth');
            } else {
              logger.debug('INITIAL_SESSION: Using stale cache for instant display (will refresh in background)', undefined, 'useAuth');
            }
            setLists(cached.lists);
            setTasks(cached.tasks);
            restoreCachedHabits(cached);
            setUiState(cached.uiState || defaultUiState);
            updateAllTaskReminders(cached.tasks, cached.lists).catch(err => {
              logger.error('Error updating task reminders', err, 'useAuth');
            });
            dataLoadedRef.current = true;
            setIsFetching(false); // Show data immediately
          } else if (!dataLoadedRef.current) {
            setIsFetching(true);
          }

          // On normal launch initialize() loads once getSession has resolved.
          // Return from the auth event first: awaiting database calls here can hold
          // the auth lock that those same requests need.
          if (!isOAuthCallback) return;

          // Only load data if not already loading
          if (!isLoadingDataRef.current) {
            try {
              const { lists: loadedLists, tasks: loadedTasks, habits: loadedHabits, uiState: loadedUiState, defaultListId: loadedDefaultListId } = await loadData(session.user.id);
              if (mounted) {
                if (loadedLists.length > 0 || loadedTasks.length > 0 || loadedHabits.length > 0) {
                  logger.debug('INITIAL_SESSION: Fresh data loaded, updating state', undefined, 'useAuth');
                  setLists(loadedLists);
                  setTasks(loadedTasks);
                  setHabits(loadedHabits);
                  setUiState(loadedUiState);
                } else if (cached) {
                }
                if (loadedDefaultListId !== undefined) {
                  setDefaultListIdState(loadedDefaultListId);
                }
                dataLoadedRef.current = true;
                setIsFetching(false);
                logger.info('INITIAL_SESSION: Complete', { lists: loadedLists.length, tasks: loadedTasks.length }, 'useAuth');

                setupRealtimeSubscription(session.user.id);
              }
            } catch (error) {
              logger.error('INITIAL_SESSION: loadData failed', error, 'useAuth');
              if (mounted && cached) {
                dataLoadedRef.current = true;
                setIsFetching(false);
                setupRealtimeSubscription(session.user.id);
              } else if (mounted) {
                setIsFetching(false);
              }
            }
          } else {
            logger.debug('INITIAL_SESSION: loadData already in progress, skipping duplicate call', undefined, 'useAuth');
          }
        } else {
          logger.debug('INITIAL_SESSION: No session, user not logged in', undefined, 'useAuth');
        }
        return;
      }

      if (event === 'SIGNED_IN' && session?.user) {
        logger.debug('SIGNED_IN: Processing', { userId: session.user.id, email: session.user.email }, 'useAuth');
        logger.debug('SIGNED_IN: Current URL hash', window.location.hash.substring(0, 100), 'useAuth');
        logger.debug('SIGNED_IN: Current user state', { hasUser: !!userRef.current, userId: userRef.current?.id }, 'useAuth');
        logger.debug('SIGNED_IN: Session details', {
          hasSession: !!session,
          hasUser: !!session?.user,
          userId: session?.user?.id,
          email: session?.user?.email
        }, 'useAuth');

        // If user is already set, this might be a duplicate event - check if we need to process
        if (userRef.current?.id === session.user.id) {
          logger.debug('SIGNED_IN: User already set with same ID, might be duplicate event. Checking if data is loaded', undefined, 'useAuth');
          // Check if we have data (from cache or loaded)
          const hasData = (listsRef.current.length > 0 || tasksRef.current.length > 0) || dataLoadedRef.current;
          if (hasData || isLoadingDataRef.current) {
            logger.debug('SIGNED_IN: Data already loaded or loading, skipping duplicate processing', {
              hasData,
              dataLoaded: dataLoadedRef.current,
              isLoading: isLoadingDataRef.current,
              listsCount: listsRef.current.length,
              tasksCount: tasksRef.current.length
            }, 'useAuth');
            // Still clean up URL if needed
            if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery')) {
              logger.debug('Cleaning up OAuth hash from URL (duplicate event)', undefined, 'useAuth');
              window.history.replaceState({}, '', viewUrl('tasks', unifiedHomeEnabled()));
            }
            return;
          }
          logger.debug('SIGNED_IN: User set but no data yet, continuing with data load', undefined, 'useAuth');
        }

        // Clean up OAuth hash from URL immediately
        if (window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery')) {
          logger.debug('Cleaning up OAuth hash from URL', undefined, 'useAuth');
          const cleanUrl = viewUrl('tasks', unifiedHomeEnabled());
          window.history.replaceState({}, '', cleanUrl);
          logger.debug('URL cleaned to', cleanUrl, 'useAuth');
        }

        sessionRef.current = session;
        ensureUserProfile(session.user);
        const appUser = mapSupabaseUserToAppUser(session.user);
        setUser(appUser);
        userRef.current = appUser;

        logger.debug('SIGNED_IN: User set, loading data', undefined, 'useAuth');

        // Загружаем кэш (свежий и устаревший) для использования как fallback
        const cached = loadFromCache(session.user.id, false); // requireFresh = false - загружаем любой кэш
        const freshCached = cached && cached.isFresh ? cached : null;

        logger.debug('SIGNED_IN: Cache check', {
          hasCache: !!cached,
          isFresh: !!freshCached,
          listsCount: cached?.lists?.length || 0,
          tasksCount: cached?.tasks?.length || 0
        }, 'useAuth');

        // ALWAYS show cache immediately if available (fresh or stale) for instant display
        if (cached && mounted) {
          if (freshCached) {
            logger.debug('SIGNED_IN: Using fresh cache for instant display', { lists: cached.lists.length, tasks: cached.tasks.length }, 'useAuth');
          } else {
            logger.debug('SIGNED_IN: Using stale cache for instant display (will refresh in background)', { lists: cached.lists.length, tasks: cached.tasks.length }, 'useAuth');
          }
          setLists(cached.lists);
          setTasks(cached.tasks);
          restoreCachedHabits(cached);
          // Update notification reminders after loading from cache
          updateAllTaskReminders(cached.tasks, cached.lists).catch(err => {
            logger.error('Error updating task reminders', err, 'useAuth');
          });
          setUiState(cached.uiState || defaultUiState);
          dataLoadedRef.current = true;
          setIsFetching(false); // Show data immediately
        } else {
          logger.debug('SIGNED_IN: No cache available, will load from server', undefined, 'useAuth');
          if (!dataLoadedRef.current) {
            setIsFetching(true);
          }
        }

        // CRITICAL FIX: Don't load data from SIGNED_IN handler
        // The initialize() function already handles data loading after setSession()
        // SIGNED_IN is fired DURING setSession(), so session is not ready yet
        // We only set the user here, and let initialize() handle data loading

        // Just set up realtime subscription if we have cache
        if (cached && mounted) {
          setupRealtimeSubscription(session.user.id);
        }

        // Cold native OAuth returns after initialize() without a session.
        if (isNativeTodolnik) scheduleNativePostLoginHydration(session.user.id);

      } else if (event === 'TOKEN_REFRESHED' && session) {
        // CRITICAL FIX: Update both sessionRef and user state when token is refreshed
        // This ensures user state stays in sync with session
        sessionRef.current = session;
        if (session.user) {
          ensureUserProfile(session.user);
          const appUser = mapSupabaseUserToAppUser(session.user);
          setUser(appUser);
          userRef.current = appUser;
          logger.debug('TOKEN_REFRESHED: Session and user updated', { userId: appUser.id }, 'useAuth');
        }

      } else if (event === 'SIGNED_OUT') {
        if (isLoggingOutRef.current) {
          return;
        }
        await finalizeLocalSignOut(userRef.current?.id);
      }
    });

    // NOW call initialize after onAuthStateChange is set up
    logger.debug('Setting up onAuthStateChange complete, calling initialize', undefined, 'useAuth');
    initialize();

    const safetyTimer = setTimeout(() => {
      if (mounted) {
        setIsFetching(false);
      }
    }, 10000);

    return () => {
      mounted = false;
      clearTimeout(safetyTimer);
      if (nativeHydrationTimer !== null) clearTimeout(nativeHydrationTimer);
      subscription.unsubscribe();
      cleanupRealtimeSubscription();
    };
  }, [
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
    finalizeLocalSignOut,
  ]);

  /**
   * Sign in with Google OAuth
   */
  const signInWithGoogle = useCallback(async () => {
    if (isNativeTodolnik) return signInWithGoogleOnAndroid();
    logger.debug('AUTH FIX v2 - signInWithGoogle called', undefined, 'useAuth');
    logger.debug('signInWithGoogle', undefined, 'useAuth');
    logger.debug('Current location', window.location.href, 'useAuth');
    logger.debug('Current origin', window.location.origin, 'useAuth');

    // For PWA: use full URL with hash to ensure OAuth callback works correctly
    // CRITICAL: Always use current origin, not hardcoded URL
    let redirectTo = window.location.origin + window.location.pathname + '#tasks';
    logger.debug('AUTH FIX v2 - redirectTo', redirectTo, 'useAuth');
    logger.debug('redirectTo', redirectTo, 'useAuth');
    logger.debug('redirectTo will be used for OAuth callback', undefined, 'useAuth');

    try {
      // CRITICAL FIX: For PWA, ensure we use the correct redirect URL
      // Use full URL with origin to avoid issues with PWA scope
      const currentUrl = new URL(window.location.href);
      const redirectToUrl = new URL(redirectTo, window.location.origin);
      
      // Ensure redirect URL uses the same origin as current page
      if (redirectToUrl.origin !== currentUrl.origin) {
        logger.warn('signInWithGoogle: Redirect URL origin mismatch, using current origin', {
          redirectTo,
          currentOrigin: currentUrl.origin,
          redirectOrigin: redirectToUrl.origin
        }, 'useAuth');
        redirectTo = `${currentUrl.origin}${currentUrl.pathname}#tasks`;
      }

      const { data: _oauthData, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account', // CRITICAL FIX: Always show account selection to avoid cached auth issues
          },
          // CRITICAL FIX: Don't skip browser redirect in PWA - let Supabase handle it
          skipBrowserRedirect: false,
        }
      });

      if (error) {
        logger.error('signInWithGoogle error', error, 'useAuth');
        return { error };
      }
      return { error: null };
    } catch (err) {
      logger.error('signInWithGoogle failed', err, 'useAuth');
      return { error: err };
    }
  }, []);

  /**
   * Logout user
   */
  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    const userId = userRef.current?.id;

    try {
      // supabase-js defaults to 'global', which ends the user's sessions on every device.
      await supabase.auth.signOut({ scope: 'local' });
    } catch (err) {
      logger.error('logout failed', err, 'useAuth');
    } finally {
      await finalizeLocalSignOut(userId);
      setIsLoggingOut(false);
    }
  }, [userRef, finalizeLocalSignOut]);

  return {
    user,
    isFetching,
    initialDataStatus: dataState?.userId === user?.id ? dataState?.status ?? 'loading' : 'loading',
    hasDataSnapshot: !!user && dataState?.userId === user.id && dataState.hasSnapshot,
    isLoggingOut,
    signInWithGoogle,
    logout,
    setUser,
  };
};

