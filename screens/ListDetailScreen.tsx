import React, { useState, useMemo, useRef, useLayoutEffect, useEffect } from 'react';
import { ArrowLeft, Check, Plus } from 'lucide-react';
import { useStore } from '../context/AppContext';
import type { Task, SubTask, ListRole } from '../types';
import TaskItem from '../components/TaskItem';
import QuickAddTaskItem from '../components/QuickAddTaskItem';
import { bringTaskBack } from '../components/feed/bringTaskBack';
import { taskHints } from '../utils/titleHints';
import { badgeShape, People } from '../components/feed/ui';
import { showSnack } from '../components/feed/snackbar';
import { useLingering } from '../components/feed/motion';
import { logger } from '../utils/logger';
import { feedTone } from '../utils/listColors';
import { getAppSettings } from '../utils/appSettings';
import { saveScrollPosition, getScrollPosition } from '../utils/scrollPosition';
import { getToday, getTomorrow, isPlainDueSatisfiedByCompletions } from '../utils/dateUtils';

interface ListDetailScreenProps {
  listId: string;
  onBack: () => void;
  onEditTask: (task: Task) => void;
  onEditSubtask?: (subtask: SubTask, taskId: string) => void;
}

/** 'today' and 'tomorrow' in words, other days as 'dec 24'. */
const dayLabel = (date: string) => date === getToday() ? 'today' : date === getTomorrow() ? 'tomorrow'
  : new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase();

const ListDetailScreen: React.FC<ListDetailScreenProps> = ({ listId, onBack, onEditTask, onEditSubtask }) => {
  const { lists, getTasksByList, deleteTask, updateTask, addTask, toggleTaskCompletion, toggleSubtaskCompletion, deleteSubtask, addSubtask, updateSubtaskOrder, user, getListRole } = useStore();
  const [filter, setFilter] = useState<'active' | 'completed'>('active');
  const [isAdding, setIsAdding] = useState(false);
  const [quickAddKey, setQuickAddKey] = useState(0);
  const [listRole, setListRole] = useState<ListRole | null | undefined>(undefined); // undefined = loading, null = not a collaborator
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const handleToggleCompletion = (taskId: string) => {
    const t = tasks.find((x) => x.id === taskId);
    if (!t) return;
    const today = getToday();
    // A tick belongs to the day it is made on; a task planned ahead keeps its day, so that the tick can be taken back.
    const day = t.repeat ? today
      : isDone(t) ? [...t.completedOn].sort().pop()!
      : t.dueDate > today ? t.dueDate : today;
    toggleTaskCompletion(taskId, day).catch(error => {
      logger.error('Failed to toggle a task', error, 'ListDetailScreen');
      showSnack('could not save the change');
    });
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
  
  // Repeating tasks are always active in this view.
  const isDone = (task: Task) => !task.repeat && isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn);
  const doneIds = new Set(tasks.filter(isDone).map(task => task.id));
  const lingering = useLingering(tasks.map(task => task.id), id => doneIds.has(id), listId, 750);
  const openCount = tasks.length - doneIds.size;
  const filteredTasks = useMemo(
    () => tasks.filter(task => filter === 'completed' ? isDone(task) : !isDone(task) || lingering.has(task.id)),
    [tasks, filter, lingering]);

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

  const handleQuickAddSave = async (title: string) => {
    await addTask({
        title,
        listId,
        dueDate: getToday(),
        repeat: null,
        carryOver: getAppSettings().carryForward,
    });
    // Force React to create a new QuickAddTaskItem instance with clean state
    setQuickAddKey(prev => prev + 1);
  };

  const handleBringBack = async (id: string) => {
    await bringTaskBack(id, getToday(), tasks, updateTask);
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

  const tone = feedTone(list.color);
  const people = (list.sharedWithAvatars ?? []).map(person => person.userId === user?.id ? { ...person, avatarUrl: user?.picture } : person);
  const isAddingHere = isAdding && filter === 'active';

  return (
    <div className="desktop-panel desktop-list-detail flex flex-col h-full bg-surface-light dark:bg-surface-dark">
      <header className="flex items-center p-2">
        <button type="button" onClick={onBack} className="fd-icon" aria-label="back"><ArrowLeft size={24} aria-hidden="true" /></button>
      </header>

      <div ref={scrollContainerRef} data-list-detail-scroll className="flex-grow overflow-y-auto px-4 pb-28">
        <section className={`${tone} fd-list-hero`}>
          <span className={`fd-shape fd-num ${openCount ? badgeShape(list.id) : 'shape-burst'}`} aria-hidden="true">{openCount}</span>
          <div className="min-w-0">
            <h1 className="fd-title user-text">{list.name}</h1>
            <p className="fd-sub flex items-center">
              {[openCount ? `${openCount} open` : tasks.length ? 'all done' : 'no tasks yet', isShared && 'shared'].filter(Boolean).join(', ')}
              {people.some(person => person.userId !== user?.id) && <People people={people} title="people with access" />}
            </p>
          </div>
        </section>

        <div className="fd-switch my-3" role="group" aria-label="show tasks">
          {(['active', 'completed'] as const).map(value => (
            <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>
          ))}
        </div>

        {filteredTasks.length > 0 || isAddingHere ? (
          <div ref={tasksContainerRef} className={`${tone} task-list-container`}>
            {filteredTasks.map((task, i) => (
              <div key={task.id} className="fd-slot">
                <TaskItem
                  task={task}
                  list={list}
                  dateLabel={task.repeat ? undefined : dayLabel(task.dueDate)}
                  isFirst={i === 0}
                  isLast={i === filteredTasks.length - 1 && !isAddingHere}
                  isCompletedOverride={doneIds.has(task.id) || (!!task.repeat && task.completedOn.includes(getToday()))}
                  onEdit={canManageTasks ? onEditTask : undefined}
                  onUpdate={canManageTasks ? updateTask : undefined}
                  onDelete={canDeleteTasks ? deleteTask : undefined}
                  onToggle={canToggleCompletion ? () => handleToggleCompletion(task.id) : undefined}
                  onToggleSubtask={canManageTasks ? (taskId, subtaskId, date) => {
                    const dateToUse = date || new Date().toISOString().split('T')[0];
                    toggleSubtaskCompletion(taskId, subtaskId, dateToUse);
                  } : undefined}
                  onDeleteSubtask={canDeleteTasks ? (taskId, subtaskId) => deleteSubtask(taskId, subtaskId) : undefined}
                  onUpdateSubtaskOrder={canManageTasks ? (taskId, reorderedSubtasks) => updateSubtaskOrder(taskId, reorderedSubtasks) : undefined}
                  onEditSubtask={canManageTasks ? onEditSubtask : undefined}
                  onAddSubtask={canManageTasks ? (taskId, title) => addSubtask(taskId, { title, details: '', carryOver: true, repeat: null }) : undefined}
                />
              </div>
            ))}
            {isAddingHere && (
              <div className="fd-slot">
                <QuickAddTaskItem key={quickAddKey} onSave={handleQuickAddSave} onDone={() => setIsAdding(false)}
                  hintsFor={title => taskHints(title, tasks, listId)} onBringBack={handleBringBack} />
              </div>
            )}
          </div>
        ) : (
          <div className="fd-empty">
            <span className="fd-shape shape-flower"><Check size={36} aria-hidden="true" /></span>
            {filter === 'active' ? 'nothing open here' : 'nothing done yet'}
          </div>
        )}
      </div>
      {!isAdding && filter === 'active' && canManageTasks && (
        <button type="button" onClick={handleFabClick} aria-label="add new task"
          className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-6 h-14 pl-4 pr-5 rounded-2xl shadow-lg flex items-center gap-3 font-medium bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark active:scale-95 transition-transform">
          <Plus size={24} aria-hidden="true" />
          <span>add task</span>
        </button>
      )}
    </div>
  );
};

export default ListDetailScreen;
