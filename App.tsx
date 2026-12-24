import SnackbarHost from './components/feed/snackbar';
import type { HomeItem } from './utils/unifiedHome';
import { useAppSettings } from './utils/appSettings';
import { useEveningCheckin } from './utils/useEveningCheckin';
import { normalizeHomeView, persistentView, readLocationView, readRestorableView, resolveStartupView, viewUrl } from './utils/navigation';
import { useDesktopLayout } from './utils/useDesktopLayout';
import type { HabitCompletionAction } from './utils/habitProgress';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useStore } from './context/AppContext';
import { View, Task, SubTask, Habit } from './types';
import { saveScrollPosition, getScrollPosition } from './utils/scrollPosition';
import { logger } from './utils/logger';

// Components
import BarColor from './components/BarColor';
import Header from './components/Header';
import BottomNav from './components/BottomNav';

// Screens
import TasksScreen from './screens/TasksScreen';
import ListsScreen from './screens/ListsScreen';
import HabitsScreen from './screens/HabitsScreen';
import AddTaskScreen from './screens/AddTaskScreen';
import AddHabitScreen from './screens/AddHabitScreen';
import type { HabitIdea } from './components/start/starters';
import type { HabitForm } from './components/editor/habitForm';
import type { TaskForm } from './components/editor/taskForm';
import { holdsBack, holdsHashChange } from './utils/leaveGuard';
import ProfileScreen from './screens/ProfileScreen';
import ListDetailScreen from './screens/ListDetailScreen';
import EditSubtaskScreen from './screens/EditSubtaskScreen';
import WelcomeScreen from './screens/WelcomeScreen';
import LandingScreen from './landing/LandingScreen';

const appLogoUrl = new URL('./icons/Logo.png', import.meta.url).href;

const toLocalISOString = (date: Date) => {
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getToday = () => toLocalISOString(new Date());


// A beautiful, minimalistic loading screen in Material You 3 style
const SplashScreen = () => {
    return (
        <div className="flex flex-col items-center justify-center h-screen bg-background-light dark:bg-background-dark overflow-hidden relative">
            {/* Subtle animated background gradient */}
            <div className="absolute inset-0 opacity-[0.03] dark:opacity-[0.05]">
                <div
                    className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-primary-light dark:bg-primary-dark blur-3xl"
                    style={{
                        animation: 'float 6s ease-in-out infinite'
                    }}
                ></div>
                <div
                    className="absolute bottom-1/4 right-1/4 w-96 h-96 rounded-full bg-secondary-light dark:bg-secondary-dark blur-3xl"
                    style={{
                        animation: 'float 8s ease-in-out infinite',
                        animationDelay: '2s'
                    }}
                ></div>
            </div>

            {/* Main content */}
            <div className="relative z-10 flex flex-col items-center">
                {/* Animated logo container */}
                <div className="relative mb-8">
                    {/* Pulsing glow rings */}
                    <div
                        className="absolute inset-0 rounded-3xl bg-primary-light dark:bg-primary-dark opacity-10"
                        style={{
                            animation: 'pulse-ring 2s ease-in-out infinite',
                            transform: 'scale(1.3)',
                            filter: 'blur(8px)'
                        }}
                    ></div>
                    <div
                        className="absolute inset-0 rounded-3xl bg-primary-light dark:bg-primary-dark opacity-15"
                        style={{
                            animation: 'pulse-ring 2s ease-in-out infinite',
                            animationDelay: '0.5s',
                            transform: 'scale(1.2)',
                            filter: 'blur(6px)'
                        }}
                    ></div>

                    {/* Main logo container with subtle rotation */}
                    <div
                        className="relative flex h-20 w-20 items-center justify-center"
                        style={{
                            animation: 'logo-float 3s ease-in-out infinite'
                        }}
                    >
                        <img src={appLogoUrl} alt="" className="h-full w-full object-contain drop-shadow-md dark:drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]" />
                    </div>
                </div>

                {/* App name with fade-in animation */}
                <h1
                    className="text-display-medium font-bold text-primary-light dark:text-primary-dark mb-6 tracking-tight"
                    style={{
                        animation: 'fade-in-up 0.8s ease-out forwards',
                        opacity: 0
                    }}
                >
                    todolnik
                </h1>

                {/* Minimalistic loading indicator - Material You 3 style */}
                <div className="flex items-center gap-1.5">
                    <div
                        className="w-2 h-2 rounded-full bg-primary-light dark:bg-primary-dark"
                        style={{
                            animation: 'loading-dot 1.4s ease-in-out infinite',
                            animationDelay: '0s'
                        }}
                    ></div>
                    <div
                        className="w-2 h-2 rounded-full bg-primary-light dark:bg-primary-dark"
                        style={{
                            animation: 'loading-dot 1.4s ease-in-out infinite',
                            animationDelay: '0.2s'
                        }}
                    ></div>
                    <div
                        className="w-2 h-2 rounded-full bg-primary-light dark:bg-primary-dark"
                        style={{
                            animation: 'loading-dot 1.4s ease-in-out infinite',
                            animationDelay: '0.4s'
                        }}
                    ></div>
                </div>
            </div>

            {/* Custom animations */}
            <style>{`
                @keyframes float {
                    0%, 100% { 
                        transform: translate(0, 0) scale(1);
                        opacity: 0.03;
                    }
                    50% { 
                        transform: translate(20px, -20px) scale(1.1);
                        opacity: 0.05;
                    }
                }
                
                @keyframes pulse-ring {
                    0%, 100% { 
                        opacity: 0.1;
                        transform: scale(1.2);
                    }
                    50% { 
                        opacity: 0.2;
                        transform: scale(1.3);
                    }
                }
                
                @keyframes logo-float {
                    0%, 100% { 
                        transform: translateY(0) rotate(0deg);
                    }
                    50% { 
                        transform: translateY(-8px) rotate(2deg);
                    }
                }
                
                @keyframes fade-in-up {
                    from { 
                        opacity: 0;
                        transform: translateY(10px);
                    }
                    to { 
                        opacity: 1;
                        transform: translateY(0);
                    }
                }
                
                @keyframes loading-dot {
                    0%, 80%, 100% { 
                        transform: scale(0.8);
                        opacity: 0.4;
                    }
                    40% { 
                        transform: scale(1.2);
                        opacity: 1;
                    }
                }
            `}</style>
        </div>
    );
};

/** Stub restored from localStorage after refresh — only `{ id }`, not an in-flight edit. */
const isTaskEditStub = (task: Partial<Task>): boolean =>
    Boolean(task.id) && !('listId' in task) && !('title' in task);

const isOAuthCallbackActive = (): boolean => {
    const hash = window.location.hash;
    return (
        hash.includes('access_token') ||
        hash.includes('type=recovery') ||
        window.location.href.includes('access_token')
    );
};

const isEditorView = (view: View): boolean => view === 'addTask' || view === 'addHabit';

/** Screens that open over another one on desktop. */
const isOverlayView = (view: View): boolean => isEditorView(view) || view === 'profile';

/** The screen that stays visible behind a desktop window (editor or settings). */
const readEditorBase = (state: { editorBase?: unknown } | null): View => {
    const base = state?.editorBase;
    return base === 'lists' || base === 'habits' || base === 'listDetail' ? base : 'tasks';
};

const isAuthProtectedView = (currentView: View, detailListId: string | null): boolean =>
    currentView === 'addTask' ||
    currentView === 'addHabit' ||
    currentView === 'tasks' ||
    currentView === 'lists' ||
    currentView === 'habits' ||
    (currentView === 'listDetail' && detailListId != null);

type AuthGateState = 'ok' | 'wait' | View;

function App() {
    const { user, isFetching, tasks, lists, habits, toggleHabitCompletion, updateGoalProgress, deleteHabit, updateHabitOrder, updateHabit } = useStore();
    // Subscribing here also redraws the home screen when the week start changes.
    const { unified } = useAppSettings();
    useEveningCheckin(tasks, habits, lists, user?.id, !isFetching);
    const [view, setView] = useState<View>(() =>
        resolveStartupView(window.location.hash, localStorage.getItem('lastView'), unified)
    );
    const desktop = useDesktopLayout();
    const [editorBase, setEditorBase] = useState<View>(() => readEditorBase(window.history.state));
    const [taskToEdit, setTaskToEdit] = useState<Partial<Task> | null>(() => {
        // Try to restore taskToEdit from localStorage on initial load
        const savedTaskId = localStorage.getItem('editingTaskId');
        if (savedTaskId) {
            // Return a minimal task object with just the ID - the actual task will be loaded from tasks
            return { id: savedTaskId } as Partial<Task>;
        }
        return null;
    });
    const [habitToEdit, setHabitToEdit] = useState<Partial<Habit> | null>(null);
    /** Both forms of a new item, once the user has switched between task and habit. */
    const [drafts, setDrafts] = useState<{ task?: Partial<TaskForm>; habit?: Partial<HabitForm> }>({});
    useEffect(() => { if (!isEditorView(view)) setDrafts({}); }, [view]);
    /** Tracks which task id was hydrated from store (CR-6 — avoid overwriting in-flight edits). */
    const taskToEditHydratedIdRef = useRef<string | null>(null);
    const [habitsCurrentDate, setHabitsCurrentDate] = useState<string>(() => {
        const saved = localStorage.getItem('habitsCurrentDate');
        return saved || getToday();
    });

    // Hydrate taskToEdit once after page refresh (stub with id only).
    // Do NOT replace taskToEdit on every tasks[] update — that wipes in-flight edits (CR-6).
    useEffect(() => {
        if (!taskToEdit?.id) {
            taskToEditHydratedIdRef.current = null;
            if (!taskToEdit && localStorage.getItem('editingTaskId')) {
                localStorage.removeItem('editingTaskId');
            }
            return;
        }

        if (tasks.length === 0) return;

        const currentTask = tasks.find((t) => t.id === taskToEdit.id);
        if (!currentTask) {
            logger.warn('Task to edit not found in tasks array', { taskId: taskToEdit.id }, 'App');
            localStorage.removeItem('editingTaskId');
            setTaskToEdit(null);
            taskToEditHydratedIdRef.current = null;
            return;
        }

        if (taskToEditHydratedIdRef.current === taskToEdit.id) {
            return;
        }

        if (isTaskEditStub(taskToEdit)) {
            logger.debug('Hydrating taskToEdit from store after refresh', { taskId: taskToEdit.id }, 'App');
            setTaskToEdit(currentTask);
        }

        taskToEditHydratedIdRef.current = taskToEdit.id;
    }, [tasks, taskToEdit?.id]);

    const [subtaskToEdit, setSubtaskToEdit] = useState<{ subtask: SubTask; taskId: string } | null>(null);
    const [listDetailId, setListDetailId] = useState<string | null>(null);
    const [listIdToEditOnLists, setListIdToEditOnLists] = useState<string | null>(null);
    const handleConsumedEditListId = React.useCallback(() => setListIdToEditOnLists(null), []);
    // Initialize currentDate from localStorage or default to today
    const [currentDate, setCurrentDate] = useState(() => {
        const savedDate = localStorage.getItem('tasksCurrentDate');
        if (savedDate) {
            // Validate that saved date is still relevant
            const today = getToday();
            // If saved date is today or in the future, use it
            // Otherwise use today
            if (savedDate >= today) {
                return savedDate;
            }
        }
        return getToday();
    });
    const previousUserRef = useRef(user);
    const isNavigatingRef = useRef(false); // Prevent infinite loops
    const initializationRef = useRef(false); // Prevent double initialization in StrictMode
    const mainScrollRef = useRef<HTMLElement | null>(null); // Ref for main scroll container
    const pendingScrollRestoreRef = useRef<{ view: View; position: { scrollTop: number; scrollLeft?: number } } | null>(null);
    // OAuth grace period: do not redirect to login for 20s after page load if URL had tokens (fixes "redirect back to login" after Google OAuth on mobile)
    const oauthGracePeriodEndRef = useRef(0);
    /** The signed-out profile page (a sign-in form) was on screen. */
    const signInPageShownRef = useRef(false);

    // Disable browser's automatic scroll restoration to use our custom logic
    useEffect(() => {
        if ('scrollRestoration' in window.history) {
            window.history.scrollRestoration = 'manual';
        }
    }, []);

    // Save scroll position when view is about to change
    // We use a ref to track the previous view and save before it changes
    const previousViewRef = useRef<View>(view);

    useEffect(() => {
        // Save scroll position for the previous view before it changes
        const prevView = previousViewRef.current;
        if (prevView !== view && (prevView === 'tasks' || prevView === 'lists')) {
            // View is changing, save position for the previous view
            let scrollTop = 0;
            let scrollLeft = 0;

            if (prevView === 'tasks') {
                // For tasks, the scroll container is inside TasksScreen, not main
                // Try to find the scroll container in TasksScreen by looking for element with overflow-y-auto
                // The container has classes: px-4 pt-4 flex-1 overflow-y-auto
                const tasksScrollContainer = document.querySelector('div.px-4.pt-4.flex-1.overflow-y-auto') as HTMLElement;
                if (tasksScrollContainer && tasksScrollContainer.scrollTop > 0) {
                    scrollTop = tasksScrollContainer.scrollTop;
                    scrollLeft = tasksScrollContainer.scrollLeft || 0;
                    logger.debug(`useEffect: Saving scroll position for ${prevView} from TasksScreen container before changing to ${view}`, { scrollTop, scrollLeft }, 'App');
                } else {
                    // Fallback: try to get from sessionStorage (should be current from onScroll handler)
                    const saved = getScrollPosition('tasks');
                    if (saved) {
                        scrollTop = saved.scrollTop;
                        scrollLeft = saved.scrollLeft || 0;
                        logger.debug(`useEffect: Using saved position from sessionStorage for ${prevView}`, { scrollTop, scrollLeft }, 'App');
                    } else {
                        logger.debug(`useEffect: Could not find scroll container for ${prevView}`, tasksScrollContainer?.scrollTop, 'App');
                    }
                }
            } else if (prevView === 'lists') {
                // For lists, scroll is on main element
                if (mainScrollRef.current) {
                    scrollTop = mainScrollRef.current.scrollTop;
                    scrollLeft = mainScrollRef.current.scrollLeft || 0;
                    logger.debug(`useEffect: Saving scroll position for ${prevView} from main before changing to ${view}`, { scrollTop, scrollLeft }, 'App');
                } else {
                    // Fallback: try to get from sessionStorage
                    const saved = getScrollPosition('lists');
                    if (saved) {
                        scrollTop = saved.scrollTop;
                        scrollLeft = saved.scrollLeft || 0;
                        logger.debug(`useEffect: Using saved position from sessionStorage for ${prevView}`, { scrollTop, scrollLeft }, 'App');
                    } else {
                        logger.debug(`useEffect: mainScrollRef.current is null, cannot save position for ${prevView}`, undefined, 'App');
                    }
                }
            }

            // Save the position
            if (scrollTop >= 0) {
                saveScrollPosition(prevView, {
                    scrollTop,
                    scrollLeft,
                });
            }
        }
        // Update ref for next change
        previousViewRef.current = view;
    }, [view]);

    // Store scroll handler in ref to avoid recreating it on each render
    const scrollHandlerRef = useRef<(() => void) | null>(null);

    // Set up scroll event listener using addEventListener (more reliable than React onScroll)
    useEffect(() => {
        const scrollElement = mainScrollRef.current;
        if (!scrollElement) {
            logger.debug(`addEventListener setup: scrollElement is null for view ${view}`, undefined, 'App');
            return;
        }

        // Remove old handler if exists
        if (scrollHandlerRef.current) {
            scrollElement.removeEventListener('scroll', scrollHandlerRef.current);
        }

        logger.debug(`addEventListener setup: Adding scroll listener for view ${view}`, undefined, 'App');

        const handleScroll = () => {
            if (view === 'tasks' || view === 'lists') {
                const scrollTop = scrollElement.scrollTop;
                const scrollLeft = scrollElement.scrollLeft || 0;
                // Log every scroll to debug (throttled to every 50px to avoid spam)
                if (scrollTop % 50 < 5) {
                    logger.debug(`addEventListener scroll: Scroll event for ${view}`, scrollTop, 'App');
                }
                // Save immediately to ensure position is always current
                saveScrollPosition(view, {
                    scrollTop,
                    scrollLeft,
                });
            }
        };

        scrollHandlerRef.current = handleScroll;
        scrollElement.addEventListener('scroll', handleScroll, { passive: true });
        logger.debug(`addEventListener setup: Scroll listener added for view ${view}`, undefined, 'App');

        return () => {
            logger.debug(`addEventListener cleanup: Removing scroll listener for view ${view}`, undefined, 'App');
            if (scrollHandlerRef.current) {
                scrollElement.removeEventListener('scroll', scrollHandlerRef.current);
                scrollHandlerRef.current = null;
            }
        };
    }, [view]);

    // Handle OAuth callback and initialize history state on mount
    useEffect(() => {
        // Prevent double execution in React.StrictMode
        if (initializationRef.current) {
            return;
        }
        initializationRef.current = true;

        // Check if this is an OAuth callback (Supabase adds access_token to hash)
        const hash = window.location.hash;
        const hasAccessToken = hash.includes('access_token') || hash.includes('type=recovery');
        if (hasAccessToken) {
            oauthGracePeriodEndRef.current = Date.now() + 20000; // 20s grace: don't redirect to login while OAuth is processing
        }

        if (hasAccessToken) {
            // This is an OAuth callback - AppContext will handle it and clean up the URL
            // Wait for URL to be cleaned, then initialize view
            // First, try to preserve current view from hash if it exists (before OAuth params)
            const preservedView = readRestorableView(hash, unified);
            let attempts = 0;
            const maxAttempts = 20;

            const checkUrlCleaned = () => {
                if (!isOAuthCallbackActive()) {
                    const hashView = readLocationView(window.location.hash, unified) ?? preservedView ??
                        readRestorableView(localStorage.getItem('lastView'), unified) ?? 'tasks';
                    localStorage.setItem('lastView', hashView);
                    const initialState: { view: View; listDetailId: string | null; taskToEdit: Partial<Task> | null } = {
                        view: hashView,
                        listDetailId: null,
                        taskToEdit: null,
                    };
                    window.history.replaceState(initialState, '', viewUrl(hashView, unified));
                    setView(hashView);
                    logger.debug('View set after OAuth', { view: hashView }, 'App');
                } else if (attempts < maxAttempts) {
                    attempts++;
                    setTimeout(checkUrlCleaned, 200);
                } else {
                    // Fallback: try to restore from localStorage or default to tasks
                    const fallbackView = preservedView ?? readRestorableView(localStorage.getItem('lastView'), unified) ?? 'tasks';
                    localStorage.setItem('lastView', fallbackView);
                    logger.warn('URL not cleaned after max attempts, using fallback view', { view: fallbackView }, 'App');
                    const initialState: { view: View; listDetailId: string | null; taskToEdit: Partial<Task> | null } = {
                        view: fallbackView,
                        listDetailId: null,
                        taskToEdit: null,
                    };
                    window.history.replaceState(initialState, '', viewUrl(fallbackView, unified));
                    setView(fallbackView);
                }
            };

            // Start checking immediately
            setTimeout(checkUrlCleaned, 100);
            return;
        }

        // Normal initialization
        const currentHash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
        let initialView = resolveStartupView(window.location.hash, localStorage.getItem('lastView'), unified);
        const isHabitsView = initialView === 'habits';
        // Migrate old installations and remember the stable screen, never the editor.
        localStorage.setItem('lastView', initialView);

        // CRITICAL FIX: Check for OAuth callback before redirecting to login
        // On mobile/PWA, OAuth callback processing can take time, so we need to wait
        const isOAuthCallback = currentHash.includes('access_token') || currentHash.includes('type=recovery') || window.location.href.includes('access_token');
        
        // If user is not authenticated and trying to access protected routes, redirect to login
        // BUT: Don't redirect if we're processing OAuth callback or still fetching
        // BUT: Preserve habits view if that's what was requested
        // When no user, redirect to main login screen (e.g. after "Проверить вход")
        if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current && initialView !== 'login' && initialView !== 'landing') {
            // If this is habits view, keep it - don't redirect to login (user might be authenticated soon)
            if (!isHabitsView) {
                initialView = 'login';
                // Update URL immediately with root path
                window.history.replaceState({ view: initialView, listDetailId: null, taskToEdit: null }, '', viewUrl(initialView, unified));
            } else {
                // Ensure habits view is preserved
                initialView = 'habits';
                window.history.replaceState({ view: initialView, listDetailId: null, taskToEdit: null }, '', viewUrl('habits', unified));
            }
        }

        // Replace stale editor history even when WebView restores history.state.
        if (window.location.pathname + window.location.hash !== viewUrl(initialView, unified) || window.history.state?.view !== initialView) {
            window.history.replaceState({ view: initialView, listDetailId: null, taskToEdit: null }, '', viewUrl(initialView, unified));
        }
        setView(initialView);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Handle browser back/forward navigation
    useEffect(() => {
        const handlePopState = (event: PopStateEvent) => {
            if (holdsBack()) return;
            // Save current scroll position before navigating away
            if (mainScrollRef.current && (view === 'tasks' || view === 'lists')) {
                saveScrollPosition(view, {
                    scrollTop: mainScrollRef.current.scrollTop,
                    scrollLeft: mainScrollRef.current.scrollLeft || 0,
                });
            }

            // Always process popstate, but use flag to prevent navigation loops
            const state = event.state;
            if (isOAuthCallbackActive()) return;
            const hash = window.location.hash;
            const isSubtask = hash === '#editSubtask' && !!state?.subtaskToEdit;
            const newView = (isSubtask ? readRestorableView(state?.view, unified) : readLocationView(hash, unified)) ??
                readRestorableView(state?.view, unified) ??
                resolveStartupView(hash, localStorage.getItem('lastView'), unified);
            const canonicalUrl = viewUrl(isSubtask ? 'editSubtask' : newView, unified);
            // Old bookmarked routes and back/forward entries are replaced in
            // place, even if they already render the same dashboard.
            const staleHabitEditor = state?.view === 'addHabit' || /^#(?:addHabit|habitStats)(?:[?#&]|$)/.test(hash);
            const restoredState = !staleHabitEditor && (state?.view === newView || isSubtask)
                ? state : { view: newView, listDetailId: null, taskToEdit: null, subtaskToEdit: null };
            if (window.location.pathname + hash !== canonicalUrl || state?.view !== newView || staleHabitEditor) {
                window.history.replaceState({ ...restoredState, view: newView }, '', canonicalUrl);
            }

            // CRITICAL: Protect authenticated routes - don't navigate to login if user is authenticated
            // If user is authenticated and trying to go to login, redirect to tasks instead
            // BUT: If we were on habits view, restore it instead
            if (newView === 'login' && user) {
                const savedView = localStorage.getItem('lastView') as View | null;
                const targetView = (savedView === 'habits') ? 'habits' : 'tasks';
                logger.debug('Prevented navigation to login - user is authenticated, redirecting', { targetView }, 'App');
                // Set flag to prevent recursive checks
                isNavigatingRef.current = true;
                navigateTo(targetView, true);
                setTimeout(() => {
                    isNavigatingRef.current = false;
                }, 100);
                return;
            }

            // CRITICAL FIX: Check for OAuth callback before redirecting
            const isOAuthCallback = window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery') || window.location.href.includes('access_token');
            // CRITICAL: If navigating to protected route without auth, redirect to login
            // BUT: Only if we're not just navigating back (to avoid breaking back navigation)
            // AND only if user is actually logged out (not just loading) AND not processing OAuth callback
            if (newView && newView !== 'login' && newView !== 'profile' && newView !== 'landing' && !user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current) {
                logger.debug('Protected route without auth, redirecting to login', undefined, 'App');
                isNavigatingRef.current = true;
                navigateTo('login', true);
                setTimeout(() => {
                    isNavigatingRef.current = false;
                }, 100);
                return;
            }

            // Safe to update view
            if (newView) {
                // Prepare scroll position restore for main views
                if ((newView === 'tasks' || newView === 'lists')) {
                    const savedPosition = getScrollPosition(newView);
                    if (savedPosition) {
                        pendingScrollRestoreRef.current = { view: newView, position: savedPosition };
                        logger.debug(`handlePopState: Prepared scroll restore for ${newView}`, savedPosition, 'App');
                    }
                }

                localStorage.setItem('lastView', persistentView(newView, unified));
                setHabitToEdit(null);
                setView(newView);
                if (isOverlayView(newView)) setEditorBase(readEditorBase(restoredState));
                setListDetailId(restoredState?.listDetailId || null);
                setTaskToEdit(restoredState?.taskToEdit || null);
                // Restore subtaskToEdit if present in state
                setSubtaskToEdit(restoredState?.subtaskToEdit || null);

                // Note: Scroll position restoration for main views is handled in useLayoutEffect
                // which runs after setView updates
                // Restore scroll position for listDetail
                if (newView === 'listDetail' && restoredState?.listDetailId) {
                    setTimeout(() => {
                        const savedPosition = getScrollPosition(`listDetail-${restoredState.listDetailId}`);
                        if (savedPosition) {
                            // Find the scroll container in ListDetailScreen
                            requestAnimationFrame(() => {
                                requestAnimationFrame(() => {
                                    const listDetailScrollContainer = document.querySelector('[data-list-detail-scroll]') as HTMLElement;
                                    if (listDetailScrollContainer) {
                                        listDetailScrollContainer.scrollTop = savedPosition.scrollTop;
                                        if (savedPosition.scrollLeft !== undefined) {
                                            listDetailScrollContainer.scrollLeft = savedPosition.scrollLeft;
                                        }
                                    }
                                });
                            });
                        }
                    }, 100);
                }
            }

            isNavigatingRef.current = false;
        };

        window.addEventListener('popstate', handlePopState);

        // Also listen for hashchange events (for OAuth callback URL cleanup)
        // But prevent infinite loops by checking if we're already navigating
        const handleHashChange = () => {
            if (holdsHashChange()) return;
            // Skip if we're currently navigating programmatically
            if (isNavigatingRef.current) {
                return;
            }

            const currentHash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
            if (isOAuthCallbackActive()) return;
            if (currentHash === 'editSubtask') {
                const histState = window.history.state as { subtaskToEdit?: { subtask: SubTask; taskId: string } } | null;
                if (histState?.subtaskToEdit) {
                    setSubtaskToEdit(histState.subtaskToEdit);
                }
                return;
            }
            const newView = readLocationView(window.location.hash, unified);
            if (newView) {
                const canonicalUrl = viewUrl(newView, unified);
                // Do not clear valid history detail data on the paired
                // hashchange after popstate, or recreate a legacy home hash.
                const currentState = window.history.state;
                if (window.location.pathname + window.location.hash !== canonicalUrl || currentState?.view !== newView) {
                    window.history.replaceState(
                        { view: newView, listDetailId: null, taskToEdit: null, subtaskToEdit: null },
                        '',
                        canonicalUrl
                    );
                    setSubtaskToEdit(null);
                    setTaskToEdit(null);
                    setListDetailId(null);
                }
                localStorage.setItem('lastView', persistentView(newView, unified));
                setHabitToEdit(null);
                if (newView !== view) {
                    logger.debug('Hash changed', { newView, currentView: view }, 'App');
                    isNavigatingRef.current = true;
                    setView(newView);
                    setSubtaskToEdit(null);
                    setTimeout(() => { isNavigatingRef.current = false; }, 100);
                }
            }
        };

        window.addEventListener('hashchange', handleHashChange);

        return () => {
            window.removeEventListener('popstate', handlePopState);
            window.removeEventListener('hashchange', handleHashChange);
        };
    }, [view, unified, user, isFetching]);

    // Navigate function with history management
    const navigateTo = React.useCallback((newView: View, addToHistory: boolean = true) => {
        newView = normalizeHomeView(newView, unified);
        isNavigatingRef.current = true;
        setSubtaskToEdit(null);
        if (newView !== 'addHabit') setHabitToEdit(null);

        // Save current view to localStorage for persistence (especially for habits view with Weekly/Overall tabs)
        if (newView === 'tasks' || newView === 'lists' || newView === 'habits' || newView === 'addTask' || newView === 'addHabit' || newView === 'profile' || newView === 'listDetail' || newView === 'login' || newView === 'landing') {
            localStorage.setItem('lastView', persistentView(newView, unified));
        }

        // Save current scroll position before navigating
        // For tasks, need to get position from internal scroll container
        if (view === 'tasks') {
            const tasksScrollContainer = document.querySelector('div.px-4.pt-4.flex-1.overflow-y-auto') as HTMLElement;
            if (tasksScrollContainer) {
                const scrollTop = tasksScrollContainer.scrollTop;
                const scrollLeft = tasksScrollContainer.scrollLeft || 0;
                logger.debug('navigateTo: Saving scroll position for tasks from internal container', { scrollTop, scrollLeft }, 'App');
                saveScrollPosition('tasks', {
                    scrollTop,
                    scrollLeft,
                });
            } else {
                // Fallback: get from sessionStorage (should be current from onScroll)
                const saved = getScrollPosition('tasks');
                if (saved) {
                    logger.debug('navigateTo: Using saved position from sessionStorage for tasks', saved, 'App');
                } else {
                    logger.debug('navigateTo: Could not find tasks scroll container', undefined, 'App');
                }
            }
        } else if (view === 'lists' && mainScrollRef.current) {
            saveScrollPosition('lists', {
                scrollTop: mainScrollRef.current.scrollTop,
                scrollLeft: mainScrollRef.current.scrollLeft || 0,
            });
            logger.debug('navigateTo: Saving scroll position for lists', { scrollTop: mainScrollRef.current.scrollTop }, 'App');
        }

        // Reset specific states when navigating with the bottom bar
        if (newView === 'tasks' || newView === 'lists' || newView === 'habits') {
            setTaskToEdit(null);
            localStorage.removeItem('editingTaskId');
            setListDetailId(null);
        } else if (newView === 'profile' || newView === 'addTask' || newView === 'addHabit' || newView === 'listDetail' || newView === 'login' || newView === 'landing') {
            setTaskToEdit(null);
            localStorage.removeItem('editingTaskId');
            if (newView !== 'listDetail') {
                setListDetailId(null);
            }
        }

        // For main navigation (tasks/lists/habits via bottom nav), replace state instead of push
        // For modal/detail screens (addTask, addHabit, listDetail, profile), push to history
        const isMainView = newView === 'tasks' || newView === 'lists' || newView === 'habits';

        // Create state object - only include relevant data for the target view
        const state: {
            view: View;
            listDetailId: string | null;
            taskToEdit: Partial<Task> | null;
            subtaskToEdit: null;
            editorBase?: View;
        } = {
            view: newView,
            listDetailId: null,
            taskToEdit: null,
            subtaskToEdit: null,
        };
        // Settings open over the current screen and know that "back" leads to it.
        if (newView === 'profile' && view !== 'profile') {
            state.editorBase = view === 'lists' || view === 'habits' ? view : 'tasks';
            setEditorBase(state.editorBase);
        }

        // Only preserve listDetailId if we're navigating to listDetail
        if (newView === 'listDetail' && listDetailId) {
            state.listDetailId = listDetailId;
        }

        // Only preserve taskToEdit if we're navigating to addTask
        if (newView === 'addTask' && taskToEdit) {
            state.taskToEdit = taskToEdit;
        }

        // Use root path for all views
        const url = viewUrl(newView, unified);

        if (isMainView || newView === 'login') {
            // Replace state for main views and login to avoid cluttering history
            window.history.replaceState(state, '', url);
            setView(newView);
        } else if (addToHistory) {
            // Push to history for modal/detail screens
            window.history.pushState(state, '', url);
            setView(newView);
        } else {
            // Just update view without history (for programmatic navigation)
            setView(newView);
        }

        // Note: Scroll position restoration is handled in useLayoutEffect
        // which runs after setView updates, so we don't need to restore here

        // Reset flag after a short delay
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    }, [listDetailId, taskToEdit, view, unified]);

    // Legacy bookmarks and restored habit routes resolve to the unified home.
    useEffect(() => {
        if (unified && view === 'habits') navigateTo('tasks', false);
    }, [unified, view, navigateTo]);

    useEffect(() => {
        const previousUser = previousUserRef.current;

        // Only handle user state changes if we're not in the middle of navigation
        // This prevents breaking back navigation
        if (isNavigatingRef.current) {
            previousUserRef.current = user;
            return;
        }

        if (!user && !isFetching && view === 'profile') signInPageShownRef.current = true;

        if (user && !previousUser) {
            // User just logged in
            // A page reload also ends up here once the saved session is read, and
            // then settings stay open. Only a real sign-in leads to the home screen.
            // BUT: If we were on habits view, restore it instead
            const signedIn = signInPageShownRef.current || oauthGracePeriodEndRef.current > 0;
            signInPageShownRef.current = false;
            if (view === 'profile' && signedIn) {
                const savedView = localStorage.getItem('lastView') as View | null;
                if (savedView === 'habits') {
                    navigateTo('habits', false); // Don't add to history
                } else {
                    navigateTo('tasks', false); // Don't add to history
                }
            }
        } else if (!user && previousUser) {
            // User just logged out - redirect to login
            // BUT: Only if we're not on login already (to avoid loops)
            if (view !== 'login') {
                navigateTo('login', true); // Replace history to avoid back button issues
            }
        }
        previousUserRef.current = user;
    }, [user, isFetching, view, navigateTo]);

    const handleEditTask = (task: Task) => {
        // Note: Scroll position is already saved in TasksScreen's onScroll handler continuously
        // Position should already be current, so we don't need to do anything here
        // The position will be restored when TasksScreen mounts
        // Also save if we're in listDetail - find the scroll container
        if (view === 'listDetail' && listDetailId) {
            const listDetailScrollContainer = document.querySelector('[data-list-detail-scroll]') as HTMLElement;
            if (listDetailScrollContainer) {
                const scrollTop = listDetailScrollContainer.scrollTop;
                const scrollLeft = listDetailScrollContainer.scrollLeft || 0;
                saveScrollPosition(`listDetail-${listDetailId}`, {
                    scrollTop,
                    scrollLeft,
                });
                logger.debug(`Saved scroll position for listDetail-${listDetailId}`, { scrollTop, scrollLeft }, 'App');
            }
        }

        // Save task ID to localStorage for persistence across page refreshes
        if (task.id) {
            localStorage.setItem('editingTaskId', task.id);
        }

        taskToEditHydratedIdRef.current = task.id;
        setTaskToEdit(task);
        const state = {
            view: 'addTask' as View,
            listDetailId: listDetailId,
            taskToEdit: task,
            editorBase: view,
        };
        setEditorBase(view);
        window.history.pushState(state, '', viewUrl('addTask', unified));
        setView('addTask');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleAddTask = (dateForNewTask: string, listId?: string) => {
        // Save current scroll position before navigating to modal
        if (mainScrollRef.current && (view === 'tasks' || view === 'lists')) {
            const scroll = view === 'tasks' ? (document.querySelector<HTMLElement>('div.px-4.pt-4.flex-1.overflow-y-auto') ?? mainScrollRef.current) : mainScrollRef.current;
            saveScrollPosition(view, { scrollTop: scroll.scrollTop, scrollLeft: scroll.scrollLeft || 0 });
        }
        // Also save if we're in listDetail - find the scroll container
        if (view === 'listDetail' && listDetailId) {
            const listDetailScrollContainer = document.querySelector('[data-list-detail-scroll]') as HTMLElement;
            if (listDetailScrollContainer) {
                saveScrollPosition(`listDetail-${listDetailId}`, {
                    scrollTop: listDetailScrollContainer.scrollTop,
                    scrollLeft: listDetailScrollContainer.scrollLeft || 0,
                });
            }
        }

        const taskData = { dueDate: dateForNewTask, listId };
        setTaskToEdit(taskData);
        const state = {
            view: 'addTask' as View,
            listDetailId: listDetailId,
            taskToEdit: taskData,
            editorBase: view,
        };
        setEditorBase(view);
        window.history.pushState(state, '', viewUrl('addTask', unified));
        setView('addTask');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleSelectList = (listId: string) => {
        // Save current scroll position before navigating to listDetail
        if (mainScrollRef.current && (view === 'tasks' || view === 'lists')) {
            saveScrollPosition(view, {
                scrollTop: mainScrollRef.current.scrollTop,
                scrollLeft: mainScrollRef.current.scrollLeft || 0,
            });
        }

        setListDetailId(listId);
        const state = {
            view: 'listDetail' as View,
            listDetailId: listId,
            taskToEdit: taskToEdit,
        };
        window.history.pushState(state, '', viewUrl('listDetail', unified));
        setView('listDetail');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleDoneAddTask = () => {
        // Clear editing task ID from localStorage when closing edit form
        localStorage.removeItem('editingTaskId');

        // Set flag to prevent auth checks during back navigation
        isNavigatingRef.current = true;
        window.history.back();
        // Reset flag after navigation completes
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 100);
    };

    const openHabitEditor = (habit: Partial<Habit>) => {
        // Save current scroll position before navigating to modal
        if (mainScrollRef.current && (view === 'tasks' || view === 'lists' || view === 'habits')) {
            const scroll = view === 'tasks' ? (document.querySelector<HTMLElement>('div.px-4.pt-4.flex-1.overflow-y-auto') ?? mainScrollRef.current) : mainScrollRef.current;
            saveScrollPosition(view, { scrollTop: scroll.scrollTop, scrollLeft: scroll.scrollLeft || 0 });
        }
        setHabitToEdit(habit);
        localStorage.setItem('lastView', unified ? 'tasks' : 'habits');
        const state = {
            view: 'addHabit' as View,
            listDetailId: null,
            taskToEdit: null,
            habitEditor: true,
            editorBase: view,
        };
        setEditorBase(view);
        window.history.pushState(state, '', viewUrl('addHabit', unified));
        setView('addHabit');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleAddHabit = (dateForNewHabit: string, idea?: HabitIdea) => openHabitEditor({ startDate: dateForNewHabit, ...idea });

    const handleDoneAddHabit = () => {
        // Close the editor even if the WebView no longer has a usable back entry.
        navigateTo(unified ? 'tasks' : 'habits', false);
    };

    /** Task and habit are two forms of one window: the name and the notes go along, the rest waits for the way back. */
    const handleSwitchEditor = (next: { view: 'addTask'; habit: HabitForm } | { view: 'addHabit'; task: TaskForm }) => {
        const { title, details } = next.view === 'addTask' ? next.habit : next.task;
        if (next.view === 'addTask') {
            setDrafts({ habit: next.habit, task: { ...drafts.task, title, details } });
            if (!taskToEdit) setTaskToEdit({ dueDate: next.habit.startDate });
        } else {
            setDrafts({ task: next.task, habit: { ...drafts.habit, title, details } });
            if (!habitToEdit) setHabitToEdit({ startDate: next.task.dueDate });
        }
        window.history.replaceState({ ...window.history.state, view: next.view }, '', viewUrl(next.view, unified));
        setView(next.view);
    };

    const handleEditSubtask = (subtask: SubTask, taskId: string) => {
        setSubtaskToEdit({ subtask, taskId });
        // Add to history so back navigation works correctly
        // Store current view state so we can restore it when closing
        const state = {
            view: view,
            listDetailId: listDetailId,
            taskToEdit: taskToEdit,
            subtaskToEdit: { subtask, taskId },
        };
        // Use relative path (same format as other navigation)
        const url = viewUrl('editSubtask', unified);
        window.history.pushState(state, '', url);
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleDoneEditSubtask = () => {
        setSubtaskToEdit(null);
        // Set flag to prevent auth checks during back navigation
        isNavigatingRef.current = true;
        // Use window.history.back() which will navigate to the previous page in history
        // This will work correctly because we added a history entry when opening EditSubtaskScreen
        window.history.back();
        // Reset flag after navigation completes
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 100);
    };

    const handleBackFromProfile = () => {
        const state = window.history.state as { editorBase?: unknown; settingsPushed?: boolean } | null;
        if (!state?.editorBase) {
            // Opened by a direct link: there is no entry of the app to go back to.
            navigateTo('tasks');
            return;
        }
        // Set flag to prevent auth checks during back navigation
        isNavigatingRef.current = true;
        // A section opened on a phone has its own entry above the settings list.
        window.history.go(state.settingsPushed ? -2 : -1);
        // Reset flag after navigation completes
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 100);
    };

    const handleBackFromListDetail = () => {
        // Set flag to prevent auth checks during back navigation
        isNavigatingRef.current = true;
        window.history.back();
        // Reset flag after navigation completes
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 100);
    };


    // Debug logging
    useEffect(() => {
        logger.debug('App render state', { isFetching, hasUser: !!user, view }, 'App');
    }, [isFetching, user, view]);

    // Restore scroll position when view changes (for main views)
    // Use useEffect to restore AFTER browser paints, ensuring element is ready
    useEffect(() => {
        if (view === 'tasks' || view === 'lists') {
            // First check if we have a pending restore from popstate
            let savedPosition = pendingScrollRestoreRef.current?.view === view
                ? pendingScrollRestoreRef.current.position
                : null;

            // If not, try to get from sessionStorage
            if (!savedPosition) {
                const stored = getScrollPosition(view);
                savedPosition = stored;
            }

            if (savedPosition) {
                logger.debug(`useEffect: Attempting to restore scroll position for ${view}`, savedPosition, 'App');

                // Use requestAnimationFrame to ensure DOM is ready
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        if (mainScrollRef.current && (view === 'tasks' || view === 'lists')) {
                            logger.debug(`useEffect: Restoring scroll position for ${view}`, savedPosition?.scrollTop, 'App');
                            if (savedPosition) {
                                mainScrollRef.current.scrollTop = savedPosition.scrollTop;
                                if (savedPosition.scrollLeft !== undefined) {
                                    mainScrollRef.current.scrollLeft = savedPosition.scrollLeft;
                                }
                                // Clear pending restore
                                pendingScrollRestoreRef.current = null;
                            }
                        } else {
                            logger.debug(`useEffect: Element not ready for ${view}, will retry in ref callback`, undefined, 'App');
                            // Store for ref callback to handle
                            if (savedPosition && !pendingScrollRestoreRef.current) {
                                pendingScrollRestoreRef.current = { view, position: savedPosition };
                            }
                        }
                    });
                });
            } else {
                logger.debug(`useEffect: No saved position found for ${view}`, undefined, 'App');
            }
        }
    }, [view]);


    // Safety timeout: if isFetching is true for too long, force it to false
    useEffect(() => {
        if (isFetching) {
            const timeoutId = setTimeout(() => {
                logger.warn('isFetching has been true for 10 seconds, this might indicate a stuck initialization', undefined, 'App');
                // Don't force it here - let the context handle it
                // But log a warning for debugging
            }, 10000);

            return () => clearTimeout(timeoutId);
        }
    }, [isFetching]);

    const authGateState = useMemo((): AuthGateState => {
        if (view === 'landing') return 'ok';

        if (view === 'login') {
            if (user) {
                const savedView = localStorage.getItem('lastView') as View | null;
                return savedView === 'habits' ? 'habits' : 'tasks';
            }
            return 'ok';
        }

        if (!isAuthProtectedView(view, listDetailId)) return 'ok';
        if (user) return 'ok';
        if (isFetching || isOAuthCallbackActive()) return 'wait';
        if (Date.now() < oauthGracePeriodEndRef.current) return 'wait';
        if (isNavigatingRef.current) return 'wait';
        return 'login';
    }, [view, user, isFetching, listDetailId]);

    useEffect(() => {
        if (authGateState !== 'ok' && authGateState !== 'wait') {
            navigateTo(authGateState, true);
        }
    }, [authGateState, navigateTo]);

    // Keep the splash for authentication, but let main tabs show cached content
    // or their own loading state immediately after the session is known.
    if (isFetching && (!user || !['tasks', 'habits', 'lists', 'profile'].includes(view))) {
        logger.debug('Showing SplashScreen', { isFetching, hasUser: !!user }, 'App');
        return (
            <div className="app-height w-screen overflow-hidden font-sans antialiased relative">
                <SplashScreen />
            </div>
        );
    }

    const renderHabitSection = (renderMixedItems?: (items: HomeItem[]) => React.ReactNode) => (
        <HabitsScreen key={user?.id} embedded={unified} renderMixedItems={renderMixedItems}
                            navigateTo={navigateTo}
                            onAddHabit={idea => handleAddHabit(getToday(), idea)}
                            habits={habits}
                            onToggleHabit={(habitId: string, date: string, index?: HabitCompletionAction) => {
                                toggleHabitCompletion(habitId, date, index);
                            }}
                            onUpdateGoalProgress={(habitId: string, date: string, progress: number) => {
                                updateGoalProgress(habitId, date, progress);
                            }}
                            onEditHabit={openHabitEditor}
                            onDeleteHabit={(habitId: string) => {
                                deleteHabit(habitId);
                            }}
                            onUpdateHabit={updateHabit}
                            onUpdateHabitOrder={updateHabitOrder}
                            currentDate={unified ? currentDate : habitsCurrentDate}
                            setCurrentDate={unified ? undefined : (date: string) => {
                                setHabitsCurrentDate(date);
                                localStorage.setItem('habitsCurrentDate', date);
                            }}
                        />
    );

    const renderContent = () => {
        if (view === 'landing') {
            return <LandingScreen navigateTo={navigateTo} />;
        }

        if (view === 'login') {
            if (authGateState !== 'ok') return null;
            return (
                <div className="flex flex-col h-full w-full bg-background-light dark:bg-background-dark">
                    <main className="flex-1 overflow-hidden flex items-center justify-center w-full">
                        <WelcomeScreen />
                    </main>
                </div>
            );
        }

        if (authGateState !== 'ok') {
            return null;
        }

        // Signed-out profile is a sign-in page, not a window.
        const overlayOpen = isEditorView(view) || (view === 'profile' && !!user);
        const isCovered = overlayOpen || !!subtaskToEdit;
        // Desktop keeps the current screen mounted behind the window.
        // Both slots stay in place, so neither that screen nor a draft is remounted.
        return (
            <>
                <div className="contents" inert={isCovered}>
                    {(!isCovered || desktop) && renderScreen(overlayOpen ? (editorBase === 'listDetail' && !listDetailId ? 'tasks' : editorBase) : view)}
                </div>
                {subtaskToEdit && <EditSubtaskScreen onDone={handleDoneEditSubtask} subtask={subtaskToEdit.subtask} taskId={subtaskToEdit.taskId} windowed={desktop} />}
                {view === 'addTask' && <AddTaskScreen onDone={handleDoneAddTask} taskToEdit={taskToEdit} currentDate={currentDate} windowed={desktop}
                    draft={drafts.task} onSwitchKind={task => handleSwitchEditor({ view: 'addHabit', task })} />}
                {view === 'profile' && user && <ProfileScreen onBack={handleBackFromProfile} windowed={desktop} />}
                {view === 'addHabit' && <AddHabitScreen onDone={handleDoneAddHabit} habitToEdit={habitToEdit} windowed={desktop}
                    draft={drafts.habit} onSwitchKind={habit => handleSwitchEditor({ view: 'addTask', habit })} />}
            </>
        );
    };

    const renderScreen = (screen: View) => {
        if (screen === 'profile') {
            return <ProfileScreen onBack={handleBackFromProfile} />;
        }
        if (screen === 'listDetail' && listDetailId) {
            return <ListDetailScreen listId={listDetailId} onBack={handleBackFromListDetail} onEditTask={handleEditTask} onEditSubtask={handleEditSubtask} />;
        }

        return (
            <div data-desktop-view={screen} data-unified={unified} className="desktop-shell flex flex-col h-full bg-background-light dark:bg-background-dark">
                {screen !== 'lists' && <Header navigateTo={navigateTo} />}
                <main
                    ref={(el) => {
                        mainScrollRef.current = el;
                        // If element becomes available and we have a pending restore, restore now
                        if (el && (view === 'tasks' || view === 'lists')) {
                            const savedPosition = pendingScrollRestoreRef.current?.view === view
                                ? pendingScrollRestoreRef.current.position
                                : getScrollPosition(view);

                            if (savedPosition && el.scrollTop === 0) {
                                // Element is mounted and at top, restore position
                                logger.debug(`ref callback: Restoring scroll position for ${view}`, savedPosition.scrollTop, 'App');
                                el.scrollTop = savedPosition.scrollTop;
                                if (savedPosition.scrollLeft !== undefined) {
                                    el.scrollLeft = savedPosition.scrollLeft;
                                }
                                pendingScrollRestoreRef.current = null;
                            }
                        }
                    }}
                    className={`flex-grow overflow-y-auto ${unified ? "" : "pb-20"}`}
                >
                    {/* FIX: Removed unused `onAddTask` prop from `TasksScreen` to resolve TypeScript error. */}
                    {(screen === 'tasks' || (unified && screen === 'habits')) && (
                        <>
                        <TasksScreen onEditTask={handleEditTask} onEditSubtask={handleEditSubtask} currentDate={currentDate} setCurrentDate={(date: string) => {
                        setCurrentDate(date);
                        // Save to localStorage whenever date changes
                        localStorage.setItem('tasksCurrentDate', date);
                    }} onAddTask={() => handleAddTask(currentDate)}
                        onAddHabit={unified ? idea => handleAddHabit(currentDate, idea) : undefined}
                        renderHabits={unified ? renderHabitSection : undefined}
                        navigateTo={navigateTo} onEditList={(listId) => setListIdToEditOnLists(listId)} />
                        {listIdToEditOnLists && (
                            <ListsScreen
                                dialogOnly
                                windowed={desktop}
                                openEditListId={listIdToEditOnLists}
                                onConsumedEditListId={handleConsumedEditListId}
                                onSelectList={() => {}}
                                onBack={() => setListIdToEditOnLists(null)}
                            />
                        )}
                        </>
                    )}
                    {screen === 'lists' && <ListsScreen unified={unified} windowed={desktop} onSelectList={handleSelectList} onBack={() => navigateTo('tasks')} openEditListId={listIdToEditOnLists} onConsumedEditListId={handleConsumedEditListId} />}
                    {!unified && screen === 'habits' && renderHabitSection()}

                </main>
                {!unified && screen !== 'login' && <BottomNav activeView={screen} navigateTo={navigateTo} />}
            </div>
        );
    };

    return (
        <div className="desktop-app app-height w-screen overflow-hidden font-sans antialiased relative">
            <BarColor color="var(--bar-page)" />
            {renderContent()}
            <SnackbarHost />
        </div>
    );
}

export default App;