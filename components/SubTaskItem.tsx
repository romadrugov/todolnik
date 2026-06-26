import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import type { SubTask } from '../types';

interface SubTaskItemProps {
  subtask: SubTask;
  onToggle: (subtaskId: string) => void;
  onDelete: (subtaskId: string) => void;
  onEdit?: (subtask: SubTask) => void;
  onMoveDate?: (subtask: SubTask) => void;
  currentDate?: string;
  isCompleted?: boolean;
  parentTaskDueDate?: string; // Parent task's dueDate for fallback
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>, subtask: SubTask) => void;
  onDragEnter?: (e: React.DragEvent<HTMLDivElement>, subtask: SubTask) => void;
  onDragEnd?: () => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
  isBeingDragged?: boolean;
}

const SubTaskItem: React.FC<SubTaskItemProps> = ({
  subtask,
  onToggle,
  onDelete,
  onEdit,
  onMoveDate,
  currentDate: _currentDate,
  isCompleted = false,
  parentTaskDueDate: _parentTaskDueDate,
  draggable = false,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
  isBeingDragged = false,
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  
  // Улучшенная система анимации для подзадач
  const [isCompleting, setIsCompleting] = useState(false);
  const [wasCompleted, setWasCompleted] = useState(isCompleted);
  const animationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isAnimatingRef = useRef(false);

  // Отслеживаем изменение статуса выполнения для анимации
  useLayoutEffect(() => {
    // Пропускаем первый рендер
    if (isCompleted === wasCompleted) {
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

    // Устанавливаем флаг анимации
    isAnimatingRef.current = true;
    setIsCompleting(true);
    setWasCompleted(isCompleted);

    // Убираем класс анимации после завершения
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
  }, [isCompleted, wasCompleted]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node) &&
          buttonRef.current && !buttonRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      // Use timeout to prevent immediate closing due to the same click that opened it
      setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 0);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAnimatingRef.current) {
      onToggle(subtask.id);
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDelete(subtask.id);
    setIsMenuOpen(false);
  };

  const handleMoveDate = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onMoveDate) {
      onMoveDate(subtask);
    }
    setIsMenuOpen(false);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (e.defaultPrevented) return;
    if (onEdit) {
      onEdit(subtask);
    }
  };

  return (
    <div 
      className={`flex items-start space-x-4 py-3 pl-10 transition-opacity duration-200 ease-in-out ${isBeingDragged ? 'opacity-40' : 'cursor-grab'}`}
      style={draggable ? {
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        touchAction: 'pan-y', // Allow vertical scrolling while enabling drag
      } : undefined}
      onClick={handleClick}
      draggable={draggable}
      onDragStart={draggable && onDragStart ? (e) => onDragStart(e, subtask) : undefined}
      onDragEnter={draggable && onDragEnter ? (e) => {
        e.preventDefault();
        onDragEnter(e, subtask);
      } : undefined}
      onDragOver={draggable ? (e) => {
        e.preventDefault();
        e.stopPropagation();
      } : undefined}
      onDragEnd={draggable && onDragEnd ? onDragEnd : undefined}
      onDrop={draggable && onDrop ? onDrop : undefined}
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
        onClick={handleToggle}
        className="mt-1 flex-shrink-0 disabled:cursor-not-allowed"
        disabled={isAnimatingRef.current}
        aria-label={isCompleted ? `mark subtask as incomplete: ${subtask.title}` : `mark subtask as complete: ${subtask.title}`}
      >
        {isCompleted ? (
          <div className={`w-6 h-6 rounded-full bg-primary-light dark:bg-white text-on-primary-light dark:text-surface-dark flex items-center justify-center task-checkbox ${isCompleting ? 'task-checkbox-completing' : ''}`}>
            <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 task-checkmark ${isCompleting ? 'task-checkmark-appearing' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
        ) : (
          <div className={`w-6 h-6 rounded-full border-2 border-outline-light dark:border-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors task-checkbox ${isCompleting ? 'task-checkbox-uncompleting' : ''}`} />
        )}
      </button>
      <div className="flex-grow pt-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <p className={`text-body-large task-text ${isCompleted ? 'task-text-completed' : 'task-text-active'} ${isCompleting ? 'task-text-transitioning' : ''}`}>
            {subtask.title}
          </p>
        </div>
        {subtask.details && (
          <p className="user-text text-body-medium text-on-surface-variant-light dark:text-white/80 whitespace-pre-line">
            {subtask.details}
          </p>
        )}
      </div>
      <div className="relative">
        <button
          ref={buttonRef}
          onClick={(e) => {
            e.stopPropagation();
            if (buttonRef.current) {
              const rect = buttonRef.current.getBoundingClientRect();
              setMenuPosition({
                top: rect.bottom + 4,
                left: rect.right - 160 // 160px = w-40
              });
            }
            setIsMenuOpen(prev => !prev);
          }}
          aria-label="more actions"
          className="p-2 -m-2 rounded-full text-on-surface-variant-light dark:text-white hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 focus-within:opacity-100 transition-opacity"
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
              {onMoveDate && (
                <button
                  onClick={handleMoveDate}
                  className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span>move to date</span>
                </button>
              )}
              <button
                onClick={handleDelete}
                className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-error-light dark:text-error-dark hover:bg-error-container-light/30 dark:hover:bg-error-container-dark/30 transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                <span>delete</span>
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
};

export default SubTaskItem;

