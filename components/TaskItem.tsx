import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Task, SubTask, List } from '../types';
import SubTaskItem from './SubTaskItem';
import QuickAddTaskItem from './QuickAddTaskItem';
import ImagePreview from './ImagePreview';
import { isSubtaskForDate } from '../utils/dateUtils';
import { migrateOldColorFormat, listTone } from '../utils/listColors';
import { useStore } from '../context/AppContext';
import { logger } from '../utils/logger';

interface TaskItemProps {
  task: Task;
  dataTaskId?: string; // For FLIP animation tracking
  onToggle?: (taskId: string) => void;
  onEdit?: (task: Task) => void;
  onDelete?: (taskId: string) => void;
  onSkip?: (taskId: string, date: string) => void;
  onMoveDate?: (task: Task) => void;
  onMoveSubtaskDate?: (subtask: SubTask, taskId: string) => void;
  onToggleSubtask?: (taskId: string, subtaskId: string, date?: string) => void;
  onDeleteSubtask?: (taskId: string, subtaskId: string) => void;
  onUpdateSubtaskOrder?: (taskId: string, reorderedSubtasks: SubTask[]) => void;
  onEditSubtask?: (subtask: SubTask, taskId: string) => void;
  onAddSubtask?: (taskId: string, title: string) => Promise<void>;
  currentDate?: string;
  isCompletedOverride?: boolean;
  showCompleted?: boolean; // If false, hide completed subtasks
  draggable: boolean;
  onDragStart: (e: React.DragEvent<HTMLDivElement>, task: Task) => void;
  onDragEnter: (e: React.DragEvent<HTMLDivElement>, task: Task) => void;
  onDragEnd: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>) => void;
  isBeingDragged: boolean;
  /** List (for shared list: resolve completer avatar from sharedWithAvatars) */
  list?: List | null;
  /** When false (e.g. viewer), the task three-dots menu is hidden entirely */
  showTaskMenu?: boolean;
  /** If set, the "completing" animation runs only when this equals task.id (user toggled on this device). Omit or different id = no animation (e.g. task completed via sync). */
  justToggledTaskId?: string | null;
}

const TaskItem: React.FC<TaskItemProps> = ({
  task,
  dataTaskId,
  onToggle,
  onEdit,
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
  draggable,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
  isBeingDragged,
  list,
  showTaskMenu = true,
  justToggledTaskId = null,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAddingSubtask, setIsAddingSubtask] = useState(false);
  const [quickAddSubtaskKey, setQuickAddSubtaskKey] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { uiState, setSubtasksHidden, user } = useStore();
  const areSubtasksHidden = uiState.hiddenSubtasks[task.id] ?? false;
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [localSubtasks, setLocalSubtasks] = useState<SubTask[]>(task.subtasks || []);
  const [draggedSubtaskId, setDraggedSubtaskId] = useState<string | null>(null);
  const dragSubtask = useRef<SubTask | null>(null);
  
  // FLIP animation for subtask reordering
  const prevSubtaskPositionsRef = useRef<Map<string, DOMRect>>(new Map());
  const subtaskAnimationFrameRef = useRef<number | null>(null);
  const prevSortedSubtaskIdsRef = useRef<string[]>([]);
  const isInitialSubtaskMountRef = useRef(true);
  const subtasksContainerRef = useRef<HTMLDivElement>(null);
  const justFinishedSubtaskDragRef = useRef(false); // Flag to skip animation after drag end
  const justChangedSubtaskRef = useRef(false); // Flag to skip animation after adding/deleting subtask
  const prevCurrentDateRef = useRef(currentDate);
  const prevShowCompletedRef = useRef(showCompleted);
  const prevFilteredSubtasksIdsRef = useRef<string[]>([]);

  const dateNorm = (s: string) => (s || '').slice(0, 10);
  const completedOnIncludes = (arr: string[] | undefined, d: string) =>
    (arr || []).some((x) => dateNorm(x) === dateNorm(d));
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

  // Required participant ids for "all" mode: everyone who must complete (owner + accepted collaborators).
  // sharedWithAvatars excludes current user (it's for header "who else has access"), so we add current user when using it.
  const getRequiredParticipantIds = (): string[] => {
    if (!list) return [];
    const ids = new Set<string>();
    if (list.ownerId) ids.add(list.ownerId);
    if (list.collaborators?.length) {
      list.collaborators.forEach((c) => {
        if (c.role === 'edit' || c.role === 'admin') ids.add(c.userId);
      });
    } else if (list.isShared) {
      list.sharedWithAvatars?.forEach((a) => ids.add(a.userId));
      if (user?.id) ids.add(user.id);
    }
    return Array.from(ids);
  };

  // Task is completed (crossed out, at end): in "all" mode shared list only when ALL participants completed; else completedOn includes date
  const getIsCompleted = (): boolean => {
    if (isCompletedOverride !== undefined) {
      return isCompletedOverride;
    }
    if (!currentDate) return false;
    const subtasksForDate = (task.subtasks || []).filter(st =>
      isSubtaskForDate(st, task.dueDate, currentDate, task.repeat)
    );
    const subtasksDone = subtasksForDate.length === 0
      ? true
      : subtasksForDate.every((st) => completedOnIncludes(st.completedOn, currentDate));
    if (!subtasksDone) return false;
    const completionMode = task.completionMode ?? 'any';
    const isSharedList = !!list?.isShared;
    if (completionMode === 'all' && isSharedList && list) {
      const required = getRequiredParticipantIds();
      if (required.length === 0) return completedOnIncludes(task.completedOn, currentDate);
      const completedOrAck = Array.from(new Set([...completedByArr, ...acknowledgedArr]));
      return required.every((id) => completedOrAck.includes(id));
    }
    return completedOnIncludes(task.completedOn, currentDate);
  };

  const isCompleted = getIsCompleted();

  // Shared list "any" mode: checkbox filled when user completed or acknowledged; else show completer avatar under empty checkbox
  const completionMode = task.completionMode ?? 'any';
  const isSharedList = !!list?.isShared;
  const completedByForDate = currentDate ? getByDate(task.completedBy, currentDate) : undefined;
  const completerUserId = typeof completedByForDate === 'string' ? completedByForDate : (Array.isArray(completedByForDate) ? completedByForDate[0] : undefined);
  const checkboxChecked = !currentDate
    ? false
    : completionMode === 'all' && isSharedList
      ? (completedByArr.includes(user?.id ?? '') || acknowledgedArr.includes(user?.id ?? ''))
      : completionMode === 'any' && isSharedList
        ? (isCompleted || completerUserId === user?.id || acknowledgedArr.includes(user?.id ?? ''))
        : isCompleted;
  // Show avatar(s) near checkbox:
  // - "any": show the main completer when task is done but current user hasn't acknowledged
  // - "all": show everyone who has already participated (completed or acknowledged) when current user hasn't
  const completerUserIdsToShow: string[] = completionMode === 'any'
    ? (isSharedList && isCompleted && !checkboxChecked && completerUserId ? [completerUserId] : [])
    : (completionMode === 'all' && isSharedList && !checkboxChecked
        ? Array.from(new Set([...completedByArr, ...acknowledgedArr]))
        : []);
  const showCompleterAvatarUnderCheckbox = completerUserIdsToShow.length > 0;

  // List (sheet) color for checkbox background so it matches the list card
  const listBgClass = list ? listTone(migrateOldColorFormat(list.color, list.textColor).color) : '';
  const listTextColorClass = list ? migrateOldColorFormat(list.color, list.textColor).textColor : '';

  // Улучшенная система анимации с защитой от race conditions
  const [isCompleting, setIsCompleting] = useState(false);
  const taskItemRef = useRef<HTMLDivElement>(null);
  const checkboxButtonRef = useRef<HTMLButtonElement>(null);
  const animationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isAnimatingRef = useRef(false);
  // Храним предыдущее именно визуальное состояние чекбокса (галочка / пусто),
  // чтобы запускать анимацию только при реальном изменении этого состояния.
  const [wasCheckboxChecked, setWasCheckboxChecked] = useState(checkboxChecked);

  // Отслеживаем изменение визуального состояния чекбокса для анимации
  // Анимация только когда пользователь тоггнул на этом устройстве (justToggledTaskId === task.id).
  // Когда задача приехала выполненной по синку — не анимируем и не дизейблим кнопку.
  useLayoutEffect(() => {
    if (checkboxChecked === wasCheckboxChecked) {
      return;
    }

    const shouldAnimate = justToggledTaskId === undefined ? true : justToggledTaskId === task.id;
    setWasCheckboxChecked(checkboxChecked);

    if (!shouldAnimate) {
      return;
    }

    if (animationTimerRef.current) {
      clearTimeout(animationTimerRef.current);
      animationTimerRef.current = null;
    }
    if (isAnimatingRef.current) {
      return;
    }

    isAnimatingRef.current = true;
    setIsCompleting(true);

    animationTimerRef.current = setTimeout(() => {
      setIsCompleting(false);
      isAnimatingRef.current = false;
      animationTimerRef.current = null;
    }, 500);

    return () => {
      if (animationTimerRef.current) {
        clearTimeout(animationTimerRef.current);
        animationTimerRef.current = null;
      }
      isAnimatingRef.current = false;
    };
  }, [checkboxChecked, wasCheckboxChecked, justToggledTaskId, task.id]);


  // Calculate subtask progress (only for subtasks visible on current date)
  const getSubtaskProgress = (): { completed: number; total: number } | null => {
    const subtasks = task.subtasks || [];
    if (subtasks.length === 0) return null;

    if (!currentDate) return { completed: 0, total: subtasks.length };

    // Filter subtasks that should be shown on current date
    const visibleSubtasks = subtasks.filter(
      subtask => isSubtaskForDate(subtask, task.dueDate, currentDate, task.repeat)
    );

    if (visibleSubtasks.length === 0) return null;

    const completedCount = visibleSubtasks.filter(
      subtask => subtask.completedOn.includes(currentDate)
    ).length;

    return { completed: completedCount, total: visibleSubtasks.length };
  };

  const subtaskProgress = getSubtaskProgress();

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

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node) && 
          menuButtonRef.current && !menuButtonRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
        setMenuPosition(null);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);
  
  // Обновляем позицию меню при скролле или изменении размера окна
  useEffect(() => {
    if (isMenuOpen && menuButtonRef.current) {
      const updatePosition = () => {
        if (menuButtonRef.current) {
          const rect = menuButtonRef.current.getBoundingClientRect();
          setMenuPosition({
            top: rect.bottom + 4,
            left: rect.right - 160
          });
        }
      };
      
      window.addEventListener('scroll', updatePosition, true);
      window.addEventListener('resize', updatePosition);
      
      return () => {
        window.removeEventListener('scroll', updatePosition, true);
        window.removeEventListener('resize', updatePosition);
      };
    }
  }, [isMenuOpen]);

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete?.(task.id);
    setIsMenuOpen(false);
    setMenuPosition(null);
  };

  const handleSkipClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onSkip && currentDate) {
      onSkip(task.id, currentDate);
    }
    setIsMenuOpen(false);
    setMenuPosition(null);
  };

  const handleMoveDateClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onMoveDate) {
      onMoveDate(task);
    }
    setIsMenuOpen(false);
    setMenuPosition(null);
  };

  const handleAddSubtaskClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsAddingSubtask(true);
    setIsMenuOpen(false);
    setMenuPosition(null);
  };

  const handleToggleSubtasksVisibility = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !areSubtasksHidden;
    if (next) {
      setIsAddingSubtask(false);
    }
    setSubtasksHidden(task.id, next);
    setIsMenuOpen(false);
    setMenuPosition(null);
  };

  const handleQuickAddSubtaskSave = async (title: string) => {
    if (onAddSubtask) {
      // Set flag BEFORE adding to skip animation when subtask appears
      justChangedSubtaskRef.current = true;
      try {
        await onAddSubtask(task.id, title);
        // Force React to create a new QuickAddTaskItem instance with clean state
        setQuickAddSubtaskKey(prev => prev + 1);
      } catch (error) {
        // Reset flag on error
        justChangedSubtaskRef.current = false;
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
    
    // Add padding to ensure proper spacing in drag preview
    // For subtasks, the draggable element is the dragGhost itself, so apply padding directly
    // For tasks, find the inner draggable element and apply padding to it
    const innerElement = dragGhost.querySelector('[draggable="true"]') as HTMLElement;
    if (innerElement && innerElement !== dragGhost) {
      // Task: apply padding to inner element
      innerElement.style.paddingLeft = '16px';
      innerElement.style.paddingRight = '16px';
      innerElement.style.paddingTop = '12px';
      innerElement.style.paddingBottom = '12px';
    } else {
      // SubTask: apply padding directly to dragGhost
      dragGhost.style.paddingLeft = '16px';
      dragGhost.style.paddingRight = '16px';
      dragGhost.style.paddingTop = '12px';
      dragGhost.style.paddingBottom = '12px';
    }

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
      onUpdateSubtaskOrder(task.id, reorderedSubtasks).catch((error) => {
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
  
  // Filter subtasks by date if currentDate is provided
  const filteredSubtasks = useMemo(() => {
    let filtered = sortedSubtasks;
    
    if (currentDate) {
      filtered = filtered.filter(
        subtask => isSubtaskForDate(subtask, task.dueDate, currentDate, task.repeat)
      );
    }

    // Filter out completed subtasks if showCompleted is false
    if (!showCompleted && currentDate) {
      filtered = filtered.filter(
        subtask => !subtask.completedOn.includes(currentDate)
      );
    }
    
    return filtered;
  }, [sortedSubtasks, currentDate, task.dueDate, showCompleted]);
  
  // Reset subtask positions when currentDate or showCompleted changes (major filter change)
  // Use useLayoutEffect to ensure this runs synchronously BEFORE the animation useLayoutEffect
  // This prevents incorrect animations when subtasks appear/disappear
  useLayoutEffect(() => {
    const currentFilteredIds = filteredSubtasks.map(st => st.id);
    const filteredIdsChanged = currentFilteredIds.length !== prevFilteredSubtasksIdsRef.current.length ||
      currentFilteredIds.some((id, index) => id !== prevFilteredSubtasksIdsRef.current[index]);
    
    if (prevCurrentDateRef.current !== currentDate || 
        prevShowCompletedRef.current !== showCompleted ||
        filteredIdsChanged) {
      // Cancel any pending animations
      if (subtaskAnimationFrameRef.current !== null) {
        cancelAnimationFrame(subtaskAnimationFrameRef.current);
        subtaskAnimationFrameRef.current = null;
      }
      
      // Clear any transform styles that might be left from previous animations
      if (subtasksContainerRef.current) {
        const subtaskElements = Array.from(subtasksContainerRef.current.querySelectorAll('[data-subtask-id]')) as HTMLElement[];
        subtaskElements.forEach(el => {
          el.style.removeProperty('transform');
          el.style.removeProperty('transition');
          el.style.removeProperty('will-change');
        });
      }
      
      // Clear old positions since the set of visible subtasks has fundamentally changed
      prevSubtaskPositionsRef.current.clear();
      prevSortedSubtaskIdsRef.current = [];
      
      // Reset initial mount flag to skip animation on next render
      isInitialSubtaskMountRef.current = true;
      
      // Update refs
      prevCurrentDateRef.current = currentDate || '';
      prevShowCompletedRef.current = showCompleted;
      prevFilteredSubtasksIdsRef.current = currentFilteredIds;
    }
  }, [currentDate, showCompleted, filteredSubtasks]);
  
  // FLIP animation for subtask reordering (temporarily disabled to make DnD behavior
  // identical to tasks: React reorders DOM nodes based on state, without extra transforms).
  useLayoutEffect(() => {
    // Intentionally left blank.
  }, [filteredSubtasks, draggedSubtaskId, currentDate, showCompleted]);

  return (
    <div 
      className="group/task task-item-container" 
      style={{ isolation: 'isolate' }}
      data-task-id={dataTaskId || task.id}
    >
      <div
        ref={taskItemRef}
        className={`flex items-start space-x-4 py-3 transition-opacity duration-200 ease-in-out ${isBeingDragged ? 'opacity-40' : draggable ? 'cursor-grab' : onEdit ? 'cursor-pointer' : ''}`}
        style={draggable ? {
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          touchAction: 'pan-y', // Allow vertical scrolling while enabling drag
        } : undefined}
        onClick={(e) => {
          if (e.defaultPrevented) return;
          const target = e.target as HTMLElement;
          if (target.closest?.('button[aria-label^="mark task"]')) return;
          const btn = checkboxButtonRef.current;
          if (onToggle && btn && 'clientX' in e) {
            const rect = btn.getBoundingClientRect();
            const ev = e.nativeEvent as MouseEvent;
            if (rect.left <= ev.clientX && ev.clientX <= rect.right && rect.top <= ev.clientY && ev.clientY <= rect.bottom) {
              e.preventDefault();
              e.stopPropagation();
              if (!isAnimatingRef.current) onToggle(task.id);
              return;
            }
          }
          onEdit?.(task);
        }}
        draggable={draggable}
        onDragStart={draggable ? (e) => onDragStart(e, task) : undefined}
        onDragEnter={draggable ? (e) => onDragEnter(e, task) : undefined}
        onDragOver={draggable ? (e) => {
          e.preventDefault();
          e.stopPropagation();
        } : undefined}
        onDragEnd={draggable ? onDragEnd : undefined}
        onDrop={draggable ? onDrop : undefined}
        onTouchStart={draggable ? (e) => {
          // Prevent text selection on iOS Safari when starting drag
          const target = e.currentTarget;
          if (e.touches.length === 1) {
            target.style.userSelect = 'none';
            target.style.webkitUserSelect = 'none';
          }
        } : undefined}
        onTouchMove={draggable ? (e) => {
          // Allow scrolling but prevent selection during drag
          if (e.touches.length === 1) {
            const target = e.currentTarget;
            target.style.userSelect = 'none';
            target.style.webkitUserSelect = 'none';
          }
        } : undefined}
      >
        <button
          ref={checkboxButtonRef}
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (onToggle && !isAnimatingRef.current) onToggle(task.id);
          }}
          disabled={!onToggle}
          className="mt-1 flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed select-none"
          aria-label={isCompleted ? `mark task as incomplete: ${task.title}` : `mark task as complete: ${task.title}`}
        >
          {checkboxChecked ? (
            (() => {
              const completedByUserIds: string[] =
                !isSharedList || !currentDate
                  ? []
                  : completionMode === 'all'
                    ? Array.from(new Set([...completedByArr, ...acknowledgedArr]))
                    : (completedByArr.length > 0 ? completedByArr : (completerUserId ? [completerUserId] : []));
              const listRingClass = list ? listTone(migrateOldColorFormat(list.color, list.textColor).color).replace(/\bbg-/g, 'ring-') : '';
              return (
                <div
                  data-task-checkbox-area
                  role="button"
                  tabIndex={-1}
                  className="flex flex-shrink-0 items-center cursor-pointer"
                  aria-hidden
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (onToggle && !isAnimatingRef.current) onToggle(task.id);
                  }}
                >
                  {isSharedList && completedByUserIds.length > 0 && (
                    <div className="flex items-center" title="completed by">
                      {completedByUserIds.map((uid, i) => {
                        const avatarUrl = uid === user?.id ? user?.picture : (list?.sharedWithAvatars?.find((a) => a.userId === uid)?.avatarUrl ?? null);
                        return (
                          <div key={uid} className={`w-6 h-6 rounded-full overflow-hidden flex-shrink-0 ring-2 bg-on-surface-light/20 dark:bg-on-surface-dark/20 ${listRingClass} ${i > 0 ? '-ml-3' : ''}`} style={{ zIndex: i + 1 }}>
                            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[10px] font-medium text-on-surface-light dark:text-on-surface-dark">?</div>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className={`w-6 h-6 rounded-full ${isSharedList ? 'ring-2 flex-shrink-0 -ml-3' : ''} bg-primary-light dark:bg-white bg-opacity-100 text-on-primary-light dark:text-surface-dark flex items-center justify-center task-checkbox ${listRingClass} ${isCompleting ? 'task-checkbox-completing' : ''}`} style={{ zIndex: completedByUserIds.length + 1 }}>
                    <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 task-checkmark ${isCompleting ? 'task-checkmark-appearing' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                </div>
              );
            })()
          ) : showCompleterAvatarUnderCheckbox ? (
            <div
              data-task-checkbox-area
              role="button"
              tabIndex={-1}
              className="flex flex-shrink-0 items-center cursor-pointer"
              aria-hidden
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (onToggle && !isAnimatingRef.current) onToggle(task.id);
              }}
            >
              <div className="flex items-center" title="completed by">
                {completerUserIdsToShow.map((uid, i) => {
                  const avatarUrl = uid === user?.id ? user?.picture : (list?.sharedWithAvatars?.find((a) => a.userId === uid)?.avatarUrl ?? null);
                  return (
                    <div key={uid} className={`w-6 h-6 rounded-full overflow-hidden flex-shrink-0 ring-2 bg-on-surface-light/20 dark:bg-on-surface-dark/20 ${list ? listTone(migrateOldColorFormat(list.color, list.textColor).color).replace(/\bbg-/g, 'ring-') : ''} ${i > 0 ? '-ml-3' : ''}`} style={{ zIndex: i + 1 }}>
                      {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[10px] font-medium text-on-surface-light dark:text-on-surface-dark">?</div>}
                    </div>
                  );
                })}
              </div>
              <div className={`w-6 h-6 rounded-full ring-2 flex-shrink-0 -ml-3 border-2 border-outline-light dark:border-outline-dark ${listBgClass || 'bg-surface-light dark:bg-surface-dark'} task-checkbox ${task.urgency ? `task-checkbox-urgency-${task.urgency}` : ''} ${list ? listTone(migrateOldColorFormat(list.color, list.textColor).color).replace(/\bbg-/g, 'ring-') : ''}`} style={{ zIndex: completerUserIdsToShow.length + 1 }} />
            </div>
          ) : (
            <div className={`w-6 h-6 rounded-full border-2 border-outline-light dark:border-outline-dark ${listBgClass || 'bg-surface-light dark:bg-surface-dark'} hover:bg-black/5 dark:hover:bg-white/5 transition-colors task-checkbox pointer-events-none ${task.urgency ? `task-checkbox-urgency-${task.urgency}` : ''} ${isCompleting ? 'task-checkbox-uncompleting' : ''}`} />
          )}
        </button>
        <div className="flex-grow pt-0.5">
          <p className={`text-body-large task-text ${isCompleted ? 'task-text-completed' : 'task-text-active'} ${isCompleting ? 'task-text-transitioning' : ''}`}>
            {task.title}
            {subtaskProgress && (
              <span className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark ml-2">
                ({subtaskProgress.completed}/{subtaskProgress.total})
              </span>
            )}
          </p>
          {task.details && (
            <p className="user-text text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark whitespace-pre-line">
              {task.details}
            </p>
          )}
          {task.images && task.images.length > 0 && (
            <div 
              className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary-container-light dark:bg-primary-container-dark cursor-pointer hover:opacity-90 active:scale-95 transition-all duration-200 shadow-sm hover:shadow"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewOpen(true);
              }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary-light dark:text-primary-dark flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 5H5c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 12H5V7h14v10zM14 9l-3 4-2-2-4 5h12z"/>
              </svg>
              <span className="text-body-small font-medium text-on-primary-container-light dark:text-on-primary-container-dark">
                {task.images.length} {task.images.length === 1 ? 'attachment' : 'attachments'}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center justify-center gap-2 flex-shrink-0">
          {showTaskMenu && (
          <div className="relative">
            <button
              ref={menuButtonRef}
              onClick={(e) => {
                e.stopPropagation();
                if (menuButtonRef.current) {
                  const rect = menuButtonRef.current.getBoundingClientRect();
                  setMenuPosition({
                    top: rect.bottom + 4,
                    left: rect.right - 160 // 160px = w-40
                  });
                }
                setIsMenuOpen(prev => !prev);
              }}
              aria-label="more actions"
              className="rounded-full text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center h-8 w-8"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
              </svg>
            </button>
            {isMenuOpen && menuPosition && createPortal(
              <div 
                className="fixed rounded-xl shadow-xl ring-1 ring-black/10 dark:ring-white/10 w-40" 
                style={{ 
                  backgroundColor: 'var(--color-surface)',
                  opacity: 1,
                  backdropFilter: 'blur(8px)',
                  zIndex: 9999,
                  top: `${menuPosition.top}px`,
                  left: `${menuPosition.left}px`
                }}
                ref={menuRef}
              >
                <div className="py-1">
                  {onAddSubtask && (
                    <button onClick={handleAddSubtaskClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                      </svg>
                      <span>add subtask</span>
                    </button>
                  )}
                  {onMoveDate && (
                    <button onClick={handleMoveDateClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span>move to date</span>
                    </button>
                  )}
                  {onSkip && currentDate && (
                    <button onClick={handleSkipClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      <span>skip</span>
                    </button>
                  )}
                  {onDelete && (
                    <button onClick={handleDeleteClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-error-light dark:text-error-dark hover:bg-error-container-light/30 dark:hover:bg-error-container-dark/30 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      <span>delete</span>
                    </button>
                  )}
                </div>
              </div>,
              document.body
            )}
          </div>
          )}
          {task.subtasks && task.subtasks.length > 0 && (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                handleToggleSubtasksVisibility(e);
              }} 
              className="rounded-full text-on-surface-variant-light dark:text-on-surface-variant-dark hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 transition-opacity flex items-center justify-center h-8 w-8"
              aria-label={areSubtasksHidden ? 'show subtasks' : 'hide subtasks'}
            >
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className={`h-5 w-5 transition-transform duration-300 ${areSubtasksHidden ? '' : 'rotate-180'}`} 
                viewBox="0 0 24 24" 
                fill="currentColor"
              >
                <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
              </svg>
            </button>
          )}
        </div>
      </div>
      {filteredSubtasks.length > 0 && !areSubtasksHidden && (
        <div
          ref={subtasksContainerRef}
          className="subtasks-container"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={handleSubtaskDrop}
        >
          {filteredSubtasks.map((subtask) => {
            // Use subtask's dueDate or parent task's dueDate to determine completion status
            const subtaskReferenceDate = subtask.dueDate || task.dueDate;
            const subtaskCompleted = currentDate 
              ? subtask.completedOn.includes(currentDate)
              : subtask.completedOn.includes(subtaskReferenceDate);
            return (
              <div key={subtask.id} data-subtask-id={subtask.id}>
                <SubTaskItem
                  subtask={subtask}
                  onToggle={(subtaskId) => {
                    // Use subtask's reference date if currentDate is not provided
                    const dateToUse = currentDate || subtaskReferenceDate;
                    onToggleSubtask?.(task.id, subtaskId, dateToUse);
                  }}
                  onDelete={(subtaskId) => {
                    // Set flag to skip animation when subtask is deleted
                    justChangedSubtaskRef.current = true;
                    onDeleteSubtask?.(task.id, subtaskId);
                  }}
                  onEdit={onEditSubtask ? (st) => onEditSubtask(st, task.id) : undefined}
                  onMoveDate={onMoveSubtaskDate ? (st) => onMoveSubtaskDate(st, task.id) : undefined}
                  currentDate={currentDate || subtaskReferenceDate}
                  isCompleted={subtaskCompleted}
                  parentTaskDueDate={task.dueDate}
                  draggable={true}
                  onDragStart={(e) => handleSubtaskDragStart(e, subtask)}
                  onDragEnter={(e) => handleSubtaskDragEnter(e, subtask)}
                  onDragEnd={handleSubtaskDragEnd}
                  onDrop={handleSubtaskDrop}
                  isBeingDragged={draggedSubtaskId === subtask.id}
                />
              </div>
            );
          })}
        </div>
      )}
      {isAddingSubtask && onAddSubtask && !areSubtasksHidden && (
        <div className="pl-10">
          <QuickAddTaskItem
            key={quickAddSubtaskKey}
            onSave={handleQuickAddSubtaskSave}
            onDone={() => setIsAddingSubtask(false)}
          />
        </div>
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