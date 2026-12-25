import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { CheckCheck, Pencil, Plus, X } from 'lucide-react';
import type { List, Task, SubTask } from '../types';
import TaskItem from './TaskItem';
import { useStore } from '../context/AppContext';
import QuickAddTaskItem from './QuickAddTaskItem';
import { Badge, DoneFooter, FeedGroup, People, setLiftedDragImage, type MenuAction, ActionsMenu } from './feed/ui';
import { motionAllowed, useLingering } from './feed/motion';
import { feedTone } from '../utils/listColors';
import { getAppSettings } from '../utils/appSettings';
import { logger } from '../utils/logger';
import { isTaskFullyCompletedForDate } from '../utils/taskCompletionUtils';
import { motion } from 'framer-motion';
import { showSnack } from './feed/snackbar';
import { bringTaskBack } from './feed/bringTaskBack';
import { taskHints } from '../utils/titleHints';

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
  const { tasks: allTasks, user, updateTask, updateTaskOrder, uncompleteAllTasksInList, completeAllTasksInList, addTask, toggleSubtaskCompletion, deleteSubtask, updateSubtaskOrder, addSubtask, getListRole } = useStore();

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

  // A completed task stays in its place for a moment before it moves to "done"
  const tasksById = useMemo(() => new Map(initialTasks.map(task => [task.id, task])), [initialTasks]);
  const lingering = useLingering(
    initialTasks.map(task => task.id),
    id => isTaskCompletedForCurrentUser(tasksById.get(id)!),
    currentDate, 750,
  );
  const isInDone = useCallback(
    (task: Task) => isTaskCompletedForCurrentUser(task) && !lingering.has(task.id),
    [isTaskCompletedForCurrentUser, lingering],
  );

  // Filter visible tasks first (same as subtasks - work with visible tasks directly)
  const visibleTasks = useMemo(
    () => initialTasks.filter(task => showCompleted || !isInDone(task)),
    [initialTasks, showCompleted, isInDone],
  );
  const [localTasksState, setLocalTasksState] = useState(visibleTasks);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [listRole, setListRole] = useState<'view' | 'admin' | 'edit' | null>(null);
  const canAddTasks = listRole !== 'view'; // owner (role null), admin, edit can add; viewer cannot
  const canEditList = listRole === 'admin' || listRole === null; // only owner and admin can edit list; editor cannot
  const [quickAddKey, setQuickAddKey] = useState(0);
  const dragTask = useRef<Task | null>(null);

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

        // A task that is new or came back (undo) takes its place after its neighbour
        visibleTasks.forEach((task, i) => {
          if (seen.has(task.id)) return;
          const neighbour = i > 0 ? next.findIndex(t => t.id === visibleTasks[i - 1].id) : -1;
          next.splice(neighbour + 1, 0, task);
          seen.add(task.id);
        });

        if (next.length === prevState.length && next.every((task, i) => task === prevState[i])) {
          return prevState;
        }
        return next;
      });
    }
  }, [visibleTasks, draggedTaskId]);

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

    setLiftedDragImage(e);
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

    // updateTaskOrder replaces the whole list with the array we pass, so tasks that are
    // hidden (the collapsed "done" part) must be passed as well.
    const shown = new Set(localTasksState.map(t => t.id));
    const fullOrderedTasks = [
      ...localTasksState,
      ...initialTasks.filter(t => !shown.has(t.id)).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    ];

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

  const handleBringBack = async (id: string) => {
      await bringTaskBack(id, currentDate, allTasks, updateTask);
      setQuickAddKey(prev => prev + 1);
  };

  const completedCount = initialTasks.filter(t =>
    isTaskFullyCompletedForDate(t, list, currentDate, user?.id)
  ).length;
  const allCompleted = initialTasks.length > 0 && completedCount === initialTasks.length;

  // Order comes from localTasksState, which is updated by dragging
  const sourceTasks = localTasksState.length > 0 ? localTasksState : visibleTasks;
  const openTasks = sourceTasks.filter(task => !isInDone(task));
  // From initialTasks, so the footer knows the count while the done part is collapsed
  const doneTasks = initialTasks.filter(isInDone).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const openCount = initialTasks.length - doneTasks.length;
  const showDone = openCount > 0 ? showCompleted : true;
  const hasFooter = openCount > 0 && doneTasks.length > 0;
  const showQuickAdd = canAddTasks && isAdding;

  const others = list.sharedWithAvatars?.some((a) => a.userId !== user?.id)
    ? list.sharedWithAvatars.map((a) => (a.userId === user?.id ? { userId: a.userId, avatarUrl: user?.picture } : a))
    : [];
  const failed = (error: unknown) => {
    logger.error('Failed to mark all tasks', error, 'TaskList');
    showSnack('could not save the change');
  };
  const unmarkAll = () => { uncompleteAllTasksInList(list.id, currentDate).catch(failed); };
  const markAll = () => {
    const before = initialTasks.filter(task => !completedOnIncludes(task.completedOn, currentDate));
    completeAllTasksInList(list.id, currentDate)
      .then(() => showSnack('all marked as complete', store => store.uncompleteAllTasksInList(list.id, currentDate, before)))
      .catch(failed);
  };
  const actions: MenuAction[] = [
    ...(canEditList && onEditList ? [{ label: 'edit list', icon: Pencil, onClick: () => onEditList(list) }] : []),
    allCompleted
      ? { label: 'unmark all', icon: X, onClick: unmarkAll }
      : { label: 'mark all as complete', icon: CheckCheck, onClick: markAll },
  ];

  const enableLayoutAnimation = !isSwipeAnimating && !draggedTaskId;
  const renderTask = (task: Task, isLast: boolean) => (
    // The same motion.div throughout a swipe: another element type would unmount
    // the original touch target and interrupt the very first gesture.
    <motion.div
      key={task.id}
      className="fd-slot"
      layout={enableLayoutAnimation ? 'position' : false}
      transition={motionAllowed() ? { type: 'spring', stiffness: 380, damping: 32, mass: 0.8 } : { duration: 0 }}
    >
      <TaskItem
        task={task}
        list={list}
        isLast={isLast}
        onToggle={() => onToggleCompletion(task.id, list.id, currentDate)}
        onEdit={onEditTask}
        onUpdate={canAddTasks ? updateTask : undefined}
        onDelete={canAddTasks ? onDeleteTask : undefined}
        onSkip={onSkipTask}
        onMoveDate={onMoveDate}
        onMoveSubtaskDate={canAddTasks ? onMoveSubtaskDate : undefined}
        onToggleSubtask={(taskId, subtaskId) => toggleSubtaskCompletion(taskId, subtaskId, currentDate)}
        onDeleteSubtask={canAddTasks ? (taskId, subtaskId) => deleteSubtask(taskId, subtaskId) : undefined}
        onUpdateSubtaskOrder={canAddTasks ? updateSubtaskOrder : undefined}
        onEditSubtask={canAddTasks ? onEditSubtask : undefined}
        onAddSubtask={canAddTasks ? async (taskId, title) => {
          await addSubtask(taskId, { title, details: '', carryOver: true, repeat: null });
        } : undefined}
        currentDate={currentDate}
        showCompleted={showCompleted}
        draggable
        onDragStart={(e) => handleDragStart(e, task)}
        onDragEnter={(e) => {
          e.preventDefault();
          handleDragEnter(e, task);
        }}
        onDragEnd={handleDragEnd}
        onDrop={handleDrop}
        isBeingDragged={draggedTaskId === task.id}
        showTaskMenu={canAddTasks}
      />
    </motion.div>
  );

  return (
    <FeedGroup
      tone={feedTone(list.color)}
      badge={<Badge id={list.id} name={list.name} />}
      name={list.name}
      details={<>
        {allCompleted ? <span aria-label="all tasks completed">all done</span> : initialTasks.length === 0 ? 'nothing yet' : `${completedCount} of ${initialTasks.length}`}
        <People people={others} title="Shared list" />
      </>}
      expanded={isExpanded}
      onToggle={() => onToggleExpanded(list.id)}
      actions={<>
        {canAddTasks && (
          <button type="button" className="fd-icon" aria-label={`add task to ${list.name}`}
            onClick={e => { e.stopPropagation(); setIsAdding(true); if (!isExpanded) onToggleExpanded(list.id); }}>
            <Plus size={24} aria-hidden="true" />
          </button>
        )}
        <ActionsMenu label="list actions" actions={actions} />
      </>}
    >
      <div onDragOver={(e) => e.preventDefault()} onDrop={handleListDrop}>
        {openTasks.map((task, i) => renderTask(task, i === openTasks.length - 1 && !showQuickAdd && !hasFooter && doneTasks.length === 0))}
        {/* Quick add input - above the done part */}
        {showQuickAdd && (
          <div className="fd-slot">
            <QuickAddTaskItem
              key={quickAddKey}
              onSave={handleQuickAddSave}
              onDone={() => setIsAdding(false)}
              hintsFor={title => taskHints(title, allTasks, list.id)}
              onBringBack={handleBringBack}
            />
          </div>
        )}
        {hasFooter && <DoneFooter count={doneTasks.length} open={showCompleted} onToggle={() => onToggleShowCompleted(list.id)} />}
        {showDone && doneTasks.map((task, i) => renderTask(task, i === doneTasks.length - 1))}
        {!isAdding && initialTasks.length === 0 && <div className="fd-slot"><p className="fd-none">no tasks for this day</p></div>}
      </div>
    </FeedGroup>
  );
};

export default TaskList;
