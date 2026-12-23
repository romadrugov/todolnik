import { ChevronLeft, ChevronRight, List as ListIcon } from 'lucide-react';
import { getDailyHabitProgress } from '../utils/dailyHabitProgress';
import MixedHomeList from '../components/MixedHomeList';
import type { HomeItem } from '../utils/unifiedHome';
import CreateItemMenu from '../components/CreateItemMenu';
import InitialDataState from '../components/InitialDataState';
import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'react';
import { useStore } from '../context/AppContext';
import { type Task, type List, type SubTask, type DateFilter } from '../types';
import TaskList from '../components/TaskList';
import CircularProgress from '../components/CircularProgress';
import Calendar from '../components/Calendar';
import { getActiveButtonColor, getInactiveButtonColor } from '../utils/themeColors';


import {
    getToday,
    getTomorrow,
    getDayAfterTomorrow,
    getNextDay,
    getPreviousDay,
    isTaskForDate,
    isTaskShownOnRelativeTomorrowView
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
    onAddHabit?: () => void;
    renderHabits?: (renderMixedItems: (items: HomeItem[]) => React.ReactNode) => React.ReactNode;
    navigateTo: (view: import('../types').View) => void;
    onEditList?: (listId: string) => void;
}

const TasksScreen: React.FC<TasksScreenProps> = ({ onEditTask, onEditSubtask, currentDate, setCurrentDate, onAddTask, onAddHabit, renderHabits, navigateTo, onEditList }) => {
    const unified = !!onAddHabit;
    const { lists, tasks, habits, initialDataStatus, toggleTaskCompletion, deleteTask, skipTask, updateListOrder, updateTask, updateSubtask, user, uiState, toggleListExpanded, setAllListsExpanded, toggleHiddenCompleted } = useStore();
    
    // CRITICAL DEBUG: Log whenever tasks or lists change
    useEffect(() => {
    }, [tasks, lists, user, currentDate]);
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const otherButtonRef = useRef<HTMLButtonElement>(null);
    const calendarContainerRef = useRef<HTMLDivElement>(null);
    const previousIsPastDateRef = useRef<boolean | null>(null);
    const [taskToMove, setTaskToMove] = useState<Task | null>(null);
    const [isMoveDateDialogOpen, setIsMoveDateDialogOpen] = useState(false);
    const [showMoveDateCalendar, setShowMoveDateCalendar] = useState(false);
    const [selectedMoveDate, setSelectedMoveDate] = useState<string>('');

    const [subtaskToMove, setSubtaskToMove] = useState<{ subtask: SubTask; taskId: string } | null>(null);
    const [isMoveSubtaskDateDialogOpen, setIsMoveSubtaskDateDialogOpen] = useState(false);
    const [showMoveSubtaskDateCalendar, setShowMoveSubtaskDateCalendar] = useState(false);
    const [selectedMoveSubtaskDate, setSelectedMoveSubtaskDate] = useState<string>('');
    const moveDateButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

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
        if (currentDate === getToday()) return 'Today';
        if (currentDate === getTomorrow()) return 'Tomorrow';
        return 'Other';
    }, [currentDate]);

    // Check if current date is in the past (before today)
    const isPastDate = useMemo(() => {
        const today = getToday();
        return currentDate < today;
    }, [currentDate]);

    // FLIP animation for Other button movement
    useLayoutEffect(() => {
        if (previousIsPastDateRef.current === null) {
            previousIsPastDateRef.current = isPastDate;
            return;
        }

        if (previousIsPastDateRef.current === isPastDate) {
            return;
        }

        const otherButton = otherButtonRef.current;
        if (!otherButton) {
            previousIsPastDateRef.current = isPastDate;
            return;
        }

        // Get current position before order change
        const oldRect = otherButton.getBoundingClientRect();
        const oldLeft = oldRect.left;

        // Force reflow to get new position after order change
        void otherButton.offsetHeight;

        requestAnimationFrame(() => {
            const newRect = otherButton.getBoundingClientRect();
            const newLeft = newRect.left;
            const deltaX = oldLeft - newLeft;

            if (Math.abs(deltaX) > 1) {
                // FLIP: Invert - move back to old position
                otherButton.style.transition = 'none';
                otherButton.style.transform = `translateX(${deltaX}px)`;

                // Force reflow
                void otherButton.offsetHeight;

                // FLIP: Play - animate to new position
                otherButton.style.transition = 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)';
                otherButton.style.transform = 'translateX(0)';

                // Clean up
                setTimeout(() => {
                    if (otherButton) {
                        otherButton.style.transition = '';
                        otherButton.style.transform = '';
                    }
                }, 400);
            }
        });

        previousIsPastDateRef.current = isPastDate;
    }, [isPastDate]);

    const { listsWithTasks, completedTasksCount, totalTasksCount } = useMemo(() => {
        const realToday = getToday();
        const tomorrowFromNow = getTomorrow();
        let tasksForPeriod = tasks.filter((t) => isTaskForDate(t, currentDate));
        if (currentDate === tomorrowFromNow) {
            tasksForPeriod = tasksForPeriod.filter((t) =>
                isTaskShownOnRelativeTomorrowView(t, currentDate, realToday)
            );
        }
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
    }, [lists, tasks, currentDate, user]);

    const sortedLists = useMemo(() => {
        // Sort lists: completed lists go to the end, others maintain their position order
        const sorted = [...listsWithTasks].sort((a, b) => {
            // If one is completed and the other is not, completed goes last
            if (a.allCompleted !== b.allCompleted) {
                return a.allCompleted ? 1 : -1;
            }
            // Both have the same completion status, sort by position
            return a.list.position - b.list.position;
        });
        return sorted;
    }, [listsWithTasks]);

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

    // Auto-collapse lists when all tasks are completed
    const prevAllCompletedRef = useRef<Map<string, boolean>>(new Map());
    useEffect(() => {
        listsWithTasks.forEach(item => {
            const wasCompleted = prevAllCompletedRef.current.get(item.list.id) ?? false;
            const isNowCompleted = item.allCompleted;
            
            // If list just became fully completed (was not completed, now is completed)
            if (!wasCompleted && isNowCompleted && item.tasks.length > 0) {
                // Collapse the list if it's currently expanded
                // Check current state without adding to dependencies to avoid infinite loops
                const isCurrentlyExpanded = uiState.expandedLists[item.list.id] !== false;
                if (isCurrentlyExpanded) {
                    toggleListExpanded(item.list.id);
                }
            }
            
            // Update the ref
            prevAllCompletedRef.current.set(item.list.id, isNowCompleted);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listsWithTasks, toggleListExpanded]);

    const progressToday = getToday();
    const habitProgress = useMemo(() => unified ? getDailyHabitProgress(habits, currentDate, progressToday) : { completed: 0, total: 0, progress: 0 }, [unified, habits, currentDate, progressToday]);
    const totalItemsCount = totalTasksCount + habitProgress.total;
    const completedItemsCount = completedTasksCount + habitProgress.progress;
    const progressPercentage = totalItemsCount > 0 ? (completedItemsCount / totalItemsCount) * 100 : 0;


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
        // Use listsWithTasks to get ALL lists with tasks for current date (not just visible ones)
        const listIds = listsWithTasks.map(item => item.list.id);
        // Update all lists at once to avoid async state issues
        setAllListsExpanded(listIds, true);
    };
    
    // Collapse all lists that have tasks for current date
    const collapseAllLists = () => {
        // Use listsWithTasks to get ALL lists with tasks for current date (not just visible ones)
        const listIds = listsWithTasks.map(item => item.list.id);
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
            // Use listsWithTasks to check ALL lists with tasks for current date
            // Default state is expanded (true), so we check if any are explicitly collapsed
            // We need to check if ALL lists are actually expanded (not just not collapsed)
            // If user opened only a few lists, we want to detect that and allow collapsing all
            
            // Count explicitly expanded and collapsed lists
            let explicitlyExpanded = 0;
            let explicitlyCollapsed = 0;
            let undefinedState = 0;
            
            listsWithTasks.forEach(item => {
                const state = expandedLists[item.list.id];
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
            const allExpanded = listsWithTasks.length > 0 && 
                explicitlyCollapsed === 0 && 
                (explicitlyExpanded === listsWithTasks.length || undefinedState === listsWithTasks.length);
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

    const handleToggle = (taskId: string) => {
        console.log('[TasksScreen:handleToggle]', { taskId, currentDate });
        toggleTaskCompletion(taskId, currentDate);
    };

    const handleDateSelect = (date: string) => {
        setCurrentDate(date);
        setIsCalendarOpen(false);
    };

    // Close calendar when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (isCalendarOpen && calendarContainerRef.current && !calendarContainerRef.current.contains(event.target as Node)) {
                setIsCalendarOpen(false);
            }
        };

        if (isCalendarOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isCalendarOpen]);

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
        const taskListContainer = dragElement.querySelector('[class*="rounded-2xl"]') as HTMLElement;
        const headerSection = taskListContainer?.querySelector('div.p-4') as HTMLElement;
        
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

    const handleMoveDateClick = (task: Task) => {
        setTaskToMove(task);
        setSelectedMoveDate(task.dueDate); // Initialize with current due date
        setIsMoveDateDialogOpen(true);
        setShowMoveDateCalendar(false);
    };

    const handleMoveDateSave = async () => {
        if (!taskToMove || !selectedMoveDate) return;

        const updatedTask = { ...taskToMove, dueDate: selectedMoveDate };
        await updateTask(updatedTask);

        setIsMoveDateDialogOpen(false);
        setTaskToMove(null);
        setShowMoveDateCalendar(false);
        setSelectedMoveDate('');
    };

    const handleMoveSubtaskDateClick = (subtask: SubTask, taskId: string) => {
        const parentTask = tasks.find(t => t.id === taskId);
        const currentSubtaskDate = subtask.dueDate || parentTask?.dueDate || currentDate;
        setSubtaskToMove({ subtask, taskId });
        setSelectedMoveSubtaskDate(currentSubtaskDate);
        setIsMoveSubtaskDateDialogOpen(true);
        setShowMoveSubtaskDateCalendar(false);
    };

    const handleMoveSubtaskDateSave = async () => {
        if (!subtaskToMove || !selectedMoveSubtaskDate) return;

        const updatedSubtask = { ...subtaskToMove.subtask, dueDate: selectedMoveSubtaskDate };
        await updateSubtask(subtaskToMove.taskId, updatedSubtask);

        setIsMoveSubtaskDateDialogOpen(false);
        setSubtaskToMove(null);
        setShowMoveSubtaskDateCalendar(false);
        setSelectedMoveSubtaskDate('');
    };

    const handleQuickDateSelect = (date: string) => {
        setSelectedMoveDate(date);
        setShowMoveDateCalendar(false); // Switch back to quick options view
    };

    // Update button colors after selectedMoveDate changes
    useEffect(() => {
        if (!isMoveDateDialogOpen) return;
        
        // Use requestAnimationFrame to ensure DOM is ready
        requestAnimationFrame(() => {
            const isDark = document.documentElement.classList.contains('dark');
            const selectedBgColor = 'var(--color-primary-container)';
            const unselectedBgColor = 'var(--color-surface-container)';
            
            // Update all date buttons
            const todayBtn = moveDateButtonRefs.current['today'];
            const tomorrowBtn = moveDateButtonRefs.current['tomorrow'];
            const dayAfterBtn = moveDateButtonRefs.current['dayAfter'];
            
            const todayDate = getToday();
            const tomorrowDate = getTomorrow();
            const dayAfterDate = getDayAfterTomorrow();
            
            if (todayBtn) {
                const bgColor = selectedMoveDate === todayDate ? selectedBgColor : unselectedBgColor;
                todayBtn.style.setProperty('background-color', bgColor, 'important');
            }
            if (tomorrowBtn) {
                const bgColor = selectedMoveDate === tomorrowDate ? selectedBgColor : unselectedBgColor;
                tomorrowBtn.style.setProperty('background-color', bgColor, 'important');
            }
            if (dayAfterBtn) {
                const bgColor = selectedMoveDate === dayAfterDate ? selectedBgColor : unselectedBgColor;
                dayAfterBtn.style.setProperty('background-color', bgColor, 'important');
            }
        });
    }, [selectedMoveDate, isMoveDateDialogOpen]);

    const handleShowCalendar = () => {
        setShowMoveDateCalendar(true);
    };

    const handleCloseMoveDateDialog = () => {
        setIsMoveDateDialogOpen(false);
        setTaskToMove(null);
        setShowMoveDateCalendar(false);
        setSelectedMoveDate('');
    };

    const handleCloseMoveSubtaskDateDialog = () => {
        setIsMoveSubtaskDateDialogOpen(false);
        setSubtaskToMove(null);
        setShowMoveSubtaskDateCalendar(false);
        setSelectedMoveSubtaskDate('');
    };

    const handleQuickSubtaskDateSelect = (date: string) => {
        setSelectedMoveSubtaskDate(date);
        setShowMoveSubtaskDateCalendar(false); // Switch back to quick options view
    };

    const handleShowSubtaskCalendar = () => {
        setShowMoveSubtaskDateCalendar(true);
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
                                    onMoveDate={handleMoveDateClick}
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
    const renderMixedItems = (habitItems: HomeItem[]) => {
        const listItems = localSortedLists.map(item => ({ id: "list:" + item.list.id, completed: item.allCompleted, node: renderTaskList(item) }));
        const habitIds = [...habits].sort((a,b) => a.position-b.position).map(h => "habit:" + h.id);
        const listIds = [...lists].sort((a,b) => a.position-b.position).map(l => "list:" + l.id);
        if (tasks.some(task => !lists.some(list => list.id === task.listId))) listIds.push("list:__uncategorized__");
        const allIds = localStorage.getItem('todolnik.habitsFirst') === 'false' ? [...listIds, ...habitIds] : [...habitIds, ...listIds];
        const empty = initialDataStatus !== 'ready' ? <InitialDataState status={initialDataStatus}/> :
            lists.length === 0 ? <button onClick={() => navigateTo("lists")} className="rounded-xl px-4 py-3 text-primary-light dark:text-primary-dark bg-surface-container-light dark:bg-surface-container-dark w-full text-left">create a list</button> :
            <p className="px-2 py-3 text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">nothing planned for this day</p>;
        return <MixedHomeList key={user?.id ?? ""} items={[...habitItems, ...listItems]} allIds={allIds} userId={user?.id ?? ""} empty={empty}/>;
    };

    return (
        <div 
            className={`flex flex-col h-full relative overflow-hidden ${unified ? "desktop-dashboard" : ""}`}
            ref={screenContainerRef}
            style={{ touchAction: 'pan-y' }}
        >
            {(unified || lists.length > 0) && (
            <div className="dashboard-controls px-4 pt-0.5 pb-2">
                <div className="dashboard-controls-panel">
                {unified && <div className="desktop-day-navigation hidden items-center justify-between gap-2">
                    <button type="button" aria-label="previous day" title="previous day" onClick={() => handleDateSelect(getPreviousDay(currentDate))} className="rounded-full p-2 hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark"><ChevronLeft size={20}/></button>
                    <div className="min-w-0 text-center">
                        <div className="text-title-medium text-on-surface-light dark:text-on-surface-dark">{new Date(currentDate+'T12:00:00').toLocaleDateString('en-US', {weekday:'long'})}</div>
                        <div className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">{new Date(currentDate+'T12:00:00').toLocaleDateString('en-US', {month:'long',day:'numeric',year:'numeric'})}</div>
                    </div>
                    <button type="button" aria-label="next day" title="next day" onClick={() => handleDateSelect(getNextDay(currentDate))} className="rounded-full p-2 hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark"><ChevronRight size={20}/></button>
                </div>}
                <div className="dashboard-date-filters relative flex justify-between items-center" ref={calendarContainerRef}>
                    <div className="dashboard-date-options flex gap-2 items-center">
                    {/* Other button - appears first when viewing past dates */}
                    <button
                        ref={otherButtonRef}
                        type="button"
                        aria-pressed={dateFilter === 'Other'}
                        aria-expanded={isCalendarOpen}
                        onClick={() => setIsCalendarOpen(!isCalendarOpen)}
                        style={{ order: isPastDate ? -1 : 1, transition: 'none' }}
                        className={`px-4 py-2 rounded-full font-semibold text-sm focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark ${dateFilter === 'Other'
                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                            : 'bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}
                    >
                        {dateFilter === 'Other' ? getFormattedDate(currentDate) : 'other'}
                    </button>
                    {(['Today', 'Tomorrow'] as const).map(filter => (
                        <button
                            key={filter}
                            type="button"
                            aria-pressed={dateFilter === filter}
                            onClick={() => handleFilterClick(filter)}
                            className={`px-4 py-2 rounded-full font-semibold text-sm focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark ${dateFilter === filter
                                ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                : 'bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}
                        >
                            {filter.toLowerCase()}
                        </button>
                    ))}
                    {isCalendarOpen && (
                        <div className="dashboard-calendar-popover absolute top-full left-0 right-0 z-10 mt-2">
                            <Calendar selectedDate={currentDate} onDateChange={handleDateSelect} />
                        </div>
                    )}
                    </div>
                    {<button
                        aria-label="lists"
                        onClick={() => navigateTo('lists')}
                        style={{
                            WebkitTapHighlightColor: 'transparent',
                            backgroundColor: getInactiveButtonColor(),
                            transition: 'none'
                        }}
                        className="dashboard-lists-button mobile-lists-button p-2 rounded-full outline-none text-on-surface-variant-light dark:text-on-surface-variant-dark"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 -960 960 960" fill="currentColor">
                            <path d="M280-600v-80h560v80H280Zm0 160v-80h560v80H280Zm0 160v-80h560v80H280ZM160-600q-17 0-28.5-11.5T120-640q0-17 11.5-28.5T160-680q17 0 28.5 11.5T200-640q0 17-11.5 28.5T160-600Zm0 160q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520q17 0 28.5 11.5T200-480q0 17-11.5 28.5T160-440Zm0 160q-17 0-28.5-11.5T120-320q0-17 11.5-28.5T160-360q17 0 28.5 11.5T200-320q0 17-11.5 28.5T160-280Z"/>
                        </svg>
                    </button>}
                </div>
                    {(unified ? totalItemsCount > 0 : lists.length > 0) && <div className="dashboard-progress bg-primary-container-light dark:bg-primary-container-dark rounded-2xl p-4 flex items-center justify-between transition-all duration-300 mt-3">
                    {progressPercentage === 100 && totalItemsCount > 0 ? (
                        <div className="dashboard-progress-complete flex items-center space-x-4 w-full">
                            <div className="dashboard-progress-check w-14 h-14 flex-shrink-0 bg-primary-light dark:bg-primary-dark rounded-full flex items-center justify-center">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-on-primary-light dark:text-on-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                            </div>
                            <div className="dashboard-progress-copy">
                                <p className="dashboard-progress-title font-bold text-title-large text-on-primary-container-light dark:text-on-primary-container-dark">
                                    all done!
                                </p>
                                <p className="dashboard-progress-summary text-body-medium text-on-primary-container-light/80 dark:text-on-primary-container-dark/80">
                                    great job! ✨
                                </p>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="dashboard-progress-copy">
                                <p className="dashboard-progress-title font-bold text-title-large text-on-primary-container-light dark:text-on-primary-container-dark">
                                    {progressTitle}
                                </p>
                                <p className="dashboard-progress-summary text-body-medium text-on-primary-container-light/80 dark:text-on-primary-container-dark/80">
                                    {(!unified || totalTasksCount > 0) && `${completedTasksCount} / ${totalTasksCount} tasks`}
                                    {unified && habitProgress.total > 0 && <>{totalTasksCount > 0 && ' · '}{`${habitProgress.completed} / ${habitProgress.total} habits`}</>}
                                </p>
                            </div>
                            <CircularProgress percentage={progressPercentage} />
                        </>
                        )}
                    </div>}
                    {unified && onAddHabit && <CreateItemMenu onAddTask={onAddTask} onAddHabit={onAddHabit}/>}
                </div>
                {unified && <button type="button" aria-label="lists" onClick={() => navigateTo('lists')}
                    className="dashboard-lists-button desktop-lists-button hidden rounded-2xl bg-surface-light dark:bg-surface-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-light dark:hover:bg-surface-container-dark focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark">
                    <ListIcon size={20} aria-hidden="true" />
                    <span className="text-label-large">lists</span>
                </button>}
                </div>
            )}


            {isMoveDateDialogOpen && taskToMove && (
                <div
                    className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 flex items-center justify-center p-4"
                    onClick={handleCloseMoveDateDialog}
                >
                    <div
                        className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 w-full max-w-sm shadow-xl flex flex-col max-h-[90vh]"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between mb-4">
                            {showMoveDateCalendar ? (
                                <button
                                    onClick={() => setShowMoveDateCalendar(false)}
                                    className="p-2 -m-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-colors"
                                    aria-label="back to quick options"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                                    </svg>
                                </button>
                            ) : (
                                <div className="w-9"></div>
                            )}
                            <h3 className="text-title-large font-semibold text-on-surface-light dark:text-on-surface-dark text-center flex-1">
                                {showMoveDateCalendar ? 'select date' : 'move task'}
                            </h3>
                            <button
                                onClick={handleCloseMoveDateDialog}
                                className="p-2 -m-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-colors"
                                aria-label="close"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>

                        {/* Content area - either quick options or calendar */}
                        <div className="flex-1 mb-4 min-h-[200px] relative overflow-hidden">
                            {!showMoveDateCalendar ? (
                                <div className="space-y-2 animate-fade-in">
                                    {/* Quick date options */}
                                    <div className="space-y-2">
                                        <button
                                            ref={(el) => { moveDateButtonRefs.current['today'] = el; }}
                                            data-no-bg-change
                                            onClick={() => handleQuickDateSelect(getToday())}
                                            onTouchStart={(e) => {
                                                // Don't use preventDefault in passive listeners
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = 'var(--color-primary-container)';
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            }}
                                            onTouchEnd={(e) => {
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = 'var(--color-primary-container)';
                                                requestAnimationFrame(() => {
                                                    target.style.setProperty('background-color', bgColor, 'important');
                                                });
                                            }}
                                            onTouchCancel={(e) => {
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = selectedMoveDate === getToday()
                                                    ? ('var(--color-primary-container)')
                                                    : ('var(--color-surface-container)');
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${
                                                selectedMoveDate === getToday()
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark shadow-sm'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark'
                                            }`}
                                            style={{ 
                                                WebkitTapHighlightColor: 'transparent',
                                                backgroundColor: selectedMoveDate === getToday() 
                                                    ? ('var(--color-primary-container)')
                                                    : ('var(--color-surface-container)'),
                                                transition: 'none'
                                            }}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center flex-shrink-0">
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                    </svg>
                                                </div>
                                                <div className="flex-1">
                                                    <div className="font-medium">today</div>
                                                    <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                        {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase()}
                                                    </div>
                                                </div>
                                            </div>
                                        </button>
                                        <button
                                            ref={(el) => { moveDateButtonRefs.current['tomorrow'] = el; }}
                                            data-no-bg-change
                                            onClick={() => handleQuickDateSelect(getTomorrow())}
                                            onTouchStart={(e) => {
                                                // Don't use preventDefault in passive listeners
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = 'var(--color-primary-container)';
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            }}
                                            onTouchEnd={(e) => {
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = 'var(--color-primary-container)';
                                                requestAnimationFrame(() => {
                                                    target.style.setProperty('background-color', bgColor, 'important');
                                                });
                                            }}
                                            onTouchCancel={(e) => {
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = selectedMoveDate === getTomorrow()
                                                    ? ('var(--color-primary-container)')
                                                    : ('var(--color-surface-container)');
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${
                                                selectedMoveDate === getTomorrow()
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark shadow-sm'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark'
                                            }`}
                                            style={{ 
                                                WebkitTapHighlightColor: 'transparent',
                                                backgroundColor: selectedMoveDate === getTomorrow() 
                                                    ? ('var(--color-primary-container)')
                                                    : ('var(--color-surface-container)'),
                                                transition: 'none'
                                            }}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center flex-shrink-0">
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                    </svg>
                                                </div>
                                                <div className="flex-1">
                                                    <div className="font-medium">tomorrow</div>
                                                    <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                        {new Date(Date.now() + 86400000).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase()}
                                                    </div>
                                                </div>
                                            </div>
                                        </button>
                                        <button
                                            ref={(el) => { moveDateButtonRefs.current['dayAfter'] = el; }}
                                            data-no-bg-change
                                            onClick={() => handleQuickDateSelect(getDayAfterTomorrow())}
                                            onTouchStart={(e) => {
                                                // Don't use preventDefault in passive listeners
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = 'var(--color-primary-container)';
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            }}
                                            onTouchEnd={(e) => {
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = 'var(--color-primary-container)';
                                                requestAnimationFrame(() => {
                                                    target.style.setProperty('background-color', bgColor, 'important');
                                                });
                                            }}
                                            onTouchCancel={(e) => {
                                                const target = e.currentTarget;
                                                const isDark = document.documentElement.classList.contains('dark');
                                                const bgColor = selectedMoveDate === getDayAfterTomorrow()
                                                    ? ('var(--color-primary-container)')
                                                    : ('var(--color-surface-container)');
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            }}
                                            className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${
                                                selectedMoveDate === getDayAfterTomorrow()
                                                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark shadow-sm'
                                                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark'
                                            }`}
                                            style={{ 
                                                WebkitTapHighlightColor: 'transparent',
                                                backgroundColor: selectedMoveDate === getDayAfterTomorrow() 
                                                    ? ('var(--color-primary-container)')
                                                    : ('var(--color-surface-container)'),
                                                transition: 'none'
                                            }}
                                        >
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center flex-shrink-0">
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                    </svg>
                                                </div>
                                                <div className="flex-1">
                                                    <div className="font-medium">day after tomorrow</div>
                                                    <div className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                        {new Date(Date.now() + 172800000).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).toLowerCase()}
                                                    </div>
                                                </div>
                                            </div>
                                        </button>
                                    </div>
                                    
                                    {/* Divider */}
                                    <div className="flex items-center gap-3 my-4">
                                        <div className="flex-1 h-px bg-outline-light/20 dark:bg-outline-dark/20"></div>
                                        <span className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">or</span>
                                        <div className="flex-1 h-px bg-outline-light/20 dark:bg-outline-dark/20"></div>
                                    </div>

                                    {/* Calendar button - shows selected date if not a quick option */}
                                    {(() => {
                                        const isQuickOption = selectedMoveDate === getToday() || 
                                                             selectedMoveDate === getTomorrow() || 
                                                             selectedMoveDate === getDayAfterTomorrow();
                                        const isCustomDate = selectedMoveDate && !isQuickOption;
                                        
                                        return (
                                            <button
                                                data-no-bg-change
                                                onClick={handleShowCalendar}
                                                onTouchStart={(e) => {
                                                    // Don't use preventDefault in passive listeners
                                                    const target = e.currentTarget;
                                                    const isDark = document.documentElement.classList.contains('dark');
                                                    const bgColor = isCustomDate
                                                        ? ('var(--color-primary-container)')
                                                        : ('var(--color-surface-container)');
                                                    target.style.setProperty('background-color', bgColor, 'important');
                                                }}
                                                onTouchEnd={(e) => {
                                                    const target = e.currentTarget;
                                                    const isDark = document.documentElement.classList.contains('dark');
                                                    const bgColor = isCustomDate
                                                        ? ('var(--color-primary-container)')
                                                        : ('var(--color-surface-container)');
                                                    requestAnimationFrame(() => {
                                                        target.style.setProperty('background-color', bgColor, 'important');
                                                    });
                                                }}
                                                onTouchCancel={(e) => {
                                                    const target = e.currentTarget;
                                                    const isDark = document.documentElement.classList.contains('dark');
                                                    const bgColor = isCustomDate
                                                        ? ('var(--color-primary-container)')
                                                        : ('var(--color-surface-container)');
                                                    target.style.setProperty('background-color', bgColor, 'important');
                                                }}
                                                className={`w-full px-4 py-3 rounded-xl text-body-large flex items-center justify-between group ${
                                                    isCustomDate
                                                        ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark shadow-sm'
                                                        : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                                                }`}
                                                style={{ 
                                                    WebkitTapHighlightColor: 'transparent',
                                                    backgroundColor: isCustomDate 
                                                        ? ('var(--color-primary-container)')
                                                        : ('var(--color-surface-container)'),
                                                    transition: 'none'
                                                }}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-full bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center flex-shrink-0">
                                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                        </svg>
                                                    </div>
                                                    <div className="flex-1 text-left">
                                                        {isCustomDate ? (
                                                            <>
                                                                <div className="font-medium">
                                                                    {new Date(selectedMoveDate + 'T00:00:00').toLocaleDateString('en-US', { 
                                                                        weekday: 'long', 
                                                                        month: 'long', 
                                                                        day: 'numeric',
                                                                        year: 'numeric'
                                                                    }).toLowerCase()}
                                                                </div>
                                                            </>
                                                        ) : (
                                                            <span className="font-medium">choose another date</span>
                                                        )}
                                                    </div>
                                                </div>
                                                <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 transition-colors ${
                                                    isCustomDate 
                                                        ? 'text-on-primary-container-light dark:text-on-primary-container-dark'
                                                        : 'text-on-surface-variant-light dark:text-on-surface-variant-dark group-hover:text-on-surface-light dark:group-hover:text-on-surface-dark'
                                                }`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                                </svg>
                                            </button>
                                        );
                                    })()}
                                </div>
                            ) : (
                                <div className="animate-fade-in">
                                    <Calendar
                                        selectedDate={selectedMoveDate}
                                        onDateChange={(date) => {
                                            setSelectedMoveDate(date);
                                            // Automatically return to quick options view when date is selected
                                            setShowMoveDateCalendar(false);
                                        }}
                                        embedded={true}
                                    />
                                </div>
                            )}
                        </div>

                        {/* Save button - only visible when not in calendar view */}
                        {!showMoveDateCalendar && (
                            <button
                                onClick={handleMoveDateSave}
                                disabled={!selectedMoveDate}
                                className="w-full px-4 py-3 rounded-xl bg-primary-light dark:bg-primary-dark hover:bg-primary-light/90 dark:hover:bg-primary-dark/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all text-body-large font-medium text-on-primary-light dark:text-on-primary-dark shadow-lg shadow-primary-light/20 dark:shadow-primary-dark/20"
                                style={{ WebkitTapHighlightColor: 'transparent' }}
                            >
                                move to selected date
                            </button>
                        )}
                    </div>
                </div>
            )}

            {isMoveSubtaskDateDialogOpen && subtaskToMove && (
                <div
                    className="fixed inset-0 bg-black/30 z-40 flex items-center justify-center p-4"
                    onClick={handleCloseMoveSubtaskDateDialog}
                >
                    <div
                        className="bg-surface-light dark:bg-surface-dark rounded-2xl p-6 w-full max-w-sm shadow-xl flex flex-col"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between mb-4">
                            {showMoveSubtaskDateCalendar ? (
                                <button
                                    onClick={() => setShowMoveSubtaskDateCalendar(false)}
                                    className="p-2 -m-2 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-on-surface-variant-light dark:text-on-surface-variant-dark"
                                    aria-label="back to quick options"
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                                    </svg>
                                </button>
                            ) : (
                                <div></div>
                            )}
                            <h3 className="text-title-large font-semibold text-on-surface-light dark:text-on-surface-dark">
                                {showMoveSubtaskDateCalendar ? 'select date' : 'move subtask to date'}
                            </h3>
                            <div className="w-9"></div>
                        </div>

                        {/* Subtask title - only show when not in calendar view */}
                        {!showMoveSubtaskDateCalendar && (
                            <p className="user-text text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark mb-4">
                                {subtaskToMove.subtask.title}
                            </p>
                        )}

                        {/* Content area - either quick options or calendar */}
                        <div className="flex-1 mb-4 min-h-[200px] relative overflow-hidden">
                            <div className={`transition-all duration-300 ease-in-out ${showMoveSubtaskDateCalendar ? 'opacity-0 absolute inset-0 pointer-events-none' : 'opacity-100 relative'}`}>
                                <div className="space-y-2">
                                    <button
                                        data-move-subtask-date-button
                                        data-date={getTomorrow()}
                                        onClick={() => handleQuickSubtaskDateSelect(getTomorrow())}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            const target = e.currentTarget;
                                            // Immediately set active color since this button will be selected
                                            const bgColor = getActiveButtonColor();
                                            target.style.setProperty('background-color', bgColor, 'important');
                                        }}
                                        onMouseUp={(e) => {
                                            const target = e.currentTarget;
                                            const bgColor = getActiveButtonColor();
                                            requestAnimationFrame(() => {
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            });
                                        }}
                                        onTouchStart={(e) => {
                                            // Don't use preventDefault in passive listeners
                                            const target = e.currentTarget;
                                            // Immediately set active color since this button will be selected
                                            const bgColor = getActiveButtonColor();
                                            target.style.setProperty('background-color', bgColor, 'important');
                                        }}
                                        onTouchEnd={(e) => {
                                            const target = e.currentTarget;
                                            const bgColor = getActiveButtonColor();
                                            requestAnimationFrame(() => {
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            });
                                        }}
                                        className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${selectedMoveSubtaskDate === getTomorrow()
                                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                            : 'bg-surface-variant-light dark:bg-surface-variant-dark hover:bg-surface-variant-light/80 dark:hover:bg-surface-variant-dark/80 text-on-surface-light dark:text-on-surface-dark'
                                            }`}
                                        style={{
                                            WebkitTapHighlightColor: 'transparent',
                                            backgroundColor: selectedMoveSubtaskDate === getTomorrow()
                                                ? getActiveButtonColor()
                                                : undefined
                                        }}
                                    >
                                        tomorrow
                                    </button>
                                    <button
                                        data-move-subtask-date-button
                                        data-date={getDayAfterTomorrow()}
                                        onClick={() => handleQuickSubtaskDateSelect(getDayAfterTomorrow())}
                                        onMouseDown={(e) => {
                                            e.preventDefault();
                                            const target = e.currentTarget;
                                            // Immediately set active color since this button will be selected
                                            const bgColor = getActiveButtonColor();
                                            target.style.setProperty('background-color', bgColor, 'important');
                                        }}
                                        onMouseUp={(e) => {
                                            const target = e.currentTarget;
                                            const bgColor = getActiveButtonColor();
                                            requestAnimationFrame(() => {
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            });
                                        }}
                                        onTouchStart={(e) => {
                                            // Don't use preventDefault in passive listeners
                                            const target = e.currentTarget;
                                            // Immediately set active color since this button will be selected
                                            const bgColor = getActiveButtonColor();
                                            target.style.setProperty('background-color', bgColor, 'important');
                                        }}
                                        onTouchEnd={(e) => {
                                            const target = e.currentTarget;
                                            const bgColor = getActiveButtonColor();
                                            requestAnimationFrame(() => {
                                                target.style.setProperty('background-color', bgColor, 'important');
                                            });
                                        }}
                                        className={`w-full text-left px-4 py-3 rounded-xl text-body-large ${selectedMoveSubtaskDate === getDayAfterTomorrow()
                                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                            : 'bg-surface-variant-light dark:bg-surface-variant-dark hover:bg-surface-variant-light/80 dark:hover:bg-surface-variant-dark/80 text-on-surface-light dark:text-on-surface-dark'
                                            }`}
                                        style={{
                                            WebkitTapHighlightColor: 'transparent',
                                            backgroundColor: selectedMoveSubtaskDate === getDayAfterTomorrow()
                                                ? getActiveButtonColor()
                                                : undefined
                                        }}
                                    >
                                        day after tomorrow
                                    </button>
                                    <button
                                        onClick={handleShowSubtaskCalendar}
                                        className="w-full text-left px-4 py-3 rounded-xl bg-surface-variant-light dark:bg-surface-variant-dark hover:bg-surface-variant-light/80 dark:hover:bg-surface-variant-dark/80 transition-colors text-body-large text-on-surface-light dark:text-on-surface-dark flex items-center justify-between"
                                    >
                                        <span>select date</span>
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                        </svg>
                                    </button>
                                </div>
                            </div>
                            <div className={`transition-all duration-300 ease-in-out ${showMoveSubtaskDateCalendar ? 'opacity-100 relative' : 'opacity-0 absolute inset-0 pointer-events-none'}`}>
                                <div className="w-full">
                                    <Calendar
                                        selectedDate={selectedMoveSubtaskDate}
                                        onDateChange={(date) => {
                                            setSelectedMoveSubtaskDate(date);
                                        }}
                                        embedded={true}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Save button - always visible at bottom */}
                        <button
                            onClick={handleMoveSubtaskDateSave}
                            disabled={!selectedMoveSubtaskDate}
                            className="w-full px-4 py-3 rounded-xl bg-primary-light dark:bg-primary-dark hover:bg-primary-light/90 dark:hover:bg-primary-dark/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-body-large font-medium text-on-primary-light dark:text-on-primary-dark"
                        >
                            save
                        </button>
                    </div>
                </div>
            )}

            <div 
                ref={scrollContainerRef}
                data-home-scroll={unified ? "true" : undefined}
                className="dashboard-feed px-4 pt-4 flex-1 overflow-y-auto scrollbar-hide"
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
                    ) : lists.length === 0 && unified ? (
                        <button onClick={() => navigateTo?.("lists")} className="rounded-xl px-4 py-3 text-primary-light dark:text-primary-dark bg-surface-container-light dark:bg-surface-container-dark w-full text-left">create a list</button>
                    ) : lists.length === 0 ? (
                        // Empty state: No lists at all
                        <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                            <div className="relative mb-6">
                                <div className="w-20 h-20 rounded-full bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                    </svg>
                                </div>
                            </div>
                            <h3 className="text-title-large font-semibold text-on-surface-light dark:text-on-surface-dark mb-2">
                                Get started with lists
                            </h3>
                            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark mb-6 max-w-sm">
                                Create your first list to organize your tasks. Lists help you group related tasks together.
                            </p>
                            <div className="space-y-3 w-full max-w-sm">
                                <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-4 text-left">
                                    <div className="flex items-start space-x-3">
                                        <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center">
                                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                            </svg>
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-1">
                                                Create a list
                                            </p>
                                            <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                Go to the Lists tab to create your first list. You can organize tasks by project, category, or any way you like.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => navigateTo('lists')}
                                    className="w-full px-6 py-3 rounded-2xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium hover:opacity-90 transition-opacity shadow-lg shadow-primary-light/20 dark:shadow-primary-dark/20"
                                >
                                    Go to Lists
                                </button>
                            </div>
                        </div>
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
                    ) : unified ? (
                        <p className="px-2 py-3 text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">no tasks for this day</p>
                    ) : (
                        // Empty state: Has lists but no tasks for this day
                        <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
                            <div className="relative mb-6">
                                <div className="w-20 h-20 rounded-full bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center">
                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                    </svg>
                                </div>
                            </div>
                            <h3 className="text-title-large font-semibold text-on-surface-light dark:text-on-surface-dark mb-2">
                                all done!
                            </h3>
                            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark mb-6 max-w-sm">
                                {currentDate === getToday() 
                                    ? "you have no tasks for today."
                                    : currentDate === getTomorrow()
                                    ? "you have no tasks for tomorrow."
                                    : "you have no tasks for this day."
                                }
                            </p>
                            {tasks.length === 0 && (
                                <div className="space-y-3 w-full max-w-sm">
                                    <div className="bg-surface-container-low-light dark:bg-surface-container-low-dark rounded-2xl p-4 text-left">
                                        <div className="flex items-start space-x-3">
                                            <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-primary-light/20 dark:bg-primary-dark/20 flex items-center justify-center">
                                                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                                                </svg>
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-title-small font-medium text-on-surface-light dark:text-on-surface-dark mb-1">
                                                    create your first task
                                                </p>
                                                <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                                    tap the "create task" button below to add a new task. you can add details, set reminders, and organize by list.
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                    <button
                                        onClick={onAddTask}
                                        className="w-full px-6 py-3 rounded-2xl bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium hover:opacity-90 transition-opacity shadow-lg shadow-primary-light/20 dark:shadow-primary-dark/20 flex items-center justify-center space-x-2"
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                                        </svg>
                                        <span>create task</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
                {unified && <div className="dashboard-bottom-space h-24" aria-hidden="true" />}
            </div>
            {!unified && lists.length > 0 && (
            <button
                onClick={onAddTask}
                className="fixed bottom-24 right-6 h-14 px-4 bg-primary-container-light dark:bg-primary-container-dark rounded-2xl shadow-lg flex items-center space-x-3 text-on-primary-container-light dark:text-on-primary-container-dark transform active:scale-95 transition-transform z-20 ripple text-label-large"
                aria-label="create new task"
            >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                </svg>
                <span>create task</span>
            </button>
            )}
        </div>
    );
};
export default TasksScreen;
