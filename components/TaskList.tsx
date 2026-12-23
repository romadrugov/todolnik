import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import type { List, Task, SubTask } from '../types';
import TaskItem from './TaskItem';
import { useStore } from '../context/AppContext';
import QuickAddTaskItem from './QuickAddTaskItem';
import { migrateOldColorFormat, listTone } from '../utils/listColors';
import { getAppSettings } from '../utils/appSettings';
import { logger } from '../utils/logger';
import { isTaskFullyCompletedForDate } from '../utils/taskCompletionUtils';
import { motion } from 'framer-motion';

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
  /** When provided and user can edit list, opens list edit (e.g. navigate to Lists and open edit dialog) */
  onEditList?: (list: List) => void;
  /** Disable task layout animations during day swipe without replacing touch targets. */
  isSwipeAnimating?: boolean;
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
  onEditList,
  isSwipeAnimating = false,
}) => {
  const { user, updateTaskOrder, uncompleteAllTasksInList, completeAllTasksInList, addTask, toggleSubtaskCompletion, deleteSubtask, updateSubtaskOrder, addSubtask, getListRole } = useStore();

  const dateNorm = (s: string) => (s || '').slice(0, 10);
  const completedOnIncludes = (arr: string[] | undefined, d: string) =>
    (arr || []).some((x) => dateNorm(x) === dateNorm(d));
  const getByDate = <T,>(m: Record<string, T> | undefined, d: string): T | undefined => {
    if (!d || !m) return undefined;
    const norm = dateNorm(d);
    const key = Object.keys(m).find((k) => dateNorm(k) === norm);
    return key !== undefined ? m[key] : undefined;
  };

  // For shared lists in "all" mode, completion is per‑user: the task is
  // considered completed for the current user only if they are in
  // completedBy/acknowledgedBy for this date. For all other cases we
  // fall back to completedOn.
  const isTaskCompletedForCurrentUser = useCallback((task: Task): boolean => {
    if (!currentDate) return false;
    const completionMode = task.completionMode ?? 'any';
    const isSharedList = !!list.isShared;
    const userId = user?.id;

    if (completionMode === 'all' && isSharedList && userId) {
      const completedByForDate = getByDate(task.completedBy, currentDate);
      const acknowledgedForDate = getByDate(task.acknowledgedBy, currentDate) ?? [];
      const completedIds = Array.isArray(completedByForDate)
        ? completedByForDate
        : completedByForDate
          ? [completedByForDate]
          : [];
      return completedIds.includes(userId) || acknowledgedForDate.includes(userId);
    }

    return completedOnIncludes(task.completedOn, currentDate);
  }, [currentDate, list.isShared, user?.id]);

  // Filter visible tasks first (same as subtasks - work with visible tasks directly)
  const visibleTasks = useMemo(
    () => initialTasks.filter(task => showCompleted || !isTaskCompletedForCurrentUser(task)),
    [initialTasks, showCompleted, isTaskCompletedForCurrentUser],
  );
  const [localTasksState, setLocalTasksState] = useState(visibleTasks);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [listRole, setListRole] = useState<'view' | 'admin' | 'edit' | null>(null);
  const canAddTasks = listRole !== 'view'; // owner (role null), admin, edit can add; viewer cannot
  const canEditList = listRole === 'admin' || listRole === null; // only owner and admin can edit list; editor cannot
  const [quickAddKey, setQuickAddKey] = useState(0);
  const [justToggledTaskId, setJustToggledTaskId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dragTask = useRef<Task | null>(null);

  const handleToggleCompletion = (taskId: string) => {
    setJustToggledTaskId(taskId);
    onToggleCompletion(taskId, list.id, currentDate);
    setTimeout(() => setJustToggledTaskId(null), 550);
  };

  useEffect(() => {
    // Sync state only when NOT dragging to avoid conflicts with handleDragEnter
    // During drag, handleDragEnter manages localTasksState directly
    if (!draggedTaskId) {
      // Sync with visibleTasks while preserving current local order when possible.
      // This keeps fresh task objects (updated completion, etc.) but doesn't break
      // the visual order established by DnD unless IDs actually changed.
      setLocalTasksState(prevState => {
        if (prevState.length === 0) {
          return visibleTasks;
        }

        const visibleById = new Map(visibleTasks.map(t => [t.id, t]));
        const next: Task[] = [];
        const seen = new Set<string>();

        // Preserve existing order, but replace items with up‑to‑date versions from visibleTasks
        for (const task of prevState) {
          const updated = visibleById.get(task.id);
          if (updated) {
            next.push(updated);
            seen.add(task.id);
          }
        }

        // Append any new tasks that weren't in prevState (e.g. newly created)
        for (const task of visibleTasks) {
          if (!seen.has(task.id)) {
            next.push(task);
          }
        }

        if (next.length === prevState.length && next.every((task, i) => task === prevState[i])) {
          return prevState;
        }
        return next;
      });
    }
  }, [visibleTasks, draggedTaskId]);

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

  useEffect(() => {
    if (!list.id || !user?.id) {
      setListRole(null);
      return;
    }
    let cancelled = false;
    getListRole(list.id, user.id).then((role) => {
      if (!cancelled) setListRole(role ?? null);
    }).catch(() => {
      if (!cancelled) setListRole(null);
    });
    return () => { cancelled = true; };
  }, [list.id, user?.id, getListRole]);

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
      if (isTaskCompletedForCurrentUser(t)) {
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
    const draggedCompleted = isTaskCompletedForCurrentUser(dragTask.current);
    const hoverCompleted = isTaskCompletedForCurrentUser(task);
    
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

    // When "Completed" is collapsed, localTasksState only has uncompleted tasks.
    // updateTaskOrder replaces the whole list with the array we pass, so we must pass
    // ALL tasks (uncompleted in new order + completed) to avoid removing completed from context.
    const hasCompletedInLocal = localTasksState.some((t) => isTaskCompletedForCurrentUser(t));
    const fullOrderedTasks = hasCompletedInLocal
      ? localTasksState
      : (() => {
          const completedOrdered = initialTasks
            .filter((t) => isTaskCompletedForCurrentUser(t))
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
          return [...localTasksState, ...completedOrdered];
        })();

    if (fullOrderedTasks.length === 0) {
      dragTask.current = null;
      setDraggedTaskId(null);
      return;
    }

    const reorderedTasksWithPositions = fullOrderedTasks.map((task, index) => ({
      ...task,
      position: index,
    }));

    updateTaskOrder(reorderedTasksWithPositions).catch((error) => {
      logger.error('Failed to update task order', error, 'TaskList');
    });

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
    
    // Get current tasks state (during drag, use localTasksState; otherwise derived from visibleTasks/localTasksState sync)
    const currentTasks = draggedTaskId ? localTasksState : (localTasksState.length > 0 ? localTasksState : visibleTasks);
    const draggedItem = dragTask.current;
    const draggedCompleted = isTaskCompletedForCurrentUser(draggedItem);
    
    // Find the dragged item in current tasks
    const draggedItemIndex = currentTasks.findIndex(t => t.id === draggedItem.id);
    if (draggedItemIndex === -1) return;
    
    // Separate into groups maintaining order
    const notCompleted: Task[] = [];
    const completed: Task[] = [];
    
    currentTasks.forEach((t, index) => {
      if (index === draggedItemIndex) return; // Skip dragged item
      if (isTaskCompletedForCurrentUser(t)) {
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
              carryOver: getAppSettings().carryForward,
          }, { quickAdd: true });
          // Force React to create a new QuickAddTaskItem instance with clean state
          setQuickAddKey(prev => prev + 1);
      } catch (error) {
          logger.error('Failed to add task', error, 'TaskList');
          // Показываем ошибку пользователю (можно добавить toast notification)
          alert(error instanceof Error ? error.message : 'Failed to create task. Please try again.');
          // Не закрываем форму, чтобы пользователь мог попробовать снова
      }
  };

  const completedCount = initialTasks.filter(t =>
    isTaskFullyCompletedForDate(t, list, currentDate, user?.id)
  ).length;
  const allCompleted = initialTasks.length > 0 && completedCount === initialTasks.length;

  // Migrate old color format to new one if needed
  const migratedColors = migrateOldColorFormat(list.color, list.textColor);
  const displayColor = listTone(migratedColors.color);
  const displayTextColor = migratedColors.textColor;

  return (
    <div className={`rounded-2xl transition-all duration-300 ${displayColor}`}>
      <div className={`p-4 flex justify-between items-center cursor-pointer`} onClick={() => onToggleExpanded(list.id)}>
        <div className="flex-grow flex items-center gap-2 pr-2 min-w-0">
          {list.sharedWithAvatars && list.sharedWithAvatars.some((a) => a.userId !== user?.id) && (
            <div className="flex flex-shrink-0" aria-hidden>
              {list.sharedWithAvatars.slice(0, 4).map((a, i) => {
                const isCurrentUser = a.userId === user?.id;
                const avatarUrl = isCurrentUser ? user?.picture : a.avatarUrl;
                return (
                  <div
                    key={a.userId}
                    className={`rounded-full overflow-hidden ring-2 flex-shrink-0 w-6 h-6 -ml-3 first:ml-0 ${displayColor.replace(/\bbg-/g, 'ring-')}`}
                    style={{ zIndex: i }}
                    title="Shared list"
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-on-surface-light/20 dark:bg-on-surface-dark/20 flex items-center justify-center text-[10px] font-medium text-on-surface-light dark:text-on-surface-dark">
                        ?
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <span className={`font-bold text-title-medium truncate user-text ${displayTextColor}`}>{list.name}</span>
          {allCompleted ? (
            <span className="ml-2 flex items-center" aria-label="all tasks completed">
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
          {canAddTasks && (
            <button onClick={e => { e.stopPropagation(); setIsAdding(true); if (!isExpanded) { onToggleExpanded(list.id); } }} className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`} aria-label={`quickly add a task to ${list.name}`}><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button>
          )}
          <div className="relative flex-shrink-0" ref={menuRef}>
            <button onClick={(e) => { e.stopPropagation(); setIsMenuOpen(p => !p); }} className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`} aria-label={`more options for ${list.name} list`}><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/></svg></button>
            {isMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-48 bg-surface-light dark:bg-surface-variant-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-30">
                <div className="py-1">
                  {canEditList && onEditList && (
                    <button onClick={(e) => { e.stopPropagation(); onEditList(list); setIsMenuOpen(false); }} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.5L15.232 5.232z" />
                      </svg>
                      <span>edit list</span>
                    </button>
                  )}
                  {allCompleted ? (
                    <button onClick={(e) => { e.stopPropagation(); uncompleteAllTasksInList(list.id, currentDate); setIsMenuOpen(false); }} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" /></svg>
                      <span>unmark all</span>
                    </button>
                  ) : (
                    <button onClick={(e) => { e.stopPropagation(); completeAllTasksInList(list.id, currentDate); setIsMenuOpen(false); }} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5">
                       <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
                       <span>mark all as complete</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
          <button onClick={(e) => { e.stopPropagation(); onToggleExpanded(list.id); }} className={`${displayTextColor} rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center h-10 w-10 flex-shrink-0 opacity-90 hover:opacity-100 transition-opacity`} aria-label={isExpanded ? `collapse ${list.name} list` : `expand ${list.name} list`}><svg xmlns="http://www.w3.org/2000/svg" className={`h-6 w-6 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="currentColor"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg></button>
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
          <div className="divide-y divide-outline-light/20 dark:divide-outline-dark/20 task-list-container">
              {(() => {
                // Split tasks into uncompleted and completed for the current user,
                // preserving the order from localTasksState (which is updated by DnD)
                const sourceTasks = localTasksState.length > 0 ? localTasksState : visibleTasks;
                const uncompletedTasks = sourceTasks.filter(task => !isTaskCompletedForCurrentUser(task));
                // Completed count and list from initialTasks so we can show the button and section even when collapsed
                const completedCountFromInitial = initialTasks.filter(task => isTaskCompletedForCurrentUser(task)).length;
                const uncompletedCountFromInitial = initialTasks.length - completedCountFromInitial;
                const completedTasksForSection = completedCountFromInitial > 0
                  ? [...initialTasks].filter(task => isTaskCompletedForCurrentUser(task)).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
                  : [];

                const enableLayoutAnimation = !isSwipeAnimating && !draggedTaskId;
                // Keep the same DOM node throughout a swipe: changing motion.div to div
                // unmounts the original touch target and interrupts the very first gesture.
                const TaskWrapper = motion.div;

                return (
                  <>
                    {/* Uncompleted tasks */}
                    {uncompletedTasks.map((task) => (
                      <TaskWrapper
                        key={task.id}
                        layout={enableLayoutAnimation}
                        {...(enableLayoutAnimation && {
                          layout: true,
                          layoutId: task.id,
                          transition: {
                            type: 'spring' as const,
                            stiffness: 380,
                            damping: 32,
                            mass: 0.8,
                          },
                        })}
                      >
                        <TaskItem
                          dataTaskId={task.id}
                          task={task}
                          onToggle={() => onToggleCompletion(task.id, list.id, currentDate)}
                          onEdit={onEditTask}
                          onDelete={canAddTasks ? onDeleteTask : undefined}
                          onSkip={onSkipTask}
                          onMoveDate={onMoveDate}
                          onMoveSubtaskDate={onMoveSubtaskDate}
                          onToggleSubtask={(taskId, subtaskId) => toggleSubtaskCompletion(taskId, subtaskId, currentDate)}
                          onDeleteSubtask={canAddTasks ? (taskId, subtaskId) => deleteSubtask(taskId, subtaskId) : undefined}
                          onUpdateSubtaskOrder={canAddTasks ? updateSubtaskOrder : undefined}
                          onEditSubtask={canAddTasks ? onEditSubtask : undefined}
                          onAddSubtask={canAddTasks ? async (taskId, title) => {
                            await addSubtask(taskId, { 
                              title, 
                              details: '',
                              carryOver: true,
                              repeat: null,
                            });
                          } : undefined}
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
                          list={list}
                          showTaskMenu={canAddTasks}
                        />
                      </TaskWrapper>
                    ))}
                    {/* Quick add input - positioned above completed section */}
                    {canAddTasks && isAdding && (
                      <QuickAddTaskItem
                        key={quickAddKey}
                        onSave={handleQuickAddSave}
                        onDone={() => setIsAdding(false)}
                      />
                    )}
                    {/* Completed: button row only when both uncompleted and completed exist (use counts from initialTasks so drag doesn't hide it); completed list when mixed (expanded) or when all completed */}
                    {completedCountFromInitial > 0 && (() => {
                      const showCompletedList = uncompletedCountFromInitial > 0 ? showCompleted : true;
                      return (
                        <>
                          {uncompletedCountFromInitial > 0 && (
                            <div className="flex items-center gap-3 py-2 !border-t-0">
                              <span className="flex-1 border-t border-outline-light/20 dark:border-outline-dark/20" aria-hidden />
                              <button
                                type="button"
                                onClick={() => onToggleShowCompleted(list.id)}
                                className={`inline-flex items-center gap-1.5 py-1.5 px-3 text-body-small shrink-0 transition-opacity ${displayTextColor} opacity-80 hover:opacity-100 active:opacity-100`}
                                aria-expanded={showCompleted}
                                aria-label={showCompleted ? 'hide completed tasks' : 'show completed tasks'}
                              >
                                <span>completed</span>
                                <span className="opacity-70">({completedCountFromInitial})</span>
                                <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 transition-transform duration-200 ${showCompleted ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
                                </svg>
                              </button>
                              <span className="flex-1 border-t border-outline-light/20 dark:border-outline-dark/20" aria-hidden />
                            </div>
                          )}
                          {showCompletedList && completedTasksForSection.map((task, completedIndex) => (
                            <TaskWrapper
                              key={task.id}
                              className={completedIndex === 0 ? '!border-t-0' : undefined}
                              layout={enableLayoutAnimation}
                              {...(enableLayoutAnimation && {
                                layout: true,
                                layoutId: task.id,
                                transition: {
                                  type: 'spring' as const,
                                  stiffness: 380,
                                  damping: 32,
                                  mass: 0.8,
                                },
                              })}
                            >
                              <TaskItem
                                dataTaskId={task.id}
                                task={task}
                                onToggle={() => handleToggleCompletion(task.id)}
                                onEdit={onEditTask}
                                onDelete={canAddTasks ? onDeleteTask : undefined}
                                onSkip={onSkipTask}
                                onMoveDate={onMoveDate}
                                onMoveSubtaskDate={onMoveSubtaskDate}
                                onToggleSubtask={(taskId, subtaskId) => toggleSubtaskCompletion(taskId, subtaskId, currentDate)}
                                onDeleteSubtask={canAddTasks ? (taskId, subtaskId) => deleteSubtask(taskId, subtaskId) : undefined}
                                onUpdateSubtaskOrder={canAddTasks ? updateSubtaskOrder : undefined}
                                onEditSubtask={canAddTasks ? onEditSubtask : undefined}
                                onAddSubtask={canAddTasks ? async (taskId, title) => {
                                  await addSubtask(taskId, { 
                                    title, 
                                    details: '',
                                    carryOver: true,
                                    repeat: null,
                                  });
                                } : undefined}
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
                                list={list}
                                showTaskMenu={canAddTasks}
                                justToggledTaskId={justToggledTaskId}
                              />
                            </TaskWrapper>
                          ))}
                        </>
                      );
                    })()}
                  </>
                );
              })()}
          </div>
          {!isAdding && initialTasks.length === 0 && (
            <p className={`text-center py-4 text-sm ${displayTextColor} opacity-80`}>No tasks for this day.</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default TaskList;
