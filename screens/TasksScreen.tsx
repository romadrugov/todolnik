import { Check, ChevronLeft, ChevronRight, List as ListIcon, Plus } from 'lucide-react';
import { getDailyHabitProgress } from '../utils/dailyHabitProgress';
import { getTasksForDate } from '../utils/dayProgress';
import MixedHomeList from '../components/MixedHomeList';
import type { HomeItem } from '../utils/unifiedHome';
import CreateItemMenu from '../components/CreateItemMenu';
import FirstRun from '../components/start/FirstRun';
import type { HabitIdea } from '../components/start/starters';
import InitialDataState from '../components/InitialDataState';
import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'react';
import { useStore } from '../context/AppContext';
import { type Task, type List, type SubTask, type DateFilter } from '../types';
import TaskList from '../components/TaskList';
import DayProgress from '../components/feed/DayProgress';
import TimeGroup, { TIME_GROUP_IDS, groupByTime } from '../components/feed/TimeGroup';
import { useLingering } from '../components/feed/motion';
import { useToday } from '../utils/useToday';
import { useDashboardLayout } from '../utils/useDesktopLayout';
import { useSettings } from '../context/HomePreferencesContext';
import StatsSheet from '../components/feed/StatsSheet';
import DateSheet from '../components/feed/DateSheet';
import { showSnack } from '../components/feed/snackbar';
import { feedTone } from '../utils/listColors';

import {
    getToday,
    getTomorrow,
    getNextDay,
    getPreviousDay,
    movedOccurrence,
    movedTo,
} from '../utils/dateUtils';
import { isTaskFullyCompletedForDate } from '../utils/taskCompletionUtils';
import { saveScrollPosition, getScrollPosition } from '../utils/scrollPosition';
import { logger } from '../utils/logger';

type ListWithTasks = { list: List; tasks: Task[]; allCompleted: boolean; };


// --- COMPONENT ---
interface TasksScreenProps {
    onEditTask: (task: Task) => void;
    onEditSubtask?: (subtask: SubTask, taskId: string) => void;
    currentDate: string;
    setCurrentDate: (date: string) => void;
    onAddTask: () => void;
    onAddHabit?: (idea?: HabitIdea) => void;
    renderHabits?: (renderMixedItems: (items: HomeItem[]) => React.ReactNode) => React.ReactNode;
    navigateTo: (view: import('../types').View) => void;
    onEditList?: (listId: string) => void;
}

const TasksScreen: React.FC<TasksScreenProps> = ({ onEditTask, onEditSubtask, currentDate, setCurrentDate, onAddTask, onAddHabit, renderHabits, navigateTo, onEditList }) => {
    const unified = !!onAddHabit;
    const isWide = useDashboardLayout();
    const today = useToday();
    const { lists, tasks, habits, initialDataStatus, toggleTaskCompletion, deleteTask, skipTask, updateListOrder, updateTask, updateSubtask, user, uiState, toggleListExpanded, setAllListsExpanded, toggleHiddenCompleted } = useStore();
    
    const [{ group, doneLast }] = useSettings();
    const byTime = unified && group === 'time';
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const [isStatsOpen, setIsStatsOpen] = useState(false);
    /** What the date sheet is open for. */
    const [moving, setMoving] = useState<{ task: Task; subtask?: SubTask } | null>(null);

    const expandedLists = uiState.expandedLists;
    const hiddenCompletedLists = uiState.hiddenCompletedLists;

    // Drag and Drop state
    const dragList = useRef<ListWithTasks | null>(null);
    const [draggedListId, setDraggedListId] = useState<string | null>(null);
    const [localSortedLists, setLocalSortedLists] = useState<ListWithTasks[]>([]);
    /** Expected order after drag - don't sync until sortedLists matches this */
    const expectedOrderRef = useRef<string[] | null>(null);
    
    // Touch tracking for scroll vs drag detection
    const touchStartPos = useRef<{ x: number; y: number; time: number } | null>(null);
    const isScrollingRef = useRef(false);
    const dragElementRef = useRef<HTMLElement | null>(null);
    // Track draggable state per list to prevent React from resetting it
    const listDraggableState = useRef<Map<string, boolean>>(new Map());
    
    // Pinch gesture tracking for expand/collapse all lists
    const pinchStartDistance = useRef<number | null>(null);
    const pinchInitialState = useRef<{ allExpanded: boolean } | null>(null);
    const hasPinchTriggered = useRef(false);
    const listsContainerRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    
    // Date gestures use a locked direction: scrolling, pinching and reordering
    // must never leave a partially translated day or accidentally change dates.
    const isSwiping = useRef(false);
    const swipeBusy = useRef(false);
    const swipeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const swipeFrame = useRef<number | undefined>(undefined);
    const swipeDate = useRef(currentDate);
    const dateSetter = useRef(setCurrentDate);
    dateSetter.current = setCurrentDate;
    const [swipeOffset, setSwipeOffset] = useState(0);
    const [isAnimating, setIsAnimating] = useState(false);
    const screenContainerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const container = screenContainerRef.current;
        if (!container) return;
        let start: { x: number; y: number; time: number; date: string } | null = null;
        const reordering = () => !!container.querySelector('[data-reordering="true"]');
        const clearGesture = () => {
            start = null;
            isSwiping.current = false;
        };
        const cancelGesture = () => {
            if (isSwiping.current) setSwipeOffset(0);
            clearGesture();
        };
        const animateBack = () => {
            swipeBusy.current = true;
            setIsAnimating(true);
            setSwipeOffset(0);
            swipeTimer.current = setTimeout(() => {
                swipeBusy.current = false;
                setIsAnimating(false);
            }, 250);
        };
        const onStart = (e: TouchEvent) => {
            if (e.touches.length !== 1 || reordering()) {
                cancelGesture();
                return;
            }
            if (swipeBusy.current) return;
            const target = e.target as HTMLElement;
            if (target.closest('input,textarea,select,[contenteditable],.Calendar,[role="dialog"]') ||
                target.closest('[style*="z-index: 9999"],[style*="z-index:9999"]')) return;
            const t = e.touches[0];
            start = { x: t.clientX, y: t.clientY, time: Date.now(), date: swipeDate.current };
        };
        const onMove = (e: TouchEvent) => {
            if (!start) return;
            if (start.date !== swipeDate.current || e.defaultPrevented || reordering() || e.touches.length !== 1 || pinchStartDistance.current !== null) {
                cancelGesture();
                return;
            }
            const t = e.touches[0];
            const dx = t.clientX - start.x, dy = t.clientY - start.y;
            if (!isSwiping.current) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
                if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
                    clearGesture();
                    return;
                }
                isSwiping.current = true;
            }
            if (e.cancelable) e.preventDefault();
            const width = container.clientWidth || window.innerWidth;
            setSwipeOffset(Math.max(-width, Math.min(width, dx * 0.8)));
        };
        const onEnd = (e: TouchEvent) => {
            if (!start || !isSwiping.current || reordering() || e.defaultPrevented || e.touches.length !== 0) {
                cancelGesture();
                return;
            }
            const t = e.changedTouches[0];
            if (!t) { cancelGesture(); return; }
            const dx = t.clientX - start.x, dy = t.clientY - start.y;
            const elapsed = Math.max(1, Date.now() - start.time);
            const width = container.clientWidth || window.innerWidth;
            const date = start.date;
            clearGesture();
            if (e.cancelable) e.preventDefault();
            // A deliberate long swipe is valid at any speed. Shorter flicks
            // need horizontal velocity, not an arbitrary maximum gesture time.
            const enough = Math.abs(dx) >= Math.min(80, width * 0.2) ||
                (Math.abs(dx) >= 35 && Math.abs(dx) / elapsed >= 0.25);
            if (!enough || Math.abs(dx) <= Math.abs(dy) * 1.1) {
                animateBack();
                return;
            }
            const direction = dx > 0 ? 1 : -1;
            const nextDate = direction > 0 ? getPreviousDay(date) : getNextDay(date);
            swipeBusy.current = true;
            setIsAnimating(true);
            setSwipeOffset(direction * width);
            swipeTimer.current = setTimeout(() => {
                // Place the next day's content offscreen without transition,
                // then animate it into view on the next painted frame.
                setIsAnimating(false);
                swipeDate.current = nextDate;
                dateSetter.current(nextDate);
                setSwipeOffset(-direction * width);
                swipeFrame.current = requestAnimationFrame(() => {
                    swipeFrame.current = requestAnimationFrame(() => {
                        setIsAnimating(true);
                        setSwipeOffset(0);
                        swipeTimer.current = setTimeout(() => {
                            swipeBusy.current = false;
                            setIsAnimating(false);
                        }, 300);
                    });
                });
            }, 250);
        };
        const onCancel = () => cancelGesture();
        container.addEventListener('touchstart', onStart, { passive: true, capture: true });
        container.addEventListener('touchmove', onMove, { passive: false, capture: true });
        container.addEventListener('touchend', onEnd, { passive: false, capture: true });
        container.addEventListener('touchcancel', onCancel, true);
        return () => {
            container.removeEventListener('touchstart', onStart, true);
            container.removeEventListener('touchmove', onMove, true);
            container.removeEventListener('touchend', onEnd, true);
            container.removeEventListener('touchcancel', onCancel, true);
            clearTimeout(swipeTimer.current);
            if (swipeFrame.current !== undefined) cancelAnimationFrame(swipeFrame.current);
        };
    }, []);

    // Button/calendar navigation cancels pending gesture animation.
    useEffect(() => {
        if (swipeDate.current !== currentDate) {
            swipeDate.current = currentDate;
            clearTimeout(swipeTimer.current);
            if (swipeFrame.current !== undefined) cancelAnimationFrame(swipeFrame.current);
            swipeBusy.current = false;
            isSwiping.current = false;
            setIsAnimating(false);
            setSwipeOffset(0);
        }
    }, [currentDate]);

    // Reset scroll to top when date changes (swipe or Today/Tomorrow) so new day starts from top; skip initial mount.
    const prevDateRef = useRef<string>(currentDate);
    useEffect(() => {
        if (prevDateRef.current !== currentDate) {
            prevDateRef.current = currentDate;
            if (scrollContainerRef.current) {
                scrollContainerRef.current.scrollTop = 0;
            }
        }
    }, [currentDate]);


    // DERIVED STATE: Determine the active filter based on the currentDate prop, making it the single source of truth.
    const dateFilter = useMemo<DateFilter>(() => {
        if (currentDate === today) return 'Today';
        if (currentDate === getTomorrow()) return 'Tomorrow';
        return 'Other';
    }, [currentDate, today]);

    // Check if current date is in the past (before today)
    const isPastDate = currentDate < today;

    const { listsWithTasks, completedTasksCount, totalTasksCount } = useMemo(() => {
        const tasksForPeriod = getTasksForDate(tasks, currentDate);
        const total = tasksForPeriod.length;
        const completed = tasksForPeriod.filter(t => isTaskFullyCompletedForDate(t, lists.find(l => l.id === t.listId) ?? null, currentDate, user?.id)).length;

        // Separate tasks with valid listId and tasks without listId
        const tasksWithListId = tasksForPeriod.filter(t => t.listId && lists.some(l => l.id === t.listId));
        const tasksWithoutListId = tasksForPeriod.filter(t => !t.listId || !lists.some(l => l.id === t.listId));
        
        // Tasks without valid listId are handled by creating an "Uncategorized" list
        
        const listsWithFilteredTasks = lists.map(list => {
            const tasksForList = tasksWithListId.filter(t => t.listId === list.id);
            if (tasksForList.length === 0) return null;

            // CRITICAL FIX: Sort tasks by position to ensure consistent order
            // This prevents flickering when data updates
            const sortedTasksForList = [...tasksForList].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

            const completedCountForList = sortedTasksForList.filter(t =>
                isTaskFullyCompletedForDate(t, list, currentDate, user?.id)
            ).length;
            const allCompleted = sortedTasksForList.length > 0 && completedCountForList === sortedTasksForList.length;

            return { list, tasks: sortedTasksForList, allCompleted };
        }).filter((item): item is ListWithTasks => item !== null);
        
        // If there are tasks without listId, create a virtual "Uncategorized" list for them
        // This ensures all tasks are visible even if they don't have a valid listId
        if (tasksWithoutListId.length > 0) {
            const sortedUncategorizedTasks = [...tasksWithoutListId].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
            const completedCount = sortedUncategorizedTasks.filter(t =>
                isTaskFullyCompletedForDate(t, null, currentDate, user?.id)
            ).length;
            const allCompleted = sortedUncategorizedTasks.length > 0 && completedCount === sortedUncategorizedTasks.length;
            
            const uncategorizedList: List = {
                id: '__uncategorized__',
                name: 'Uncategorized',
                color: 'bg-surface-variant-light dark:bg-surface-variant-dark',
                textColor: 'text-on-surface-variant-light dark:text-on-surface-variant-dark',
                position: 9999,
                userId: user?.id || ''
            };
            
            listsWithFilteredTasks.push({
                list: uncategorizedList,
                tasks: sortedUncategorizedTasks,
                allCompleted
            });
        }


        return {
            listsWithTasks: listsWithFilteredTasks,
            completedTasksCount: completed,
            totalTasksCount: total
        };
    }, [lists, tasks, currentDate, user, today]);

    const sortedLists = useMemo(() => {
        // Completed lists go to the end unless that is turned off, others maintain their position order
        const sorted = [...listsWithTasks].sort((a, b) => {
            // If one is completed and the other is not, completed goes last
            if (doneLast && a.allCompleted !== b.allCompleted) {
                return a.allCompleted ? 1 : -1;
            }
            return a.list.position - b.list.position;
        });
        return sorted;
    }, [listsWithTasks, doneLast]);

    useLayoutEffect(() => {
        if (draggedListId) return;
        
        // If we have an expected order from a recent drag, check if sortedLists matches it
        if (expectedOrderRef.current) {
            const currentOrder = sortedLists.map(l => l.list.id);
            const expectedOrder = expectedOrderRef.current;
            
            // Check if orders match (same IDs in same positions)
            const ordersMatch = currentOrder.length === expectedOrder.length &&
                currentOrder.every((id, index) => id === expectedOrder[index]);
            
            if (ordersMatch) {
                // Context has caught up with our drag - clear expected order and sync
                expectedOrderRef.current = null;
                setLocalSortedLists(sortedLists);
            } else {
                // Context hasn't caught up yet - keep localSortedLists as is
                return;
            }
        } else {
            // No pending drag - sync normally
            setLocalSortedLists(sortedLists);
        }
    }, [sortedLists, draggedListId]);

    // Ensure draggable state is maintained after re-renders (e.g., after expand/collapse)
    useEffect(() => {
        if (unified) return;
        // Use requestAnimationFrame to ensure DOM is ready
        requestAnimationFrame(() => {
            listDraggableState.current.forEach((isDraggable, listId) => {
                const element = document.querySelector(`[data-list-id="${listId}"]`) as HTMLElement;
                if (element && element.getAttribute('draggable') !== String(isDraggable)) {
                    element.setAttribute('draggable', String(isDraggable));
                }
            });
            // Also ensure all lists are draggable by default if not explicitly set
            localSortedLists.forEach(item => {
                if (!listDraggableState.current.has(item.list.id)) {
                    listDraggableState.current.set(item.list.id, true);
                    const element = document.querySelector(`[data-list-id="${item.list.id}"]`) as HTMLElement;
                    if (element) {
                        element.setAttribute('draggable', 'true');
                    }
                }
            });
        });
    }, [expandedLists, localSortedLists]);

    // Cards of the feed that hold tasks: lists or parts of the day.
    const timeGroups = useMemo(() => !byTime ? [] : groupByTime(listsWithTasks.flatMap(({ list, tasks }) => tasks.map(task => ({ task, list }))))
        .map(item => ({ ...item, allCompleted: item.items.every(({ task, list }) => isTaskFullyCompletedForDate(task, list, currentDate, user?.id)) })),
    [byTime, listsWithTasks, currentDate, user?.id]);
    const taskCards = useMemo(() => byTime ? timeGroups.map(({ id, allCompleted }) => ({ id, allCompleted })) :
        listsWithTasks.map(({ list, allCompleted }) => ({ id: list.id, allCompleted })), [byTime, timeGroups, listsWithTasks]);
    // A card that has just been finished is shown finished before it folds and moves down.
    const justFinished = useLingering(taskCards.map(card => card.id), id => !!taskCards.find(card => card.id === id)?.allCompleted, currentDate, 1100);

    // Auto-collapse cards when all tasks are completed
    const prevAllCompletedRef = useRef<Map<string, boolean>>(new Map());
    useEffect(() => {
        taskCards.forEach(({ id, allCompleted }) => {
            const settled = allCompleted && !justFinished.has(id);
            // Expansion is read here without a dependency, so opening a finished card by hand works.
            if (settled && !prevAllCompletedRef.current.get(id) && uiState.expandedLists[id] !== false) toggleListExpanded(id);
            prevAllCompletedRef.current.set(id, settled);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [taskCards, justFinished, toggleListExpanded]);

    const progressToday = getToday();
    const habitProgress = useMemo(() => unified ? getDailyHabitProgress(habits, currentDate, progressToday) : { completed: 0, total: 0, progress: 0 }, [unified, habits, currentDate, progressToday]);
    const totalItemsCount = totalTasksCount + habitProgress.total;
    const completedItemsCount = completedTasksCount + habitProgress.progress;
    const doneItemsCount = completedTasksCount + habitProgress.completed;

    const toggleExpanded = (listId: string) => {
        toggleListExpanded(listId);
    };

    const toggleShowCompleted = (listId: string) => {
        toggleHiddenCompleted(listId);
    };
    
    // Calculate distance between two touch points
    const getTouchDistance = (touch1: Touch, touch2: Touch): number => {
        const dx = touch2.clientX - touch1.clientX;
        const dy = touch2.clientY - touch1.clientY;
        return Math.sqrt(dx * dx + dy * dy);
    };
    
    // Expand all lists that have tasks for current date
    const expandAllLists = () => {
        const listIds = taskCards.map(card => card.id);
        // Update all lists at once to avoid async state issues
        setAllListsExpanded(listIds, true);
    };
    
    // Collapse all lists that have tasks for current date
    const collapseAllLists = () => {
        const listIds = taskCards.map(card => card.id);
        // Update all lists at once to avoid async state issues
        setAllListsExpanded(listIds, false);
    };
    
    // Handle pinch gesture for expand/collapse all
    // Use refs for capture phase handlers to avoid interfering with drag
    const handlePinchStartCapture = (e: React.TouchEvent) => {
        // Only handle if exactly 2 touches - this is a pinch gesture
        if (e.touches.length === 2) {
            e.preventDefault(); // Prevent browser zoom
            const distance = getTouchDistance(e.touches[0], e.touches[1]);
            pinchStartDistance.current = distance;
            // Check current state: determine if all lists are expanded
            // Default state is expanded (true), so we check if any are explicitly collapsed
            // We need to check if ALL lists are actually expanded (not just not collapsed)
            // If user opened only a few lists, we want to detect that and allow collapsing all
            
            // Count explicitly expanded and collapsed lists
            let explicitlyExpanded = 0;
            let explicitlyCollapsed = 0;
            let undefinedState = 0;
            
            taskCards.forEach(card => {
                const state = expandedLists[card.id];
                if (state === true) {
                    explicitlyExpanded++;
                } else if (state === false) {
                    explicitlyCollapsed++;
                } else {
                    undefinedState++; // undefined means default expanded
                }
            });
            
            // Consider all expanded if:
            // 1. No lists are explicitly collapsed AND
            // 2. Either all lists are explicitly expanded OR all are undefined (default state)
            // This ensures that if user opened only some lists, we can still collapse all
            const allExpanded = taskCards.length > 0 && 
                explicitlyCollapsed === 0 && 
                (explicitlyExpanded === taskCards.length || undefinedState === taskCards.length);
            pinchInitialState.current = { allExpanded };
            hasPinchTriggered.current = false;
        } else {
            // Reset pinch state if it's not a pinch gesture (single touch)
            pinchStartDistance.current = null;
            pinchInitialState.current = null;
            hasPinchTriggered.current = false;
        }
    };
    
    const handlePinchMoveCapture = (e: React.TouchEvent) => {
        // Only process if we have 2 touches and initial state
        // This is a pinch gesture, so we can process it
        if (e.touches.length === 2 && pinchStartDistance.current !== null && pinchInitialState.current !== null) {
            e.preventDefault(); // Prevent browser zoom
            const currentDistance = getTouchDistance(e.touches[0], e.touches[1]);
            const distanceChange = currentDistance - pinchStartDistance.current;
            const threshold = 40; // Minimum distance change (in pixels) to trigger action
            
            // Only trigger once per gesture to avoid multiple toggles
            if (!hasPinchTriggered.current && Math.abs(distanceChange) > threshold) {
                hasPinchTriggered.current = true;
                
                if (distanceChange > 0) {
                    // Pinch out (fingers moving apart) - expand all lists
                    // Always expand if not all are expanded, regardless of initial state
                    expandAllLists();
                } else {
                    // Pinch in (fingers moving together) - collapse all lists
                    // Always collapse if not all are collapsed, regardless of initial state
                    collapseAllLists();
                }
            }
        } else if (e.touches.length !== 2) {
            // If touch count changed (not 2 touches anymore), reset pinch state
            pinchStartDistance.current = null;
            pinchInitialState.current = null;
            hasPinchTriggered.current = false;
        }
    };
    
    const handlePinchEndCapture = () => {
        // Reset pinch state
        pinchStartDistance.current = null;
        pinchInitialState.current = null;
        hasPinchTriggered.current = false;
    };

    const handleToggle = async (taskId: string) => {
        try {
            await toggleTaskCompletion(taskId, currentDate);
        } catch (error) {
            logger.error('Failed to toggle a task', error, 'TasksScreen');
            showSnack('could not save the change');
        }
    };

    const handleDateSelect = (date: string) => {
        setCurrentDate(date);
        setIsCalendarOpen(false);
    };

    // Restore scroll position when component mounts
    useEffect(() => {
        const restorePosition = () => {
            if (scrollContainerRef.current) {
                const savedPosition = getScrollPosition('tasks');
                if (savedPosition && savedPosition.scrollTop > 0) {
                    logger.debug('TasksScreen: Restoring scroll position', savedPosition.scrollTop, 'TasksScreen');
                    scrollContainerRef.current.scrollTop = savedPosition.scrollTop;
                    if (savedPosition.scrollLeft !== undefined) {
                        scrollContainerRef.current.scrollLeft = savedPosition.scrollLeft;
                    }
                } else {
                    logger.debug('TasksScreen: No saved position to restore', savedPosition, 'TasksScreen');
                }
            } else {
                logger.debug('TasksScreen: scrollContainerRef.current is null', undefined, 'TasksScreen');
            }
        };
        
        // Use requestAnimationFrame to ensure DOM is ready
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                restorePosition();
            });
        });
    }, []);

    const handleFilterClick = (filter: DateFilter) => {
        if (filter === 'Today') {
            setCurrentDate(getToday());
        } else if (filter === 'Tomorrow') {
            setCurrentDate(getTomorrow());
        }
    };

    const handleDragStart = (e: React.DragEvent<HTMLDivElement>, item: ListWithTasks) => {
        // Prevent starting a drag from interactive elements like buttons
        if ((e.target as HTMLElement).closest('button')) {
            e.preventDefault();
            return;
        }

        dragList.current = item;
        setDraggedListId(item.list.id);
        
        // CRITICAL for iOS Safari: Set dataTransfer data and effectAllowed
        // iOS Safari requires dataTransfer.setData to enable drag
        e.dataTransfer.effectAllowed = 'move';
        // Use empty string or data URI to prevent iOS from treating it as navigable URL/search
        // Empty string is safest to prevent navigation behavior
        e.dataTransfer.setData('text/plain', '');
        // Also set custom type to store the actual data
        try {
          e.dataTransfer.setData('application/json', JSON.stringify({ type: 'list', id: item.list.id }));
        } catch (err) {
          // Ignore errors on older browsers
        }

        // Get the actual draggable element
        const dragElement = e.currentTarget;
        const rect = dragElement.getBoundingClientRect();
        
        // Find where the user actually touched/clicked
        // For touch events, use touch coordinates; for mouse, use clientX/clientY
        const touch = (e as any).changedTouches?.[0] || (e as any).touches?.[0];
        const clientX = touch?.clientX ?? e.clientX ?? rect.left + rect.width / 2;
        const clientY = touch?.clientY ?? e.clientY ?? rect.top;
        
        // Find the TaskList container and header section
        const taskListContainer = dragElement.querySelector('.fd-tone') as HTMLElement;
        const headerSection = taskListContainer?.querySelector('.fd-head') as HTMLElement;
        
        let dragGhost: HTMLElement;
        let offsetX: number;
        let offsetY: number;
        
        if (headerSection) {
            // Clone only the header section, not the entire list
            // This ensures the drag ghost is compact and appears at the correct position
            const headerRect = headerSection.getBoundingClientRect();
            
            // Create a wrapper div that mimics the TaskList container structure
            dragGhost = document.createElement('div');
            dragGhost.className = taskListContainer.className; // Copy classes including rounded-2xl and color
        dragGhost.style.position = 'absolute';
        dragGhost.style.top = '0';
        dragGhost.style.left = '-9999px';
        dragGhost.style.pointerEvents = 'none';
            dragGhost.style.width = `${taskListContainer.offsetWidth}px`;
            
            // Clone only the header section (without tasks)
            const headerClone = headerSection.cloneNode(true) as HTMLElement;
            dragGhost.appendChild(headerClone);
            
            // Calculate offset relative to the header section
            offsetX = clientX - headerRect.left;
            // If touch is within header, use relative offset from header
            // Otherwise use a fixed offset (middle of header)
            if (clientY >= headerRect.top && clientY <= headerRect.bottom) {
                offsetY = clientY - headerRect.top;
            } else {
                // Use middle of header as fallback
                offsetY = headerRect.height / 2;
            }
        } else {
            // Fallback: clone entire element (shouldn't happen normally)
            dragGhost = dragElement.cloneNode(true) as HTMLElement;
            dragGhost.style.width = `${dragElement.offsetWidth}px`;
            offsetX = clientX - rect.left;
            offsetY = Math.min(clientY - rect.top, 40); // Cap at small value
        }
        
        // Apply styling to drag ghost
        dragGhost.style.position = 'absolute';
        dragGhost.style.top = '0';
        dragGhost.style.left = '-9999px';
        dragGhost.style.pointerEvents = 'none';
        dragGhost.classList.add('shadow-2xl', 'scale-105');
        dragGhost.classList.remove('opacity-40');

        document.body.appendChild(dragGhost);

        // Ensure offsets are within reasonable bounds
        offsetX = Math.max(0, Math.min(offsetX, dragGhost.offsetWidth));
        offsetY = Math.max(0, Math.min(offsetY, 100)); // Cap at 100px

        // setDragImage must be called synchronously during dragStart
        e.dataTransfer.setDragImage(dragGhost, offsetX, offsetY);

        setTimeout(() => {
            dragGhost.remove();
        }, 0);
    };

    const handleDragEnter = (item: ListWithTasks) => {
        if (dragList.current && dragList.current.list.id !== item.list.id) {
            const allLists = [...localSortedLists];
            const draggedItemIndex = allLists.findIndex(l => l.list.id === dragList.current!.list.id);
            const hoverItemIndex = allLists.findIndex(l => l.list.id === item.list.id);

            if (draggedItemIndex === -1) return;

            const [draggedItem] = allLists.splice(draggedItemIndex, 1);
            allLists.splice(hoverItemIndex, 0, draggedItem);
            setLocalSortedLists(allLists);
        }
    };

    const handleDragEnd = (e?: React.DragEvent) => {
        // Prevent default navigation behavior on iOS Safari
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        
        if (dragList.current) {
            const allGlobalLists = [...lists].sort((a, b) => a.position - b.position);
            const localIds = new Set(localSortedLists.map(l => l.list.id));
            const otherLists = allGlobalLists.filter(l => !localIds.has(l.id));

            const finalOrderedIds = [
                ...localSortedLists.map(l => l.list.id),
                ...otherLists.map(l => l.id)
            ];

            // Save expected order - we'll wait for sortedLists to match this before syncing
            expectedOrderRef.current = finalOrderedIds;
            updateListOrder(finalOrderedIds);
        }
        dragList.current = null;
        setDraggedListId(null);
        
        // Prevent any navigation attempts
        return false;
    };

    const handleMoveSubtaskDateClick = (subtask: SubTask, taskId: string) => {
        const task = tasks.find(item => item.id === taskId);
        if (task) setMoving({ task, subtask });
    };

    const moveTo = (date: string) => {
        if (!moving) return;
        const { task, subtask } = moving;
        const isOccurrence = !subtask && !!task.repeat;
        /** Changes only the date, whatever else has changed in the meantime. */
        const setDate = (store: Pick<ReturnType<typeof useStore>, 'tasks' | 'updateTask' | 'updateSubtask'>, dueDate?: string, isUndo = false) => {
            const latest = store.tasks.find(item => item.id === task.id);
            if (!latest) return;
            if (isOccurrence) return store.updateTask({ ...latest, ...(isUndo ? { dueDate: task.dueDate, skippedOn: task.skippedOn ?? [], movedDays: task.movedDays ?? null } : movedOccurrence(latest, currentDate, date)) });
            if (!subtask) return store.updateTask(movedTo(latest, dueDate!));
            const latestSubtask = latest.subtasks?.find(item => item.id === subtask.id);
            return latestSubtask && store.updateSubtask(task.id, { ...latestSubtask, dueDate });
        };
        const before = (subtask ?? task).dueDate;
        // The due day of a repeating task is the start of its series; the task itself is on the open day.
        if (date === (isOccurrence ? currentDate : before)) return;
        const day = date === getToday() ? 'today' : date === getTomorrow() ? 'tomorrow' : getFormattedDate(date);
        Promise.resolve(setDate({ tasks, updateTask, updateSubtask }, date)).then(
            () => showSnack(`moved to ${day}${!subtask && !task.repeat && task.deadline && date > task.deadline ? ', after the deadline' : ''}`, store => setDate(store, before, true)),
            error => {
                logger.error('Failed to move', error, 'TasksScreen');
                showSnack(`could not move the ${subtask ? 'subtask' : 'task'}`);
            });
    };

    const getFormattedDate = (dateStr: string) =>
        new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase();

    let progressTitle = "today's progress";
    if (dateFilter === 'Tomorrow') {
        progressTitle = "tomorrow's progress";
    } else if (dateFilter === 'Other') {
        progressTitle = `progress for ${new Date(currentDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).toLowerCase()}`;
    }


    const renderTaskList = (item: ListWithTasks) => (
        <TaskList
                                    list={item.list}
                                    tasks={item.tasks}
                                    onEditTask={onEditTask}
                                    onEditSubtask={onEditSubtask}
                                    onToggleCompletion={handleToggle}
                                    onDeleteTask={deleteTask}
                                    onSkipTask={(taskId, date) => skipTask(taskId, date)}
                                    onMoveDate={task => setMoving({ task })}
                                    onMoveSubtaskDate={handleMoveSubtaskDateClick}
                                    currentDate={currentDate}
                                    isExpanded={expandedLists[item.list.id] ?? true}
                                    onToggleExpanded={toggleExpanded}
                                    showCompleted={hiddenCompletedLists[item.list.id] === false}
                                    onToggleShowCompleted={toggleShowCompleted}
                                    onEditList={onEditList ? (list) => onEditList(list.id) : undefined}
                                    isSwipeAnimating={isAnimating || swipeOffset !== 0}
                                />
    );
    const renderTimeGroup = ({ id, items }: (typeof timeGroups)[number]) => (
        <TimeGroup id={id} items={items} currentDate={currentDate}
            isDone={({ task, list }) => isTaskFullyCompletedForDate(task, list, currentDate, user?.id)}
            expanded={expandedLists[id] ?? true} onToggleExpanded={() => toggleExpanded(id)}
            showCompleted={hiddenCompletedLists[id] === false} onToggleShowCompleted={() => toggleShowCompleted(id)}
            onToggle={handleToggle} onEditTask={onEditTask} onEditSubtask={onEditSubtask} onDeleteTask={deleteTask} onSkipTask={skipTask}
            onMoveDate={task => setMoving({ task })} onMoveSubtaskDate={handleMoveSubtaskDateClick} />
    );
    // Nothing was ever added, or everything is deleted: the way to the first task instead of an empty day.
    const isFirstRun = tasks.length === 0 && (!unified || habits.length === 0);
    const firstRun = <FirstRun date={currentDate} onAddTask={onAddTask} onAddHabit={onAddHabit} />;
    const nothingPlanned = <div className="fd-empty"><span className="fd-shape shape-sunny"><Check size={36} aria-hidden="true"/></span><p>nothing planned for this day</p></div>;
    const renderMixedItems = (habitItems: HomeItem[]) => {
        const listItems = byTime ? timeGroups.map(item => ({ id: item.id, completed: item.allCompleted && !justFinished.has(item.id), node: renderTimeGroup(item) })) :
            localSortedLists.map(item => ({ id: "list:" + item.list.id, completed: item.allCompleted && !justFinished.has(item.list.id), node: renderTaskList(item) }));
        const habitIds = [...habits].sort((a,b) => a.position-b.position).map(h => "habit:" + h.id);
        const listIds = [...lists].sort((a,b) => a.position-b.position).map(l => "list:" + l.id);
        if (tasks.some(task => !lists.some(list => list.id === task.listId))) listIds.push("list:__uncategorized__");
        // Ids of both groupings, so that a saved order survives switching between them.
        listIds.push(...TIME_GROUP_IDS);
        const allIds = localStorage.getItem('todolnik.habitsFirst') === 'false' ? [...listIds, ...habitIds] : [...habitIds, ...listIds];
        const empty = initialDataStatus !== 'ready' ? <InitialDataState status={initialDataStatus}/> :
            isFirstRun ? firstRun :
            nothingPlanned;
        return <MixedHomeList key={user?.id ?? ""} items={[...habitItems, ...listItems]} allIds={allIds} userId={user?.id ?? ""} empty={empty} day={currentDate} isSwiping={swipeOffset !== 0}/>;
    };

    // Scrolls away with the feed, except on a desktop, where it stands beside it.
    const isDashboard = unified && isWide;
    // A free day has it as well: it is the way to the statistics.
    const dayProgress = (totalItemsCount > 0 || (initialDataStatus === 'ready' && !isFirstRun && (unified || lists.length > 0))) && <DayProgress day={currentDate} title={progressTitle} onOpen={() => setIsStatsOpen(true)}
        done={doneItemsCount} total={totalItemsCount} value={totalItemsCount ? completedItemsCount / totalItemsCount : 0}
        details={[
            (!unified || totalTasksCount > 0) && `${completedTasksCount} / ${totalTasksCount} tasks`,
            unified && habitProgress.total > 0 && `${habitProgress.completed} / ${habitProgress.total} habits`,
        ].filter(Boolean).join(' · ')} />;
    const otherButton = <button key="other" type="button" aria-pressed={dateFilter === 'Other'} aria-haspopup="dialog" onClick={() => setIsCalendarOpen(true)}>
        {dateFilter === 'Other' ? getFormattedDate(currentDate) : 'other'}
    </button>;

    return (
        <div 
            className={`flex flex-col h-full relative overflow-hidden ${unified ? "desktop-dashboard" : ""}`}
            ref={screenContainerRef}
            style={{ touchAction: 'pan-y' }}
        >
            {(unified || lists.length > 0) && (
            <div className="dashboard-controls px-4 pt-0.5 pb-2">
                <div className="dashboard-controls-panel">
                <div className="dashboard-date-filters relative flex items-center gap-2">
                    <div className="dashboard-date-options flex-1 min-w-0">
                        <div className="fd-switch" role="group" aria-label="day">
                            {/* "other" stands first for past dates */}
                            {isPastDate && otherButton}
                            {(['Today', 'Tomorrow'] as const).map(filter => (
                                <button key={filter} type="button" aria-pressed={dateFilter === filter} onClick={() => handleFilterClick(filter)}>{filter.toLowerCase()}</button>
                            ))}
                            {!isPastDate && otherButton}
                        </div>
                    </div>
                    {unified && <span className="desktop-day-navigation hidden">
                        <button type="button" aria-label="previous day" title="previous day" onClick={() => handleDateSelect(getPreviousDay(currentDate))} className="fd-icon"><ChevronLeft size={22} aria-hidden="true" /></button>
                        <button type="button" aria-label="next day" title="next day" onClick={() => handleDateSelect(getNextDay(currentDate))} className="fd-icon"><ChevronRight size={22} aria-hidden="true" /></button>
                    </span>}
                    <button type="button" aria-label="lists" onClick={() => navigateTo('lists')} className="dashboard-lists-button mobile-lists-button fd-icon fd-list-button">
                        <ListIcon size={22} aria-hidden="true" />
                    </button>
                </div>
                {isDashboard && dayProgress}
                    {unified && onAddHabit && <CreateItemMenu onAddTask={onAddTask} onAddHabit={() => onAddHabit()}/>}
                </div>
                {unified && <button type="button" aria-label="lists" onClick={() => navigateTo('lists')}
                    className="dashboard-lists-button desktop-lists-button hidden rounded-2xl text-on-surface-light dark:text-on-surface-dark focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark">
                    <ListIcon size={20} aria-hidden="true" />
                    <span className="text-label-large">lists</span>
                </button>}
                </div>
            )}


            {isStatsOpen && <StatsSheet onDay={handleDateSelect} onClose={() => setIsStatsOpen(false)} />}
            {isCalendarOpen && <DateSheet title="choose a day" value={currentDate} onPick={handleDateSelect} onClose={() => setIsCalendarOpen(false)} />}
            {moving && <DateSheet min={today} title={moving.subtask ? 'move subtask' : 'move task'} note={(moving.subtask ?? moving.task).title} hasShortcuts
                tone={feedTone(lists.find(list => list.id === moving.task.listId)?.color ?? '')}
                deadline={moving.subtask || moving.task.repeat ? null : moving.task.deadline} value={moving.subtask?.dueDate ?? (moving.task.repeat ? currentDate : moving.task.dueDate)} onPick={moveTo} onClose={() => setMoving(null)} />}

            <div 
                ref={scrollContainerRef}
                data-home-scroll={unified ? "true" : undefined}
                className="dashboard-feed px-4 pt-1.5 flex-1 overflow-y-auto scrollbar-hide"
                style={{
                    touchAction: 'pan-y',
                    transform: unified && !swipeOffset ? undefined : `translateX(${swipeOffset}px)`,
                    transition: isAnimating ? 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
                    willChange: (isSwiping.current || isAnimating) ? 'transform' : 'auto',
                }}
                onScroll={(e) => {
                    const target = e.target as HTMLElement;
                    saveScrollPosition('tasks', {
                        scrollTop: target.scrollTop,
                        scrollLeft: target.scrollLeft || 0,
                    });
                }}
            >
                {!isDashboard && dayProgress}
                <div
                    ref={listsContainerRef}
                    className={unified ? 'space-y-3' : 'space-y-3 pb-48'}
                    onTouchStartCapture={handlePinchStartCapture}
                    onTouchMoveCapture={handlePinchMoveCapture}
                    onTouchEndCapture={handlePinchEndCapture}
                    onTouchCancelCapture={handlePinchEndCapture}
                >
                    {unified && renderHabits ? renderHabits(renderMixedItems) : localSortedLists.length === 0 && initialDataStatus !== 'ready' ? (
                        <InitialDataState status={initialDataStatus} />
                    ) : isFirstRun ? (
                        firstRun
                    ) : localSortedLists.length > 0 ? (
                        localSortedLists.map((item) => (
                            <div
                                key={item.list.id}
                                data-list-id={item.list.id}
                                className={`transition-all duration-300 ${draggedListId === item.list.id ? 'opacity-40' : 'cursor-grab'}`}
                                style={{
                                  userSelect: 'none',
                                  WebkitUserSelect: 'none',
                                  WebkitTouchCallout: 'none',
                                  touchAction: 'pan-y', // Allow vertical scrolling
                                }}
                                draggable={listDraggableState.current.get(item.list.id) !== false ? "true" : "false"}
                                onDragStart={(e) => {
                                  // Only allow drag if we determined it's not a scroll
                                  if (isScrollingRef.current) {
                                    e.preventDefault();
                                    return;
                                  }
                                  // Double-check draggable attribute before starting drag
                                  if (e.currentTarget.getAttribute('draggable') !== 'true') {
                                    e.currentTarget.setAttribute('draggable', 'true');
                                  }
                                  handleDragStart(e, item);
                                  e.stopPropagation();
                                }}
                                onDragEnter={() => {
                                  if (!isScrollingRef.current) {
                                    handleDragEnter(item);
                                  }
                                }}
                                onDragEnd={(e) => {
                                  handleDragEnd(e);
                                  isScrollingRef.current = false;
                                  dragElementRef.current = null;
                                }}
                                onDragOver={(e) => {
                                  if (!isScrollingRef.current) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                  }
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  return false;
                                }}
                                onTouchStart={(e) => {
                                  // Only handle single touch - capture phase handlers on container handle pinch first
                                  const target = e.currentTarget;
                                  if (e.touches.length === 1) {
                                    // Single touch - prepare for drag or scroll
                                    const touch = e.touches[0];
                                    touchStartPos.current = {
                                      x: touch.clientX,
                                      y: touch.clientY,
                                      time: Date.now()
                                    };
                                    isScrollingRef.current = false;
                                    dragElementRef.current = target;
                                    // Ensure draggable is enabled at start
                                    target.setAttribute('draggable', 'true');
                                    listDraggableState.current.set(item.list.id, true);
                                    target.style.userSelect = 'none';
                                    target.style.webkitUserSelect = 'none';
                                  } else if (e.touches.length === 2) {
                                    // Two touches detected - this is a pinch, don't handle drag
                                    // Reset drag state
                                    touchStartPos.current = null;
                                    isScrollingRef.current = false;
                                    dragElementRef.current = null;
                                  }
                                }}
                                onTouchMove={(e) => {
                                  // Only handle single touch - don't interfere with pinch (2 touches)
                                  if (e.touches.length === 1 && touchStartPos.current && dragElementRef.current === e.currentTarget) {
                                    const touch = e.touches[0];
                                    const deltaX = Math.abs(touch.clientX - touchStartPos.current.x);
                                    const deltaY = Math.abs(touch.clientY - touchStartPos.current.y);
                                    
                                    // If vertical movement is significantly more than horizontal, it's a scroll
                                    // Threshold: vertical movement must be at least 2x horizontal for scroll
                                    if (deltaY > 10 && deltaY > deltaX * 1.5) {
                                      isScrollingRef.current = true;
                                      // Disable drag to allow scrolling
                                      e.currentTarget.setAttribute('draggable', 'false');
                                      listDraggableState.current.set(item.list.id, false);
                                    } else if (deltaX > 10 && deltaX > deltaY * 1.5) {
                                      // Horizontal movement - enable drag
                                      isScrollingRef.current = false;
                                      e.currentTarget.setAttribute('draggable', 'true');
                                      listDraggableState.current.set(item.list.id, true);
                                    }
                                    
                                    const target = e.currentTarget;
                                    target.style.userSelect = 'none';
                                    target.style.webkitUserSelect = 'none';
                                  } else if (e.touches.length === 2) {
                                    // Two touches - this is a pinch, don't handle drag
                                    // Reset drag state
                                    touchStartPos.current = null;
                                    isScrollingRef.current = false;
                                    dragElementRef.current = null;
                                  }
                                }}
                                onTouchEnd={(e) => {
                                  // Re-enable draggable after touch ends
                                  const target = e.currentTarget;
                                  listDraggableState.current.set(item.list.id, true);
                                  // Use requestAnimationFrame to ensure it happens after React re-render
                                  requestAnimationFrame(() => {
                                    target.setAttribute('draggable', 'true');
                                    // Double-check after a short delay to ensure it persists
                                    setTimeout(() => {
                                      if (target.getAttribute('draggable') !== 'true') {
                                        target.setAttribute('draggable', 'true');
                                      }
                                    }, 50);
                                  });
                                  touchStartPos.current = null;
                                  isScrollingRef.current = false;
                                }}
                                onTouchCancel={(e) => {
                                  // Re-enable draggable after touch cancels
                                  const target = e.currentTarget;
                                  listDraggableState.current.set(item.list.id, true);
                                  target.setAttribute('draggable', 'true');
                                  // Double-check after a short delay
                                  setTimeout(() => {
                                    if (target.getAttribute('draggable') !== 'true') {
                                      target.setAttribute('draggable', 'true');
                                    }
                                  }, 50);
                                  touchStartPos.current = null;
                                  isScrollingRef.current = false;
                                }}
                            >
                                {renderTaskList(item)}
                            </div>
                        ))
                    ) : nothingPlanned}
                </div>
                {unified && <div className="dashboard-bottom-space h-24" aria-hidden="true" />}
            </div>
            {!unified && lists.length > 0 && !isFirstRun && <button type="button" className="fd-fab" aria-label="create new task" onClick={onAddTask}><Plus size={24} aria-hidden="true" />task</button>}
        </div>
    );
};
export default TasksScreen;
