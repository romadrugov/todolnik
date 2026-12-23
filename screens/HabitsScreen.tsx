import { useHomePreferences } from '../context/HomePreferencesContext';
import { isHabitCompletedForDate } from '../utils/dailyHabitProgress';
import InitialDataState from '../components/InitialDataState';
import { useStore } from '../context/AppContext';
import type { HabitCompletionAction } from '../utils/habitProgress';
import React, { useState, useMemo, useEffect, useRef, useLayoutEffect } from 'react';
import type { View, Habit, HabitView } from '../types';
import HabitCard from '../components/feed/HabitCard';
import { useLingering } from '../components/feed/motion';
import { DEFAULT_HABIT_DISPLAY, readHabitDisplays, saveHabitDisplays, type HabitDisplay, type HomeItem } from '../utils/unifiedHome';
import { getMultipleWeeks, getToday } from '../utils/dateUtils';

interface HabitsScreenProps {
    embedded?: boolean;
    renderMixedItems?: (items: HomeItem[]) => React.ReactNode;
    onAddHabit?: () => void;
    navigateTo?: (view: View) => void;
    habits?: Habit[]; // Will come from context later
    onToggleHabit?: (habitId: string, date: string, index?: HabitCompletionAction) => void;
    onUpdateGoalProgress?: (habitId: string, date: string, progress: number) => void;
    onEditHabit?: (habit: Habit) => void;
    onDeleteHabit?: (habitId: string) => void;
    onUpdateHabit?: (habit: Habit) => Promise<void>;
    onUpdateHabitOrder?: (reorderedHabits: Habit[]) => Promise<void>;
    currentDate?: string;
    setCurrentDate?: (date: string) => void;
}

const HabitsScreen: React.FC<HabitsScreenProps> = ({
    embedded = false,
    renderMixedItems,
    onAddHabit,
    navigateTo,
    habits = [], // Default to empty array until context is ready
    onToggleHabit,
    onUpdateGoalProgress,
    onEditHabit,
    onDeleteHabit,
    onUpdateHabit,
    onUpdateHabitOrder,
    currentDate: propCurrentDate,
    setCurrentDate: propSetCurrentDate,
}) => {
    const { initialDataStatus, user } = useStore();
    const userId = user?.id ?? '';
    const preferences = useHomePreferences();
    const [localDisplays, setDisplays] = useState(() => readHabitDisplays(userId));
    const displays = preferences?.displays ?? localDisplays;
    const getDisplay = (habitId: string) => displays[habitId] ?? DEFAULT_HABIT_DISPLAY;
    const changeDisplay = (habitId: string, display: HabitDisplay) => {
        const next = { ...displays, [habitId]: display };
        if (preferences) preferences.setDisplay(habitId, display);
        else { setDisplays(next); saveHabitDisplays(userId, next); }
    };
    // Habit view tabs: Today, Weekly, Overall (must be declared before currentDate calculation)
    const [habitView, setHabitView] = useState<HabitView>(() => {
        const saved = localStorage.getItem('habitsView');
        return (saved === 'Weekly' || saved === 'Overall') ? saved : 'Today';
    });
    
    // Weekly view mode: show 1-4 weeks
    const [weeklyWeeksCount, setWeeklyWeeksCount] = useState<1 | 2 | 3 | 4>(() => {
        const saved = localStorage.getItem('weeklyWeeksCount');
        const parsed = parseInt(saved || '1');
        return [1, 2, 3, 4].includes(parsed) ? (parsed as 1 | 2 | 3 | 4) : 1;
    });
    
    // Weeks dropdown state
    const [isWeeksDropdownOpen, setIsWeeksDropdownOpen] = useState(false);
    const weeksDropdownRef = useRef<HTMLDivElement>(null);
    
    // Use prop if provided, otherwise use local state
    const [localCurrentDate, setLocalCurrentDate] = useState(() => {
        const saved = localStorage.getItem('habitsCurrentDate');
        return saved || getToday();
    });
    
    // For Today view, always use today's date regardless of saved date
    // For other views, use the prop or local state
    const today = getToday();
    const currentDate = embedded ? (propCurrentDate ?? today) : habitView === 'Today' 
        ? today 
        : (propCurrentDate ?? localCurrentDate);
    
    const setCurrentDate = propSetCurrentDate ?? ((date: string) => {
        setLocalCurrentDate(date);
        localStorage.setItem('habitsCurrentDate', date);
    });

    // Sync local state when prop changes (but not for Today view)
    useEffect(() => {
        if (!embedded && habitView !== 'Today' && propCurrentDate && propCurrentDate !== localCurrentDate) {
            setLocalCurrentDate(propCurrentDate);
        }
    }, [embedded, propCurrentDate, habitView, localCurrentDate]);
    
    // Update parent's currentDate when switching to Today view
    // Also update localStorage to ensure today's date is used on next page load
    useEffect(() => {
        if (!embedded && habitView === 'Today') {
            if (propSetCurrentDate && today !== propCurrentDate) {
                propSetCurrentDate(today);
            }
            // Update localStorage to today's date when on Today view
            if (localCurrentDate !== today) {
                setLocalCurrentDate(today);
                localStorage.setItem('habitsCurrentDate', today);
            }
        }
    }, [embedded, habitView, today, propSetCurrentDate, propCurrentDate, localCurrentDate]);

    const [expandedHabits, setExpandedHabits] = useState<Record<string, boolean>>(() => {
        // Load from localStorage
        const saved = localStorage.getItem('expandedHabits');
        return saved ? JSON.parse(saved) : {};
    });
    
    // Drag and Drop state
    const dragHabit = useRef<Habit | null>(null);
    const [draggedHabitId, setDraggedHabitId] = useState<string | null>(null);
    const [localSortedHabits, setLocalSortedHabits] = useState<Habit[]>([]);
    
    // Touch tracking for scroll vs drag detection
    const touchStartPos = useRef<{ x: number; y: number; time: number } | null>(null);
    const isScrollingRef = useRef(false);
    const dragElementRef = useRef<HTMLElement | null>(null);
    // Track draggable state per habit to prevent React from resetting it
    const habitDraggableState = useRef<Map<string, boolean>>(new Map());
    
    // Swipe gesture tracking for view navigation
    const swipeStartPos = useRef<{ x: number; y: number; time: number; isOnInteractive?: boolean } | null>(null);
    const swipeStartView = useRef<HabitView | null>(null);
    const isSwiping = useRef(false);
    const swipeDistance = useRef(0);
    const [swipeOffset, setSwipeOffset] = useState(0);
    const [isAnimating, setIsAnimating] = useState(false);
    const screenContainerRef = useRef<HTMLDivElement>(null);
    
    // Pinch gesture tracking for expand/collapse all habits
    const pinchStartDistance = useRef<number | null>(null);
    const pinchInitialState = useRef<{ allExpanded: boolean } | null>(null);
    const hasPinchTriggered = useRef(false);
    const habitsContainerRef = useRef<HTMLDivElement>(null);

    // Save expanded habits to localStorage
    useEffect(() => {
        localStorage.setItem('expandedHabits', JSON.stringify(expandedHabits));
    }, [expandedHabits]);

    const [expandedCompleted, setExpandedCompleted] = useState<Record<string, string>>({});
    const completedHabitIds = useMemo(() => new Set(habits
        .filter(habit => isHabitCompletedForDate(habit, currentDate, today)).map(habit => habit.id)),
        [habits, currentDate, today]);
    // Only manual overrides for completed cards on the selected date survive.
    useEffect(() => {
        setExpandedCompleted(prev => {
            const next = Object.fromEntries(Object.entries(prev).filter(([id, date]) => date === currentDate && completedHabitIds.has(id)));
            return Object.keys(next).length === Object.keys(prev).length ? prev : next;
        });
    }, [completedHabitIds, currentDate]);
    const isHabitExpanded = (habitId: string) => embedded && completedHabitIds.has(habitId)
        ? expandedCompleted[habitId] === currentDate
        : expandedHabits[habitId] !== false;

    const toggleHabitExpanded = (habitId: string) => {
        if (embedded && completedHabitIds.has(habitId)) {
            setExpandedCompleted(prev => {
                const next = {...prev};
                if (next[habitId] === currentDate) delete next[habitId];
                else next[habitId] = currentDate;
                return next;
            });
            return;
        }
        setExpandedHabits(prev => ({
            ...prev,
            [habitId]: prev[habitId] === false
        }));
    };

    // Calculate distance between two touch points
    const getTouchDistance = (touch1: Touch, touch2: Touch): number => {
        const dx = touch2.clientX - touch1.clientX;
        const dy = touch2.clientY - touch1.clientY;
        return Math.sqrt(dx * dx + dy * dy);
    };
    
    // Expand all habits
    const expandAllHabits = () => {
        if (embedded) setExpandedCompleted(Object.fromEntries([...completedHabitIds].map(id => [id, currentDate])));
        const habitIds = habits.map(h => h.id);
        setExpandedHabits(prev => {
            const updated = { ...prev };
            habitIds.forEach(id => {
                updated[id] = true;
            });
            return updated;
        });
    };
    
    // Collapse all habits
    const collapseAllHabits = () => {
        if (embedded) setExpandedCompleted({});
        const habitIds = habits.map(h => h.id);
        setExpandedHabits(prev => {
            const updated = { ...prev };
            habitIds.forEach(id => {
                updated[id] = false;
            });
            return updated;
        });
    };
    
    // Handle pinch gesture for expand/collapse all
    const handlePinchStartCapture = (e: React.TouchEvent) => {
        // Only handle if exactly 2 touches - this is a pinch gesture
        if (e.touches.length === 2) {
            e.preventDefault(); // Prevent browser zoom
            const distance = getTouchDistance(e.touches[0], e.touches[1]);
            pinchStartDistance.current = distance;
            
            // Check current state: determine if all habits are expanded
            let explicitlyExpanded = 0;
            let explicitlyCollapsed = 0;
            let undefinedState = 0;
            
            habits.forEach(habit => {
                const state = expandedHabits[habit.id];
                if (state === true) {
                    explicitlyExpanded++;
                } else if (state === false) {
                    explicitlyCollapsed++;
                } else {
                    undefinedState++; // undefined means default expanded
                }
            });
            
            // Consider all expanded if no habits are explicitly collapsed
            const allExpanded = habits.length > 0 && explicitlyCollapsed === 0;
            pinchInitialState.current = { allExpanded };
            hasPinchTriggered.current = false;
        } else {
            // Reset pinch state if it's not a pinch gesture
            pinchStartDistance.current = null;
            pinchInitialState.current = null;
            hasPinchTriggered.current = false;
        }
    };
    
    const handlePinchMoveCapture = (e: React.TouchEvent) => {
        // Only process if we have a valid pinch in progress
        if (e.touches.length === 2 && pinchStartDistance.current !== null && pinchInitialState.current !== null) {
            e.preventDefault(); // Prevent browser zoom
            const currentDistance = getTouchDistance(e.touches[0], e.touches[1]);
            const distanceChange = currentDistance - pinchStartDistance.current;
            const threshold = 40; // Minimum distance change (in pixels) to trigger action
            
            // Only trigger once per gesture to avoid multiple toggles
            if (!hasPinchTriggered.current && Math.abs(distanceChange) > threshold) {
                hasPinchTriggered.current = true;
                
                if (distanceChange > 0) {
                    // Pinch out (fingers moving apart) - expand all habits
                    expandAllHabits();
                } else {
                    // Pinch in (fingers moving together) - collapse all habits
                    collapseAllHabits();
                }
            }
        } else if (e.touches.length !== 2) {
            // If touch count changed (not 2 touches anymore), reset pinch state
            pinchStartDistance.current = null;
            pinchInitialState.current = null;
            hasPinchTriggered.current = false;
        }
    };

    const handleAddHabit = () => {
        if (onAddHabit) {
            onAddHabit();
        } else if (navigateTo) {
            navigateTo('addHabit');
        }
    };

    // Save habit view to localStorage
    useEffect(() => {
        if (!embedded) localStorage.setItem('habitsView', habitView);
    }, [embedded, habitView]);

    // Close weeks dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (weeksDropdownRef.current && !weeksDropdownRef.current.contains(event.target as Node)) {
                setIsWeeksDropdownOpen(false);
            }
        };
        
        if (isWeeksDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [isWeeksDropdownOpen]);

    const handleViewClick = (view: HabitView) => {
        setHabitView(view);
    };

    // Swipe gesture handlers for view navigation
    useEffect(() => {
        const container = screenContainerRef.current;
        if (embedded || !container) return;

        const handleSwipeStart = (e: TouchEvent) => {
            // Only handle single touch
            if (e.touches.length !== 1) return;
            
            const target = e.target as HTMLElement;
            // Don't trigger swipe if interacting with interactive form elements
            if (target.closest('input') || 
                target.closest('textarea') || 
                target.closest('[contenteditable]')) {
                return;
            }
            
            // Allow swipe even if touching a button - we'll determine if it's a swipe in move handler
            const isOnButton = target.closest('button') !== null;
            swipeStartPos.current = { 
                x: e.touches[0].clientX, 
                y: e.touches[0].clientY, 
                time: Date.now(),
                isOnInteractive: isOnButton
            };
            swipeStartView.current = habitView;
            isSwiping.current = false;
            swipeDistance.current = 0;
        };
        
        const handleSwipeMove = (e: TouchEvent) => {
            if (!swipeStartPos.current) return;
            
            // If we only have one touch, proceed
            if (e.touches.length !== 1) {
                resetSwipe();
                return;
            }
            
            const touch = e.touches[0];
            const deltaX = touch.clientX - swipeStartPos.current.x;
            const deltaY = touch.clientY - swipeStartPos.current.y;
            
            // Only trigger swipe if horizontal movement is significantly greater than vertical
            if (Math.abs(deltaX) > 15 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
                if (!isSwiping.current) {
                    isSwiping.current = true;
                    // Prevent default scrolling during horizontal swipe
                    e.preventDefault();
                }
                
                swipeDistance.current = deltaX;
                // Limit swipe distance to screen width with resistance
                const maxDistance = screenContainerRef.current?.clientWidth || window.innerWidth;
                // Add resistance effect - swipe feels like it has friction
                const resistance = 0.6; // Adjust for feel
                const clampedDistance = Math.max(-maxDistance, Math.min(maxDistance, deltaX * resistance));
                setSwipeOffset(clampedDistance);
            } else if (!isSwiping.current && Math.abs(deltaY) > Math.abs(deltaX) * 1.3 && Math.abs(deltaY) > 30) {
                // Vertical scrolling detected, cancel swipe if we haven't started swiping yet
                resetSwipe();
            }
        };
        
        const handleSwipeEnd = (e: TouchEvent) => {
            if (!swipeStartPos.current || !swipeStartView.current) {
                resetSwipe();
                return;
            }
            
            const touch = e.changedTouches[0];
            const deltaX = touch.clientX - swipeStartPos.current.x;
            const deltaY = touch.clientY - swipeStartPos.current.y;
            const deltaTime = Date.now() - swipeStartPos.current.time;
            
            // Reset swipe state
            const wasSwiping = isSwiping.current;
            const startView = swipeStartView.current;
            resetSwipe();
            
            if (!wasSwiping) return;
            
            // Determine if swipe is significant enough to trigger view change
            const minSwipeDistance = 50; // Minimum pixels to trigger
            const maxSwipeTime = 500; // Maximum time in ms for a swipe gesture
            const screenWidth = screenContainerRef.current?.clientWidth || window.innerWidth;
            const swipeThreshold = screenWidth * 0.2; // 20% of screen width
            
            // Check if swipe is valid: enough distance, more horizontal than vertical, and fast enough
            const hasEnoughDistance = Math.abs(deltaX) >= minSwipeDistance;
            const isHorizontal = Math.abs(deltaX) > Math.abs(deltaY) * 1.3;
            const isFastEnough = deltaTime < maxSwipeTime;
            const meetsThreshold = Math.abs(deltaX) >= swipeThreshold;
            
            if ((hasEnoughDistance || meetsThreshold) && isHorizontal && isFastEnough) {
                // Animate transition
                setIsAnimating(true);
                setSwipeOffset(deltaX > 0 ? screenWidth : -screenWidth);
                
                // Change view after animation starts
                setTimeout(() => {
                    const views: HabitView[] = ['Today', 'Weekly', 'Overall'];
                    const currentIndex = views.indexOf(startView);
                    
                    if (deltaX > 0) {
                        // Swipe right - previous view
                        if (currentIndex > 0) {
                            setHabitView(views[currentIndex - 1]);
                        }
                    } else {
                        // Swipe left - next view
                        if (currentIndex < views.length - 1) {
                            setHabitView(views[currentIndex + 1]);
                        }
                    }
                    
                    // Reset offset and animation after transition
                    setTimeout(() => {
                        setSwipeOffset(0);
                        setIsAnimating(false);
                    }, 50);
                }, 50);
            } else {
                // Not a valid swipe, animate back
                setIsAnimating(true);
                setSwipeOffset(0);
                setTimeout(() => {
                    setIsAnimating(false);
                }, 300);
            }
        };

        // Add event listeners with { passive: false } to allow preventDefault
        container.addEventListener('touchstart', handleSwipeStart, { passive: false, capture: true });
        container.addEventListener('touchmove', handleSwipeMove, { passive: false, capture: true });
        container.addEventListener('touchend', handleSwipeEnd, { passive: false, capture: true });
        container.addEventListener('touchcancel', handleSwipeEnd, { passive: false, capture: true });

        return () => {
            container.removeEventListener('touchstart', handleSwipeStart, { capture: true } as EventListenerOptions);
            container.removeEventListener('touchmove', handleSwipeMove, { capture: true } as EventListenerOptions);
            container.removeEventListener('touchend', handleSwipeEnd, { capture: true } as EventListenerOptions);
            container.removeEventListener('touchcancel', handleSwipeEnd, { capture: true } as EventListenerOptions);
        };
    }, [embedded, habitView]);
    
    const resetSwipe = () => {
        swipeStartPos.current = null;
        swipeStartView.current = null;
        isSwiping.current = false;
        swipeDistance.current = 0;
    };
    
    // Reset swipe on view change (e.g., from button click)
    useEffect(() => {
        if (!isAnimating) {
            setSwipeOffset(0);
        }
    }, [habitView, isAnimating]);

    // Sort habits by position
    const sortedHabits = useMemo(() => {
        return [...habits].sort((a, b) => a.position - b.position);
    }, [habits]);
    
    // Update localSortedHabits when habits change (but not during drag)
    useLayoutEffect(() => {
        if (!draggedHabitId) {
            setLocalSortedHabits(sortedHabits);
        }
    }, [sortedHabits, draggedHabitId]);
    
    // Ensure draggable state is maintained after re-renders (e.g., after expand/collapse)
    useEffect(() => {
        if (renderMixedItems) return;
        // Use requestAnimationFrame to ensure DOM is ready
        requestAnimationFrame(() => {
            habitDraggableState.current.forEach((isDraggable, habitId) => {
                const element = document.querySelector(`[data-habit-id="${habitId}"]`) as HTMLElement;
                if (element && element.getAttribute('draggable') !== String(isDraggable)) {
                    element.setAttribute('draggable', String(isDraggable));
                }
            });
            // Also ensure all habits are draggable by default if not explicitly set
            localSortedHabits.forEach(habit => {
                if (!habitDraggableState.current.has(habit.id)) {
                    habitDraggableState.current.set(habit.id, true);
                    const element = document.querySelector(`[data-habit-id="${habit.id}"]`) as HTMLElement;
                    if (element) {
                        element.setAttribute('draggable', 'true');
                    }
                }
            });
        });
    }, [expandedHabits, localSortedHabits]);

    // Helper function to create drag-and-drop wrapper props for a habit
    const getDragAndDropProps = (habit: Habit) => renderMixedItems ? { "data-habit-id": habit.id } : ({
        'data-habit-id': habit.id,
        className: `transition-all duration-300 ${draggedHabitId === habit.id ? 'opacity-40' : 'cursor-grab'}`,
        style: {
            userSelect: 'none' as const,
            WebkitUserSelect: 'none' as const,
            WebkitTouchCallout: 'none' as const,
            touchAction: 'pan-y' as const, // Allow vertical scrolling
        },
        draggable: habitDraggableState.current.get(habit.id) !== false ? "true" : "false",
        onDragStart: (e: React.DragEvent<HTMLDivElement>) => {
            // Only allow drag if we determined it's not a scroll
            if (isScrollingRef.current) {
                e.preventDefault();
                return;
            }
            // Double-check draggable attribute before starting drag
            if (e.currentTarget.getAttribute('draggable') !== 'true') {
                e.currentTarget.setAttribute('draggable', 'true');
            }
            handleDragStart(e, habit);
            e.stopPropagation();
        },
        onDragEnter: () => {
            if (!isScrollingRef.current) {
                handleDragEnter(habit);
            }
        },
        onDragEnd: (e: React.DragEvent<HTMLDivElement>) => {
            handleDragEnd(e);
            isScrollingRef.current = false;
            dragElementRef.current = null;
        },
        onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
            if (!isScrollingRef.current) {
                e.preventDefault();
                e.stopPropagation();
            }
        },
        onDrop: (e: React.DragEvent<HTMLDivElement>) => {
            e.preventDefault();
            e.stopPropagation();
            return false;
        },
        onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
            // Only handle single touch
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
                habitDraggableState.current.set(habit.id, true);
                target.style.userSelect = 'none';
                target.style.webkitUserSelect = 'none';
            }
        },
        onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => {
            // Only handle single touch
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
                    habitDraggableState.current.set(habit.id, false);
                } else if (deltaX > 10 && deltaX > deltaY * 1.5) {
                    // Horizontal movement - enable drag
                    isScrollingRef.current = false;
                    e.currentTarget.setAttribute('draggable', 'true');
                    habitDraggableState.current.set(habit.id, true);
                }
                
                const target = e.currentTarget;
                target.style.userSelect = 'none';
                target.style.webkitUserSelect = 'none';
            }
        },
        onTouchEnd: (e: React.TouchEvent<HTMLDivElement>) => {
            // Re-enable draggable after touch ends
            const target = e.currentTarget;
            habitDraggableState.current.set(habit.id, true);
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
        },
        onTouchCancel: (e: React.TouchEvent<HTMLDivElement>) => {
            // Re-enable draggable after touch cancels
            const target = e.currentTarget;
            habitDraggableState.current.set(habit.id, true);
            target.setAttribute('draggable', 'true');
            // Double-check after a short delay
            setTimeout(() => {
                if (target.getAttribute('draggable') !== 'true') {
                    target.setAttribute('draggable', 'true');
                }
            }, 50);
            touchStartPos.current = null;
            isScrollingRef.current = false;
        },
    });

    // Drag and Drop handlers
    const handleDragStart = (e: React.DragEvent<HTMLDivElement>, habit: Habit) => {
        // Prevent starting a drag from interactive elements like buttons
        if ((e.target as HTMLElement).closest('button')) {
            e.preventDefault();
            return;
        }

        dragHabit.current = habit;
        setDraggedHabitId(habit.id);
        
        // CRITICAL for iOS Safari: Set dataTransfer data and effectAllowed
        // iOS Safari requires dataTransfer.setData to enable drag
        e.dataTransfer.effectAllowed = 'move';
        // Use empty string or data URI to prevent iOS from treating it as navigable URL/search
        // Empty string is safest to prevent navigation behavior
        e.dataTransfer.setData('text/plain', '');
        // Also set custom type to store the actual data
        try {
          e.dataTransfer.setData('application/json', JSON.stringify({ type: 'habit', id: habit.id }));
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
        
        const habitContainer = dragElement.querySelector('.fd-tone') as HTMLElement;
        
        let dragGhost: HTMLElement;
        let offsetX: number;
        let offsetY: number;
        
        if (habitContainer) {
            // Clone the habit container
            const containerRect = habitContainer.getBoundingClientRect();
            
            // Create a wrapper div with the colours of the card
            dragGhost = document.createElement('div');
            dragGhost.className = habitContainer.className;
            dragGhost.style.position = 'absolute';
            dragGhost.style.top = '0';
            dragGhost.style.left = '-9999px';
            dragGhost.style.pointerEvents = 'none';
            dragGhost.style.width = `${habitContainer.offsetWidth}px`;
            
            // Clone the container
            const containerClone = habitContainer.cloneNode(true) as HTMLElement;
            dragGhost.appendChild(containerClone);
            
            // Calculate offset relative to the container
            offsetX = clientX - containerRect.left;
            // If touch is within container, use relative offset from container
            // Otherwise use a fixed offset (middle of container)
            if (clientY >= containerRect.top && clientY <= containerRect.bottom) {
                offsetY = clientY - containerRect.top;
            } else {
                // Use middle of container as fallback
                offsetY = containerRect.height / 2;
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

    const handleDragEnter = (habit: Habit) => {
        if (dragHabit.current && dragHabit.current.id !== habit.id) {
            const allHabits = [...localSortedHabits];
            const draggedItemIndex = allHabits.findIndex(h => h.id === dragHabit.current!.id);
            const hoverItemIndex = allHabits.findIndex(h => h.id === habit.id);

            if (draggedItemIndex === -1) return;

            const [draggedItem] = allHabits.splice(draggedItemIndex, 1);
            allHabits.splice(hoverItemIndex, 0, draggedItem);
            setLocalSortedHabits(allHabits);
        }
    };

    const handleDragEnd = (e?: React.DragEvent) => {
        // Prevent default navigation behavior on iOS Safari
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        
        if (dragHabit.current && onUpdateHabitOrder) {
            const allGlobalHabits = [...habits].sort((a, b) => a.position - b.position);
            const localIds = new Set(localSortedHabits.map(h => h.id));
            const otherHabits = allGlobalHabits.filter(h => !localIds.has(h.id));

            const finalOrderedHabits = [
                ...localSortedHabits,
                ...otherHabits
            ];

            onUpdateHabitOrder(finalOrderedHabits);
        }
        dragHabit.current = null;
        setDraggedHabitId(null);
        
        // Prevent any navigation attempts
        return false;
    };


    const cardDate = embedded ? currentDate : today;
    // A finished card stays in its place for a moment, then folds and sinks.
    const lingering = useLingering(habits.map(habit => habit.id), id => completedHabitIds.has(id), currentDate, 1100);
    const isExpanded = (habitId: string) => lingering.has(habitId) ? expandedHabits[habitId] !== false : isHabitExpanded(habitId);
    const renderedHabits = localSortedHabits.flatMap((habit): HomeItem[] => {
        const display = embedded ? getDisplay(habit.id) : { view: habitView, weeks: weeklyWeeksCount };
        const isShown = display.view === 'Weekly'
            ? getMultipleWeeks(display.weeks, cardDate).flat().some(date => date >= habit.startDate)
            : habit.startDate <= cardDate;
        if (!isShown) return [];
        return [{
            id: 'habit:' + habit.id, completed: completedHabitIds.has(habit.id) && !lingering.has(habit.id),
            ...((display.view === 'Tile' || display.view === 'Streak') && { size: 'square' as const }),
            node: <div key={habit.id} {...getDragAndDropProps(habit)}>
                <HabitCard habit={habit} display={display} date={cardDate}
                    isExpanded={isExpanded(habit.id)} onToggleExpanded={() => toggleHabitExpanded(habit.id)}
                    onDisplay={embedded ? next => changeDisplay(habit.id, next) : undefined}
                    onToggle={onToggleHabit} onProgress={onUpdateGoalProgress} onUpdate={onUpdateHabit}
                    onEdit={onEditHabit ?? (navigateTo && (() => navigateTo('addHabit')))} onDelete={onDeleteHabit} />
            </div>,
        }];
    });

    return (
        <div className={embedded ? "flex flex-col" : "flex flex-col h-full"} ref={screenContainerRef}>
            {/* View tabs */}
            {!embedded && habits.length > 0 && (
                <div className="px-4 pt-0.5 pb-2">
                    <div className="relative flex justify-between items-center">
                        <div className="flex gap-2 items-center">
                            {(['Today', 'Weekly', 'Overall'] as const).map(view => (
                                <button
                                    key={view}
                                    type="button"
                                    aria-pressed={habitView === view}
                                    onClick={() => handleViewClick(view)}
                                    className={`px-4 py-2 rounded-full font-semibold text-sm focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark ${habitView === view
                                        ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                        : 'bg-surface-variant-light/40 dark:bg-surface-variant-dark/40 text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}
                                >
                                    {view.toLowerCase()}
                                </button>
                            ))}
                        </div>
                        
                        {/* Weeks dropdown for Weekly view */}
                        {habitView === 'Weekly' && (
                            <div ref={weeksDropdownRef} className="relative">
                                <button
                                    onClick={() => setIsWeeksDropdownOpen(!isWeeksDropdownOpen)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-light dark:bg-surface-container-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
                                >
                                    <span className="text-xs font-semibold text-on-surface-variant-light dark:text-on-surface-variant-dark">
                                        {weeklyWeeksCount}W
                                    </span>
                                    <svg 
                                        xmlns="http://www.w3.org/2000/svg" 
                                        className={`h-3.5 w-3.5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform ${isWeeksDropdownOpen ? 'rotate-180' : ''}`}
                                        fill="none" 
                                        viewBox="0 0 24 24" 
                                        stroke="currentColor" 
                                        strokeWidth={2.5}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                    </svg>
                                </button>
                                
                                {/* Dropdown menu */}
                                {isWeeksDropdownOpen && (
                                    <div className="absolute top-full right-0 mt-2 bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-50 overflow-hidden min-w-[130px]">
                                        {([1, 2, 3, 4] as const).map((weeks, index) => (
                                            <button
                                                key={weeks}
                                                onClick={() => {
                                                    setWeeklyWeeksCount(weeks);
                                                    localStorage.setItem('weeklyWeeksCount', String(weeks));
                                                    setIsWeeksDropdownOpen(false);
                                                }}
                                                className={`w-full text-left px-4 py-2.5 text-body-medium font-medium transition-colors flex items-center justify-between ${
                                                    weeklyWeeksCount === weeks
                                                        ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                                                        : 'text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-light dark:hover:bg-surface-container-dark'
                                                }`}
                                            >
                                                <span>{weeks} week{weeks > 1 ? 's' : ''}</span>
                                                {weeklyWeeksCount === weeks && (
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                                        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                                    </svg>
                                                )}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}
            <div 
                ref={habitsContainerRef}
                className={embedded ? "min-w-0" : "flex-1 overflow-y-auto scrollbar-hide px-4 py-6"}
                style={{
                    transform: embedded ? undefined : `translateX(${swipeOffset}px)`,
                    transition: isAnimating ? 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
                    willChange: (isSwiping.current || isAnimating) ? 'transform' : 'auto',
                }}
                onTouchStartCapture={handlePinchStartCapture}
                onTouchMoveCapture={handlePinchMoveCapture}
            >
                {!renderMixedItems && sortedHabits.length === 0 && initialDataStatus !== 'ready' ? (
                    <InitialDataState status={initialDataStatus} />
                ) : !renderMixedItems && sortedHabits.length === 0 ? (
                    embedded ? null : (
                    // Empty state
                    <div className="flex flex-col items-center justify-center h-full px-6">
                        <div className="text-center space-y-4">
                            <div className="w-20 h-20 rounded-full bg-primary-container-light dark:bg-primary-container-dark flex items-center justify-center mx-auto mb-6">
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-10 w-10 text-primary-light dark:text-primary-dark"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={1.5}
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                                    />
                                </svg>
                            </div>
                            <h2 className="text-headline-medium font-semibold text-on-surface-light dark:text-on-surface-dark">
                                no habits yet
                            </h2>
                            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark max-w-sm">
                                track your daily habits and build consistency. create your first habit to get started!
                            </p>
                        </div>
                    </div>
                    )
                ) : (
                    <div className={embedded ? 'space-y-3' : 'space-y-3 pb-24'}>
                        {renderMixedItems ? renderMixedItems(renderedHabits) : renderedHabits.map(item => item.node)}
                    </div>
                )}
            </div>

            {/* Floating Add Habit Button */}
            {!embedded && <button
                onClick={handleAddHabit}
                className="fixed bottom-24 right-6 h-14 px-4 bg-primary-container-light dark:bg-primary-container-dark rounded-2xl shadow-lg flex items-center space-x-3 text-on-primary-container-light dark:text-on-primary-container-dark transform active:scale-95 transition-transform z-20 ripple text-label-large"
                aria-label="Create new habit"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 6v12m6-6H6"
                    />
                </svg>
                <span>add habit</span>
            </button>}
        </div>
    );
};

export default HabitsScreen;

