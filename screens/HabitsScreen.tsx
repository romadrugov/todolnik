import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { View, Habit, HabitView } from '../types';
import HabitItem from '../components/HabitItem';
import QuantityGoalModal from '../components/QuantityGoalModal';
import TimeGoalModal from '../components/TimeGoalModal';
import { getToday, getLast7Days, getCurrentWeekDays, getMultipleWeeks, getDayOfWeekAbbr, toLocalISOString } from '../utils/dateUtils';
import { getActiveButtonColor, getInactiveButtonColor } from '../utils/themeColors';

interface HabitsScreenProps {
    onAddHabit?: () => void;
    navigateTo?: (view: View) => void;
    habits?: Habit[]; // Will come from context later
    onToggleHabit?: (habitId: string, date: string, index?: number) => void;
    onUpdateGoalProgress?: (habitId: string, date: string, progress: number) => void;
    onEditHabit?: (habit: Habit) => void;
    onDeleteHabit?: (habitId: string) => void;
    onShowStats?: (habit: Habit) => void;
    onUpdateHabitOrder?: (reorderedHabits: Habit[]) => Promise<void>;
    currentDate?: string;
    setCurrentDate?: (date: string) => void;
}

const HabitsScreen: React.FC<HabitsScreenProps> = ({
    onAddHabit,
    navigateTo,
    habits = [], // Default to empty array until context is ready
    onToggleHabit,
    onUpdateGoalProgress,
    onEditHabit,
    onDeleteHabit,
    onShowStats,
    onUpdateHabitOrder,
    currentDate: propCurrentDate,
    setCurrentDate: propSetCurrentDate,
}) => {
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
    const currentDate = habitView === 'Today' 
        ? today 
        : (propCurrentDate ?? localCurrentDate);
    
    const setCurrentDate = propSetCurrentDate ?? ((date: string) => {
        setLocalCurrentDate(date);
        localStorage.setItem('habitsCurrentDate', date);
    });

    // Sync local state when prop changes (but not for Today view)
    useEffect(() => {
        if (habitView !== 'Today' && propCurrentDate && propCurrentDate !== localCurrentDate) {
            setLocalCurrentDate(propCurrentDate);
        }
    }, [propCurrentDate, habitView, localCurrentDate]);
    
    // Update parent's currentDate when switching to Today view
    // Also update localStorage to ensure today's date is used on next page load
    useEffect(() => {
        if (habitView === 'Today') {
            if (propSetCurrentDate && today !== propCurrentDate) {
                propSetCurrentDate(today);
            }
            // Update localStorage to today's date when on Today view
            if (localCurrentDate !== today) {
                setLocalCurrentDate(today);
                localStorage.setItem('habitsCurrentDate', today);
            }
        }
    }, [habitView, today, propSetCurrentDate, propCurrentDate, localCurrentDate]);

    const [expandedHabits, setExpandedHabits] = useState<Record<string, boolean>>(() => {
        // Load from localStorage
        const saved = localStorage.getItem('expandedHabits');
        return saved ? JSON.parse(saved) : {};
    });
    
    // Menu state for Weekly view
    const [menuOpenForHabit, setMenuOpenForHabit] = useState<string | null>(null);
    const [menuPositions, setMenuPositions] = useState<Record<string, { top: number; left: number }>>({});
    const menuRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const menuButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    
    // Modal state for goal-based habits in Weekly view
    const [quantityModalOpen, setQuantityModalOpen] = useState<{ habitId: string; date: string } | null>(null);
    const [timeModalOpen, setTimeModalOpen] = useState<{ habitId: string; date: string } | null>(null);
    
    const todayButtonRef = useRef<HTMLButtonElement>(null);
    const weeklyButtonRef = useRef<HTMLButtonElement>(null);
    const overallButtonRef = useRef<HTMLButtonElement>(null);
    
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

    const toggleHabitExpanded = (habitId: string) => {
        setExpandedHabits(prev => ({
            ...prev,
            [habitId]: !prev[habitId]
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

    const handleEditHabit = (habit: Habit) => {
        if (onEditHabit) {
            onEditHabit(habit);
        } else if (navigateTo) {
            // Navigate to edit habit screen (to be implemented)
            // For now, just log
            console.log('Edit habit:', habit);
        }
    };

    // Close menu when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (menuOpenForHabit) {
                const menuRef = menuRefs.current[menuOpenForHabit];
                const menuButton = menuButtonRefs.current[menuOpenForHabit];
                if (menuRef && !menuRef.contains(event.target as Node) && 
                    menuButton && !menuButton.contains(event.target as Node)) {
                    setMenuOpenForHabit(null);
                }
            }
        };

        if (menuOpenForHabit) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [menuOpenForHabit]);
    
    // Update menu position on scroll/resize
    useEffect(() => {
        if (!menuOpenForHabit) return;
        
        const updatePosition = () => {
            const button = menuButtonRefs.current[menuOpenForHabit];
            if (button) {
                const rect = button.getBoundingClientRect();
                setMenuPositions(prev => ({
                    ...prev,
                    [menuOpenForHabit]: {
                        top: rect.bottom + 4,
                        left: rect.right - 160
                    }
                }));
            }
        };
        
        window.addEventListener('scroll', updatePosition, true);
        window.addEventListener('resize', updatePosition);
        
        return () => {
            window.removeEventListener('scroll', updatePosition, true);
            window.removeEventListener('resize', updatePosition);
        };
    }, [menuOpenForHabit]);

    // Save habit view to localStorage
    useEffect(() => {
        localStorage.setItem('habitsView', habitView);
    }, [habitView]);

    // Update button styles when habitView changes
    useEffect(() => {
        if (todayButtonRef.current) {
            const bgColor = habitView === 'Today' 
                ? getActiveButtonColor()
                : getInactiveButtonColor();
            todayButtonRef.current.style.setProperty('background-color', bgColor, 'important');
        }
        if (weeklyButtonRef.current) {
            const bgColor = habitView === 'Weekly' 
                ? getActiveButtonColor()
                : getInactiveButtonColor();
            weeklyButtonRef.current.style.setProperty('background-color', bgColor, 'important');
        }
        if (overallButtonRef.current) {
            const bgColor = habitView === 'Overall' 
                ? getActiveButtonColor()
                : getInactiveButtonColor();
            overallButtonRef.current.style.setProperty('background-color', bgColor, 'important');
        }
    }, [habitView]);
    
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
        if (!container) return;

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
    }, [habitView]);
    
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
    useEffect(() => {
        if (!draggedHabitId) {
            setLocalSortedHabits(sortedHabits);
        }
    }, [sortedHabits, draggedHabitId]);
    
    // Ensure draggable state is maintained after re-renders (e.g., after expand/collapse)
    useEffect(() => {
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
    const getDragAndDropProps = (habit: Habit) => ({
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
        
        // Find the HabitItem container (rounded-2xl div)
        const habitContainer = dragElement.querySelector('[class*="rounded-2xl"]') as HTMLElement;
        
        let dragGhost: HTMLElement;
        let offsetX: number;
        let offsetY: number;
        
        if (habitContainer) {
            // Clone the habit container
            const containerRect = habitContainer.getBoundingClientRect();
            
            // Create a wrapper div that mimics the HabitItem container structure
            dragGhost = document.createElement('div');
            dragGhost.className = habitContainer.className; // Copy classes including rounded-2xl and color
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

    return (
        <div className="flex flex-col h-full" ref={screenContainerRef}>
            {/* View tabs */}
            {habits.length > 0 && (
                <div className="px-4 pt-0.5 pb-2">
                    <div className="relative flex justify-between items-center">
                        <div className="flex gap-2 items-center">
                            <button
                                ref={todayButtonRef}
                                data-no-bg-change
                                onClick={(e) => {
                                    handleViewClick('Today');
                                    const target = e.currentTarget;
                                    const bgColor = getActiveButtonColor();
                                    requestAnimationFrame(() => {
                                        target.style.setProperty('background-color', bgColor, 'important');
                                    });
                                }}
                                onTouchStart={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Today' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    target.style.setProperty('background-color', bgColor, 'important');
                                }}
                                onTouchEnd={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Today' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    requestAnimationFrame(() => {
                                        target.style.setProperty('background-color', bgColor, 'important');
                                    });
                                }}
                                onTouchCancel={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Today' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    target.style.setProperty('background-color', bgColor, 'important');
                                }}
                                style={{
                                    WebkitTapHighlightColor: 'transparent',
                                    backgroundColor: habitView === 'Today' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor(),
                                    transition: 'none'
                                }}
                                className={`px-4 py-2 rounded-full font-semibold text-sm outline-none ${habitView === 'Today'
                                    ? 'text-on-primary-container-light dark:text-on-primary-container-dark'
                                    : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'
                                    }`}
                            >
                                Today
                            </button>
                            <button
                                ref={weeklyButtonRef}
                                data-no-bg-change
                                onClick={(e) => {
                                    handleViewClick('Weekly');
                                    const target = e.currentTarget;
                                    const bgColor = getActiveButtonColor();
                                    requestAnimationFrame(() => {
                                        target.style.setProperty('background-color', bgColor, 'important');
                                    });
                                }}
                                onTouchStart={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Weekly' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    target.style.setProperty('background-color', bgColor, 'important');
                                }}
                                onTouchEnd={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Weekly' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    requestAnimationFrame(() => {
                                        target.style.setProperty('background-color', bgColor, 'important');
                                    });
                                }}
                                onTouchCancel={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Weekly' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    target.style.setProperty('background-color', bgColor, 'important');
                                }}
                                style={{
                                    WebkitTapHighlightColor: 'transparent',
                                    backgroundColor: habitView === 'Weekly' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor(),
                                    transition: 'none'
                                }}
                                className={`px-4 py-2 rounded-full font-semibold text-sm outline-none ${habitView === 'Weekly'
                                    ? 'text-on-primary-container-light dark:text-on-primary-container-dark'
                                    : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'
                                    }`}
                            >
                                Weekly
                            </button>
                            <button
                                ref={overallButtonRef}
                                data-no-bg-change
                                onClick={(e) => {
                                    handleViewClick('Overall');
                                    const target = e.currentTarget;
                                    const bgColor = getActiveButtonColor();
                                    requestAnimationFrame(() => {
                                        target.style.setProperty('background-color', bgColor, 'important');
                                    });
                                }}
                                onTouchStart={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Overall' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    target.style.setProperty('background-color', bgColor, 'important');
                                }}
                                onTouchEnd={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Overall' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    requestAnimationFrame(() => {
                                        target.style.setProperty('background-color', bgColor, 'important');
                                    });
                                }}
                                onTouchCancel={(e) => {
                                    const target = e.currentTarget;
                                    const bgColor = habitView === 'Overall' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor();
                                    target.style.setProperty('background-color', bgColor, 'important');
                                }}
                                style={{
                                    WebkitTapHighlightColor: 'transparent',
                                    backgroundColor: habitView === 'Overall' 
                                        ? getActiveButtonColor()
                                        : getInactiveButtonColor(),
                                    transition: 'none'
                                }}
                                className={`px-4 py-2 rounded-full font-semibold text-sm outline-none ${habitView === 'Overall'
                                    ? 'text-on-primary-container-light dark:text-on-primary-container-dark'
                                    : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'
                                    }`}
                            >
                                Overall
                            </button>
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
                className="flex-1 overflow-y-auto px-4 py-6"
                style={{
                    transform: `translateX(${swipeOffset}px)`,
                    transition: isAnimating ? 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
                    willChange: (isSwiping.current || isAnimating) ? 'transform' : 'auto',
                }}
                onTouchStartCapture={handlePinchStartCapture}
                onTouchMoveCapture={handlePinchMoveCapture}
            >
                {sortedHabits.length === 0 ? (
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
                                No habits yet
                            </h2>
                            <p className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark max-w-sm">
                                Track your daily habits and build consistency. Create your first habit to get started!
                            </p>
                        </div>
                    </div>
                ) : habitView === 'Today' ? (
                    // Today view - show habits for current date
                    <div className="space-y-3 pb-24">
                        {localSortedHabits
                            .filter((habit) => {
                                // Only show habits that have started (today >= startDate)
                                return today >= habit.startDate;
                            })
                            .map((habit) => (
                            <div
                                key={habit.id}
                                {...getDragAndDropProps(habit)}
                            >
                                <HabitItem
                                habit={habit}
                                onToggle={(habitId, date, index) => {
                                    if (onToggleHabit) {
                                        onToggleHabit(habitId, date, index);
                                    }
                                }}
                                onUpdateGoalProgress={(habitId, date, progress) => {
                                    if (onUpdateGoalProgress) {
                                        onUpdateGoalProgress(habitId, date, progress);
                                    }
                                }}
                                onEdit={handleEditHabit}
                                onDelete={onDeleteHabit}
                                onShowStats={onShowStats}
                                currentDate={currentDate}
                                isExpanded={expandedHabits[habit.id] !== false}
                                onToggleExpanded={() => toggleHabitExpanded(habit.id)}
                                habitView={habitView}
                            />
                            </div>
                        ))}
                    </div>
                ) : habitView === 'Weekly' ? (
                    // Weekly view - show habits with circles for weeks (1 or 4 weeks)
                    <div className="space-y-3 pb-24">
                        {localSortedHabits
                            .filter((habit) => {
                                // Only show habits if at least one day from displayed weeks is >= startDate
                                const allWeeks = getMultipleWeeks(weeklyWeeksCount);
                                const allDays = allWeeks.flat();
                                return allDays.some((date) => date >= habit.startDate);
                            })
                            .map((habit) => {
                            const allWeeks = getMultipleWeeks(weeklyWeeksCount);
                            const completedOn = habit.completedOn || [];
                            
                            // Helper to get completion count for a date
                            const getCompletionCount = (date: string): number => {
                                // Future days should never be considered completed for any habit type
                                if (date > getToday()) {
                                    return 0;
                                }
                                
                                if (habit.type === 'avoid') {
                                    // For Avoid habits: completedOn stores slips, so count is 0 if successful (not slipped)
                                    // Days before startDate should return 0 (not completed)
                                    if (date < habit.startDate) {
                                        return 0;
                                    }
                                    return completedOn.includes(date) ? 0 : 1;
                                }
                                if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
                                    return completedOn.filter(d => d === date).length;
                                } else {
                                    return completedOn.includes(date) ? 1 : 0;
                                }
                            };
                            
                            // Helper to check if day is fully completed
                            // For Avoid habits: day is successful (completed) if NOT in completedOn (no slip) AND not today
                            // For Do habits: day is completed if IN completedOn
                            // For goal-based habits: check if currentProgress >= goalTarget
                            const isDayFullyCompleted = (date: string): boolean => {
                                // Future days should never be considered completed for any habit type
                                if (date > getToday()) {
                                    return false;
                                }
                                
                                if (habit.type === 'avoid') {
                                    // For Avoid habits: successful if NOT today AND NOT slipped (not in completedOn) AND date >= startDate
                                    // Today is not yet completed (will be completed tomorrow if no slip)
                                    // Days before startDate should not be considered completed
                                    if (date < habit.startDate) {
                                        return false;
                                    }
                                    return date !== getToday() && !completedOn.includes(date);
                                }
                                if (habit.approach === 'goal' && habit.goalTarget) {
                                    // For goal-based habits: check if goal is met
                                    // For Do habits: progress >= goalTarget
                                    // For Avoid habits: progress <= goalTarget (reached or under limit)
                                    // Future days should not be considered completed
                                    const progress = habit.currentProgress?.[date] || 0;
                                    return habit.type === 'do'
                                      ? progress >= habit.goalTarget
                                      : progress <= habit.goalTarget;
                                }
                                if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
                                    return getCompletionCount(date) >= habit.dailyCount;
                                } else {
                                    return completedOn.includes(date);
                                }
                            };
                            
                            // Calculate challenge day number for a date
                            const getChallengeDay = (date: string): number | null => {
                                if (!habit.challengeMode || !habit.challengeDays || !habit.startDate) {
                                    return null;
                                }
                                
                                const startDate = new Date(`${habit.startDate}T12:00:00.000Z`);
                                const currentDate = new Date(`${date}T12:00:00.000Z`);
                                const today = getToday();
                                
                                // If resetChallengeOnFailure is enabled, find the last failure and start counting from there
                                if (habit.resetChallengeOnFailure) {
                                    let effectiveStartDate = startDate;
                                    
                                    // Go through all days from startDate to the day before current date
                                    // to find the last failure
                                    const checkDate = new Date(startDate);
                                    while (checkDate < currentDate) {
                                        const checkDateStr = toLocalISOString(checkDate);
                                        
                                        // Check if this day was a failure
                                        let wasFailure = false;
                                        if (habit.type === 'avoid') {
                                            // For avoid habits: failure = slip (in completedOn)
                                            wasFailure = completedOn.includes(checkDateStr);
                                        } else if (habit.type === 'do') {
                                            // For do habits: failure = not completed (only check past days)
                                            if (checkDateStr < today) {
                                                wasFailure = !isDayFullyCompleted(checkDateStr);
                                            }
                                        }
                                        
                                        // If there was a failure, reset the effective start date to the next day
                                        if (wasFailure) {
                                            effectiveStartDate = new Date(checkDate);
                                            effectiveStartDate.setDate(effectiveStartDate.getDate() + 1);
                                        }
                                        
                                        checkDate.setDate(checkDate.getDate() + 1);
                                    }
                                    
                                    // Calculate difference from effective start date
                                    const diffTime = currentDate.getTime() - effectiveStartDate.getTime();
                                    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                                    
                                    // If we're still before the effective start, return null
                                    if (diffDays < 0) {
                                        return null;
                                    }
                                    
                                    // Day must be within challenge period (1 to challengeDays)
                                    if (diffDays >= habit.challengeDays) {
                                        return null;
                                    }
                                    
                                    return diffDays + 1; // +1 because day 0 is day 1
                                } else {
                                    // Original logic: simple count from startDate
                                    const diffTime = currentDate.getTime() - startDate.getTime();
                                    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                                    
                                    // Day must be within challenge period (1 to challengeDays)
                                    if (diffDays < 0 || diffDays >= habit.challengeDays) {
                                        return null;
                                    }
                                    
                                    return diffDays + 1; // Day 1 is the first day
                                }
                            };
                            
                            // Calculate streak
                            let streak = 0;
                            // Always calculate streak dynamically for accurate results
                            {
                                // Calculate streak dynamically
                                const fullyCompletedDates = habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1
                                    ? (() => {
                                        const dateCounts = new Map<string, number>();
                                        completedOn.forEach(date => {
                                            dateCounts.set(date, (dateCounts.get(date) || 0) + 1);
                                        });
                                        return Array.from(dateCounts.entries())
                                            .filter(([_, count]) => count >= habit.dailyCount!)
                                            .map(([date, _]) => date);
                                    })()
                                    : Array.from(new Set(completedOn));
                                
                                const completedDatesSet = new Set(fullyCompletedDates);
                                const todayDate = new Date(today + 'T12:00:00.000Z');
                                let currentDate = new Date(todayDate);
                                
                                if (habit.type === 'avoid') {
                                    // For Avoid habits, count backwards from yesterday (today hasn't passed yet)
                                    currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                    // Parse startDate in local time to avoid timezone issues
                                    const [startYear, startMonth, startDay] = habit.startDate.split('-').map(Number);
                                    const startDateObj = new Date(startYear, startMonth - 1, startDay);
                                    startDateObj.setHours(0, 0, 0, 0);
                                    const currentDateOnly = new Date(currentDate);
                                    currentDateOnly.setHours(0, 0, 0, 0);
                                    
                                    while (currentDateOnly >= startDateObj) {
                                        const dateStr = toLocalISOString(currentDate);
                                        if (!completedOn.includes(dateStr)) {
                                            streak++;
                                            currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                            currentDateOnly.setUTCDate(currentDateOnly.getUTCDate() - 1);
                                        } else {
                                            break;
                                        }
                                    }
                                } else {
                                    // For Do habits, check if today is completed
                                    if (!completedDatesSet.has(today)) {
                                        currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                    }
                                    while (completedDatesSet.has(toLocalISOString(currentDate))) {
                                        streak++;
                                        currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                    }
                                }
                            }
                            
                            const isExpanded = expandedHabits[habit.id] !== false;
                            const isMenuOpen = menuOpenForHabit === habit.id;
                            const menuPosition = menuPositions[habit.id];
                            
                            return (
                                <div
                                    key={habit.id}
                                    {...getDragAndDropProps(habit)}
                                >
                                <div
                                    className={`relative rounded-2xl ${habit.color} p-4 mb-3`}
                                >
                                    {/* Header with title and type badge - same as Today view */}
                                    <div 
                                        className={`flex items-center justify-between ${isExpanded ? 'mb-4' : ''} cursor-pointer`}
                                        onClick={(e) => {
                                            // Only toggle if clicking on the header itself, not on buttons
                                            if ((e.target as HTMLElement).closest('button')) {
                                                return;
                                            }
                                            toggleHabitExpanded(habit.id);
                                        }}
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3
                                                    onClick={(e) => {
                                                        if (onShowStats) {
                                                            e.stopPropagation();
                                                            onShowStats(habit);
                                                        }
                                                    }}
                                                    className={`text-title-medium font-bold ${habit.textColor} truncate ${
                                                        onShowStats ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''
                                                    }`}
                                                >
                                                    {habit.title}
                                                </h3>
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                                        habit.type === 'do'
                                                            ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                                                            : 'bg-red-500/20 text-red-700 dark:text-red-400'
                                                    }`}
                                                >
                                                    {habit.type === 'do' ? 'Do' : 'Avoid'}
                                                </span>
                                                {streak > 0 ? (
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-xs font-medium bg-black/10 dark:bg-white/10 ${habit.textColor}`}
                                                    >
                                                        🔥 {streak} {streak === 1 ? 'day' : 'days'}
                                                    </span>
                                                ) : today === habit.startDate ? (
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-xs font-medium bg-black/10 dark:bg-white/10 ${habit.textColor}`}
                                                    >
                                                        🤘 first day
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>
                                        {/* Action buttons - same as Today view */}
                                        <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                                            {/* Menu button */}
                                            <div className="relative">
                                                <button
                                                    ref={(el) => {
                                                        menuButtonRefs.current[habit.id] = el;
                                                    }}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const button = menuButtonRefs.current[habit.id];
                                                        if (button) {
                                                            const rect = button.getBoundingClientRect();
                                                            setMenuPositions(prev => ({
                                                                ...prev,
                                                                [habit.id]: {
                                                                    top: rect.bottom + 4,
                                                                    left: rect.right - 160
                                                                }
                                                            }));
                                                        }
                                                        setMenuOpenForHabit(prev => prev === habit.id ? null : habit.id);
                                                    }}
                                                    aria-label="More actions"
                                                    className={`rounded-full ${habit.textColor} hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center h-9 w-9`}
                                                >
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                                                        <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                                                    </svg>
                                                </button>
                                                {isMenuOpen && menuPosition && createPortal(
                                                    <div 
                                                        className="fixed rounded-xl shadow-xl ring-1 ring-black/10 dark:ring-white/10 w-40" 
                                                        style={{ 
                                                            backgroundColor: document.documentElement.classList.contains('dark') ? '#1C1B1F' : '#FFFBFE',
                                                            opacity: 1,
                                                            backdropFilter: 'blur(8px)',
                                                            zIndex: 9999,
                                                            top: `${menuPosition.top}px`,
                                                            left: `${menuPosition.left}px`
                                                        }}
                                                        ref={(el) => {
                                                            menuRefs.current[habit.id] = el;
                                                        }}
                                                    >
                                                        <div className="py-1">
                                                            {onEditHabit && (
                                                                <button 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onEditHabit(habit);
                                                                        setMenuOpenForHabit(null);
                                                                    }} 
                                                                    className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                                                >
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-5 w-5"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={2}
                                                                    >
                                                                        <path
                                                                            strokeLinecap="round"
                                                                            strokeLinejoin="round"
                                                                            d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
                                                                        />
                                                                    </svg>
                                                                    <span>Edit</span>
                                                                </button>
                                                            )}
                                                            {onShowStats && (
                                                                <button 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onShowStats(habit);
                                                                        setMenuOpenForHabit(null);
                                                                    }} 
                                                                    className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                                                >
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-5 w-5"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={2}
                                                                    >
                                                                        <path
                                                                            strokeLinecap="round"
                                                                            strokeLinejoin="round"
                                                                            d="M3 13l8 0M3 6l8 0M3 20l8 0M13 6l8 0M13 13l8 0M13 20l8 0"
                                                                        />
                                                                    </svg>
                                                                    <span>Show stats</span>
                                                                </button>
                                                            )}
                                                            {onDeleteHabit && (
                                                                <button 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onDeleteHabit(habit.id);
                                                                        setMenuOpenForHabit(null);
                                                                    }} 
                                                                    className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-red-600 dark:text-red-400 hover:bg-red-500/10 dark:hover:bg-red-500/20 transition-colors"
                                                                >
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-5 w-5"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={2}
                                                                    >
                                                                        <path
                                                                            strokeLinecap="round"
                                                                            strokeLinejoin="round"
                                                                            d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
                                                                        />
                                                                    </svg>
                                                                    <span>Delete</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>,
                                                    document.body
                                                )}
                                            </div>
                                            {/* Expand/Collapse button */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleHabitExpanded(habit.id);
                                                }}
                                                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                                                className={`rounded-full ${habit.textColor} hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 transition-opacity flex items-center justify-center h-9 w-9`}
                                            >
                                                <svg
                                                    xmlns="http://www.w3.org/2000/svg"
                                                    className={`h-5 w-5 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}
                                                    viewBox="0 0 24 24"
                                                    fill="currentColor"
                                                >
                                                    <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z" />
                                                </svg>
                                            </button>
                                        </div>
                                    </div>
                                    
                                    {/* Weekly circles - only show if expanded */}
                                    {isExpanded && (
                                        <div className={weeklyWeeksCount > 1 ? 'space-y-4' : ''}>
                                        {allWeeks.map((weekDays, weekIndex) => {
                                            // Format week date range
                                            const getWeekLabel = () => {
                                                if (weeklyWeeksCount === 1) return null;
                                                
                                                // Show "This week" for current week (last in array)
                                                if (weekIndex === allWeeks.length - 1) {
                                                    return 'This week';
                                                }
                                                
                                                const firstDay = new Date(weekDays[0]);
                                                const lastDay = new Date(weekDays[6]);
                                                
                                                const formatDate = (date: Date) => {
                                                    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                                                };
                                                
                                                return `${formatDate(firstDay)} - ${formatDate(lastDay)}`;
                                            };
                                            
                                            return (
                                            <div key={weekIndex} className="space-y-1.5">
                                                {/* Week label for multi-week view */}
                                                {weeklyWeeksCount > 1 && (
                                                    <>
                                                        {weekIndex > 0 && (
                                                            <div className="border-t border-outline-light/20 dark:border-outline-dark/20 my-2" />
                                                        )}
                                                        <div className="text-xs font-semibold text-on-surface-variant-light dark:text-on-surface-variant-dark px-1">
                                                            {getWeekLabel()}
                                                        </div>
                                                    </>
                                                )}
                                                <div className="flex items-center justify-between gap-2">
                                                {weekDays.map((date) => {
                                            const completionCount = getCompletionCount(date);
                                            const isFullyCompleted = isDayFullyCompleted(date);
                                            const challengeDay = getChallengeDay(date);
                                            const dayAbbr = getDayOfWeekAbbr(date);
                                            const isToday = date === getToday();
                                            const isFuture = date > getToday();
                                            const isBeforeStart = date < habit.startDate;
                                            const isDisabled = isFuture || isBeforeStart;
                                            
                                            return (
                                                <div key={date} className={`flex flex-col items-center gap-1.5 flex-1 ${isToday ? 'py-2 rounded-xl bg-black/5 dark:bg-white/5' : ''}`}>
                                                    {/* Day of week label */}
                                                    <span className={`text-[10px] font-medium ${habit.textColor} ${isToday ? 'opacity-100' : 'opacity-70'}`}>
                                                        {dayAbbr}
                                                    </span>
                                                    
                                                    {/* Circle button - same style as Today view */}
                                                    {habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1 ? (
                                                        // For habits with dailyCount > 1, use progress checkbox (same as Today view)
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (!isDisabled && onToggleHabit) {
                                                                    // If fully completed, reset (use index -1)
                                                                    if (isFullyCompleted) {
                                                                        onToggleHabit(habit.id, date, -1);
                                                                    } else {
                                                                        // Increment progress
                                                                        onToggleHabit(habit.id, date, completionCount);
                                                                    }
                                                                }
                                                            }}
                                                            disabled={isDisabled}
                                                            className={`flex items-center justify-center flex-shrink-0 ${isDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                                                            aria-label={
                                                                isFullyCompleted
                                                                    ? `Reset progress (${completionCount}/${habit.dailyCount}${habit.unit ? ` ${habit.unit}` : ''})`
                                                                    : `Mark completion ${completionCount + 1} of ${habit.dailyCount}${habit.unit ? ` ${habit.unit}` : ''}`
                                                            }
                                                        >
                                                            {/* Progress checkbox with circular progress bar - same size as task checkboxes (w-6 h-6) */}
                                                            <div className="relative w-6 h-6 flex items-center justify-center">
                                                                {/* Background fill for days before start */}
                                                                {isBeforeStart ? (
                                                                    <div className="absolute inset-0 w-6 h-6 rounded-full bg-outline-light/20 dark:bg-white/20 z-0" />
                                                                ) : (
                                                                /* SVG circle for progress bar */
                                                                <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                                                                    {/* Background circle */}
                                                                    <circle
                                                                        cx="12"
                                                                        cy="12"
                                                                        r="10"
                                                                        fill="none"
                                                                        strokeWidth="2.5"
                                                                        className="stroke-outline-light/20 dark:stroke-white/20"
                                                                    />
                                                                    {/* Progress circle - always show, fully filled when completed */}
                                                                    <circle
                                                                        cx="12"
                                                                        cy="12"
                                                                        r="10"
                                                                        fill="none"
                                                                        strokeWidth="2.5"
                                                                        strokeLinecap="round"
                                                                        className={`transition-all duration-300 ${
                                                                            isFullyCompleted
                                                                                ? 'stroke-primary-light dark:stroke-primary-dark'
                                                                                : 'stroke-primary-light/70 dark:stroke-primary-dark/70'
                                                                        }`}
                                                                        strokeDasharray={`${2 * Math.PI * 10}`}
                                                                        strokeDashoffset={`${2 * Math.PI * 10 * (1 - completionCount / habit.dailyCount)}`}
                                                                    />
                                                                </svg>
                                                                )}
                                                                {/* Background fill when fully completed */}
                                                                {isFullyCompleted && (
                                                                    <div className="absolute inset-0 w-6 h-6 rounded-full bg-primary-light dark:bg-primary-dark z-0" />
                                                                )}
                                                                {/* Challenge day number or checkmark */}
                                                                {challengeDay ? (
                                                                    isFullyCompleted && date < getToday() ? (
                                                                        // For completed past days in challenge mode, show checkmark
                                                                        <div className="absolute inset-0 flex items-center justify-center z-10">
                                                                            <svg
                                                                                xmlns="http://www.w3.org/2000/svg"
                                                                                className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                                                fill="none"
                                                                                viewBox="0 0 24 24"
                                                                                stroke="currentColor"
                                                                                strokeWidth={3}
                                                                            >
                                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                            </svg>
                                                                        </div>
                                                                    ) : !isBeforeStart && date < getToday() && !isFullyCompleted ? (
                                                                        // For past uncompleted days, show X
                                                                        <div className="absolute inset-0 flex items-center justify-center z-10">
                                                                            <svg
                                                                                xmlns="http://www.w3.org/2000/svg"
                                                                                className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                                fill="none"
                                                                                viewBox="0 0 24 24"
                                                                                stroke="currentColor"
                                                                                strokeWidth={3}
                                                                            >
                                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                            </svg>
                                                                        </div>
                                                                    ) : (
                                                                        // For current/future days, show challenge day number
                                                                        <span className={`text-xs font-bold relative z-10 ${
                                                                            isFullyCompleted 
                                                                                ? 'text-on-primary-light dark:text-on-primary-dark' 
                                                                                : habit.textColor
                                                                        }`}>
                                                                            {challengeDay}
                                                                        </span>
                                                                    )
                                                                ) : isFullyCompleted ? (
                                                                    <div className="absolute inset-0 flex items-center justify-center z-10">
                                                                        <svg
                                                                            xmlns="http://www.w3.org/2000/svg"
                                                                            className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                                            fill="none"
                                                                            viewBox="0 0 24 24"
                                                                            stroke="currentColor"
                                                                            strokeWidth={3}
                                                                        >
                                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                        </svg>
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        </button>
                                                    ) : habit.approach === 'goal' && habit.goalType && habit.goalTarget ? (
                                                        // For goal-based habits, open modal on click (but same visual as regular Do habits)
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (!isDisabled) {
                                                                    if (habit.goalType === 'quantity') {
                                                                        setQuantityModalOpen({ habitId: habit.id, date });
                                                                    } else if (habit.goalType === 'time') {
                                                                        setTimeModalOpen({ habitId: habit.id, date });
                                                                    }
                                                                }
                                                            }}
                                                            disabled={isDisabled}
                                                            className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                                                                isDisabled ? 'opacity-50 cursor-not-allowed' : ''
                                                            } ${
                                                                isBeforeStart
                                                                    ? `bg-outline-light/20 dark:bg-white/20 border-0`
                                                                    : `border-2 ${
                                                                        isFullyCompleted
                                                                            ? `bg-primary-light dark:bg-primary-dark border-primary-light dark:border-primary-dark`
                                                                            : `border-outline-light/20 dark:border-white/20 ${habit.textColor}`
                                                                    }`
                                                            }`}
                                                            aria-label={`Update goal progress for ${dayAbbr}`}
                                                        >
                                                            {/* Challenge day number or checkmark or slip indicator */}
                                                            {challengeDay ? (
                                                                isFullyCompleted && date < getToday() ? (
                                                                    // For completed past days in challenge mode, show checkmark
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={3}
                                                                    >
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                    </svg>
                                                                ) : habit.type === 'do' && !isBeforeStart && date < getToday() && !isFullyCompleted ? (
                                                                    // For past uncompleted days, show X
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={3}
                                                                    >
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                    </svg>
                                                                ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                                                    // For Avoid habits: show X when slipped
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={3}
                                                                    >
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                    </svg>
                                                                ) : (
                                                                    // For current/future days, show challenge day number
                                                                    <span className={`text-xs font-bold ${
                                                                        isFullyCompleted 
                                                                            ? 'text-on-primary-light dark:text-on-primary-dark' 
                                                                            : habit.textColor
                                                                    }`}>
                                                                        {challengeDay}
                                                                    </span>
                                                                )
                                                            ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                                                // For Avoid habits: show X when slipped
                                                                <svg
                                                                    xmlns="http://www.w3.org/2000/svg"
                                                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                    strokeWidth={3}
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                </svg>
                                                            ) : isFullyCompleted ? (
                                                                <svg
                                                                    xmlns="http://www.w3.org/2000/svg"
                                                                    className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                    strokeWidth={3}
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            ) : habit.type === 'do' && !isBeforeStart && date < getToday() && !isFullyCompleted ? (
                                                                // For non-challenge past uncompleted days, show X
                                                                <svg
                                                                    xmlns="http://www.w3.org/2000/svg"
                                                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                    strokeWidth={3}
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                </svg>
                                                            ) : null}
                                                        </button>
                                                    ) : (
                                                        // For habits with dailyCount = 1 or no dailyCount, use single button (same as Today view)
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (!isDisabled && onToggleHabit) {
                                                                    // For Avoid habits: toggle slip (add/remove from completedOn)
                                                                    // For Do habits: toggle completion (add/remove from completedOn)
                                                                    onToggleHabit(habit.id, date);
                                                                }
                                                            }}
                                                            disabled={isDisabled}
                                                            className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                                                                isDisabled ? 'opacity-50 cursor-not-allowed' : ''
                                                            } ${
                                                                isBeforeStart
                                                                    ? `bg-outline-light/20 dark:bg-white/20 border-0`
                                                                    : `border-2 ${
                                                                        isFullyCompleted
                                                                            ? `bg-primary-light dark:bg-primary-dark border-primary-light dark:border-primary-dark`
                                                                            : `border-outline-light/20 dark:border-white/20 ${habit.textColor}`
                                                                    }`
                                                            }`}
                                                            aria-label={
                                                                habit.type === 'avoid'
                                                                    ? isToday
                                                                        ? `Record slip for ${dayAbbr}`
                                                                        : completedOn.includes(date)
                                                                        ? `Unmark slip for ${dayAbbr}`
                                                                        : `Mark slip for ${dayAbbr}`
                                                                    : isFullyCompleted
                                                                    ? `Mark as not completed for ${dayAbbr}`
                                                                    : `Mark as completed for ${dayAbbr}`
                                                            }
                                                        >
                                                            {/* Challenge day number or checkmark or slip indicator */}
                                                            {challengeDay ? (
                                                                isFullyCompleted && date < getToday() ? (
                                                                    // For completed past days in challenge mode, show checkmark
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={3}
                                                                    >
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                    </svg>
                                                                ) : habit.type === 'do' && !isBeforeStart && date < getToday() && !isFullyCompleted ? (
                                                                    // For past uncompleted days, show X
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={3}
                                                                    >
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                    </svg>
                                                                ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                                                    // For Avoid habits: show X when slipped
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={3}
                                                                    >
                                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                    </svg>
                                                                ) : (
                                                                    // For current/future days, show challenge day number
                                                                    <span className={`text-xs font-bold ${
                                                                        isFullyCompleted 
                                                                            ? 'text-on-primary-light dark:text-on-primary-dark' 
                                                                            : habit.textColor
                                                                    }`}>
                                                                        {challengeDay}
                                                                    </span>
                                                                )
                                                            ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                                                // For Avoid habits: show X when slipped
                                                                <svg
                                                                    xmlns="http://www.w3.org/2000/svg"
                                                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                    strokeWidth={3}
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                </svg>
                                                            ) : isFullyCompleted ? (
                                                                <svg
                                                                    xmlns="http://www.w3.org/2000/svg"
                                                                    className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                    strokeWidth={3}
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            ) : habit.type === 'do' && !isBeforeStart && date < getToday() && !isFullyCompleted ? (
                                                                // For non-challenge past uncompleted days, show X
                                                                <svg
                                                                    xmlns="http://www.w3.org/2000/svg"
                                                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                                    fill="none"
                                                                    viewBox="0 0 24 24"
                                                                    stroke="currentColor"
                                                                    strokeWidth={3}
                                                                >
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                                                </svg>
                                                            ) : null}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                        </div>
                                            </div>
                                            );
                                        })}
                                        </div>
                                    )}
                                </div>
                                </div>
                            );
                        })}
                        
                        {/* Goal modals for Weekly view */}
                        {quantityModalOpen && (() => {
                            const habit = localSortedHabits.find(h => h.id === quantityModalOpen.habitId);
                            if (!habit || habit.approach !== 'goal' || habit.goalType !== 'quantity' || !habit.goalTarget) return null;
                            const currentProgress = habit.currentProgress?.[quantityModalOpen.date] || 0;
                            return (
                                <QuantityGoalModal
                                    key={`quantity-${quantityModalOpen.habitId}-${quantityModalOpen.date}`}
                                    isOpen={!!quantityModalOpen}
                                    onClose={() => setQuantityModalOpen(null)}
                                    onSave={(quantity: number) => {
                                        if (onUpdateGoalProgress) {
                                            onUpdateGoalProgress(quantityModalOpen.habitId, quantityModalOpen.date, quantity);
                                        }
                                        setQuantityModalOpen(null);
                                    }}
                                    currentProgress={currentProgress}
                                    goalTarget={habit.goalTarget || 1}
                                    goalUnit={habit.goalUnit || 'units'}
                                    habitTitle={habit.title}
                                    habitType={habit.type}
                                />
                            );
                        })()}
                        {timeModalOpen && (() => {
                            const habit = localSortedHabits.find(h => h.id === timeModalOpen.habitId);
                            if (!habit || habit.approach !== 'goal' || habit.goalType !== 'time' || !habit.goalTarget) return null;
                            const currentProgress = habit.currentProgress?.[timeModalOpen.date] || 0;
                            return (
                                <TimeGoalModal
                                    key={`time-${timeModalOpen.habitId}-${timeModalOpen.date}`}
                                    isOpen={!!timeModalOpen}
                                    onClose={() => setTimeModalOpen(null)}
                                    onSave={(minutes: number) => {
                                        if (onUpdateGoalProgress) {
                                            onUpdateGoalProgress(timeModalOpen.habitId, timeModalOpen.date, minutes);
                                        }
                                        setTimeModalOpen(null);
                                    }}
                                    currentProgress={currentProgress}
                                    goalTarget={habit.goalTarget || 1}
                                    habitTitle={habit.title}
                                    habitType={habit.type}
                                />
                            );
                        })()}
                    </div>
                ) : (
                    // Overall view - show habits with 20 weeks heatmap
                    <div className="space-y-3 pb-24">
                        {localSortedHabits.map((habit) => {
                            const completedOn = habit.completedOn || [];
                            const today = getToday();
                            const todayDate = new Date(`${today}T12:00:00.000Z`);
                            const currentDayOfWeek = todayDate.getDay(); // 0 = Sunday, 6 = Saturday
                            
                            // Get start of current week (Monday)
                            const getWeekStart = (date: Date): Date => {
                                const d = new Date(date);
                                const day = d.getDay();
                                const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
                                return new Date(d.setDate(diff));
                            };
                            
                            // Generate 25 weeks (from 24 weeks ago to current week)
                            const weeks: string[][] = [];
                            const currentWeekStart = getWeekStart(todayDate);
                            for (let weekOffset = 24; weekOffset >= 0; weekOffset--) {
                                const weekStart = new Date(currentWeekStart);
                                weekStart.setDate(weekStart.getDate() - (weekOffset * 7));
                                const week: string[] = [];
                                for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
                                    const day = new Date(weekStart);
                                    day.setDate(day.getDate() + dayOffset);
                                    week.push(toLocalISOString(day));
                                }
                                weeks.push(week);
                            }
                            
                            // Helper to check if day is completed
                            const isDayCompleted = (date: string): boolean => {
                                if (habit.type === 'avoid') {
                                    // For Avoid habits: completed if NOT in completedOn (no slip) AND date >= startDate
                                    // Days before startDate should not be considered completed
                                    if (date < habit.startDate) {
                                        return false;
                                    }
                                    // For avoid habits: successful day = no slip (not in completedOn)
                                    // But today is only successful if it has passed (not applicable for heatmap display)
                                    // We'll handle today's display separately in the render logic
                                    return !completedOn.includes(date) && date !== today;
                                }
                                if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
                                    // For multi-completion habits: check if dailyCount is reached
                                    const count = completedOn.filter(d => d === date).length;
                                    return count >= habit.dailyCount;
                                } else {
                                    // For single-completion habits: check if date is in completedOn
                                    return completedOn.includes(date);
                                }
                            };
                            
                            // Helper to check if day has a slip (for Avoid habits)
                            const isSlipped = (date: string): boolean => {
                                return habit.type === 'avoid' && completedOn.includes(date);
                            };
                            
                            // Calculate streak
                            let streak = 0;
                            // Always calculate streak dynamically for accurate results
                            {
                                // Calculate streak dynamically
                                const fullyCompletedDates = habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1
                                    ? (() => {
                                        const dateCounts = new Map<string, number>();
                                        completedOn.forEach(date => {
                                            dateCounts.set(date, (dateCounts.get(date) || 0) + 1);
                                        });
                                        return Array.from(dateCounts.entries())
                                            .filter(([_, count]) => count >= habit.dailyCount!)
                                            .map(([date, _]) => date);
                                    })()
                                    : Array.from(new Set(completedOn));
                                
                                const completedDatesSet = new Set(fullyCompletedDates);
                                const todayDate = new Date(today + 'T12:00:00.000Z');
                                let currentDate = new Date(todayDate);
                                
                                if (habit.type === 'avoid') {
                                    // For Avoid habits, count backwards from yesterday (today hasn't passed yet)
                                    currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                    // Parse startDate in local time to avoid timezone issues
                                    const [startYear, startMonth, startDay] = habit.startDate.split('-').map(Number);
                                    const startDateObj = new Date(startYear, startMonth - 1, startDay);
                                    startDateObj.setHours(0, 0, 0, 0);
                                    const currentDateOnly = new Date(currentDate);
                                    currentDateOnly.setHours(0, 0, 0, 0);
                                    
                                    while (currentDateOnly >= startDateObj) {
                                        const dateStr = toLocalISOString(currentDate);
                                        if (!completedOn.includes(dateStr)) {
                                            streak++;
                                            currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                            currentDateOnly.setUTCDate(currentDateOnly.getUTCDate() - 1);
                                        } else {
                                            break;
                                        }
                                    }
                                } else {
                                    // For Do habits, check if today is completed
                                    if (!completedDatesSet.has(today)) {
                                        currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                    }
                                    while (completedDatesSet.has(toLocalISOString(currentDate))) {
                                        streak++;
                                        currentDate.setUTCDate(currentDate.getUTCDate() - 1);
                                    }
                                }
                            }
                            
                            const isExpanded = expandedHabits[habit.id] !== false;
                            const isMenuOpen = menuOpenForHabit === habit.id;
                            const menuPosition = menuPositions[habit.id];
                            
                            return (
                                <div
                                    key={habit.id}
                                    {...getDragAndDropProps(habit)}
                                >
                                <div
                                    className={`relative rounded-2xl ${habit.color} p-4 mb-3`}
                                >
                                    {/* Header with title and type badge - same as Today view */}
                                    <div 
                                        className={`flex items-center justify-between ${isExpanded ? 'mb-4' : ''} cursor-pointer`}
                                        onClick={(e) => {
                                            // Only toggle if clicking on the header itself, not on buttons
                                            if ((e.target as HTMLElement).closest('button')) {
                                                return;
                                            }
                                            toggleHabitExpanded(habit.id);
                                        }}
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3
                                                    onClick={(e) => {
                                                        if (onShowStats) {
                                                            e.stopPropagation();
                                                            onShowStats(habit);
                                                        }
                                                    }}
                                                    className={`text-title-medium font-bold ${habit.textColor} truncate ${
                                                        onShowStats ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''
                                                    }`}
                                                >
                                                    {habit.title}
                                                </h3>
                                                <span
                                                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                                                        habit.type === 'do'
                                                            ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                                                            : 'bg-red-500/20 text-red-700 dark:text-red-400'
                                                    }`}
                                                >
                                                    {habit.type === 'do' ? 'Do' : 'Avoid'}
                                                </span>
                                                {streak > 0 ? (
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-xs font-medium bg-black/10 dark:bg-white/10 ${habit.textColor}`}
                                                    >
                                                        🔥 {streak} {streak === 1 ? 'day' : 'days'}
                                                    </span>
                                                ) : today === habit.startDate ? (
                                                    <span
                                                        className={`px-2 py-0.5 rounded-full text-xs font-medium bg-black/10 dark:bg-white/10 ${habit.textColor}`}
                                                    >
                                                        🤘 first day
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>
                                        {/* Action buttons - same as Today view */}
                                        <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                                            {/* Menu button */}
                                            <div className="relative">
                                                <button
                                                    ref={(el) => {
                                                        menuButtonRefs.current[habit.id] = el;
                                                    }}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        const button = menuButtonRefs.current[habit.id];
                                                        if (button) {
                                                            const rect = button.getBoundingClientRect();
                                                            setMenuPositions(prev => ({
                                                                ...prev,
                                                                [habit.id]: {
                                                                    top: rect.bottom + 4,
                                                                    left: rect.right - 160
                                                                }
                                                            }));
                                                        }
                                                        setMenuOpenForHabit(prev => prev === habit.id ? null : habit.id);
                                                    }}
                                                    aria-label="More actions"
                                                    className={`rounded-full ${habit.textColor} hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center h-9 w-9`}
                                                >
                                                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                                                        <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
                                                    </svg>
                                                </button>
                                                {isMenuOpen && menuPosition && createPortal(
                                                    <div 
                                                        className="fixed rounded-xl shadow-xl ring-1 ring-black/10 dark:ring-white/10 w-40" 
                                                        style={{ 
                                                            backgroundColor: document.documentElement.classList.contains('dark') ? '#1C1B1F' : '#FFFBFE',
                                                            opacity: 1,
                                                            backdropFilter: 'blur(8px)',
                                                            zIndex: 9999,
                                                            top: `${menuPosition.top}px`,
                                                            left: `${menuPosition.left}px`
                                                        }}
                                                        ref={(el) => {
                                                            menuRefs.current[habit.id] = el;
                                                        }}
                                                    >
                                                        <div className="py-1">
                                                            {onEditHabit && (
                                                                <button 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onEditHabit(habit);
                                                                        setMenuOpenForHabit(null);
                                                                    }} 
                                                                    className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                                                >
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-5 w-5"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={2}
                                                                    >
                                                                        <path
                                                                            strokeLinecap="round"
                                                                            strokeLinejoin="round"
                                                                            d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
                                                                        />
                                                                    </svg>
                                                                    <span>Edit</span>
                                                                </button>
                                                            )}
                                                            {onShowStats && (
                                                                <button 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onShowStats(habit);
                                                                        setMenuOpenForHabit(null);
                                                                    }} 
                                                                    className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                                                                >
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-5 w-5"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={2}
                                                                    >
                                                                        <path
                                                                            strokeLinecap="round"
                                                                            strokeLinejoin="round"
                                                                            d="M3 13l8 0M3 6l8 0M3 20l8 0M13 6l8 0M13 13l8 0M13 20l8 0"
                                                                        />
                                                                    </svg>
                                                                    <span>Show stats</span>
                                                                </button>
                                                            )}
                                                            {onDeleteHabit && (
                                                                <button 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onDeleteHabit(habit.id);
                                                                        setMenuOpenForHabit(null);
                                                                    }} 
                                                                    className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-red-600 dark:text-red-400 hover:bg-red-500/10 dark:hover:bg-red-500/20 transition-colors"
                                                                >
                                                                    <svg
                                                                        xmlns="http://www.w3.org/2000/svg"
                                                                        className="h-5 w-5"
                                                                        fill="none"
                                                                        viewBox="0 0 24 24"
                                                                        stroke="currentColor"
                                                                        strokeWidth={2}
                                                                    >
                                                                        <path
                                                                            strokeLinecap="round"
                                                                            strokeLinejoin="round"
                                                                            d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
                                                                        />
                                                                    </svg>
                                                                    <span>Delete</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>,
                                                    document.body
                                                )}
                                            </div>
                                            {/* Expand/Collapse button */}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleHabitExpanded(habit.id);
                                                }}
                                                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                                                className={`rounded-full ${habit.textColor} hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 transition-opacity flex items-center justify-center h-9 w-9`}
                                            >
                                                <svg
                                                    xmlns="http://www.w3.org/2000/svg"
                                                    className={`h-5 w-5 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}
                                                    viewBox="0 0 24 24"
                                                    fill="currentColor"
                                                >
                                                    <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z" />
                                                </svg>
                                            </button>
                                        </div>
                                    </div>
                                    
                                    {/* Heatmap table - only show if expanded */}
                                    {isExpanded && (
                                        <div className="w-full">
                                            <div className="flex flex-col gap-1">
                                                {/* Table: 7 rows (days) x 25 columns (weeks) */}
                                                {weeks[0].map((_, dayIndex) => {
                                                    return (
                                                        <div key={dayIndex} className="flex justify-between items-center w-full">
                                                            {/* Week circles */}
                                                            {weeks.map((week, weekIndex) => {
                                                                const date = week[dayIndex];
                                                                const isCompleted = isDayCompleted(date);
                                                                const hasSlip = isSlipped(date);
                                                                const isMissed = habit.type === 'do' && date < today && date >= habit.startDate && !isCompleted;
                                                                const isCurrentWeek = weekIndex === weeks.length - 1;
                                                                
                                                                // For current week, only show circles up to today
                                                                if (isCurrentWeek) {
                                                                    // Calculate how many days to show (0 = Monday, 6 = Sunday)
                                                                    // Adjust for Monday as first day
                                                                    const daysToShow = currentDayOfWeek === 0 ? 6 : currentDayOfWeek - 1; // Convert Sunday (0) to 6, others subtract 1
                                                                    if (dayIndex > daysToShow) {
                                                                        // Return invisible placeholder to maintain column alignment
                                                                        return (
                                                                            <div
                                                                                key={weekIndex}
                                                                                className="w-2.5 h-2.5 flex-shrink-0"
                                                                            />
                                                                        );
                                                                    }
                                                                }
                                                                
                                                                return (
                                                                    <div
                                                                        key={weekIndex}
                                                                        className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                                                                            hasSlip
                                                                                ? 'bg-red-500/40 dark:bg-red-500/40 border-0'
                                                                                : isMissed
                                                                                ? 'bg-red-500/40 dark:bg-red-500/40 border-0'
                                                                                : isCompleted
                                                                                ? 'bg-primary-light dark:bg-primary-dark border border-primary-light dark:border-primary-dark'
                                                                                : 'bg-outline-light/30 dark:bg-white/30 border border-outline-light/30 dark:border-white/30'
                                                                        }`}
                                                                        title={`${date} - ${hasSlip ? 'Slip' : isMissed ? 'Missed' : isCompleted ? 'Completed' : 'Not completed'}`}
                                                                    />
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Floating Add Habit Button */}
            <button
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
                <span>Add habit</span>
            </button>
        </div>
    );
};

export default HabitsScreen;

