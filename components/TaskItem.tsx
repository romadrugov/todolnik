import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Bell, Clock, Image as ImageIcon, Repeat } from 'lucide-react';
import type { Task, SubTask, List } from '../types';
import SubTaskItem from './SubTaskItem';
import QuickAddTaskItem from './QuickAddTaskItem';
import ImagePreview from './ImagePreview';
import TaskSheet from './feed/TaskSheet';
import SubTaskSheet from './feed/SubTaskSheet';
import { Chevron, DeadlineMark, People, TaskCheck, setLiftedDragImage, type Person } from './feed/ui';
import { feedTone } from '../utils/listColors';
import { isSubtaskOnDay } from '../utils/dateUtils';
import { isTaskFullyCompletedForDate } from '../utils/taskCompletionUtils';
import { useStore } from '../context/AppContext';
import { logger } from '../utils/logger';
import { subtaskHints } from '../utils/titleHints';
import { remindText, taskTime } from '../utils/taskTime';
import { getToday } from '../utils/dateUtils';

interface TaskItemProps {
  task: Task;
  onToggle?: (taskId: string) => void;
  onEdit?: (task: Task) => void;
  /** Saves a changed task: priority and "tomorrow" on the task sheet. */
  onUpdate?: (task: Task) => Promise<void>;
  onDelete?: (taskId: string) => void;
  onSkip?: (taskId: string, date: string) => void;
  onMoveDate?: (task: Task) => void;
  onMoveSubtaskDate?: (subtask: SubTask, taskId: string) => void;
  onToggleSubtask?: (taskId: string, subtaskId: string, date?: string) => void;
  onDeleteSubtask?: (taskId: string, subtaskId: string) => void;
  onUpdateSubtaskOrder?: (taskId: string, reorderedSubtasks: SubTask[]) => Promise<void> | void;
  /** Opens the form of a subtask. One without an id is new. */
  onEditSubtask?: (subtask: SubTask, taskId: string) => void;
  onAddSubtask?: (taskId: string, title: string) => Promise<void>;
  currentDate?: string;
  isCompletedOverride?: boolean;
  showCompleted?: boolean; // If false, hide completed subtasks
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>, task: Task) => void;
  onDragEnter?: (e: React.DragEvent<HTMLDivElement>, task: Task) => void;
  onDragEnd?: () => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
  isBeingDragged?: boolean;
  /** List (for shared list: resolve completer avatar from sharedWithAvatars) */
  list?: List | null;
  /** Name of the list under the title, for cards that mix several lists. */
  showListName?: boolean;
  /** Day of the task, for lists that are not about one day. */
  dateLabel?: string;
  /** When false (e.g. viewer), a tap opens the task itself instead of the sheet with actions */
  showTaskMenu?: boolean;
  /** Position in a card or a list, for the corners. */
  isFirst?: boolean;
  isLast?: boolean;
  /** Its sheet is open from the start. */
  startsOpen?: boolean;
}

const TaskItem: React.FC<TaskItemProps> = ({
  task,
  onToggle,
  onEdit,
  onUpdate,
  onDelete,
  onSkip,
  onMoveDate,
  onMoveSubtaskDate,
  onToggleSubtask,
  onDeleteSubtask,
  onUpdateSubtaskOrder,
  onEditSubtask,
  onAddSubtask,
  currentDate,
  isCompletedOverride,
  showCompleted = true, // Default to showing all subtasks
  draggable = false,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
  isBeingDragged = false,
  list,
  showListName = false,
  dateLabel,
  showTaskMenu = true,
  isFirst = false,
  isLast = false,
  startsOpen = false,
}) => {
  const [isSheetOpen, setIsSheetOpen] = useState(startsOpen);
  const [openSubtaskId, setOpenSubtaskId] = useState<string | null>(null);
  const [isAddingSubtask, setIsAddingSubtask] = useState(false);
  const [quickAddSubtaskKey, setQuickAddSubtaskKey] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { uiState, setSubtasksHidden, user } = useStore();
  const [isDoneOpen, setIsDoneOpen] = useState(false);
  const areSubtasksHidden = uiState.hiddenSubtasks[task.id] ?? false;
  const [localSubtasks, setLocalSubtasks] = useState<SubTask[]>(task.subtasks || []);
  const [draggedSubtaskId, setDraggedSubtaskId] = useState<string | null>(null);
  const dragSubtask = useRef<SubTask | null>(null);
  const justFinishedSubtaskDragRef = useRef(false); // Keeps the dropped order until the store catches up

  const dateNorm = (s: string) => (s || '').slice(0, 10);
  const getByDate = <T,>(m: Record<string, T> | undefined, d: string): T | undefined => {
    if (!d || !m) return undefined;
    const norm = dateNorm(d);
    const key = Object.keys(m).find((k) => dateNorm(k) === norm);
    return key !== undefined ? m[key] : undefined;
  };

  // Normalize completedBy for this date to array (backend may send string when single id)
  const completedByArr = !currentDate
    ? []
    : (() => {
        const raw = getByDate(task.completedBy, currentDate);
        return Array.isArray(raw) ? raw : raw != null && raw !== '' ? [raw] : [];
      })();
  const acknowledgedForDate = currentDate ? getByDate(task.acknowledgedBy, currentDate) : undefined;
  const acknowledgedArr = Array.isArray(acknowledgedForDate) ? acknowledgedForDate : acknowledgedForDate != null ? [acknowledgedForDate] : [];

  const isCompleted = isCompletedOverride ?? isTaskFullyCompletedForDate(task, list ?? null, currentDate ?? '', user?.id);

  const time = taskTime(task);
  const deadline = task.repeat ? null : task.deadline;

  // Shared list: the checkbox is mine, the avatars show who else has done it
  const isSharedList = !!list?.isShared;
  const completionMode = task.completionMode ?? 'any';
  const myId = user?.id ?? '';
  const participants = Array.from(new Set([...completedByArr, ...acknowledgedArr]));
  const checkboxChecked = !currentDate
    ? !!isCompletedOverride
    : completionMode === 'all' && isSharedList
      ? participants.includes(myId)
      : completionMode === 'any' && isSharedList
        ? (isCompleted || completedByArr[0] === myId || acknowledgedArr.includes(myId))
        : isCompleted;
  const completedByIds = !isSharedList || !currentDate ? [] : completionMode === 'all' ? participants : isCompleted ? completedByArr : [];
  const people: Person[] = completedByIds.map((id) => ({
    userId: id,
    avatarUrl: id === user?.id ? user?.picture : list?.sharedWithAvatars?.find((a) => a.userId === id)?.avatarUrl,
  }));

  // Sync local subtasks when task.subtasks changes, but don't overwrite
  // the local drag order while dragging or immediately after drag end.
  useEffect(() => {
    const subtasks = task.subtasks || [];
    const sorted = [...subtasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    setLocalSubtasks((prev) => {
      // While dragging or right after drag, preserve local order
      if (draggedSubtaskId || justFinishedSubtaskDragRef.current) {
        return prev;
      }

      if (prev.length === 0) {
        return sorted;
      }

      // Keep current visual order (from prev), but replace items with fresh
      // data from sorted (so completion and other fields update correctly).
      const sortedById = new Map(sorted.map(st => [st.id, st]));
      const next: SubTask[] = [];
      const seen = new Set<string>();

      for (const st of prev) {
        const updated = sortedById.get(st.id);
        if (updated) {
          next.push(updated);
          seen.add(st.id);
        }
      }

      // Append any new subtasks that weren't in prev (e.g. freshly created)
      for (const st of sorted) {
        if (!seen.has(st.id)) {
          next.push(st);
        }
      }

      return next;
    });
  }, [task.subtasks, draggedSubtaskId]);

  // After a short delay following drag end, allow future syncs from props again
  useEffect(() => {
    if (!justFinishedSubtaskDragRef.current) return;
    const timeoutId = setTimeout(() => {
      justFinishedSubtaskDragRef.current = false;
    }, 250);
    return () => clearTimeout(timeoutId);
  }, [task.subtasks]);

  const handleQuickAddSubtaskSave = async (title: string) => {
    if (onAddSubtask) {
      try {
        await onAddSubtask(task.id, title);
        // Force React to create a new QuickAddTaskItem instance with clean state
        setQuickAddSubtaskKey(prev => prev + 1);
      } catch (error) {
        logger.error('Failed to add subtask', error, 'TaskItem');
        alert(error instanceof Error ? error.message : 'Failed to add subtask. Please try again.');
        // Не закрываем форму, чтобы пользователь мог попробовать снова
      }
    }
  };

  const handleSubtaskDragStart = (e: React.DragEvent<HTMLDivElement>, subtask: SubTask) => {
    // Prevent starting a drag from interactive elements like buttons
    if ((e.target as HTMLElement).closest('button')) {
      e.preventDefault();
      return;
    }
    e.stopPropagation();
    dragSubtask.current = subtask;
    setDraggedSubtaskId(subtask.id);
    
    // CRITICAL for iOS Safari: Set dataTransfer data and effectAllowed
    // iOS Safari requires dataTransfer.setData to enable drag
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', subtask.id);
    try {
      e.dataTransfer.setData('application/json', JSON.stringify({ type: 'subtask', id: subtask.id }));
    } catch (err) {
      // Ignore errors on older browsers
    }

    setLiftedDragImage(e);
  };

  const handleSubtaskDragEnter = (e: React.DragEvent<HTMLDivElement>, subtask: SubTask) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!dragSubtask.current || dragSubtask.current.id === subtask.id) {
      return;
    }
    
    const currentSubtasks = [...localSubtasks];
    const draggedIndex = currentSubtasks.findIndex(st => st.id === dragSubtask.current!.id);
    const hoverIndex = currentSubtasks.findIndex(st => st.id === subtask.id);

    if (draggedIndex === -1 || hoverIndex === -1) return;
    
    // Don't reorder if already in the same position (prevents unnecessary updates)
    if (draggedIndex === hoverIndex) return;

    // Reorder the array for live preview
    const reorderedSubtasks = [...currentSubtasks];
    const [draggedItem] = reorderedSubtasks.splice(draggedIndex, 1);
    reorderedSubtasks.splice(hoverIndex, 0, draggedItem);

    // Update local state to trigger a re-render with smooth animation
    setLocalSubtasks(reorderedSubtasks);
  };

  const handleSubtaskDragEnd = () => {
    if (!dragSubtask.current) {
      setDraggedSubtaskId(null);
      return;
    }

    // Set flag to skip animation after drag end (user already moved the subtask visually)
    justFinishedSubtaskDragRef.current = true;

    // Ensure we have valid subtasks before updating
    if (localSubtasks.length === 0) {
      dragSubtask.current = null;
      setDraggedSubtaskId(null);
      return;
    }

    // Use the final reordered local 'localSubtasks' state
    // Map subtasks to their new positions, maintaining the order from localSubtasks
    const reorderedSubtasks = localSubtasks.map((subtask, index) => ({
      ...subtask,
      position: index,
    }));

    // Immediately update local state so the visual order stays where the user dropped it
    setLocalSubtasks(reorderedSubtasks);

    // Persist the new order
    if (onUpdateSubtaskOrder) {
      Promise.resolve(onUpdateSubtaskOrder(task.id, reorderedSubtasks)).catch((error) => {
        logger.error('Failed to update subtask order', error, 'TaskItem');
        // On error, the state will be restored by AppContext
      });
    }

    // Reset drag state - localSubtasks will sync from props after update completes
    dragSubtask.current = null;
    setDraggedSubtaskId(null);

    // The useEffect will sync localSubtasks from task.subtasks after the update completes
  };

  const handleSubtaskDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  // Use the order from the local `localSubtasks` state during drag, not the persistent `position`.
  // During drag, the array order in localSubtasks is already the visual order from handleSubtaskDragEnter.
  // Only sort by position when NOT dragging to maintain consistent order from server
  const sortedSubtasks = useMemo(() => {
    if (draggedSubtaskId) {
      // During drag, use the order from localSubtasks directly (it's already reordered)
      // This preserves the live preview order from handleSubtaskDragEnter
      return [...localSubtasks];
    }
    
    // When not dragging, sort by position to ensure correct order
    return [...localSubtasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }, [localSubtasks, draggedSubtaskId]);
  
  // Progress counts every subtask of the day, also the completed ones that are hidden
  const subtasksOfDay = (task.subtasks || []).filter((st) => !currentDate || isSubtaskOnDay(st, task, currentDate));
  const subtasksDone = subtasksOfDay.filter((st) => st.completedOn.includes(currentDate || st.dueDate || task.dueDate)).length;
  // With nothing left to do, hiding the completed subtasks would leave an empty list:
  // they stay folded until they are asked for.
  const isOnlyDone = !showCompleted && !!currentDate && subtasksOfDay.length > 0 && subtasksDone === subtasksOfDay.length;

  // Filter subtasks by date if currentDate is provided
  const filteredSubtasks = useMemo(() => {
    let filtered = sortedSubtasks;
    
    if (currentDate) {
      filtered = filtered.filter(
        subtask => isSubtaskOnDay(subtask, task, currentDate)
      );
    }

    // Filter out completed subtasks if showCompleted is false
    if (!showCompleted && !isOnlyDone && currentDate) {
      filtered = filtered.filter(
        subtask => !subtask.completedOn.includes(currentDate)
      );
    }
    
    return filtered;
  }, [sortedSubtasks, currentDate, task.dueDate, task.repeat, showCompleted, isOnlyDone]);

  const areSubtasksOpen = isOnlyDone ? isDoneOpen : !areSubtasksHidden;
  // Its sheet stays open when the row goes away, for example once the subtask is done
  const openSubtask = task.subtasks?.find((st) => st.id === openSubtaskId);
  const subtaskDate = (subtask: SubTask) => currentDate || subtask.dueDate || task.dueDate;

  const open = () => {
    if (showTaskMenu) setIsSheetOpen(true);
    else onEdit?.(task);
  };
  // Text must not be selected instead of being dragged on iOS Safari
  const noSelection = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    e.currentTarget.style.userSelect = 'none';
    e.currentTarget.style.webkitUserSelect = 'none';
  };

  return (
    <div className={`fd-task ${isFirst ? 'is-first' : ''} ${isLast ? 'is-last' : ''} ${isCompleted ? 'is-done' : ''}`} data-task-id={task.id}>
      <div
        className={`fd-row ${isBeingDragged ? 'is-dragged' : ''}`}
        style={draggable ? {
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          touchAction: 'pan-y', // Allow vertical scrolling while enabling drag
        } : undefined}
        onClick={open}
        draggable={draggable}
        onDragStart={draggable ? (e) => onDragStart?.(e, task) : undefined}
        onDragEnter={draggable ? (e) => onDragEnter?.(e, task) : undefined}
        onDragOver={draggable ? (e) => {
          e.preventDefault();
          e.stopPropagation();
        } : undefined}
        onDragEnd={draggable ? onDragEnd : undefined}
        onDrop={draggable ? onDrop : undefined}
        onTouchStart={draggable ? noSelection : undefined}
        onTouchMove={draggable ? noSelection : undefined}
      >
        <TaskCheck
          checked={checkboxChecked}
          urgency={task.urgency}
          onToggle={onToggle && (() => onToggle(task.id))}
          label={isCompleted ? `mark task as incomplete: ${task.title}` : `mark task as complete: ${task.title}`}
        />
        <div className="fd-text">
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              open();
            }}
          >
            <span className="fd-strike user-text">{task.title}</span>
          </div>
          {task.details && <span className="fd-detail user-text">{task.details}</span>}
          {(showListName || dateLabel) && (
            <span className="fd-meta">
              {showListName && list && <span className="user-text">{list.name}</span>}
              {dateLabel && <span>{dateLabel}</span>}
            </span>
          )}
        </div>
        {(time || task.repeat || deadline || !!task.images?.length) && (
          <div className={`fd-marks ${deadline && (time || task.images?.length) ? 'is-stacked' : ''}`}>
            {(time || task.repeat || !!task.images?.length) && <div className="fd-marks">
            {!!task.images?.length && (
              <button
                type="button"
                aria-label={`${task.images.length} ${task.images.length === 1 ? 'attachment' : 'attachments'}`}
                onClick={(e) => { e.stopPropagation(); setPreviewOpen(true); }}
              >
                <ImageIcon size={16} aria-hidden="true" />{task.images.length}
              </button>
            )}
            {time && <span title={remindText(time.before)}>{time.before === null ? <Clock size={16} aria-hidden="true" /> : <Bell size={16} aria-label="with a reminder" />}{time.time}</span>}
            {task.repeat && <span title="repeats"><Repeat size={16} aria-label="repeats" /></span>}
            </div>}
            {deadline && <DeadlineMark deadline={deadline} day={currentDate} isDone={isCompleted} />}
          </div>
        )}
        <People people={people} title="completed by" />
        {subtasksOfDay.length > 0 && (
          <button
            type="button"
            className="fd-more"
            aria-expanded={areSubtasksOpen}
            aria-label={`${areSubtasksOpen ? 'hide' : 'show'} subtasks: ${subtasksDone} of ${subtasksOfDay.length} done`}
            onClick={(e) => {
              e.stopPropagation();
              if (areSubtasksOpen) setIsAddingSubtask(false);
              if (isOnlyDone) setIsDoneOpen(!areSubtasksOpen);
              else setSubtasksHidden(task.id, areSubtasksOpen);
            }}
          >
            {subtasksDone}/{subtasksOfDay.length}<Chevron open={areSubtasksOpen} size={18} />
          </button>
        )}
      </div>
      {areSubtasksOpen && (filteredSubtasks.length > 0 || (isAddingSubtask && onAddSubtask)) && (
        <div
          className="fd-subtasks"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={handleSubtaskDrop}
        >
          {filteredSubtasks.map((subtask) => {
            const date = subtaskDate(subtask);
            return (
              <SubTaskItem
                key={subtask.id}
                subtask={subtask}
                onToggle={(subtaskId) => onToggleSubtask?.(task.id, subtaskId, date)}
                onOpen={() => setOpenSubtaskId(subtask.id)}
                isCompleted={subtask.completedOn.includes(date)}
                draggable={!!onUpdateSubtaskOrder}
                onDragStart={(e) => handleSubtaskDragStart(e, subtask)}
                onDragEnter={(e) => handleSubtaskDragEnter(e, subtask)}
                onDragEnd={handleSubtaskDragEnd}
                onDrop={handleSubtaskDrop}
                isBeingDragged={draggedSubtaskId === subtask.id}
              />
            );
          })}
          {isAddingSubtask && onAddSubtask && (
            <QuickAddTaskItem
              key={quickAddSubtaskKey}
              onSave={handleQuickAddSubtaskSave}
              onDone={() => setIsAddingSubtask(false)}
              placeholder="new subtask, then enter"
              hintsFor={title => subtaskHints(title, task.subtasks ?? [], currentDate || getToday())}
              onBringBack={onToggleSubtask && (async id => {
                onToggleSubtask(task.id, id, currentDate || getToday());
                setQuickAddSubtaskKey(prev => prev + 1);
              })}
              onMore={onEditSubtask && ((title) => onEditSubtask({ id: '', title, completedOn: [], position: 0, carryOver: true, repeat: null }, task.id))}
            />
          )}
        </div>
      )}
      {isSheetOpen && (
        <TaskSheet
          task={task}
          list={list}
          checked={checkboxChecked}
          people={people}
          currentDate={currentDate}
          onClose={() => setIsSheetOpen(false)}
          onToggle={onToggle && (() => onToggle(task.id))}
          onUpdate={onUpdate}
          onMoveDate={onMoveDate && (() => onMoveDate(task))}
          onSkip={onSkip && currentDate ? () => onSkip(task.id, currentDate) : undefined}
          onAddSubtask={onAddSubtask && (() => {
            setSubtasksHidden(task.id, false);
            setIsDoneOpen(true);
            setIsAddingSubtask(true);
          })}
          onEdit={onEdit && (() => onEdit(task))}
          onDelete={onDelete && (() => onDelete(task.id))}
          onOpenImages={() => setPreviewOpen(true)}
        />
      )}
      {openSubtask && (
        <SubTaskSheet
          subtask={openSubtask}
          taskTitle={task.title}
          tone={feedTone(list?.color ?? '')}
          checked={openSubtask.completedOn.includes(subtaskDate(openSubtask))}
          onClose={() => setOpenSubtaskId(null)}
          onToggle={onToggleSubtask && (() => onToggleSubtask(task.id, openSubtask.id, subtaskDate(openSubtask)))}
          onMoveDate={onMoveSubtaskDate && (() => onMoveSubtaskDate(openSubtask, task.id))}
          onEdit={onEditSubtask && (() => onEditSubtask(openSubtask, task.id))}
          onDelete={onDeleteSubtask && (() => onDeleteSubtask(task.id, openSubtask.id))}
        />
      )}
      {task.images && task.images.length > 0 && (
        <ImagePreview
          images={task.images}
          isOpen={previewOpen}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
};

export default TaskItem;
