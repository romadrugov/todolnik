import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import type { SubTask, RepeatConfig } from '../types';
import { DayOfWeek } from '../types';
import { useStore } from '../context/AppContext';
import { isEqual } from 'lodash-es';
import Calendar from '../components/Calendar';

// Helper hook to measure the keyboard's intrusion into the viewport.
const useKeyboardOverlap = () => {
    const [overlap, setOverlap] = useState(0);

    useEffect(() => {
        const vv = window.visualViewport;
        if (!vv) return;

        const handleResize = () => {
            const layoutViewportHeight = window.innerHeight;
            const newOverlap = layoutViewportHeight - vv.height;
            setOverlap(newOverlap > 100 ? newOverlap : 0);
        };

        vv.addEventListener('resize', handleResize);
        handleResize();

        return () => vv.removeEventListener('resize', handleResize);
    }, []);

    return overlap;
};

const useElementHeight = (elementRef: React.RefObject<HTMLElement>) => {
    const [height, setHeight] = useState(0);

    useLayoutEffect(() => {
        const element = elementRef.current;
        if (!element) return;

        const observer = new ResizeObserver(() => {
            setHeight(element.offsetHeight);
        });

        observer.observe(element);
        setHeight(element.offsetHeight);

        return () => observer.disconnect();
    }, [elementRef]);

    return height;
};

interface EditSubtaskScreenProps {
  onDone: () => void;
  subtask: SubTask;
  taskId: string;
}

const ConfirmCloseDialog = ({
    isOpen,
    onClose,
    onConfirm,
} : {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 transition-opacity duration-300 ease-in-out">
            <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4 animate-scale-in">
                <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">discard changes?</h2>
                <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
                    you have unsaved changes. are you sure you want to discard them?
                </p>
                <div className="flex justify-end space-x-3 pt-4">
                    <button onClick={onClose} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple">keep editing</button>
                    <button onClick={onConfirm} className="px-6 py-2 rounded-full font-medium bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark hover:opacity-90 transition-opacity ripple">
                        discard
                    </button>
                </div>
            </div>
        </div>
    );
};

const EditSubtaskScreen: React.FC<EditSubtaskScreenProps> = ({ onDone, subtask, taskId }) => {
  const { updateSubtask, deleteSubtask, tasks } = useStore();
  
  const parentTask = tasks.find(t => t.id === taskId);
  const parentDueDate = parentTask?.dueDate || new Date().toISOString().split('T')[0];
  
  const [title, setTitle] = useState(subtask.title);
  const [details, setDetails] = useState(subtask.details || '');
  const [dueDate, setDueDate] = useState(subtask.dueDate || parentDueDate);
  const [repeatConfig, setRepeatConfig] = useState<RepeatConfig | null>(subtask.repeat || null);
  const [carryOverEnabled, setCarryOverEnabled] = useState(subtask.carryOver ?? true);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [activeRepeatView, setActiveRepeatView] = useState<'weekly' | 'monthly'>((subtask.repeat?.type || 'weekly') as 'weekly' | 'monthly');
  
  const [isDirty, setIsDirty] = useState(false);
  const [initialState, setInitialState] = useState<Record<string, any> | null>(null);
  const isInitializedRef = useRef(false);
  const pendingInitializationRef = useRef(false);
  const [isConfirmingClose, setIsConfirmingClose] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  
  const isNavigatingAway = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const detailsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const carryOverToggleRef = useRef<HTMLButtonElement>(null);

  const keyboardOverlap = useKeyboardOverlap();
  const footerHeight = useElementHeight(footerRef);

  useEffect(() => {
    // Reset initialization flags
    setInitialState(null);
    setIsDirty(false);
    isInitializedRef.current = false;
    pendingInitializationRef.current = true;
    
    setTitle(subtask.title);
    setDetails(subtask.details || '');
    setDueDate(subtask.dueDate || parentDueDate);
    setRepeatConfig(subtask.repeat || null);
    setCarryOverEnabled(subtask.carryOver ?? true);
    setActiveRepeatView((subtask.repeat?.type || 'weekly') as 'weekly' | 'monthly');
  }, [subtask, parentDueDate]);
  
  // Set initialState after all state updates are processed
  // This ensures initialState matches the actual current state
  useEffect(() => {
    // Only set initialState once after initialization, when it's null and we've initialized
    if (pendingInitializationRef.current && initialState === null && !isInitializedRef.current) {
      // Use a timeout to ensure all state updates from the initialization useEffect are batched
      const timeoutId = setTimeout(() => {
        // Double-check conditions to avoid race conditions
        if (pendingInitializationRef.current && initialState === null && !isInitializedRef.current) {
          const currentState = {
            title,
            details,
            dueDate,
            repeat: repeatConfig,
            carryOver: carryOverEnabled,
          };
          setInitialState(currentState);
          setIsDirty(false);
          isInitializedRef.current = true;
          pendingInitializationRef.current = false;
        }
      }, 50); // Small delay to let all effects complete
      
      return () => clearTimeout(timeoutId);
    }
  }, [title, details, dueDate, repeatConfig, carryOverEnabled, initialState]);

  // Check for unsaved changes
  // Use useLayoutEffect to ensure this runs after state updates but before paint
  useLayoutEffect(() => {
    // Don't check for changes until initialization is complete and initialState is set
    if (!isInitializedRef.current || initialState === null) {
      setIsDirty(false);
      return;
    }
    
    const currentState = { title, details, dueDate, repeat: repeatConfig, carryOver: carryOverEnabled };
    // A deep comparison is needed for the repeatConfig object.
    setIsDirty(!isEqual(initialState, currentState));
  }, [title, details, dueDate, repeatConfig, carryOverEnabled, initialState]);

  // Sync toggle switch styles with state to prevent disappearing on touch
  useEffect(() => {
    if (carryOverToggleRef.current) {
      const isDark = document.documentElement.classList.contains('dark');
      const bgColor = carryOverEnabled 
        ? (isDark ? '#D0BCFF' : '#6750A4')
        : (isDark ? '#49454F' : '#E7E0EC');
      carryOverToggleRef.current.style.setProperty('background-color', bgColor, 'important');
    }
  }, [carryOverEnabled]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);

  const handleRequestClose = () => {
    if (isDirty) {
      setIsConfirmingClose(true);
    } else {
      onDone();
    }
  };

  const handleConfirmClose = () => {
    setIsConfirmingClose(false);
    onDone();
  };

  const handleRepeatTypeChange = (type: 'weekly' | 'monthly') => {
    setActiveRepeatView(type);
    if (repeatConfig && repeatConfig.type !== type) {
        setRepeatConfig(null);
    }
  };

  const toggleWeeklyDay = (day: DayOfWeek) => {
    const currentDays = repeatConfig?.type === 'weekly' ? repeatConfig.days : [];
    const newDays = currentDays.includes(day)
        ? currentDays.filter(d => d !== day)
        : [...currentDays, day];
    
    if (newDays.length > 0) {
        setRepeatConfig({ type: 'weekly', days: newDays });
    } else {
        setRepeatConfig(null);
    }
  };
  
  const toggleMonthlyDay = (day: number) => {
    const currentDays = repeatConfig?.type === 'monthly' ? repeatConfig.days : [];
    const newDays = currentDays.includes(day)
        ? currentDays.filter(d => d !== day)
        : [...currentDays, day];

    if (newDays.length > 0) {
        setRepeatConfig({ type: 'monthly', days: newDays });
    } else {
        setRepeatConfig(null);
    }
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      alert('Please enter a title.');
      return;
    }
    
    isNavigatingAway.current = true;
    await updateSubtask(taskId, { 
      ...subtask, 
      title, 
      details: details || undefined,
      dueDate: dueDate !== parentDueDate ? dueDate : undefined,
      repeat: repeatConfig,
      carryOver: carryOverEnabled,
    });
    onDone();
  };

  const handleConfirmDelete = async () => {
    isNavigatingAway.current = true;
    await deleteSubtask(taskId, subtask.id);
    setIsDeleteDialogOpen(false);
    onDone();
  };

  return (
    <div className="relative flex flex-col h-full bg-surface-light dark:bg-surface-dark">
      <header className="flex-shrink-0 flex items-center justify-between p-2">
        <button onClick={handleRequestClose} className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
          </svg>
        </button>

        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setIsMenuOpen(prev => !prev)}
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple text-on-surface-light dark:text-on-surface-dark"
            aria-label="more actions"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/>
            </svg>
          </button>
          {isMenuOpen && (
            <div className="absolute right-0 top-full mt-1 w-48 bg-surface-light dark:bg-surface-variant-dark rounded-xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-20">
              <div className="py-1">
                <button
                  onClick={() => {
                    setIsDeleteDialogOpen(true);
                    setIsMenuOpen(false);
                  }}
                  className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-error-light dark:text-error-dark hover:bg-error-container-light/30 dark:hover:bg-error-container-dark/30 transition-colors"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  <span>delete</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </header>
      
      <div 
        className="flex-grow overflow-y-auto px-4"
        style={{ paddingBottom: `${footerHeight}px` }}
      >
        <div className="space-y-4">
          <input
            type="text"
            placeholder="Subtask title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full text-headline-small text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark focus:outline-none bg-transparent"
          />
          
          <div className="flex items-start space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 mt-1 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
            <textarea
              ref={detailsTextareaRef}
              placeholder="Add details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="w-full text-body-large text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark bg-transparent focus:outline-none resize-none overflow-y-hidden pt-1"
              rows={1}
            ></textarea>
          </div>

          {/* Date Picker */}
          <div className="relative">
            <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark cursor-pointer" onClick={() => setIsCalendarOpen(!isCalendarOpen)}>
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
              <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">
                {dueDate !== parentDueDate 
                  ? new Date(dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
                  : `Use task date (${new Date(parentDueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })})`
                }
              </span>
            </div>
            {isCalendarOpen && (
              <div className="absolute top-full left-0 right-0 z-10 mt-2">
                <Calendar selectedDate={dueDate} onDateChange={(date) => { setDueDate(date); setIsCalendarOpen(false); }} />
              </div>
            )}
          </div>

          {/* Carry Over */}
          <div className="flex items-center justify-between py-3">
            <div className="text-body-large text-on-surface-light dark:text-on-surface-dark">
              Carry forward if incomplete
            </div>
            <button
              ref={carryOverToggleRef}
              type="button"
              data-no-bg-change
              onClick={() => setCarryOverEnabled(prev => !prev)}
              onTouchStart={(e) => {
                e.preventDefault();
                const _target = e.currentTarget;
                const isDark = document.documentElement.classList.contains('dark');
                const bgColor = carryOverEnabled 
                  ? (isDark ? '#D0BCFF' : '#6750A4')
                  : (isDark ? '#49454F' : '#E7E0EC');
                _target.style.setProperty('background-color', bgColor, 'important');
              }}
              onTouchEnd={() => {
                // State will update after onClick, useEffect will sync
              }}
              onTouchCancel={(e) => {
                const _target = e.currentTarget;
                const isDark = document.documentElement.classList.contains('dark');
                const bgColor = carryOverEnabled 
                  ? (isDark ? '#D0BCFF' : '#6750A4')
                  : (isDark ? '#49454F' : '#E7E0EC');
                _target.style.setProperty('background-color', bgColor, 'important');
              }}
              style={{
                WebkitTapHighlightColor: 'transparent',
                backgroundColor: carryOverEnabled 
                  ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                  : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                transition: 'none'
              }}
              className={`relative inline-flex h-6 w-11 items-center rounded-full ${carryOverEnabled ? '' : ''}`}
              role="switch"
              aria-checked={carryOverEnabled}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${carryOverEnabled ? 'translate-x-5' : 'translate-x-1'}`}
              />
            </button>
          </div>
          <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
            When enabled, unfinished subtasks move to the next day automatically.
          </p>
          
          {/* Repeat Config */}
          <div className="space-y-3">
            <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 512 512" fill="currentColor">
                <path d="m65.86 341.591c6.028 6.462 5.676 16.588-.786 22.616-3.084 2.877-7.003 4.301-10.911 4.301-4.282 0-8.554-1.708-11.705-5.087-27.377-29.348-42.455-67.502-42.455-107.435 0-86.975 70.772-157.734 157.763-157.734h157.867l-31.644-31.645c-6.249-6.249-6.249-16.381 0-22.629 6.25-6.25 16.383-6.249 22.629 0l58.96 58.961c3.002 3.001 4.688 7.072 4.688 11.316-.001 4.244-1.688 8.314-4.689 11.315l-58.96 58.933c-3.124 3.123-7.219 4.684-11.313 4.685-4.097 0-8.192-1.563-11.317-4.689-6.248-6.251-6.245-16.383.005-22.63l31.628-31.613h-157.854c-69.344 0-125.759 56.402-125.759 125.73 0 31.801 12.022 62.202 33.853 85.605zm403.681-193.011c-6.028-6.463-16.154-6.813-22.616-.785s-6.813 16.153-.784 22.615c21.83 23.401 33.853 53.792 33.853 85.576 0 69.344-56.402 125.759-125.73 125.759h-157.867l31.615-31.616c6.249-6.249 6.249-16.381 0-22.629-6.248-6.25-16.381-6.25-22.629 0l-58.932 58.933c-6.248 6.248-6.249 16.377-.003 22.627l58.932 58.96c3.125 3.126 7.221 4.689 11.317 4.689 4.094 0 8.188-1.562 11.313-4.685 6.25-6.247 6.253-16.379.005-22.63l-31.631-31.646h157.879c86.975 0 157.734-70.772 157.734-157.763 0-39.915-15.078-78.059-42.456-107.405z" />
              </svg>
              <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">repeat</span>
            </div>
            <div className="pl-9">
              <div className="bg-surface-variant-light/50 dark:bg-surface-variant-dark/50 p-1 rounded-full flex space-x-1">
                <button onClick={() => handleRepeatTypeChange('weekly')} className={`w-1/2 text-center py-2 rounded-full font-semibold transition-colors ${activeRepeatView === 'weekly' ? 'bg-white dark:bg-surface-dark shadow text-primary-light dark:text-primary-dark' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>weekly</button>
                <button onClick={() => handleRepeatTypeChange('monthly')} className={`w-1/2 text-center py-2 rounded-full font-semibold transition-colors ${activeRepeatView === 'monthly' ? 'bg-white dark:bg-surface-dark shadow text-primary-light dark:text-primary-dark' : 'text-on-surface-variant-light dark:text-on-surface-variant-dark'}`}>monthly</button>
              </div>

              {activeRepeatView === 'weekly' && (
                <div className="mt-4 flex justify-between">
                  {[DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su].map(day => (
                    <button
                      key={day}
                      onClick={() => toggleWeeklyDay(day)}
                      className={`w-10 h-10 rounded-xl font-medium flex items-center justify-center transition-colors ${
                        repeatConfig?.type === 'weekly' && repeatConfig.days.includes(day) ? 'bg-primary-light text-on-primary-light dark:bg-primary-dark dark:text-on-primary-dark' : 'bg-surface-variant-light text-on-surface-variant-light dark:bg-surface-variant-dark dark:text-on-surface-variant-dark'
                      }`}
                    >
                      {String(day).toLowerCase()}
                    </button>
                  ))}
                </div>
              )}
              {activeRepeatView === 'monthly' && (
                <div className="grid grid-cols-7 gap-2 mt-4">
                  {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                    <button
                      key={day}
                      onClick={() => toggleMonthlyDay(day)}
                      className={`w-10 h-10 rounded-xl font-medium flex items-center justify-center transition-colors text-sm ${
                        repeatConfig?.type === 'monthly' && repeatConfig.days.includes(day) ? 'bg-primary-light text-on-primary-light dark:bg-primary-dark dark:text-on-primary-dark' : 'bg-surface-variant-light text-on-surface-variant-light dark:bg-surface-variant-dark dark:text-on-surface-variant-dark'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <footer
        ref={footerRef}
        className="absolute bottom-0 left-0 right-0 bg-surface-light dark:bg-surface-dark border-t border-outline-light/20 dark:border-outline-dark/20 p-4"
        style={{ paddingBottom: `max(1rem, ${keyboardOverlap}px)` }}
      >
        <button
          onClick={handleSubmit}
          disabled={!title.trim()}
          className="w-full py-3 px-6 rounded-full bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity ripple"
        >
          Save
        </button>
      </footer>

      <ConfirmCloseDialog
        isOpen={isConfirmingClose}
        onClose={() => setIsConfirmingClose(false)}
        onConfirm={handleConfirmClose}
      />

      {isDeleteDialogOpen && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-surface-light dark:bg-surface-dark rounded-3xl p-6 shadow-xl max-w-sm w-full space-y-4">
            <h2 className="text-headline-small text-on-surface-light dark:text-on-surface-dark">delete subtask?</h2>
            <p className="text-body-medium text-on-surface-variant-light dark:text-on-surface-variant-dark">
              are you sure you want to delete &quot;<span className="user-text">{subtask.title}</span>&quot;? this action cannot be undone.
            </p>
            <div className="flex justify-end space-x-3 pt-4">
              <button onClick={() => setIsDeleteDialogOpen(false)} className="px-4 py-2 rounded-full font-medium bg-transparent text-primary-light dark:text-primary-dark hover:bg-primary-light/10 dark:hover:bg-primary-dark/10 transition-colors ripple">cancel</button>
              <button onClick={handleConfirmDelete} className="px-6 py-2 rounded-full font-medium bg-error-container-light dark:bg-error-container-dark text-on-error-container-light dark:text-on-error-container-dark hover:opacity-90 transition-opacity ripple">
                delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EditSubtaskScreen;

