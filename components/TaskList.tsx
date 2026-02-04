import React, { useState, useRef, useEffect, useMemo, useLayoutEffect } from 'react';
import type { List, Task, SubTask } from '../types';
import TaskItem from './TaskItem';
import { useStore } from '../context/AppContext';
import QuickAddTaskItem from './QuickAddTaskItem';
import { migrateOldColorFormat } from '../utils/listColors';
import { logger } from '../utils/logger';

interface TaskListProps {
  list: List;
  tasks: Task[];
  onEditTask: (task: Task) => void;
  onEditSubtask?: (subtask: SubTask, taskId: string) => void;
  onToggleCompletion: (taskId: string, listId: string, date: string) => void;
  onDeleteTask: (taskId: string) => void;
  onSkipTask?: (taskId: string, date: string) => void;
  onMoveDate?: (task: Task) => void;
  onMoveSubtaskDate?: (subtask: SubTask, taskId: string) => void;
  currentDate: string;
  isExpanded: boolean;
  onToggleExpanded: (listId: string) => void;
  showCompleted: boolean;
  onToggleShowCompleted: (listId: string) => void;
}

const TaskList: React.FC<TaskListProps> = ({
  list,
  tasks: initialTasks,
  onEditTask,
  onEditSubtask,
  onToggleCompletion,
  onDeleteTask,
  onSkipTask,
  onMoveDate,
  onMoveSubtaskDate,
  currentDate,
  isExpanded,
  onToggleExpanded,
  showCompleted,
  onToggleShowCompleted,
}) => {
  const { updateTaskOrder, uncompleteAllTasksInList, completeAllTasksInList, addTask, toggleSubtaskCompletion, deleteSubtask, updateSubtaskOrder, addSubtask } = useStore();
  // Filter visible tasks first (same as subtasks - work with visible tasks directly)
  const visibleTasks = initialTasks.filter(task => showCompleted || !task.completedOn.includes(currentDate));
  const [localTasksState, setLocalTasksState] = useState(visibleTasks);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [quickAddKey, setQuickAddKey] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const dragTask = useRef<Task | null>(null);

  // Track previous tasks to detect completion changes and order changes
  const prevTasksRef = useRef<Task[]>(initialTasks);
  const prevSortedTaskIdsRef = useRef<string[]>([]);
  // const _taskElementsRef = useRef<Map<string, HTMLElement>>(new Map()); // Зарезервировано на будущее
  const isInitialMountRef = useRef(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const justFinishedDragRef = useRef(false); // Flag to skip animation after drag end
  
  // Use useMemo to compute localTasks synchronously to avoid disappearing tasks
  // This ensures tasks are always visible, even during state updates
  const localTasks = useMemo(() => {
    if (draggedTaskId) {
      // During drag, use state to preserve drag order
      return localTasksState;
    }
    // Otherwise, use computed visible tasks directly (synchronous)
    return visibleTasks;
  }, [visibleTasks, localTasksState, draggedTaskId]);
  
  useEffect(() => {
    // Sync state only when NOT dragging to avoid conflicts with handleDragEnter
    // During drag, handleDragEnter manages localTasksState directly
    if (!draggedTaskId) {
      // Always sync with visibleTasks when not dragging to ensure tasks don't disappear
      // Compare both IDs and length to catch any changes
      setLocalTasksState(prevState => {
        const currentIds = prevState.map(t => t.id).sort().join(',');
        const newIds = visibleTasks.map(t => t.id).sort().join(',');
        // Only update if IDs or length changed
        if (currentIds !== newIds || prevState.length !== visibleTasks.length) {
          return visibleTasks;
        }
        return prevState;
      });
    }
    
    // Update ref
    prevTasksRef.current = initialTasks;
  }, [visibleTasks, draggedTaskId, initialTasks]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  // Use the order from the local `localTasksState` during drag, not the persistent `position`.
  // During drag, preserve array order from localTasksState (which is updated in handleDragEnter)
  // Use useMemo to sort only when NOT dragging (exactly like subtasks)
  const sortedTasks = useMemo(() => {
    // During drag, use the order from localTasksState directly WITHOUT re-grouping
    // This preserves the live preview order from handleDragEnter
    // The grouping is already correct because handleDragEnter only allows reordering within the same group
    if (draggedTaskId) {
      // During drag, localTasksState contains the reordered tasks
      // We use it directly to preserve the exact order from handleDragEnter
      // Use localTasksState directly (not through localTasks) to avoid any async issues
      return [...localTasksState];
    }
    
    // Only sort by position when NOT dragging (to maintain consistent order from server)
    // CRITICAL: Completed tasks must always be at the bottom
    return [...localTasks].sort((a, b) => {
      const aCompleted = a.completedOn.includes(currentDate);
      const bCompleted = b.completedOn.includes(currentDate);
      
      // First, separate completed from not completed
      // Not completed tasks come first (return -1), completed come last (return 1)
      if (aCompleted !== bCompleted) {
        return aCompleted ? 1 : -1;
      }
      
      // Within the same group (both completed or both not completed), sort by position
      const positionDiff = (a.position ?? 0) - (b.position ?? 0);
      if (positionDiff !== 0) return positionDiff;
      
      // Fallback to indexOf only if positions are equal (shouldn't happen normally)
      return localTasks.indexOf(a) - localTasks.indexOf(b);
    });
  }, [localTasks, localTasksState, draggedTaskId, currentDate]);
  
  // FLIP animation for task reordering when completion status changes
  const prevTaskPositionsRef = useRef<Map<string, DOMRect>>(new Map());
  const animationFrameRef = useRef<number | null>(null);
  const prevShowCompletedRef = useRef(showCompleted);
  const prevCurrentDateRef = useRef(currentDate);
  const prevVisibleTasksIdsRef = useRef<string[]>([]);
  
  // Reset positions when showCompleted or currentDate changes (major filter change)
  // Use useLayoutEffect to ensure this runs synchronously BEFORE the animation useLayoutEffect
  // This prevents incorrect animations when tasks appear/disappear
  useLayoutEffect(() => {
    const currentVisibleIds = visibleTasks.map(t => t.id);
    const visibleIdsChanged = currentVisibleIds.length !== prevVisibleTasksIdsRef.current.length ||
      currentVisibleIds.some((id, index) => id !== prevVisibleTasksIdsRef.current[index]);
    
    if (prevShowCompletedRef.current !== showCompleted || 
        prevCurrentDateRef.current !== currentDate ||
        visibleIdsChanged) {
      // Cancel any pending animations
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      
      // Clear any transform styles that might be left from previous animations
      if (containerRef.current) {
        const taskElements = Array.from(containerRef.current.querySelectorAll('[data-task-id]')) as HTMLElement[];
        taskElements.forEach(el => {
          el.style.removeProperty('transform');
          el.style.removeProperty('transition');
          el.style.removeProperty('will-change');
        });
      }
      
      // Clear old positions since the set of visible tasks has fundamentally changed
      prevTaskPositionsRef.current.clear();
      prevSortedTaskIdsRef.current = [];
      
      // Reset initial mount flag to skip animation on next render
      isInitialMountRef.current = true;
      
      // Update refs
      prevShowCompletedRef.current = showCompleted;
      prevCurrentDateRef.current = currentDate;
      prevVisibleTasksIdsRef.current = currentVisibleIds;
    }
  }, [showCompleted, currentDate, visibleTasks]);
  
  // Apply FLIP animation when task order changes (same pattern as subtasks)
  useLayoutEffect(() => {
    if (!containerRef.current || draggedTaskId) return;
    
    const currentSortedIds = sortedTasks.map(t => t.id);
    const prevSortedIds = prevSortedTaskIdsRef.current;
    const container = containerRef.current;
    const taskElements = Array.from(container.querySelectorAll('[data-task-id]')) as HTMLElement[];
    
    // Skip animation on initial mount or after filter change - just save positions
    if (isInitialMountRef.current) {
      const currentPositions = new Map<string, DOMRect>();
      taskElements.forEach(el => {
        const taskId = el.getAttribute('data-task-id');
        if (taskId) {
          currentPositions.set(taskId, el.getBoundingClientRect());
        }
      });
      prevTaskPositionsRef.current = currentPositions;
      prevSortedTaskIdsRef.current = currentSortedIds;
      isInitialMountRef.current = false;
      return;
    }
    
    // Skip animation if we just finished dragging (user already moved the task visually)
    if (justFinishedDragRef.current) {
      // Just update positions without animation
      const currentPositions = new Map<string, DOMRect>();
      taskElements.forEach(el => {
        const taskId = el.getAttribute('data-task-id');
        if (taskId) {
          currentPositions.set(taskId, el.getBoundingClientRect());
        }
      });
      prevTaskPositionsRef.current = currentPositions;
      prevSortedTaskIdsRef.current = currentSortedIds;
      // Reset flag after a short delay to allow for future animations
      setTimeout(() => {
        justFinishedDragRef.current = false;
      }, 100);
      return;
    }
    
    // Check if order actually changed
    const orderChanged = currentSortedIds.length !== prevSortedIds.length ||
      currentSortedIds.some((id, index) => id !== prevSortedIds[index]);
    
    if (!orderChanged) {
      // Still save positions and update refs for next render
      const currentPositions = new Map<string, DOMRect>();
      taskElements.forEach(el => {
        const taskId = el.getAttribute('data-task-id');
        if (taskId) {
          currentPositions.set(taskId, el.getBoundingClientRect());
        }
      });
      prevTaskPositionsRef.current = currentPositions;
      prevSortedTaskIdsRef.current = currentSortedIds;
      return;
    }
    
    // Order changed - apply FLIP animation
    const prevPositions = prevTaskPositionsRef.current;
    
    // Cancel any pending animation
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    
    // FLIP: Invert - move elements back to their old positions
    // Only animate elements that existed in both old and new states
    const elementsToAnimate: Array<{ el: HTMLElement; deltaX: number; deltaY: number }> = [];
    const prevIdsSet = new Set(prevSortedIds);
    const currentIdsSet = new Set(currentSortedIds);
    
    taskElements.forEach(el => {
      const taskId = el.getAttribute('data-task-id');
      if (!taskId) return;
      
      // Skip elements that are new (didn't exist in previous state) or disappeared
      // Only animate elements that exist in both states
      if (!prevIdsSet.has(taskId) || !currentIdsSet.has(taskId)) {
        // Ensure new elements don't have leftover transform styles
        el.style.removeProperty('transform');
        el.style.removeProperty('transition');
        el.style.removeProperty('will-change');
        return;
      }
      
      const oldRect = prevPositions.get(taskId);
      if (!oldRect) {
        // Element existed in prevSortedIds but not in prevPositions (shouldn't happen, but handle it)
        return;
      }
      
      const newRect = el.getBoundingClientRect();
      const deltaX = oldRect.left - newRect.left;
      const deltaY = oldRect.top - newRect.top;
      
      // Only animate if position actually changed (more than 1px)
      if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) {
        elementsToAnimate.push({ el, deltaX, deltaY });
        // Invert: move element back to old position immediately (no transition)
        el.style.setProperty('transform', `translate(${deltaX}px, ${deltaY}px)`, 'important');
        el.style.setProperty('transition', 'none', 'important');
        el.style.setProperty('will-change', 'transform', 'important');
      }
    });
    
    // Update refs for next render
    prevSortedTaskIdsRef.current = currentSortedIds;
    
    // FLIP: Play - animate to new positions
    if (elementsToAnimate.length > 0) {
      // Use double requestAnimationFrame to ensure browser has painted
      animationFrameRef.current = requestAnimationFrame(() => {
        animationFrameRef.current = requestAnimationFrame(() => {
          elementsToAnimate.forEach(({ el, deltaX: _deltaX, deltaY: _deltaY }) => {
            // Play: remove transform to animate to new position
            el.style.removeProperty('transform');
            el.style.setProperty('transition', 'transform 0.5s cubic-bezier(0.4, 0, 0.2, 1)', 'important');
            
            // Clean up will-change after animation
            setTimeout(() => {
              el.style.removeProperty('will-change');
              el.style.removeProperty('transition');
            }, 500);
          });
          animationFrameRef.current = null;
        });
      });
    }
    
    // Save positions AFTER animation is set up (for next render)
    const currentPositions = new Map<string, DOMRect>();
    taskElements.forEach(el => {
      const taskId = el.getAttribute('data-task-id');
      if (taskId) {
        currentPositions.set(taskId, el.getBoundingClientRect());
      }
    });
    if (currentPositions.size > 0) {
      prevTaskPositionsRef.current = currentPositions;
    }
    
    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [sortedTasks, draggedTaskId, showCompleted, currentDate]);

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, task: Task) => {
    // Prevent starting a drag from interactive elements like buttons
    if ((e.target as HTMLElement).closest('button')) {
        e.preventDefault();
        return;
    }
    e.stopPropagation();
    dragTask.current = task;
    
    // Initialize localTasksState with properly grouped tasks before starting drag
    // This ensures handleDragEnter works with the correct initial order
    // Use visibleTasks (which is the source of truth) and group them properly
    const notCompleted: Task[] = [];
    const completed: Task[] = [];
    
    visibleTasks.forEach(t => {
      if (t.completedOn.includes(currentDate)) {
        completed.push(t);
      } else {
        notCompleted.push(t);
      }
    });
    
    // Set initial state with proper grouping (not completed first, then completed)
    // Sort each group by position to maintain consistent order
    const sortedNotCompleted = [...notCompleted].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const sortedCompleted = [...completed].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    
    setLocalTasksState([...sortedNotCompleted, ...sortedCompleted]);
    setDraggedTaskId(task.id);
    
    // CRITICAL for iOS Safari: Set dataTransfer data and effectAllowed
    // iOS Safari requires dataTransfer.setData to enable drag
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
    // Prevent default only if needed, but allow drag to proceed
    try {
      e.dataTransfer.setData('application/json', JSON.stringify({ type: 'task', id: task.id }));
    } catch (err) {
      // Ignore errors on older browsers
    }

    // --- Create Custom Drag Image ---
    // Clone the element being dragged to use as a custom drag preview.
    const dragGhost = e.currentTarget.cloneNode(true) as HTMLElement;

    // Style the clone to look "lifted".
    // It's important to set an explicit width, otherwise it might collapse.
    dragGhost.style.width = `${e.currentTarget.offsetWidth}px`;
    dragGhost.style.position = 'absolute';
    dragGhost.style.top = '0';
    dragGhost.style.left = '-9999px'; // Position it off-screen.
    dragGhost.style.pointerEvents = 'none'; // Prevent it from interfering with drag events.
    
    // Manually add the "lifted" classes that were previously on the original item.
    dragGhost.classList.add('shadow-2xl', 'rounded-xl', 'bg-surface-light', 'dark:bg-surface-dark', 'scale-105');
    // Remove the placeholder opacity from the clone.
    dragGhost.classList.remove('opacity-40');
    
    // Add padding to the dragGhost container to ensure proper spacing in drag preview
    // The dragGhost is the outer container (task-item-container), so we apply padding to it
    dragGhost.style.paddingLeft = '16px';
    dragGhost.style.paddingRight = '16px';
    dragGhost.style.paddingTop = '12px';
    dragGhost.style.paddingBottom = '12px';
    dragGhost.style.boxSizing = 'border-box';


    document.body.appendChild(dragGhost);
    
    // Set the custom drag image. The offsets center it on the cursor.
    const rect = e.currentTarget.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    e.dataTransfer.setDragImage(dragGhost, offsetX, offsetY);

    // Clean up the cloned element from the DOM.
    // The browser has already taken a snapshot of it for the drag preview.
    setTimeout(() => {
        dragGhost.remove();
    }, 0);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>, task: Task) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!dragTask.current || dragTask.current.id === task.id) {
      return;
    }
    
    // Check if both tasks are in the same completion group
    // This prevents dragging completed tasks into active section and vice versa
    const draggedCompleted = dragTask.current.completedOn.includes(currentDate);
    const hoverCompleted = task.completedOn.includes(currentDate);
    
    // Only allow reordering within the same group (completed or not completed)
    if (draggedCompleted !== hoverCompleted) {
      return; // Don't allow cross-group dragging
    }
    
    // Work with current localTasksState (which may already be reordered from previous drag enters)
    // During drag, localTasksState contains the current visual order
    const currentTasks = localTasksState;
    
    // Find indices in the current tasks array (which is already grouped)
    const draggedItemIndex = currentTasks.findIndex(t => t.id === dragTask.current!.id);
    const hoverItemIndex = currentTasks.findIndex(t => t.id === task.id);
    
    if (draggedItemIndex === -1 || hoverItemIndex === -1) return;
    
    // Don't reorder if already in the same position (prevents unnecessary updates)
    if (draggedItemIndex === hoverItemIndex) return;
    
    // Reorder the array directly - this preserves the visual order
    const reorderedTasks = [...currentTasks];
    const [draggedItem] = reorderedTasks.splice(draggedItemIndex, 1);
    reorderedTasks.splice(hoverItemIndex, 0, draggedItem);
    
    // Update localTasksState with reordered tasks
    // The grouping (not completed first, then completed) is maintained by sortedTasks
    setLocalTasksState(reorderedTasks);
  };

  const handleDragEnd = () => {
    if (!dragTask.current) {
      setDraggedTaskId(null);
      return;
    }
    
    // Set flag to skip animation after drag end (user already moved the task visually)
    justFinishedDragRef.current = true;
    
    // Use the final reordered localTasksState (which contains the drag result)
    // During drag, localTasks comes from localTasksState via useMemo
    const finalTasks = localTasks;
    
    // Ensure we have valid tasks before updating
    if (finalTasks.length === 0) {
      dragTask.current = null;
      setDraggedTaskId(null);
      return;
    }
    
    // Map tasks to their new positions, maintaining the order from localTasksState
    const reorderedTasksWithPositions = finalTasks.map((task, index) => ({
      ...task,
      position: index,
    }));
    
    // Persist the new order
    updateTaskOrder(reorderedTasksWithPositions).catch((error) => {
      logger.error('Failed to update task order', error, 'TaskList');
      // On error, the state will be restored by AppContext
    });

    // Reset drag state - localTasksState will sync from props after update completes
    dragTask.current = null;
    setDraggedTaskId(null);
  };
  
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleListDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!dragTask.current) return;
    
    // Get current tasks state (during drag, use localTasksState)
    const currentTasks = draggedTaskId ? localTasksState : localTasks;
    const draggedItem = dragTask.current;
    const draggedCompleted = draggedItem.completedOn.includes(currentDate);
    
    // Find the dragged item in current tasks
    const draggedItemIndex = currentTasks.findIndex(t => t.id === draggedItem.id);
    if (draggedItemIndex === -1) return;
    
    // Separate into groups maintaining order
    const notCompleted: Task[] = [];
    const completed: Task[] = [];
    
    currentTasks.forEach((t, index) => {
      if (index === draggedItemIndex) return; // Skip dragged item
      if (t.completedOn.includes(currentDate)) {
        completed.push(t);
      } else {
        notCompleted.push(t);
      }
    });
    
    // Add dragged item to the end of its group (maintaining grouping)
    if (draggedCompleted) {
      completed.push(draggedItem);
    } else {
      notCompleted.push(draggedItem);
    }
    
    // Combine groups: not completed first, then completed
    const reorderedTasks = [...notCompleted, ...completed];
    
    // Update state
    setLocalTasksState(reorderedTasks);
  };

  const handleQuickAddSave = async (title: string) => {
      try {
          await addTask({
              title,
              listId: list.id,
              dueDate: currentDate,
              repeat: null,
              carryOver: true,
          });
          // Force React to create a new QuickAddTaskItem instance with clean state
          setQuickAddKey(prev => prev + 1);
      } catch (error) {
          logger.error('Failed to add task', error, 'TaskList');
          // Показываем ошибку пользователю (можно добавить toast notification)
          alert(error instanceof Error ? error.message : 'Failed to create task. Please try again.');
          // Не закрываем форму, чтобы пользователь мог попробовать снова
      }
  };

  const completedCount = initialTasks.filter(t => t.completedOn.includes(currentDate)).length;
  const allCompleted = initialTasks.length > 0 && completedCount === initialTasks.length;

  // Migrate old color format to new one if needed
  const migratedColors = migrateOldColorFormat(list.color, list.textColor);
  const displayColor = migratedColors.color;
  const displayTextColor = migratedColors.textColor;

  return (
    <div className={`rounded-2xl transition-all duration-300 ${displayColor}`}>
      <div className={`p-4 flex justify-between items-center cursor-pointer`} onClick={() => onToggleExpanded(list.id)}>
        <div className="flex-grow flex items-center pr-2">
          <span className={`font-bold text-title-medium ${displayTextColor}`}>{list.name}</span>
          {allCompleted ? (
            <span className="ml-2 flex items-center" aria-label="All tasks completed">
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className="h-5 w-5 text-green-600 dark:text-green-400" 
                viewBox="0 0 20 20" 
                fill="currentColor"
              >
                <path 
                  fillRule="evenodd" 
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" 
                  clipRule="evenodd" 
                />
              </svg>
            </span>
          ) : (
            <span className={`ml-2 text-sm font-normal ${displayTextColor} opacity-70`}>({completedCount}/{initialTasks.length})</span>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={e => { e.stopPropagation(); setIsAdding(true); if (!isExpanded) { onToggleExpanded(list.id); } }} className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`} aria-label={`Quickly add a task to ${list.name}`}><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button>
          <div className="relative flex-shrink-0" ref={menuRef}>
            <button onClick={(e) => { e.stopPropagation(); setIsMenuOpen(p => !p); }} className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`} aria-label={`More options for ${list.name} list`}><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg></button>
            {isMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-48 bg-surface-light dark:bg-surface-variant-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-30">
                <div className="py-1">
                  {allCompleted ? (
                    <button onClick={(e) => { e.stopPropagation(); uncompleteAllTasksInList(list.id, currentDate); setIsMenuOpen(false); }} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" /></svg>
                      <span>Unmark all</span>
                    </button>
                  ) : (
                    <button onClick={(e) => { e.stopPropagation(); completeAllTasksInList(list.id, currentDate); setIsMenuOpen(false); }} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
                       <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                       <span>Mark all as complete</span>
                    </button>
                  )}
                  <button onClick={(e) => { e.stopPropagation(); onToggleShowCompleted(list.id); setIsMenuOpen(false); }} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
                    {showCompleted ? (
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M10 12a2 2 0 100-4 2 2 0 000 4z" /><path fillRule="evenodd" d="M.458 10C1.732 5.943 5.522 3 10 3s8.268 2.943 9.542 7c-1.274 4.057-5.022 7-9.542 7S1.732 14.057.458 10zM14 10a4 4 0 11-8 0 4 4 0 018 0z" clipRule="evenodd" /></svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M3.707 2.293a1 1 0 00-1.414 1.414l14 14a1 1 0 001.414-1.414l-1.473-1.473A10.014 10.014 0 0019.542 10C18.268 5.943 14.478 3 10 3a9.958 9.958 0 00-4.512 1.074l-1.78-1.781z" clipRule="evenodd" /><path d="M12.454 16.697L9.75 13.992a4 4 0 01-3.742-3.742L2.335 6.578A9.98 9.98 0 00.458 10c1.274 4.057 5.022 7 9.542 7 .847 0 1.669-.105 2.454-.303z" /></svg>
                    )}
                    <span>{showCompleted ? 'Hide completed' : 'Show completed'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          <button onClick={(e) => { e.stopPropagation(); onToggleExpanded(list.id); }} className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`} aria-label={isExpanded ? `Collapse ${list.name} list` : `Expand ${list.name} list`}><svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="currentColor"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg></button>
        </div>
      </div>
      <div 
        className={`overflow-hidden transition-all duration-300 ease-in-out ${
          isExpanded ? 'max-h-[5000px] opacity-100' : 'max-h-0 opacity-0'
        }`}
        style={{
          transitionProperty: 'max-height, opacity',
          transitionDuration: '300ms',
          transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)'
        }}
      >
        <div className="px-4 pb-2 pt-0" onDragOver={(e) => e.preventDefault()} onDrop={handleListDrop}>
          <div ref={containerRef} className="divide-y divide-outline-light/20 dark:divide-outline-dark/20 task-list-container">
              {(() => {
                // Split tasks into uncompleted and completed
                const uncompletedTasks = sortedTasks.filter(task => !task.completedOn.includes(currentDate));
                const completedTasks = sortedTasks.filter(task => task.completedOn.includes(currentDate));
                
                return (
                  <>
                    {/* Uncompleted tasks */}
                    {uncompletedTasks.map((task) => (
                      <TaskItem
                        key={task.id}
                        dataTaskId={task.id}
                        task={task}
                        onToggle={() => onToggleCompletion(task.id, list.id, currentDate)}
                        onEdit={onEditTask}
                        onDelete={onDeleteTask}
                        onSkip={onSkipTask}
                        onMoveDate={onMoveDate}
                        onMoveSubtaskDate={onMoveSubtaskDate}
                        onToggleSubtask={(taskId, subtaskId) => toggleSubtaskCompletion(taskId, subtaskId, currentDate)}
                        onDeleteSubtask={(taskId, subtaskId) => deleteSubtask(taskId, subtaskId)}
                        onUpdateSubtaskOrder={(taskId, reorderedSubtasks) => updateSubtaskOrder(taskId, reorderedSubtasks)}
                        onEditSubtask={onEditSubtask}
                        onAddSubtask={async (taskId, title) => {
                          await addSubtask(taskId, { 
                            title, 
                            details: '',
                            carryOver: true,
                            repeat: null,
                            // dueDate is optional, will use parent task's dueDate
                          });
                        }}
                        currentDate={currentDate}
                        showCompleted={showCompleted}
                        draggable={true}
                        onDragStart={(e) => handleDragStart(e, task)}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          handleDragEnter(e, task);
                        }}
                        onDragEnd={handleDragEnd}
                        onDrop={handleDrop}
                        isBeingDragged={draggedTaskId === task.id}
                      />
                    ))}
                    {/* Quick add input - positioned above completed tasks */}
                    {isAdding && (
                      <QuickAddTaskItem
                        key={quickAddKey}
                        onSave={handleQuickAddSave}
                        onDone={() => setIsAdding(false)}
                      />
                    )}
                    {/* Completed tasks */}
                    {completedTasks.map((task) => (
                      <TaskItem
                        key={task.id}
                        dataTaskId={task.id}
                        task={task}
                        onToggle={() => onToggleCompletion(task.id, list.id, currentDate)}
                        onEdit={onEditTask}
                        onDelete={onDeleteTask}
                        onSkip={onSkipTask}
                        onMoveDate={onMoveDate}
                        onMoveSubtaskDate={onMoveSubtaskDate}
                        onToggleSubtask={(taskId, subtaskId) => toggleSubtaskCompletion(taskId, subtaskId, currentDate)}
                        onDeleteSubtask={(taskId, subtaskId) => deleteSubtask(taskId, subtaskId)}
                        onUpdateSubtaskOrder={(taskId, reorderedSubtasks) => updateSubtaskOrder(taskId, reorderedSubtasks)}
                        onEditSubtask={onEditSubtask}
                        onAddSubtask={async (taskId, title) => {
                          await addSubtask(taskId, { 
                            title, 
                            details: '',
                            carryOver: true,
                            repeat: null,
                            // dueDate is optional, will use parent task's dueDate
                          });
                        }}
                        currentDate={currentDate}
                        showCompleted={showCompleted}
                        draggable={true}
                        onDragStart={(e) => handleDragStart(e, task)}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          handleDragEnter(e, task);
                        }}
                        onDragEnd={handleDragEnd}
                        onDrop={handleDrop}
                        isBeingDragged={draggedTaskId === task.id}
                      />
                    ))}
                  </>
                );
              })()}
          </div>
          {!isAdding && sortedTasks.length === 0 && (
            <p className={`text-center py-4 text-sm ${displayTextColor} opacity-80`}>No tasks for this day.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default TaskList;
