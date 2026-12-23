import React, { useState, useMemo, useRef, useLayoutEffect, useEffect } from 'react';
import { useStore } from '../context/AppContext';
import type { Task, SubTask, ListRole } from '../types';
import TaskItem from '../components/TaskItem';
import QuickAddTaskItem from '../components/QuickAddTaskItem';
import { migrateOldColorFormat } from '../utils/listColors';
import { getAppSettings } from '../utils/appSettings';
import { saveScrollPosition, getScrollPosition } from '../utils/scrollPosition';
import { isPlainDueSatisfiedByCompletions } from '../utils/dateUtils';

interface ListDetailScreenProps {
  listId: string;
  onBack: () => void;
  onEditTask: (task: Task) => void;
  onEditSubtask?: (subtask: SubTask, taskId: string) => void;
}

const DeleteTaskDialog = ({
    isOpen,
    onClose,
    onConfirm,
    taskName,
} : {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
    taskName?: string;
}) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in">
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">delete task?</h2>
                <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    are you sure you want to permanently delete &quot;<span className="user-text">{taskName}</span>&quot;? this action cannot be undone.
                </p>
                <div className="flex justify-end space-x-3 pt-4">
                    <button onClick={onClose} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple">cancel</button>
                    <button onClick={onConfirm} className="px-6 py-2 rounded-full font-medium bg-error-light dark:bg-error-dark text-on-error-light dark:text-on-error-dark hover:opacity-90 transition-opacity ripple">
                        delete
                    </button>
                </div>
            </div>
        </div>
    );
};

const ListDetailScreen: React.FC<ListDetailScreenProps> = ({ listId, onBack, onEditTask, onEditSubtask }) => {
  const { lists, getTasksByList, deleteTask, addTask, toggleTaskCompletion, toggleSubtaskCompletion, deleteSubtask, updateSubtaskOrder, user, getListRole } = useStore();
  const [filter, setFilter] = useState<'active' | 'completed'>('active');
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [quickAddKey, setQuickAddKey] = useState(0);
  const [justToggledTaskId, setJustToggledTaskId] = useState<string | null>(null);
  const [listRole, setListRole] = useState<ListRole | null | undefined>(undefined); // undefined = loading, null = not a collaborator
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleToggleCompletion = (taskId: string) => {
    const t = tasks.find((x) => x.id === taskId);
    if (t) {
      setJustToggledTaskId(taskId);
      toggleTaskCompletion(taskId, t.dueDate);
      setTimeout(() => setJustToggledTaskId(null), 550);
    }
  };

  const list = useMemo(() => lists.find(l => l.id === listId), [lists, listId]);

  useEffect(() => {
    if (!listId || !user?.id) {
      setListRole(undefined);
      return;
    }
    getListRole(listId, user.id).then((role) => setListRole(role ?? null));
  }, [listId, user?.id, getListRole]);

  const isOwner = useMemo(() => !!list && !!user?.id && (list.ownerId === user.id || list.userId === user.id), [list, user?.id]);
  const canManageTasks = useMemo(() => isOwner || listRole === 'admin' || listRole === 'edit', [isOwner, listRole]);
  // Toggling task completion shares the same permissions as general task management
  const canToggleCompletion = canManageTasks;
  const canDeleteTasks = useMemo(() => isOwner || listRole === 'edit', [isOwner, listRole]);
  const isShared = useMemo(() => !!list && !!user?.id && !isOwner, [list, user?.id, isOwner]);
  const tasks = useMemo(() => {
    // Sort tasks by position before filtering
    return getTasksByList(listId).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }, [getTasksByList, listId]);
  
  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      // Non-repeating tasks are completed if their due date is in completedOn.
      const isCompleted =
        !task.repeat && isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn);
      
      if (filter === 'completed') {
        return isCompleted;
      } else { // 'active'
        // Repeating tasks are always considered active in this view.
        return task.repeat ? true : !isCompleted;
      }
    });
  }, [tasks, filter]);
  
  // FLIP анимация для плавного перемещения задач при изменении статуса
  const taskPositionsRef = useRef<Map<string, { index: number; top: number }>>(new Map());
  const tasksContainerRef = useRef<HTMLDivElement>(null);
  
  useLayoutEffect(() => {
    if (!tasksContainerRef.current) return;
    
    const taskElements = tasksContainerRef.current.querySelectorAll('[data-task-id]');
    
    // Сохраняем текущие позиции перед обновлением
    const currentPositions = new Map<string, { index: number; top: number }>();
    taskElements.forEach((element, index) => {
      const taskId = (element as HTMLElement).dataset.taskId;
      if (!taskId) return;
      const rect = element.getBoundingClientRect();
      currentPositions.set(taskId, { index, top: rect.top });
    });
    
    // Применяем FLIP анимацию для перемещенных задач
    taskElements.forEach((element) => {
      const taskId = (element as HTMLElement).dataset.taskId;
      if (!taskId) return;
      
      const previous = taskPositionsRef.current.get(taskId);
      const current = currentPositions.get(taskId);
      
      if (previous && current && previous.index !== current.index) {
        // Задача переместилась - применяем FLIP анимацию
        const deltaY = current.top - previous.top;
        
        if (Math.abs(deltaY) > 1) {
          const htmlElement = element as HTMLElement;
          // Сохраняем текущую позицию
          const fromY = previous.top;
          const toY = current.top;
          
          // Устанавливаем начальную позицию (Invert)
          htmlElement.style.transform = `translateY(${fromY - toY}px)`;
          htmlElement.style.transition = 'none';
          
          // Применяем финальную позицию (Play)
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              htmlElement.style.transform = '';
              htmlElement.style.transition = 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)';
            });
          });
        }
      }
    });
    
    // Обновляем сохраненные позиции
    taskPositionsRef.current = currentPositions;
  }, [filteredTasks]);

  const handleDeleteRequest = (taskId: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (task) {
        setTaskToDelete(task);
    }
  };

  const handleConfirmDelete = async () => {
    if (taskToDelete) {
        await deleteTask(taskToDelete.id);
        setTaskToDelete(null);
    }
  };

  const handleQuickAddSave = async (title: string) => {
    const today = new Date().toISOString().split('T')[0];
    await addTask({
        title,
        listId,
        dueDate: today,
        repeat: null,
        carryOver: getAppSettings().carryForward,
    }, { quickAdd: true });
    // Force React to create a new QuickAddTaskItem instance with clean state
    setQuickAddKey(prev => prev + 1);
  };

  const handleFabClick = () => {
    setIsAdding(true);
    setTimeout(() => {
        scrollContainerRef.current?.scrollTo({
            top: scrollContainerRef.current.scrollHeight,
            behavior: 'smooth'
        });
    }, 100);
  };

  // Save and restore scroll position
  useEffect(() => {
    const viewKey = `listDetail-${listId}`;
    
    // Restore scroll position on mount
    const savedPosition = getScrollPosition(viewKey);
    if (savedPosition && scrollContainerRef.current) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = savedPosition.scrollTop;
            if (savedPosition.scrollLeft !== undefined) {
              scrollContainerRef.current.scrollLeft = savedPosition.scrollLeft;
            }
          }
        });
      });
    }

    // Save scroll position on scroll (with debounce)
    let scrollTimeout: number | null = null;
    const handleScroll = () => {
      if (scrollTimeout !== null) {
        clearTimeout(scrollTimeout);
      }
      scrollTimeout = window.setTimeout(() => {
        if (scrollContainerRef.current) {
          saveScrollPosition(viewKey, {
            scrollTop: scrollContainerRef.current.scrollTop,
            scrollLeft: scrollContainerRef.current.scrollLeft || 0,
          });
        }
      }, 100);
    };

    const container = scrollContainerRef.current;
    if (container) {
      container.addEventListener('scroll', handleScroll, { passive: true });
    }

    return () => {
      if (container) {
        container.removeEventListener('scroll', handleScroll);
      }
      if (scrollTimeout !== null) {
        clearTimeout(scrollTimeout);
      }
    };
  }, [listId]);

  if (!list) {
    return (
      <div className="p-4 text-on-surface-light dark:text-on-surface-dark">
        <p>List not found.</p>
        <button onClick={onBack}>Go Back</button>
      </div>
    );
  }

  // Migrate old color format to new one if needed
  const migratedColors = migrateOldColorFormat(list.color, list.textColor);
  const displayTextColor = migratedColors.textColor;

  return (
    <div className="desktop-panel desktop-list-detail flex flex-col h-full bg-surface-light dark:bg-surface-dark">
      <header className="flex items-center p-2 border-b border-outline-light/20 dark:border-outline-dark/20">
        <button onClick={onBack} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-on-surface-light dark:text-on-surface-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h2 className={`text-title-large ml-2 font-medium user-text ${displayTextColor}`}>{list.name}</h2>
        {isShared && (
          <span className="ml-2 px-2 py-0.5 rounded-full text-label-small bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark">
            Shared
          </span>
        )}
      </header>
      
      <div className="p-4">
        <div className="bg-surface-variant-light dark:bg-surface-variant-dark rounded-xl p-1 flex space-x-1 mb-4">
            <button onClick={() => setFilter('active')} className={`w-1/2 py-2 rounded-lg text-sm font-semibold transition-colors ${filter === 'active' ? 'bg-surface-light dark:bg-surface-dark text-primary-light dark:text-primary-dark shadow' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>
                Active
            </button>
            <button onClick={() => setFilter('completed')} className={`w-1/2 py-2 rounded-lg text-sm font-semibold transition-colors ${filter === 'completed' ? 'bg-surface-light dark:bg-surface-dark text-primary-light dark:text-primary-dark shadow' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>
                Completed
            </button>
        </div>
      </div>
      
      <div ref={scrollContainerRef} data-list-detail-scroll className="flex-grow overflow-y-auto px-4 pb-24">
         {filteredTasks.length > 0 || (isAdding && filter === 'active') ? (
            <div ref={tasksContainerRef} className="divide-y divide-outline-light/20 dark:divide-outline-dark/20 task-list-container">
              {filteredTasks.map(task => (
                <TaskItem
                  key={task.id}
                  dataTaskId={task.id}
                  task={task}
                  list={list ?? null}
                  onEdit={canManageTasks ? onEditTask : undefined}
                  onDelete={canDeleteTasks ? handleDeleteRequest : undefined}
                  onToggle={canToggleCompletion ? () => handleToggleCompletion(task.id) : undefined}
                  onToggleSubtask={canManageTasks ? (taskId, subtaskId, date) => {
                    const dateToUse = date || new Date().toISOString().split('T')[0];
                    toggleSubtaskCompletion(taskId, subtaskId, dateToUse);
                  } : undefined}
                  onDeleteSubtask={canDeleteTasks ? (taskId, subtaskId) => deleteSubtask(taskId, subtaskId) : undefined}
                  onUpdateSubtaskOrder={canManageTasks ? (taskId, reorderedSubtasks) => updateSubtaskOrder(taskId, reorderedSubtasks) : undefined}
                  onEditSubtask={canManageTasks ? onEditSubtask : undefined}
                  isCompletedOverride={filter === 'completed'}
                  draggable={false}
                  onDragStart={() => {}}
                  onDragEnter={() => {}}
                  onDragEnd={() => {}}
                  onDrop={() => {}}
                  isBeingDragged={false}
                  justToggledTaskId={justToggledTaskId}
                />
              ))}
              {isAdding && filter === 'active' && (
                <QuickAddTaskItem
                    key={quickAddKey}
                    onSave={handleQuickAddSave}
                    onDone={() => setIsAdding(false)}
                />
              )}
            </div>
         ) : (
             <div className="text-center text-on-surface-variant-light dark:text-on-surface-variant-dark py-16">
                 <svg xmlns="http://www.w3.org/2000/svg" className="mx-auto h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                 </svg>
                 <p className="mt-4 text-title-medium font-semibold text-on-surface-light dark:text-on-surface-dark">
                    {filter === 'active' ? 'No active tasks' : 'No completed tasks'}
                 </p>
                 <p className="text-body-medium">
                    {filter === 'active' ? 'Add a new task or enjoy your break!' : 'Complete some tasks to see them here.'}
                 </p>
             </div>
         )}
      </div>
       {!isAdding && filter === 'active' && canManageTasks && (
            <button
                onClick={handleFabClick}
                className="fixed bottom-6 right-6 h-14 px-4 bg-primary-container-light dark:bg-primary-container-dark rounded-2xl shadow-lg flex items-center space-x-3 text-on-primary-container-light dark:text-on-primary-container-dark transform active:scale-95 transition-transform z-20 ripple text-label-large"
                aria-label="Add new task"
            >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                </svg>
                <span>Add task</span>
            </button>
       )}
      <DeleteTaskDialog
        isOpen={!!taskToDelete}
        onClose={() => setTaskToDelete(null)}
        onConfirm={handleConfirmDelete}
        taskName={taskToDelete?.title}
      />
    </div>
  );
};

export default ListDetailScreen;
