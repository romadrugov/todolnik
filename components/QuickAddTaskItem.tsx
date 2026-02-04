import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { logger } from '../utils/logger';

interface QuickAddTaskItemProps {
  onSave: (title: string) => Promise<void>;
  onDone: () => void;
}

const QuickAddTaskItem: React.FC<QuickAddTaskItemProps> = ({ onSave, onDone }) => {
  const [title, setTitle] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isSavingRef = useRef(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const shouldCloseRef = useRef(false);
  const saveSourceRef = useRef<'enter' | 'blur' | null>(null);

  // Use useLayoutEffect for immediate focus before paint - critical for iOS Safari
  useLayoutEffect(() => {
    // CRITICAL for iOS Safari: Focus immediately in layout phase
    // This runs synchronously before browser paint, which helps maintain keyboard
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

  useEffect(() => {
    // CRITICAL for iOS Safari: Use multiple focus attempts to ensure keyboard opens
    // iOS Safari requires aggressive focus handling for programmatic focus
    const focusInput = () => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    };
    
    // Additional focus attempts for iOS Safari after initial layout focus
    requestAnimationFrame(() => {
      focusInput();
      setTimeout(() => {
        focusInput();
        // One more attempt for iOS Safari
        setTimeout(() => {
          focusInput();
        }, 50);
      }, 0);
    });
    
    // Прокрутка к полю ввода с учетом клавиатуры
    setTimeout(() => {
      if (containerRef.current) {
        containerRef.current.scrollIntoView({ 
          behavior: 'smooth', 
          block: 'nearest',
          inline: 'nearest'
        });
        
        // Дополнительная прокрутка для мобильных устройств (учитывая клавиатуру)
        // Ждем немного, чтобы клавиатура успела появиться
        setTimeout(() => {
          if (inputRef.current) {
            const inputRect = inputRef.current.getBoundingClientRect();
            const viewportHeight = window.innerHeight;
            const keyboardHeight = viewportHeight * 0.4; // Примерная высота клавиатуры (40% экрана)
            
            // Если поле ввода находится слишком низко (может быть скрыто клавиатурой)
            if (inputRect.bottom > viewportHeight - keyboardHeight) {
              inputRef.current.scrollIntoView({ 
                behavior: 'smooth', 
                block: 'center',
                inline: 'nearest'
              });
            }
          }
        }, 300); // Даем время клавиатуре появиться
      }
    }, 100);
  }, []);

  const handleSave = async () => {
    if (title.trim() && !isSavingRef.current) {
      isSavingRef.current = true;
      const titleToSave = title.trim();
      const saveSource = saveSourceRef.current || 'enter';
      
      // CRITICAL for iOS Safari: Don't clear title immediately
      // Instead, keep the field focused and let the new component instance handle clearing
      // This prevents keyboard dismissal when the field becomes empty
      
      // Maintain focus throughout the operation
      if (saveSource === 'enter' && inputRef.current) {
        // Keep focus active during save operation
        inputRef.current.focus();
      }
      
      try {
        // Call onSave directly - don't wrap in requestAnimationFrame to avoid error handling issues
        await onSave(titleToSave);
        
        // Clear title AFTER successful save
        // The component will be remounted with new key, so state will be reset anyway
        // But we clear it here to prevent flash of old text if remount is delayed
        setTitle('');
        
        // Фокусируем поле только если сохранение было через Enter
        // При blur режим уже закрыт в handleBlur
        // Note: Component will be remounted, so focus in useEffect will handle it
        // But we still try to maintain focus here as a safety measure
        if (saveSource === 'enter') {
          // Aggressive focus restoration for iOS Safari
          // Multiple attempts with different delays to ensure keyboard stays open
          requestAnimationFrame(() => {
            inputRef.current?.focus();
            setTimeout(() => {
              inputRef.current?.focus();
              // One more attempt after a short delay for iOS Safari
              setTimeout(() => {
                inputRef.current?.focus();
              }, 50);
            }, 0);
          });
        }
        isSavingRef.current = false;
        saveSourceRef.current = null;
      } catch (error) {
        logger.error('Failed to save', error, 'QuickAddTaskItem');
        // Восстанавливаем текст при ошибке
        setTitle(titleToSave);
        // Restore focus on error
        requestAnimationFrame(() => {
          setTimeout(() => {
            inputRef.current?.focus();
          }, 0);
        });
        isSavingRef.current = false;
        saveSourceRef.current = null;
        // Show error to user - error is already handled here, don't re-throw
        // to avoid unhandled promise rejection since handleSave is called without await
        alert(error instanceof Error ? error.message : 'Failed to save. Please try again.');
      }
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    // Проверяем, был ли клик по крестику или внутри контейнера
    const relatedTarget = e.relatedTarget as HTMLElement;
    const wasClickOnClose = relatedTarget === closeButtonRef.current || 
                           closeButtonRef.current?.contains(relatedTarget);
    
    if (wasClickOnClose || shouldCloseRef.current) {
      // Если клик был по крестику - просто закрываем
      shouldCloseRef.current = false;
      return;
    }

    // Небольшая задержка, чтобы дать время другим событиям обработаться
    setTimeout(() => {
      if (title.trim() && !isSavingRef.current && !shouldCloseRef.current) {
        // Если есть текст - сохраняем через blur
        // Закрываем режим добавления СРАЗУ, чтобы предотвратить моргание новой строки
        saveSourceRef.current = 'blur';
        onDone(); // Закрываем сразу, до сохранения
        handleSave(); // Сохраняем в фоне
      } else if (!title.trim() && !shouldCloseRef.current) {
        // Если текста нет - закрываем
        onDone();
      }
    }, 150);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      saveSourceRef.current = 'enter';
      // CRITICAL: Maintain focus immediately to prevent iOS Safari keyboard dismissal
      // The input must stay focused during the save operation
      inputRef.current?.focus();
      handleSave();
    } else if (e.key === 'Escape') {
      onDone();
    }
  };

  const handleClose = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    shouldCloseRef.current = true;
    // Убираем фокус с input перед закрытием
    inputRef.current?.blur();
    onDone();
  };

  return (
    <div ref={containerRef} className="flex items-start space-x-4 py-3 group">
      <div className="mt-1 w-6 h-6 rounded-full border-2 border-dashed border-outline-light/50 dark:border-outline-dark/50" />
      <div className="flex-grow pt-0.5 flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          onClick={(_e) => {
            // CRITICAL for iOS Safari: Ensure focus on click to maintain keyboard
            // This helps when component is remounted after save
            if (inputRef.current && document.activeElement !== inputRef.current) {
              inputRef.current.focus();
            }
          }}
          onTouchStart={(_e) => {
            // CRITICAL for iOS Safari: Ensure focus on touch to maintain keyboard
            // This helps when component is remounted after save
            // Touch events are user gestures, so they can open keyboard on iOS
            if (inputRef.current && document.activeElement !== inputRef.current) {
              inputRef.current.focus();
            }
          }}
          placeholder="Type task name and press Enter"
          className="flex-grow bg-transparent focus:outline-none text-body-large text-on-surface-light dark:text-on-surface-dark placeholder:text-on-surface-variant-light dark:placeholder:text-on-surface-variant-dark"
        />
        <button
          ref={closeButtonRef}
          onClick={handleClose}
          onMouseDown={(e) => {
            // Предотвращаем blur при клике на крестик
            e.preventDefault();
          }}
          className="flex-shrink-0 w-6 h-6 rounded-full hover:bg-surface-variant-light dark:hover:bg-surface-variant-dark flex items-center justify-center text-on-surface-variant-light dark:text-on-surface-variant-dark transition-colors"
          aria-label="Close"
          type="button"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
};

export default QuickAddTaskItem;
