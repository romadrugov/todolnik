import React, { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import type { Task, SubTask } from '../types';
import SubTaskItem from './SubTaskItem';
import QuickAddTaskItem from './QuickAddTaskItem';
import ImagePreview from './ImagePreview';
import { isSubtaskForDate } from '../utils/dateUtils';
import { useStore } from '../context/AppContext';
import { logger } from '../utils/logger';

interface TaskItemProps {
  task: Task;
  dataTaskId?: string; // For FLIP animation tracking
  onToggle?: (taskId: string) => void;
  onEdit: (task: Task) => void;
  onDelete: (taskId: string) => void;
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
  isBeingDragged
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAddingSubtask, setIsAddingSubtask] = useState(false);
  const [quickAddSubtaskKey, setQuickAddSubtaskKey] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const { uiState, setSubtasksHidden } = useStore();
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

  // Task is completed if:
  // 1. All subtasks for currentDate are completed (if there are any), OR
  // 2. Task is marked as completed in completedOn for currentDate (if there are no subtasks)
  const getIsCompleted = (): boolean => {
    if (isCompletedOverride !== undefined) {
      return isCompletedOverride;
    }
    
    if (!currentDate) {
      return false;
    }
    
    // Get all subtasks that should be shown on this date
    const subtasksForDate = (task.subtasks || []).filter(st => 
      isSubtaskForDate(st, task.dueDate, currentDate, task.repeat)
    );
    
    // If there are no subtasks for this date, use task's completion status
    if (subtasksForDate.length === 0) {
      return task.completedOn.includes(currentDate);
    }
    
    // If there are subtasks, task is completed if all subtasks for this date are completed
    const allSubtasksCompleted = subtasksForDate.every(st => 
      st.completedOn.includes(currentDate)
    );
    
    return allSubtasksCompleted;
  };
  
  const isCompleted = getIsCompleted();

  // Улучшенная система анимации с защитой от race conditions
  const [isCompleting, setIsCompleting] = useState(false);
  const wasCompletedRef = useRef(isCompleted);
  const taskItemRef = useRef<HTMLDivElement>(null);
  const animationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isAnimatingRef = useRef(false);
  const prevCurrentDateForAnimationRef = useRef(currentDate);
  const prevIsCompletedRef = useRef(isCompleted);

  // Отслеживаем изменение статуса выполнения для анимации
  // Используем useLayoutEffect для синхронизации с DOM
  useLayoutEffect(() => {
    // Нормализуем currentDate для сравнения (обрабатываем undefined и null)
    const normalizedCurrentDate = currentDate || '';
    const normalizedPrevDate = prevCurrentDateForAnimationRef.current || '';
    const dateChanged = normalizedCurrentDate !== normalizedPrevDate;
    
    // Если изменилась дата, не триггерим анимацию - просто обновляем состояние
    // Анимация должна срабатывать только при реальном изменении статуса выполнения на одной и той же дате
    // Это критично для повторяющихся задач, где статус выполнения может быть разным на разных датах
    if (dateChanged) {
      prevCurrentDateForAnimationRef.current = normalizedCurrentDate;
      wasCompletedRef.current = isCompleted;
      prevIsCompletedRef.current = isCompleted;
      // Отменяем любую активную анимацию при смене даты
      if (animationTimerRef.current) {
        clearTimeout(animationTimerRef.current);
        animationTimerRef.current = null;
      }
      setIsCompleting(false);
      isAnimatingRef.current = false;
      return;
    }

    // Пропускаем если статус не изменился (сравниваем с предыдущим значением для той же даты)
    // Это важно для повторяющихся задач, где статус может быть разным на разных датах
    if (isCompleted === prevIsCompletedRef.current) {
      // Обновляем ref, но не триггерим анимацию
      wasCompletedRef.current = isCompleted;
      return;
    }

    // Отменяем предыдущую анимацию, если она еще идет
    if (animationTimerRef.current) {
      clearTimeout(animationTimerRef.current);
      animationTimerRef.current = null;
    }

    // Защита от множественных быстрых изменений
    if (isAnimatingRef.current) {
      return;
    }

    // Устанавливаем флаг анимации только если дата не изменилась
    // Это гарантирует, что для повторяющихся задач анимация не сработает при смене даты
    isAnimatingRef.current = true;
    setIsCompleting(true);
    wasCompletedRef.current = isCompleted;
    prevIsCompletedRef.current = isCompleted;

    // Убираем класс анимации после завершения (500ms для плавности)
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
  }, [isCompleted, currentDate]);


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

  // Sync local subtasks when task changes, sorted by position
  useEffect(() => {
    if (!draggedSubtaskId) {
      const subtasks = task.subtasks || [];
      // Sort by position to ensure correct order
      const sorted = [...subtasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      setLocalSubtasks(sorted);
    }
  }, [task.subtasks, draggedSubtaskId]);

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
    onDelete(task.id);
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
  
  // FLIP animation for subtask reordering
  useLayoutEffect(() => {
    if (!subtasksContainerRef.current || draggedSubtaskId || filteredSubtasks.length === 0) return;
    
    const currentSortedIds = filteredSubtasks.map(st => st.id);
    const prevSortedIds = prevSortedSubtaskIdsRef.current;
    const container = subtasksContainerRef.current;
    const subtaskElements = Array.from(container.querySelectorAll('[data-subtask-id]')) as HTMLElement[];
    
    // Skip animation on initial mount - just save positions
    if (isInitialSubtaskMountRef.current) {
      const currentPositions = new Map<string, DOMRect>();
      subtaskElements.forEach(el => {
        const subtaskId = el.getAttribute('data-subtask-id');
        if (subtaskId) {
          currentPositions.set(subtaskId, el.getBoundingClientRect());
        }
      });
      prevSubtaskPositionsRef.current = currentPositions;
      prevSortedSubtaskIdsRef.current = currentSortedIds;
      isInitialSubtaskMountRef.current = false;
      return;
    }
    
    // Skip animation if we just finished dragging (user already moved the subtask visually)
    if (justFinishedSubtaskDragRef.current) {
      // Just update positions without animation
      const currentPositions = new Map<string, DOMRect>();
      subtaskElements.forEach(el => {
        const subtaskId = el.getAttribute('data-subtask-id');
        if (subtaskId) {
          currentPositions.set(subtaskId, el.getBoundingClientRect());
        }
      });
      prevSubtaskPositionsRef.current = currentPositions;
      prevSortedSubtaskIdsRef.current = currentSortedIds;
      // Reset flag after a short delay to allow for future animations
      setTimeout(() => {
        justFinishedSubtaskDragRef.current = false;
      }, 100);
      return;
    }
    
    // Skip animation if we just added or deleted a subtask (element appears/disappears, no need to animate)
    if (justChangedSubtaskRef.current) {
      // Just update positions without animation
      const currentPositions = new Map<string, DOMRect>();
      subtaskElements.forEach(el => {
        const subtaskId = el.getAttribute('data-subtask-id');
        if (subtaskId) {
          currentPositions.set(subtaskId, el.getBoundingClientRect());
        }
      });
      prevSubtaskPositionsRef.current = currentPositions;
      prevSortedSubtaskIdsRef.current = currentSortedIds;
      // Reset flag after a delay to allow for future animations
      // Use longer delay to ensure animation is skipped even if multiple renders occur
      setTimeout(() => {
        justChangedSubtaskRef.current = false;
      }, 300);
      return;
    }
    
    // Check if order actually changed
    const orderChanged = currentSortedIds.length !== prevSortedIds.length ||
      currentSortedIds.some((id, index) => id !== prevSortedIds[index]);
    
    if (!orderChanged) {
      // Still save positions and update refs for next render
      const currentPositions = new Map<string, DOMRect>();
      subtaskElements.forEach(el => {
        const subtaskId = el.getAttribute('data-subtask-id');
        if (subtaskId) {
          currentPositions.set(subtaskId, el.getBoundingClientRect());
        }
      });
      prevSubtaskPositionsRef.current = currentPositions;
      prevSortedSubtaskIdsRef.current = currentSortedIds;
      return;
    }
    
    // Order changed - apply FLIP animation
    const prevPositions = prevSubtaskPositionsRef.current;
    
    // Cancel any pending animation
    if (subtaskAnimationFrameRef.current !== null) {
      cancelAnimationFrame(subtaskAnimationFrameRef.current);
    }
    
    // FLIP: Invert - move elements back to their old positions
    // Only animate elements that existed in both old and new states
    const elementsToAnimate: Array<{ el: HTMLElement; deltaX: number; deltaY: number }> = [];
    const prevIdsSet = new Set(prevSortedIds);
    const currentIdsSet = new Set(currentSortedIds);
    
    subtaskElements.forEach(el => {
      const subtaskId = el.getAttribute('data-subtask-id');
      if (!subtaskId) return;
      
      // Skip elements that are new (didn't exist in previous state) or disappeared
      // Only animate elements that exist in both states
      if (!prevIdsSet.has(subtaskId) || !currentIdsSet.has(subtaskId)) {
        // Ensure new elements don't have leftover transform styles
        el.style.removeProperty('transform');
        el.style.removeProperty('transition');
        el.style.removeProperty('will-change');
        return;
      }
      
      const oldRect = prevPositions.get(subtaskId);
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
    prevSortedSubtaskIdsRef.current = currentSortedIds;
    
    // FLIP: Play - animate to new positions
    if (elementsToAnimate.length > 0) {
      // Use double requestAnimationFrame to ensure browser has painted
      subtaskAnimationFrameRef.current = requestAnimationFrame(() => {
        subtaskAnimationFrameRef.current = requestAnimationFrame(() => {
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
          subtaskAnimationFrameRef.current = null;
        });
      });
    }
    
    // Save positions AFTER animation is set up (for next render)
    const currentPositions = new Map<string, DOMRect>();
    subtaskElements.forEach(el => {
      const subtaskId = el.getAttribute('data-subtask-id');
      if (subtaskId) {
        currentPositions.set(subtaskId, el.getBoundingClientRect());
      }
    });
    if (currentPositions.size > 0) {
      prevSubtaskPositionsRef.current = currentPositions;
    }
    
    return () => {
      if (subtaskAnimationFrameRef.current !== null) {
        cancelAnimationFrame(subtaskAnimationFrameRef.current);
      }
    };
  }, [filteredSubtasks, draggedSubtaskId, currentDate, showCompleted]);

  return (
    <div 
      className="group/task task-item-container" 
      style={{ isolation: 'isolate' }}
      data-task-id={dataTaskId || task.id}
    >
      <div
        ref={taskItemRef}
        className={`flex items-start space-x-4 py-3 transition-opacity duration-200 ease-in-out ${isBeingDragged ? 'opacity-40' : 'cursor-grab'}`}
        style={draggable ? {
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          touchAction: 'pan-y', // Allow vertical scrolling while enabling drag
        } : undefined}
        onClick={(e) => {
          // Prevent clicks when a drag operation might be finishing
          if (e.defaultPrevented) return;
          onEdit(task);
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
          onClick={(e) => {
            e.stopPropagation();
            if (onToggle && !isAnimatingRef.current) {
              onToggle(task.id);
            }
          }}
          disabled={!onToggle || isAnimatingRef.current}
          className="mt-1 flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label={isCompleted ? `Mark task as incomplete: ${task.title}` : `Mark task as complete: ${task.title}`}
        >
          {isCompleted ? (
            <div className={`w-6 h-6 rounded-full bg-primary-light dark:bg-white text-on-primary-light dark:text-surface-dark flex items-center justify-center task-checkbox ${isCompleting ? 'task-checkbox-completing' : ''}`}>
              <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 task-checkmark ${isCompleting ? 'task-checkmark-appearing' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
          ) : (
            <div className={`w-6 h-6 rounded-full border-2 border-outline-light dark:border-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors task-checkbox ${task.urgency ? `task-checkbox-urgency-${task.urgency}` : ''} ${isCompleting ? 'task-checkbox-uncompleting' : ''}`} />
          )}
        </button>
        <div className="flex-grow pt-0.5">
          <p className={`text-body-large task-text ${isCompleted ? 'task-text-completed' : 'task-text-active'} ${isCompleting ? 'task-text-transitioning' : ''}`}>
            {task.title}
            {subtaskProgress && (
              <span className="text-body-medium text-on-surface-variant-light dark:text-white/70 ml-2">
                ({subtaskProgress.completed}/{subtaskProgress.total})
              </span>
            )}
          </p>
          {task.details && (
            <p className="text-body-medium text-on-surface-variant-light dark:text-white/80 whitespace-pre-line">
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
              aria-label="More actions"
              className="rounded-full text-on-surface-variant-light dark:text-white hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center h-8 w-8"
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
                ref={menuRef}
              >
                <div className="py-1">
                  {onAddSubtask && (
                    <button onClick={handleAddSubtaskClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                      </svg>
                      <span>Add subtask</span>
                    </button>
                  )}
                  {onMoveDate && (
                    <button onClick={handleMoveDateClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span>Move to date</span>
                    </button>
                  )}
                  {onSkip && currentDate && (
                    <button onClick={handleSkipClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      <span>Skip</span>
                    </button>
                  )}
                  <button onClick={handleDeleteClick} className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-error-light dark:text-error-dark hover:bg-error-container-light/30 dark:hover:bg-error-container-dark/30 transition-colors">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    <span>Delete</span>
                  </button>
                </div>
              </div>,
              document.body
            )}
          </div>
          {task.subtasks && task.subtasks.length > 0 && (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                handleToggleSubtasksVisibility(e);
              }} 
              className="rounded-full text-on-surface-variant-light dark:text-white hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 transition-opacity flex items-center justify-center h-8 w-8"
              aria-label={areSubtasksHidden ? 'Show subtasks' : 'Hide subtasks'}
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