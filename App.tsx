import React, { useState, useEffect, useRef } from 'react';
import { useStore } from './context/AppContext';
import { View, Task, SubTask, Habit } from './types';
import { saveScrollPosition, getScrollPosition } from './utils/scrollPosition';
import { logger } from './utils/logger';

// Components
import Header from './components/Header';
import BottomNav from './components/BottomNav';

// Screens
import TasksScreen from './screens/TasksScreen';
import ListsScreen from './screens/ListsScreen';
import HabitsScreen from './screens/HabitsScreen';
import AddTaskScreen from './screens/AddTaskScreen';
import AddHabitScreen from './screens/AddHabitScreen';
import ProfileScreen from './screens/ProfileScreen';
import ListDetailScreen from './screens/ListDetailScreen';
import EditSubtaskScreen from './screens/EditSubtaskScreen';
import WelcomeScreen from './screens/WelcomeScreen';
import HabitStatsScreen from './screens/HabitStatsScreen';
import LandingScreen from './landing/LandingScreen';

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
                        className="relative flex items-center justify-center w-20 h-20 rounded-3xl bg-primary-light dark:bg-primary-dark shadow-lg"
                        style={{
                            animation: 'logo-float 3s ease-in-out infinite'
                        }}
                    >
                        {/* Checkmark icon */}
                        <svg
                            className="w-10 h-10 text-on-primary-light dark:text-on-primary-dark"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth="2.5"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                            />
                        </svg>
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

function App() {
    const { user, isFetching, tasks, habits, toggleHabitCompletion, updateGoalProgress, deleteHabit, updateHabitOrder } = useStore();
    const [view, setView] = useState<View>(() => {
        // Initialize from URL hash or saved view from localStorage or default to 'tasks'
        const hash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
        // If we have a saved task to edit and hash is 'addTask', restore editing state
        const savedTaskId = localStorage.getItem('editingTaskId');
        if (savedTaskId && hash === 'addTask') {
            return 'addTask' as View;
        }
        if (hash === 'tasks' || hash === 'lists' || hash === 'habits' || hash === 'addTask' || hash === 'addHabit' || hash === 'habitStats' || hash === 'profile' || hash === 'listDetail' || hash === 'login' || hash === 'landing') {
            return hash as View;
        }
        // If hash is empty or not recognized, try to restore from localStorage
        const savedView = localStorage.getItem('lastView') as View | null;
        if (savedView && (savedView === 'tasks' || savedView === 'lists' || savedView === 'habits' || savedView === 'addTask' || savedView === 'addHabit' || savedView === 'habitStats' || savedView === 'profile' || savedView === 'listDetail' || savedView === 'login' || savedView === 'landing')) {
            return savedView;
        }
        return 'tasks';
    });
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
    const [habitForStats, setHabitForStats] = useState<Habit | null>(() => {
        // Try to restore habitForStats from URL on initial load
        const hash = window.location.hash.replace('#', '');
        if (hash === 'habitStats') {
            const urlParams = new URLSearchParams(window.location.search);
            const habitId = urlParams.get('habitId');
            // habitId will be used later when habits are loaded
            // For now, return null and restore later
            return null;
        }
        return null;
    });
    const [habitsCurrentDate, setHabitsCurrentDate] = useState<string>(() => {
        const saved = localStorage.getItem('habitsCurrentDate');
        return saved || getToday();
    });

    // CRITICAL: Sync taskToEdit with actual task state when task is updated
    // This ensures that when a task is modified (e.g., subtasks deleted), taskToEdit stays in sync
    // Also restore full task data from tasks array if we only have an ID (e.g., after page refresh)
    useEffect(() => {
        if (taskToEdit?.id && tasks.length > 0) {
            const currentTask = tasks.find(t => t.id === taskToEdit.id);
            if (currentTask) {
                // If we only have an ID (minimal task object), restore full task
                // Or if task was updated, sync taskToEdit with current state
                if (!taskToEdit.title || currentTask !== taskToEdit) {
                    logger.debug('Syncing taskToEdit with updated task state', {
                        taskId: taskToEdit.id,
                        oldSubtasksCount: (taskToEdit.subtasks || []).length,
                        newSubtasksCount: (currentTask.subtasks || []).length,
                        restoringFromStorage: !taskToEdit.title
                    }, 'App');
                    setTaskToEdit(currentTask);
                }
            } else {
                // Task not found - clear from localStorage
                logger.warn('Task to edit not found in tasks array', { taskId: taskToEdit.id }, 'App');
                localStorage.removeItem('editingTaskId');
                setTaskToEdit(null);
            }
        } else if (!taskToEdit && localStorage.getItem('editingTaskId')) {
            // If taskToEdit is null but we have saved ID, clear it (user navigated away)
            localStorage.removeItem('editingTaskId');
        }
    }, [tasks, taskToEdit?.id]);

    const [subtaskToEdit, setSubtaskToEdit] = useState<{ subtask: SubTask; taskId: string } | null>(null);
    const [listDetailId, setListDetailId] = useState<string | null>(null);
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
            const hashParts = hash.split('&');
            const hashView = hashParts.find(part =>
                part.includes('#tasks') || part.includes('#lists') || part.includes('#habits') ||
                part.includes('#addTask') || part.includes('#addHabit') || part.includes('#habitStats') ||
                part.includes('#profile') || part.includes('#listDetail') || part.includes('#login') || part.includes('#landing')
            );
            const preservedView = hashView ? hashView.replace('#', '').split('&')[0] as View : null;

            let attempts = 0;
            const maxAttempts = 20;

            const checkUrlCleaned = () => {
                const currentHash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
                if (!currentHash.includes('access_token') && !currentHash.includes('type=recovery')) {
                    // URL cleaned, restore view from hash or preserved view or saved view from localStorage or default to tasks
                    let hashView: View = 'tasks';
                    if (currentHash && (currentHash === 'tasks' || currentHash === 'lists' || currentHash === 'habits' || currentHash === 'addTask' || currentHash === 'addHabit' || currentHash === 'habitStats' || currentHash === 'profile' || currentHash === 'listDetail' || currentHash === 'login' || currentHash === 'landing')) {
                        hashView = currentHash as View;
                    } else if (preservedView) {
                        // Use preserved view from original hash
                        hashView = preservedView;
                    } else {
                        // Try to restore from localStorage (for habits view with Weekly/Overall tabs)
                        const savedView = localStorage.getItem('lastView') as View | null;
                        if (savedView && (savedView === 'tasks' || savedView === 'lists' || savedView === 'habits' || savedView === 'addTask' || savedView === 'addHabit' || savedView === 'habitStats' || savedView === 'profile' || savedView === 'listDetail' || savedView === 'login' || savedView === 'landing')) {
                            hashView = savedView;
                        }
                    }

                    // CRITICAL: Never redirect away from habits view - preserve it at all costs
                    const isHabitsView = hashView === 'habits' || preservedView === 'habits' || localStorage.getItem('lastView') === 'habits';
                    if (isHabitsView) {
                        hashView = 'habits';
                    }

                    const initialState: { view: View; listDetailId: string | null; taskToEdit: Partial<Task> | null; habitForStats: Habit | null } = {
                        view: hashView,
                        listDetailId: null,
                        taskToEdit: null,
                        habitForStats: null,
                    };
                    window.history.replaceState(initialState, '', `/#${hashView}`);
                    setView(hashView);
                    logger.debug('View set after OAuth', { view: hashView }, 'App');
                } else if (attempts < maxAttempts) {
                    attempts++;
                    setTimeout(checkUrlCleaned, 200);
                } else {
                    // Fallback: try to restore from localStorage or default to tasks
                    const savedView = localStorage.getItem('lastView') as View | null;
                    const fallbackView = (savedView && (savedView === 'tasks' || savedView === 'lists' || savedView === 'habits' || savedView === 'addTask' || savedView === 'addHabit' || savedView === 'habitStats' || savedView === 'profile' || savedView === 'listDetail' || savedView === 'login' || savedView === 'landing'))
                        ? savedView
                        : 'tasks';
                    logger.warn('URL not cleaned after max attempts, using fallback view', { view: fallbackView }, 'App');
                    const initialState: { view: View; listDetailId: string | null; taskToEdit: Partial<Task> | null; habitForStats: Habit | null } = {
                        view: fallbackView,
                        listDetailId: null,
                        taskToEdit: null,
                        habitForStats: null,
                    };
                    window.history.replaceState(initialState, '', `/#${fallbackView}`);
                    setView(fallbackView);
                }
            };

            // Start checking immediately
            setTimeout(checkUrlCleaned, 100);
            return;
        }

        // Normal initialization
        const currentHash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
        let initialView: View = (currentHash === 'tasks' || currentHash === 'lists' || currentHash === 'habits' || currentHash === 'addTask' || currentHash === 'addHabit' || currentHash === 'habitStats' || currentHash === 'profile' || currentHash === 'listDetail' || currentHash === 'login' || currentHash === 'landing')
            ? currentHash as View
            : (() => {
                // Try to restore from localStorage (for habits view with Weekly/Overall tabs)
                const savedView = localStorage.getItem('lastView') as View | null;
                if (savedView && (savedView === 'tasks' || savedView === 'lists' || savedView === 'habits' || savedView === 'addTask' || savedView === 'addHabit' || savedView === 'habitStats' || savedView === 'profile' || savedView === 'listDetail' || savedView === 'login' || savedView === 'landing')) {
                    return savedView;
                }
                return 'tasks';
            })();

        // CRITICAL: Never redirect away from habits view on page refresh - preserve it at all costs
        // If hash is 'habits' or saved view is 'habits', keep it as habits even if user is not authenticated
        const isHabitsView = initialView === 'habits' || currentHash === 'habits' || localStorage.getItem('lastView') === 'habits';

        // CRITICAL FIX: Check for OAuth callback before redirecting to login
        // On mobile/PWA, OAuth callback processing can take time, so we need to wait
        const isOAuthCallback = currentHash.includes('access_token') || currentHash.includes('type=recovery') || window.location.href.includes('access_token');
        
        // If user is not authenticated and trying to access protected routes, redirect to login
        // BUT: Don't redirect if we're processing OAuth callback or still fetching
        // BUT: Preserve habits view if that's what was requested
        // When no user, redirect to main login screen (not Profile's LoggedOutView — e.g. after "Проверить вход")
        if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current && initialView !== 'login' && initialView !== 'landing') {
            // If this is habits view, keep it - don't redirect to login (user might be authenticated soon)
            if (!isHabitsView) {
                initialView = 'login';
                // Update URL immediately with root path
                window.history.replaceState({ view: initialView, listDetailId: null, taskToEdit: null, habitForStats: null }, '', `/#${initialView}`);
            } else {
                // Ensure habits view is preserved
                initialView = 'habits';
                window.history.replaceState({ view: initialView, listDetailId: null, taskToEdit: null, habitForStats: null }, '', '/#habits');
            }
        }

        // Only initialize history state if it's not already set
        // This prevents unnecessary updates in React.StrictMode
        if (!window.history.state || !window.history.state.view) {
            // CRITICAL: For habits view, always ensure it's set correctly
            const finalView = isHabitsView ? 'habits' : initialView;
            const initialState: { view: View; listDetailId: string | null; taskToEdit: Partial<Task> | null; habitForStats: Habit | null } = {
                view: finalView,
                listDetailId: null,
                taskToEdit: null,
                habitForStats: null,
            };
            // Use root path for all views
            // Only update if hash doesn't match or state is missing
            // CRITICAL: For habits view, always ensure hash is 'habits'
            const hashToUse = isHabitsView ? 'habits' : finalView;
            if (currentHash !== hashToUse || !window.history.state) {
                window.history.replaceState(initialState, '', `/#${hashToUse}`);
            }
            // Update view state to match URL only if different
            // CRITICAL: Always set to habits if it's habits view
            if (finalView !== view) {
                setView(finalView);
            }
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Handle browser back/forward navigation
    useEffect(() => {
        const handlePopState = (event: PopStateEvent) => {
            // Save current scroll position before navigating away
            if (mainScrollRef.current && (view === 'tasks' || view === 'lists')) {
                saveScrollPosition(view, {
                    scrollTop: mainScrollRef.current.scrollTop,
                    scrollLeft: mainScrollRef.current.scrollLeft || 0,
                });
            }

            // Always process popstate, but use flag to prevent navigation loops
            const state = event.state;
            let newView: View | null = null;

            if (state && state.view) {
                // Restore state from history
                newView = state.view;
            } else {
                // Fallback: try to get view from URL hash
                const hash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
                if (hash === 'tasks' || hash === 'lists' || hash === 'habits' || hash === 'addTask' || hash === 'addHabit' || hash === 'habitStats' || hash === 'profile' || hash === 'listDetail' || hash === 'login' || hash === 'landing') {
                    newView = hash as View;
                } else {
                    // Try to restore from localStorage (for habits view with Weekly/Overall tabs)
                    const savedView = localStorage.getItem('lastView') as View | null;
                    if (savedView && (savedView === 'tasks' || savedView === 'lists' || savedView === 'habits' || savedView === 'addTask' || savedView === 'addHabit' || savedView === 'habitStats' || savedView === 'profile' || savedView === 'listDetail' || savedView === 'login' || savedView === 'landing')) {
                        newView = savedView;
                    } else {
                        // Default to tasks if no hash
                        newView = 'tasks';
                    }
                }
            }

            // CRITICAL: Never redirect away from habits view - preserve it at all costs
            // If we're on habits view (including Weekly/Overall tabs), don't change it
            const isCurrentHabitsView = view === 'habits' || localStorage.getItem('lastView') === 'habits';
            if (isCurrentHabitsView && newView !== 'habits') {
                // If we're trying to navigate away from habits, restore it
                logger.debug('Preventing redirect away from habits view in popstate', { attemptedView: newView, currentView: view }, 'App');
                newView = 'habits';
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

                setView(newView);
                setListDetailId(state?.listDetailId || null);
                setTaskToEdit(state?.taskToEdit || null);
                // Restore subtaskToEdit if present in state
                setSubtaskToEdit(state?.subtaskToEdit || null);
                // Restore habitForStats if present in state or if view is habitStats
                if (newView === 'habitStats') {
                    if (state?.habitForStats) {
                        setHabitForStats(state.habitForStats);
                    } else if (!habitForStats) {
                        // If we're navigating to habitStats but don't have habit in state,
                        // try to restore from URL or wait for habits to load
                        logger.warn('Navigating to habitStats without habit in state', undefined, 'App');
                        // Try to find habit from habits array if we have a habit ID in URL params
                        if (habits.length > 0) {
                            // Try to get habit ID from URL if present
                            const urlParams = new URLSearchParams(window.location.search);
                            const habitId = urlParams.get('habitId');
                            if (habitId) {
                                const habit = habits.find(h => h.id === habitId);
                                if (habit) {
                                    setHabitForStats(habit);
                                } else {
                                    // Habit not found - redirect only if not navigating
                                    if (!isNavigatingRef.current) {
                                        navigateTo('habits', true);
                                    }
                                }
                            } else {
                                // No habitId in URL - redirect only if not navigating
                                if (!isNavigatingRef.current) {
                                    navigateTo('habits', true);
                                }
                            }
                        }
                        // If habits.length === 0, don't redirect - wait for habits to load
                        // The useEffect above will handle restoration or redirect
                    }
                } else {
                    // Clear habitForStats when navigating away from habitStats
                    if (habitForStats) {
                        setHabitForStats(null);
                    }
                }

                // Note: Scroll position restoration for main views is handled in useLayoutEffect
                // which runs after setView updates
                // Restore scroll position for listDetail
                if (newView === 'listDetail' && state?.listDetailId) {
                    setTimeout(() => {
                        const savedPosition = getScrollPosition(`listDetail-${state.listDetailId}`);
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
            // Skip if we're currently navigating programmatically
            if (isNavigatingRef.current) {
                return;
            }

            const currentHash = window.location.hash.replace('#', '').split('?')[0].split('&')[0]; // Get hash without query params
            if (currentHash === 'tasks' || currentHash === 'lists' || currentHash === 'habits' || currentHash === 'addTask' || currentHash === 'addHabit' || currentHash === 'habitStats' || currentHash === 'profile' || currentHash === 'listDetail' || currentHash === 'login' || currentHash === 'landing') {
                const newView = currentHash as View;
                // CRITICAL: Never redirect away from habits view - preserve it at all costs
                const isHabitsView = newView === 'habits' || localStorage.getItem('lastView') === 'habits';
                if (isHabitsView && newView !== 'habits') {
                    // If we're trying to navigate away from habits, restore it
                    logger.debug('Preventing redirect away from habits view', { attemptedView: newView, currentView: view }, 'App');
                    window.history.replaceState({ view: 'habits', listDetailId: null, taskToEdit: null, habitForStats: null }, '', '/#habits');
                    if (view !== 'habits') {
                        setView('habits');
                    }
                    return;
                }
                if (newView !== view) {
                    logger.debug('Hash changed', { newView, currentView: view }, 'App');
                    // Set flag to prevent recursive calls
                    isNavigatingRef.current = true;
                    setView(newView);
                    // Only update history if state doesn't match
                    const currentState = window.history.state;
                    if (!currentState || currentState.view !== newView) {
                        // Use root path for all views
                        window.history.replaceState(
                            { view: newView, listDetailId: null, taskToEdit: null, habitForStats: newView === 'habitStats' ? habitForStats : null },
                            '',
                            `/#${newView}`
                        );
                    }
                    // Reset flag after a short delay
                    setTimeout(() => {
                        isNavigatingRef.current = false;
                    }, 100);
                }
            }
        };

        window.addEventListener('hashchange', handleHashChange);

        return () => {
            window.removeEventListener('popstate', handlePopState);
            window.removeEventListener('hashchange', handleHashChange);
        };
    }, [view]);

    // Navigate function with history management
    const navigateTo = React.useCallback((newView: View, addToHistory: boolean = true) => {
        isNavigatingRef.current = true;

        // Save current view to localStorage for persistence (especially for habits view with Weekly/Overall tabs)
        if (newView === 'tasks' || newView === 'lists' || newView === 'habits' || newView === 'addTask' || newView === 'addHabit' || newView === 'habitStats' || newView === 'profile' || newView === 'listDetail' || newView === 'login' || newView === 'landing') {
            localStorage.setItem('lastView', newView);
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
            // Clear habitForStats when navigating to main views (but not when navigating away from habitStats)
            if (view !== 'habitStats') {
                setHabitForStats(null);
            }
        } else if (newView === 'profile') {
            setTaskToEdit(null);
            localStorage.removeItem('editingTaskId');
            // Keep listDetailId if coming from listDetail
        } else if (newView !== 'habitStats' && newView !== 'addHabit') {
            // Clear habitForStats when navigating away from habitStats or addHabit
            if (view === 'habitStats' || view === 'addHabit') {
                // Don't clear when navigating FROM these views, only when navigating TO other views
                // The back navigation will handle clearing
            }
        }

        // For main navigation (tasks/lists/habits via bottom nav), replace state instead of push
        // For modal/detail screens (addTask, addHabit, listDetail, profile), push to history
        const isMainView = newView === 'tasks' || newView === 'lists' || newView === 'habits';

        // Create state object - only include relevant data for the target view
        const state: { view: View; listDetailId: string | null; taskToEdit: Partial<Task> | null; habitForStats: Habit | null } = {
            view: newView,
            listDetailId: null,
            taskToEdit: null,
            habitForStats: null,
        };

        // Only preserve listDetailId if we're navigating to listDetail
        if (newView === 'listDetail' && listDetailId) {
            state.listDetailId = listDetailId;
        }

        // Only preserve taskToEdit if we're navigating to addTask
        if (newView === 'addTask' && taskToEdit) {
            state.taskToEdit = taskToEdit;
        }

        // Only preserve habitForStats if we're navigating to habitStats
        if (newView === 'habitStats' && habitForStats) {
            state.habitForStats = habitForStats;
        }

        // Use root path for all views
        const url = `/#${newView}`;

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
    }, [listDetailId, taskToEdit, view]);

    useEffect(() => {
        const previousUser = previousUserRef.current;

        // Only handle user state changes if we're not in the middle of navigation
        // This prevents breaking back navigation
        if (isNavigatingRef.current) {
            previousUserRef.current = user;
            return;
        }

        if (user && !previousUser) {
            // User just logged in
            // If user logs in while on profile, navigate to tasks
            // BUT: If we were on habits view, restore it instead
            if (view === 'profile') {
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
    }, [user, view, navigateTo]);

    // CRITICAL: Restore habitForStats from URL when habits are loaded (e.g., after page refresh)
    // This must be after navigateTo is defined
    useEffect(() => {
        if (view === 'habitStats' && !habitForStats && habits.length > 0) {
            const hash = window.location.hash.replace('#', '');
            if (hash === 'habitStats') {
                const urlParams = new URLSearchParams(window.location.search);
                const habitId = urlParams.get('habitId');
                if (habitId) {
                    const habit = habits.find(h => h.id === habitId);
                    if (habit) {
                        logger.debug('Restoring habitForStats from URL', { habitId: habit.id, title: habit.title }, 'App');
                        setHabitForStats(habit);
                    } else {
                        // Habit not found - redirect to habits only if we're not navigating
                        logger.warn('Habit not found in habits array', { habitId }, 'App');
                        if (!isNavigatingRef.current) {
                            navigateTo('habits', true);
                        }
                    }
                } else {
                    // No habitId in URL - redirect to habits only if we're not navigating
                    logger.warn('Navigating to habitStats without habitId in URL', undefined, 'App');
                    if (!isNavigatingRef.current) {
                        navigateTo('habits', true);
                    }
                }
            }
        }
    }, [view, habitForStats, habits, navigateTo]);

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

        setTaskToEdit(task);
        const state = {
            view: 'addTask' as View,
            listDetailId: listDetailId,
            taskToEdit: task,
        };
        window.history.pushState(state, '', '/#addTask');
        setView('addTask');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleAddTask = (dateForNewTask: string, listId?: string) => {
        // Save current scroll position before navigating to modal
        if (mainScrollRef.current && (view === 'tasks' || view === 'lists')) {
            saveScrollPosition(view, {
                scrollTop: mainScrollRef.current.scrollTop,
                scrollLeft: mainScrollRef.current.scrollLeft || 0,
            });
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
        };
        window.history.pushState(state, '', '/#addTask');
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
        window.history.pushState(state, '', '/#listDetail');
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

    const handleAddHabit = (dateForNewHabit: string) => {
        // Save current scroll position before navigating to modal
        if (mainScrollRef.current && (view === 'tasks' || view === 'lists' || view === 'habits')) {
            saveScrollPosition(view, {
                scrollTop: mainScrollRef.current.scrollTop,
                scrollLeft: mainScrollRef.current.scrollLeft || 0,
            });
        }
        setHabitToEdit({ startDate: dateForNewHabit });
        const state = {
            view: 'addHabit' as View,
            listDetailId: null,
            taskToEdit: null,
            habitToEdit: { startDate: dateForNewHabit },
        };
        window.history.pushState(state, '', '/#addHabit');
        setView('addHabit');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleDoneAddHabit = () => {
        setHabitToEdit(null);
        // Set flag to prevent auth checks during back navigation
        isNavigatingRef.current = true;
        window.history.back();
        // Reset flag after navigation completes
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 100);
    };

    const handleShowHabitStats = (habit: Habit) => {
        setHabitForStats(habit);
        const state = {
            view: 'habitStats' as View,
            habitForStats: habit,
        };
        window.history.pushState(state, '', `/#habitStats?habitId=${habit.id}`);
        setView('habitStats');
        isNavigatingRef.current = true;
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 0);
    };

    const handleBackFromHabitStats = () => {
        setHabitForStats(null);
        isNavigatingRef.current = true;
        window.history.back();
        setTimeout(() => {
            isNavigatingRef.current = false;
        }, 100);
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
        const url = `/#editSubtask`;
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
        // Set flag to prevent auth checks during back navigation
        isNavigatingRef.current = true;
        window.history.back();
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

    // Show splash screen while fetching initial data (regardless of user state)
    // This ensures the loading screen disappears only after setupData completes
    if (isFetching) {
        logger.debug('Showing SplashScreen', { isFetching, hasUser: !!user }, 'App');
        return <SplashScreen />;
    }

    const renderContent = () => {
        if (view === 'landing') {
            return <LandingScreen navigateTo={navigateTo} />;
        }
        // Show welcome screen on login view (only for unauthenticated users)
        if (view === 'login') {
            // CRITICAL: If user is authenticated but somehow on login view, redirect to tasks
            // This prevents breaking back navigation when user is logged in
            // BUT: If we were on habits view, restore it instead
            if (user) {
                const savedView = localStorage.getItem('lastView') as View | null;
                if (savedView === 'habits') {
                    navigateTo('habits', true);
                } else {
                    navigateTo('tasks', true);
                }
                return null;
            }
            return (
                <div className="flex flex-col h-full w-full bg-background-light dark:bg-background-dark">
                    <main className="flex-1 overflow-hidden flex items-center justify-center w-full">
                        <WelcomeScreen navigateTo={navigateTo} />
                    </main>
                </div>
            );
        }

        if (subtaskToEdit) {
            return <EditSubtaskScreen onDone={handleDoneEditSubtask} subtask={subtaskToEdit.subtask} taskId={subtaskToEdit.taskId} />;
        }
        if (view === 'addTask') {
            // CRITICAL FIX: Check for OAuth callback and isFetching before redirecting
            const isOAuthCallback = window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery') || window.location.href.includes('access_token');
            // CRITICAL: Only redirect if user is not authenticated AND we're not fetching AND not processing OAuth callback
            // AND we're not in the middle of navigation AND not in OAuth grace period
            if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current) {
                // Don't redirect during navigation to avoid breaking back button
                if (!isNavigatingRef.current) {
                    navigateTo('login', true);
                }
                return null;
            }
            // If we're processing OAuth callback or fetching, wait
            if (!user && (isFetching || isOAuthCallback)) {
                return null;
            }
            return <AddTaskScreen onDone={handleDoneAddTask} taskToEdit={taskToEdit} currentDate={currentDate} />;
        }
        if (view === 'addHabit') {
            // CRITICAL FIX: Check for OAuth callback and isFetching before redirecting
            const isOAuthCallback = window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery') || window.location.href.includes('access_token');
            // CRITICAL: Only redirect if user is not authenticated AND we're not fetching AND not processing OAuth callback AND not in OAuth grace period
            if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current) {
                if (!isNavigatingRef.current) {
                    navigateTo('login', true);
                }
                return null;
            }
            // If we're processing OAuth callback or fetching, wait
            if (!user && (isFetching || isOAuthCallback)) {
                return null;
            }
            return <AddHabitScreen onDone={handleDoneAddHabit} habitToEdit={habitToEdit} />;
        }
        if (view === 'habitStats') {
            // CRITICAL FIX: Check for OAuth callback and isFetching before redirecting
            const isOAuthCallback = window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery') || window.location.href.includes('access_token');
            // CRITICAL: Only redirect if user is not authenticated AND we're not fetching AND not processing OAuth callback AND not in OAuth grace period
            if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current) {
                if (!isNavigatingRef.current) {
                    navigateTo('login', true);
                }
                return null;
            }
            // If we're processing OAuth callback or fetching, wait
            if (!user && (isFetching || isOAuthCallback)) {
                return null;
            }
            // If habitForStats is not set yet but we're on habitStats view, wait for it to be restored
            // This happens when page is refreshed and habits are still loading
            if (!habitForStats) {
                // Don't redirect immediately - wait for habitForStats to be restored from URL
                // The useEffect above will handle restoration or redirect if habit not found
                return null;
            }
            return <HabitStatsScreen habit={habitForStats} onBack={handleBackFromHabitStats} />;
        }
        if (view === 'profile') {
            return <ProfileScreen onBack={handleBackFromProfile} />;
        }
        if (view === 'listDetail' && listDetailId) {
            // CRITICAL FIX: Check for OAuth callback and isFetching before redirecting
            const isOAuthCallback = window.location.hash.includes('access_token') || window.location.hash.includes('type=recovery') || window.location.href.includes('access_token');
            // CRITICAL: Only redirect if user is not authenticated AND we're not fetching AND not processing OAuth callback AND not in OAuth grace period
            if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current) {
                if (!isNavigatingRef.current) {
                    navigateTo('login', true);
                }
                return null;
            }
            // If we're processing OAuth callback or fetching, wait
            if (!user && (isFetching || isOAuthCallback)) {
                return null;
            }
            return <ListDetailScreen listId={listDetailId} onBack={handleBackFromListDetail} onEditTask={handleEditTask} onEditSubtask={handleEditSubtask} />;
        }

        // Main layout for tasks and lists (only for authenticated users)
        // CRITICAL FIX: Check for OAuth callback and isFetching before redirecting
        // On mobile/PWA, OAuth callback processing can take time, so we need to wait
        const currentHashForOAuth = window.location.hash;
        const isOAuthCallback = currentHashForOAuth.includes('access_token') || currentHashForOAuth.includes('type=recovery') || window.location.href.includes('access_token');
        
        // CRITICAL: Only redirect if user is not authenticated AND we're not fetching AND not processing OAuth callback
        // AND we're not in the middle of navigation AND not in OAuth grace period
        if (!user && !isFetching && !isOAuthCallback && Date.now() >= oauthGracePeriodEndRef.current) {
            // Don't redirect during navigation to avoid breaking back button
            if (!isNavigatingRef.current) {
                navigateTo('login', true);
            }
            return null;
        }
        
        // If we're processing OAuth callback or fetching, show loading state instead of redirecting
        if (!user && (isFetching || isOAuthCallback)) {
            // Don't redirect - wait for OAuth callback to complete or fetching to finish
            return null;
        }

        return (
            <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
                {view !== 'lists' && <Header navigateTo={navigateTo} />}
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
                    className="flex-grow overflow-y-auto pb-20"
                >
                    {/* FIX: Removed unused `onAddTask` prop from `TasksScreen` to resolve TypeScript error. */}
                    {view === 'tasks' && <TasksScreen onEditTask={handleEditTask} onEditSubtask={handleEditSubtask} currentDate={currentDate} setCurrentDate={(date: string) => {
                        setCurrentDate(date);
                        // Save to localStorage whenever date changes
                        localStorage.setItem('tasksCurrentDate', date);
                    }} onAddTask={() => handleAddTask(currentDate)} navigateTo={navigateTo} />}
                    {view === 'lists' && <ListsScreen onSelectList={handleSelectList} onBack={() => navigateTo('tasks')} />}
                    {view === 'habits' && (
                        <HabitsScreen
                            navigateTo={navigateTo}
                            onAddHabit={() => handleAddHabit(getToday())}
                            habits={habits}
                            onToggleHabit={(habitId: string, date: string, index?: number) => {
                                toggleHabitCompletion(habitId, date, index);
                            }}
                            onUpdateGoalProgress={(habitId: string, date: string, progress: number) => {
                                updateGoalProgress(habitId, date, progress);
                            }}
                            onEditHabit={(habit: Habit) => {
                                setHabitToEdit(habit);
                                navigateTo('addHabit');
                            }}
                            onDeleteHabit={(habitId: string) => {
                                deleteHabit(habitId);
                            }}
                            onShowStats={handleShowHabitStats}
                            onUpdateHabitOrder={updateHabitOrder}
                            currentDate={habitsCurrentDate}
                            setCurrentDate={(date: string) => {
                                setHabitsCurrentDate(date);
                                localStorage.setItem('habitsCurrentDate', date);
                            }}
                        />
                    )}
                </main>
                {view !== 'login' && <BottomNav activeView={view} navigateTo={navigateTo} />}
            </div>
        );
    };

    return (
        <div className="app-height w-screen overflow-hidden font-sans antialiased relative">
            {renderContent()}
        </div>
    );
}

export default App;