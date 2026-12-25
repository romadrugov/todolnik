import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { logger } from '../utils/logger';
import type { TitleHint } from '../utils/titleHints';
import TitleHints from './TitleHints';

interface QuickAddTaskItemProps {
  onSave: (title: string) => Promise<void>;
  onDone: () => void;
  placeholder?: string;
  /** Opens the full form with the text typed so far. */
  onMore?: (title: string) => void;
  /** Finished ones of a similar name, and what brings one of them back. */
  hintsFor?: (title: string) => TitleHint[];
  onBringBack?: (id: string) => Promise<void>;
}

const QuickAddTaskItem: React.FC<QuickAddTaskItemProps> = ({ onSave, onDone, placeholder = 'new task, then enter', onMore, hintsFor, onBringBack }) => {
  const [title, setTitle] = useState('');
  const [active, setActive] = useState(-1);
  const hints = onBringBack && hintsFor ? hintsFor(title) : [];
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
      
      // Clear input immediately to avoid flash of previous title when parent remounts
      // (next line would briefly show the saved title otherwise)
      setTitle('');
      
      // Maintain focus throughout the operation (helps keep keyboard open on iOS)
      if (saveSource === 'enter' && inputRef.current) {
        inputRef.current.focus();
      }
      
      try {
        await onSave(titleToSave);
        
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

  const bringBack = async (id: string) => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    const typed = title;
    setTitle('');
    setActive(-1);
    try {
      await onBringBack?.(id);
    } catch (error) {
      logger.error('Failed to bring back', error, 'QuickAddTaskItem');
      setTitle(typed);
    }
    isSavingRef.current = false;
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
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      // Arrows walk over the finished ones and, before the first of them, the field itself.
      const stops = [-1, ...hints.flatMap((hint, i) => hint.isOpen ? [] : [i])];
      if (stops.length < 2) return;
      e.preventDefault();
      setActive(stops[(stops.indexOf(active) + (e.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length]);
    } else if (e.key === 'Enter' && hints[active]) {
      e.preventDefault();
      e.stopPropagation();
      void bringBack(hints[active].id);
    } else if (e.key === 'Enter') {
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

  return (<>
    <div ref={containerRef} className="fd-quick flex items-center gap-3 min-h-[60px]">
      <div className="w-7 h-7 flex-shrink-0 rounded-full border-2 border-dashed border-current opacity-40" />
      <div className="flex-grow min-w-0 flex items-center gap-2">
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => { setTitle(e.target.value); setActive(-1); }}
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
          placeholder={placeholder}
          className="flex-grow min-w-0 bg-transparent focus:outline-none text-base text-current placeholder:text-current placeholder:opacity-60"
        />
        {onMore && (
          <button
            type="button"
            className="fd-icon"
            aria-label="more options"
            title="more options"
            // The field must not blur: that would save the text before the form opens.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              shouldCloseRef.current = true;
              onDone();
              onMore(title.trim());
            }}
          >
            <SlidersHorizontal size={20} aria-hidden="true" />
          </button>
        )}
        <button
          ref={closeButtonRef}
          onClick={handleClose}
          onMouseDown={(e) => {
            // Предотвращаем blur при клике на крестик
            e.preventDefault();
          }}
          className="fd-icon"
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
    <TitleHints hints={hints} active={active} onPick={id => void bringBack(id)} />
  </>);
};

export default QuickAddTaskItem;
