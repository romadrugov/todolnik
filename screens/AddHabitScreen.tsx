import React, { useState, useRef, useEffect } from 'react';
import Calendar from '../components/Calendar';
import { healthConnect, metricAllowed } from '../utils/healthConnect';
import { getToday } from '../utils/dateUtils';
import { Activity } from 'lucide-react';
import type { HabitType, HabitApproach, HabitGoalType, HealthHabitMetric } from '../types';
import { listColorOptions } from '../utils/listColors';
import { useStore } from '../context/AppContext';
import { logger } from '../utils/logger';

interface AddHabitScreenProps {
  onDone: () => void;
  habitToEdit?: Partial<import('../types').Habit> | null;
}

const AddHabitScreen: React.FC<AddHabitScreenProps> = ({ onDone, habitToEdit }) => {
  const { addHabit, updateHabit, habits } = useStore();
  const [isSaving, setIsSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [habitType, setHabitType] = useState<HabitType>('do');
  const [approach, setApproach] = useState<HabitApproach>('yes_no');
  const [dailyCount, setDailyCount] = useState(1);
  const [unit, setUnit] = useState('');
  const [goalType, setGoalType] = useState<HabitGoalType>('quantity');
  const [goalTarget, setGoalTarget] = useState(1);
  const [goalUnit, setGoalUnit] = useState('');
  const [healthMetric, setHealthMetric] = useState<HealthHabitMetric | ''>('');
  const [volumeMl, setVolumeMl] = useState('250');
  const [saveError, setSaveError] = useState('');
  const automatic = healthMetric === 'steps' || healthMetric === 'distance';
  const selectMetric = (metric: HealthHabitMetric | '') => {
    setHealthMetric(metric);
    if (metric === 'steps' || metric === 'distance') {
      setHabitType('do'); setApproach('goal'); setGoalType('quantity');
      setGoalUnit(metric === 'steps' ? 'steps' : 'km');
      if (healthMetric !== metric) setGoalTarget(metric === 'steps' ? 10000 : 5);
    } else if (metric === 'water') {
      setHabitType('do');
      if (approach === 'goal' && goalType === 'time') { setApproach('yes_no'); setDailyCount(1); }
    }
  };

  const [selectedColor, setSelectedColor] = useState(listColorOptions[0]);
  const [challengeMode, setChallengeMode] = useState(false);
  const [challengeDays, setChallengeDays] = useState(30);
  const [resetChallengeOnFailure, setResetChallengeOnFailure] = useState(false);
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [showDateCalendar, setShowDateCalendar] = useState(false);
  
  const titleInputRef = useRef<HTMLInputElement>(null);
  const detailsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const unitTextareaRef = useRef<HTMLTextAreaElement>(null);
  const goalUnitTextareaRef = useRef<HTMLTextAreaElement>(null);
  const datePickerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const timeGoalSliderRef = useRef<HTMLInputElement>(null);
  const [isDarkMode, setIsDarkMode] = useState(() => document.documentElement.classList.contains('dark'));
  const previousHabitIdRef = useRef<string | null | undefined>(null);

  // Initialize form fields from habitToEdit when editing
  useEffect(() => {
    const currentHabitId = habitToEdit?.id;
    const isEditingExistingHabit = habitToEdit && habitToEdit.id;
    const habitChanged = previousHabitIdRef.current !== currentHabitId;
    
    // Only initialize if habit changed or if this is the first render
    if (!habitChanged && previousHabitIdRef.current !== null) {
      previousHabitIdRef.current = currentHabitId;
      return;
    }
    
    if (isEditingExistingHabit) {
      // Editing existing habit - populate fields from habitToEdit
      setTitle(habitToEdit.title || '');
      setDetails(habitToEdit.details || '');
      setHabitType(habitToEdit.type || 'do');
      setApproach(habitToEdit.approach || 'yes_no');
      setDailyCount(habitToEdit.dailyCount || 1);
      setUnit(habitToEdit.unit || '');
      setGoalType(habitToEdit.goalType || 'quantity');
      setGoalTarget(habitToEdit.goalTarget || 1);
      setGoalUnit(habitToEdit.goalUnit || '');
      setHealthMetric(habitToEdit.healthConnect?.metric || '');
      setVolumeMl(String(habitToEdit.healthConnect?.volumeMl ?? 250));
      setChallengeMode(habitToEdit.challengeMode || false);
      setChallengeDays(habitToEdit.challengeDays || 30);
      setResetChallengeOnFailure(habitToEdit.resetChallengeOnFailure || false);
      setStartDate(habitToEdit.startDate || new Date().toISOString().split('T')[0]);
      
      // Find matching color from listColorOptions
      if (habitToEdit.color && habitToEdit.textColor) {
        const matchingColor = listColorOptions.find(
          option => option.color === habitToEdit.color && option.textColor === habitToEdit.textColor
        );
        if (matchingColor) {
          setSelectedColor(matchingColor);
        } else {
          // If exact match not found, try to find by color only
          const colorMatch = listColorOptions.find(option => option.color === habitToEdit.color);
          if (colorMatch) {
            setSelectedColor(colorMatch);
          }
        }
      }
    } else {
      // Creating new habit - use default values
      // habitToEdit might be null, undefined, or an object without id (e.g., { startDate: '...' })
      const defaultStartDate = habitToEdit?.startDate || new Date().toISOString().split('T')[0];
      
      // Only reset fields if habit changed (to avoid clearing user input when habitToEdit is the same)
      if (habitChanged) {
        setTitle('');
        setDetails('');
        setHabitType('do');
        setApproach('yes_no');
        setDailyCount(1);
        setUnit('');
        setGoalType('quantity');
        setGoalTarget(1);
        setGoalUnit('');
        setHealthMetric('');
        setVolumeMl('250');
        setSelectedColor(listColorOptions[0]);
        setChallengeMode(false);
        setChallengeDays(30);
      }
      setStartDate(defaultStartDate);
    }
    
    previousHabitIdRef.current = currentHabitId;
  }, [habitToEdit]); // Re-run when habitToEdit changes

  // Auto-focus on title input when screen opens (only for new habits)
  useEffect(() => {
    if (titleInputRef.current && !title && !habitToEdit?.id) {
      setTimeout(() => {
        titleInputRef.current?.focus({ preventScroll: true });
      }, 100);
    }
  }, [habitToEdit?.id]);

  // Handle click outside date picker
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(event.target as Node)) {
        setIsDatePickerOpen(false);
        setShowDateCalendar(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-resize textarea
  useEffect(() => {
    if (detailsTextareaRef.current) {
      const textarea = detailsTextareaRef.current;
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [details]);

  // Auto-resize unit textarea
  useEffect(() => {
    if (unitTextareaRef.current) {
      const textarea = unitTextareaRef.current;
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [unit]);

  // Update slider background when challengeDays or theme changes
  useEffect(() => {
    if (sliderRef.current) {
      const percentage = ((challengeDays - 1) / 364) * 100;
      sliderRef.current.style.background = isDarkMode
        ? `linear-gradient(to right, #D0BCFF 0%, #D0BCFF ${percentage}%, #2B2930 ${percentage}%, #2B2930 100%)`
        : `linear-gradient(to right, #6750A4 0%, #6750A4 ${percentage}%, #49454F ${percentage}%, #49454F 100%)`;
    }
  }, [challengeDays, isDarkMode]);

  // Update time goal slider background when goalTarget or theme changes
  useEffect(() => {
    if (timeGoalSliderRef.current) {
      const percentage = ((goalTarget - 1) / 599) * 100;
      timeGoalSliderRef.current.style.background = isDarkMode
        ? `linear-gradient(to right, #D0BCFF 0%, #D0BCFF ${percentage}%, #2B2930 ${percentage}%, #2B2930 100%)`
        : `linear-gradient(to right, #6750A4 0%, #6750A4 ${percentage}%, #49454F ${percentage}%, #49454F 100%)`;
    }
  }, [goalTarget, isDarkMode]);

  // Auto-resize goal unit textarea
  useEffect(() => {
    if (goalUnitTextareaRef.current) {
      const textarea = goalUnitTextareaRef.current;
      textarea.style.height = 'auto';
      textarea.style.height = `${textarea.scrollHeight}px`;
    }
  }, [goalUnit]);

  // Listen for theme changes
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });
    return () => observer.disconnect();
  }, []);

  // Format date for display
  const getDateDisplayText = () => {
    // Parse date string in local time to avoid timezone issues
    const [year, month, day] = startDate.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateOnly = new Date(date);
    dateOnly.setHours(0, 0, 0, 0);
    
    const isToday = dateOnly.getTime() === today.getTime();
    const isTomorrow = dateOnly.getTime() === tomorrow.getTime();
    
    if (isToday) return 'today';
    if (isTomorrow) return 'tomorrow';
    
    return date.toLocaleDateString('en-US', { 
      weekday: 'short', 
      month: 'short', 
      day: 'numeric' 
    }).toLowerCase();
  };

  const handleTodayClick = () => {
    const today = new Date().toISOString().split('T')[0];
    setStartDate(today);
    setIsDatePickerOpen(false);
  };

  const handleTomorrowClick = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setStartDate(tomorrow.toISOString().split('T')[0]);
    setIsDatePickerOpen(false);
  };

  const handleOtherClick = () => {
    setShowDateCalendar(true);
  };

  const handleDateSelect = (date: string) => {
    setStartDate(date);
    setIsDatePickerOpen(false);
    setShowDateCalendar(false);
  };

  const handleDecreaseDailyCount = () => {
    if (dailyCount > 1) {
      setDailyCount(dailyCount - 1);
    }
  };

  const handleIncreaseDailyCount = () => {
    if (dailyCount < 10) {
      setDailyCount(dailyCount + 1);
    }
  };

  const handleDecreaseGoalTarget = () => {
    if (goalTarget > 1) {
      setGoalTarget(goalTarget - 1);
    }
  };

  const handleIncreaseGoalTarget = () => {
    if (goalTarget < (healthMetric === 'steps' ? 100000 : 10000)) {
      setGoalTarget(goalTarget + 1);
    }
  };


  const handleSave = async () => {
    if (!title.trim()) {
      // Highlight title field or show error
      return;
    }

    setSaveError('');
    if (healthMetric === 'water' && (!Number.isFinite(Number(volumeMl)) || Number(volumeMl) < 1 || Number(volumeMl) > 5000)) {
      setSaveError('Enter a valid volume per unit (1–5000 ml).'); return;
    }
    if (automatic && (!Number.isFinite(goalTarget) || goalTarget <= 0)) { setSaveError('Enter a valid daily goal.'); return; }
    setIsSaving(true);

    try {
      if (healthMetric) {
        const status = await healthConnect.getStatus();
        if (status.availability === 'available' && !metricAllowed(status, healthMetric)) {
          const permission = await healthConnect.requestAccess({ metric: healthMetric });
          if (!metricAllowed(permission, healthMetric)) {
            setSaveError('Health Connect access was not granted. Allow access or turn off the integration.');
            setIsSaving(false); return;
          }
        }
      }
      const healthConfig = healthMetric ? {
        metric: healthMetric,
        sinceDate: habitToEdit?.healthConnect?.metric === healthMetric ? habitToEdit.healthConnect.sinceDate : getToday(),
        ...(healthMetric === 'water' ? { volumeMl: Number(volumeMl) } : {}),
      } : habitToEdit?.healthConnect ? null : undefined;
      const habitData = {
        title: title.trim(),
        healthConnect: healthConfig,
        details: details.trim() || undefined,
        type: habitType,
        approach: approach, // Now supports both 'do' and 'avoid' with all approaches
        // Fields for yes_no approach (only for 'do' type)
        dailyCount: habitType === 'do' && approach === 'yes_no' ? dailyCount : undefined,
        unit: habitType === 'do' && approach === 'yes_no' && dailyCount >= 2 ? (unit.trim() || undefined) : undefined,
        // Fields for goal approach (for both 'do' and 'avoid' types)
        goalType: approach === 'goal' ? goalType : undefined,
        goalTarget: approach === 'goal' ? goalTarget : undefined,
        goalUnit: approach === 'goal' ? (goalType === 'quantity' ? (goalUnit.trim() || undefined) : 'min') : undefined,
        color: selectedColor.color,
        textColor: selectedColor.textColor,
        challengeMode,
        challengeDays: challengeMode ? challengeDays : undefined,
        resetChallengeOnFailure: challengeMode ? resetChallengeOnFailure : undefined,
        startDate,
      };

      if (habitToEdit?.id) {
        // Update existing habit
        await updateHabit({
          ...habitToEdit,
          ...habits.find(h => h.id === habitToEdit.id),
          ...habitData,
          id: habitToEdit.id,
          completedOn: habits.find(h => h.id === habitToEdit.id)?.completedOn || habitToEdit.completedOn || [],
          position: habitToEdit.position ?? 0,
        } as import('../types').Habit);
        logger.debug('Habit updated successfully', undefined, 'AddHabitScreen');
      } else {
        // Create new habit
        await addHabit(habitData);
        logger.debug('Habit created successfully', undefined, 'AddHabitScreen');
      }

      onDone();
    } catch (error) {
      logger.error('Failed to save habit', error, 'AddHabitScreen');
      setIsSaving(false);
      setSaveError('Could not save habit. Try again.');
    }
  };

  return (
    <div className="fixed inset-0 flex flex-col bg-surface-light dark:bg-surface-dark overflow-hidden">
      <header className="flex-shrink-0 flex items-center justify-between px-3 py-2">
        <button 
          onClick={onDone} 
          className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple z-10 flex-shrink-0"
        >
          <svg 
            xmlns="http://www.w3.org/2000/svg" 
            className="h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
            fill="none" 
            viewBox="0 0 24 24" 
            stroke="currentColor" 
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12l7.5-7.5M21 12H3" />
          </svg>
        </button>
      </header>
      
      <div 
        ref={scrollContainerRef}
        className="flex-grow overflow-y-auto px-4 min-h-0 pb-32"
      >
        <div className="space-y-4">
          {/* Title Input */}
          <input
            ref={titleInputRef}
            type="text"
            placeholder="habit name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full text-headline-small text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark focus:outline-none bg-transparent"
          />
          
          {/* Details Input */}
          <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
              viewBox="0 -960 960 960" 
              fill="currentColor"
            >
              <path d="M120-240v-80h720v80H120Zm0-200v-80h720v80H120Zm0-200v-80h720v80H120Z" />
            </svg>
            <textarea
              ref={detailsTextareaRef}
              placeholder="add notes or details..."
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="w-full text-body-large text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark bg-transparent focus:outline-none resize-none overflow-y-hidden"
              rows={1}
            />
          </div>

          {/* Start Date Picker */}
          <div className="flex items-center space-x-3" ref={datePickerRef}>
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
              viewBox="0 -960 960 960" 
              fill="currentColor"
            >
              <path d="M200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T800-720v560q0 33-23.5 56.5T720-80H200Zm0-80h520v-400H200v400Zm0-480v-80h520v80H200Zm280 240q-17 0-28.5-11.5T440-440q0-17 11.5-28.5T480-480q17 0 28.5 11.5T520-440q0 17-11.5 28.5T480-400Zm-160 0q-17 0-28.5-11.5T280-440q0-17 11.5-28.5T320-480q17 0 28.5 11.5T360-440q0 17-11.5 28.5T320-400Zm320 0q-17 0-28.5-11.5T600-440q0-17 11.5-28.5T640-480q17 0 28.5 11.5T680-440q0 17-11.5 28.5T640-400ZM480-240q-17 0-28.5-11.5T440-280q0-17 11.5-28.5T480-320q17 0 28.5 11.5T520-280q0 17-11.5 28.5T480-240Zm-160 0q-17 0-28.5-11.5T280-280q0-17 11.5-28.5T320-320q17 0 28.5 11.5T360-280q0 17-11.5 28.5T320-240Zm320 0q-17 0-28.5-11.5T600-280q0-17 11.5-28.5T640-320q17 0 28.5 11.5T680-280q0 17-11.5 28.5T640-240Z" />
            </svg>
            <div className="relative flex-1">
              <button
                type="button"
                onClick={() => {
                  setIsDatePickerOpen(!isDatePickerOpen);
                  if (!isDatePickerOpen) {
                    setShowDateCalendar(false);
                  }
                }}
                className="w-full flex items-center justify-between pl-4 pr-5 py-3 rounded-xl hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark active:bg-surface-container-high-light dark:active:bg-surface-container-high-dark"
                style={{
                  WebkitTapHighlightColor: 'transparent',
                  outline: 'none',
                  backgroundColor: document.documentElement.classList.contains('dark') ? '#2B2930' : '#F3EDF7',
                  transition: 'none'
                }}
              >
                <span className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">
                  {getDateDisplayText()}
                </span>
                <svg 
                  xmlns="http://www.w3.org/2000/svg" 
                  className={`h-5 w-5 text-on-surface-variant-light dark:text-on-surface-variant-dark transition-transform duration-200 ${isDatePickerOpen ? 'rotate-180' : ''}`} 
                  viewBox="0 0 20 20" 
                  fill="currentColor"
                >
                  <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
              </button>
              {isDatePickerOpen && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-surface-light dark:bg-surface-dark rounded-2xl shadow-lg ring-1 ring-black/5 dark:ring-white/5 z-20 p-4 space-y-3 animate-scale-in">
                  {!showDateCalendar ? (
                    <>
                      {/* Quick date options */}
                      <div className="grid grid-cols-1 gap-2">
                        <button
                          type="button"
                          onClick={handleTodayClick}
                          className="w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark"
                        >
                          today
                        </button>
                        <button
                          type="button"
                          onClick={handleTomorrowClick}
                          className="w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark"
                        >
                          tomorrow
                        </button>
                        <button
                          type="button"
                          onClick={handleOtherClick}
                          className="w-full text-left px-4 py-3 rounded-xl text-body-large font-medium transition-colors bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark"
                        >
                          other
                        </button>
                      </div>
                    </>
                  ) : (
                    <Calendar 
                      selectedDate={startDate} 
                      onDateChange={(date) => {
                        handleDateSelect(date);
                      }}
                      embedded={true}
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Habit Type Selection */}
          <div className="flex items-center space-x-3">
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
              viewBox="0 -960 960 960" 
              fill="currentColor"
            >
              <path d="m438-240 226-226-58-58-169 169-84-84-57 57 142 142ZM240-80q-33 0-56.5-23.5T160-160v-640q0-33 23.5-56.5T240-880h320l240 240v480q0 33-23.5 56.5T720-80H240Zm280-520v-200H240v640h480v-440H520ZM240-800v200-200 640-640Z"/>
            </svg>
            <div className="flex-1 flex gap-2">
              <button
                type="button"
                onClick={() => setHabitType('do')}
                className={`flex-1 px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                  habitType === 'do'
                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                }`}
              >
                do
              </button>
              <button
                type="button"
                onClick={() => { setHabitType('avoid'); setHealthMetric(''); }}
                className={`flex-1 px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                  habitType === 'avoid'
                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                }`}
              >
                avoid
              </button>
            </div>
          </div>

          {/* Approach Selection - Check, Quantity, Time (for both 'do' and 'avoid' types) */}
          <div className="flex items-center space-x-3">
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
              viewBox="0 -960 960 960" 
              fill="currentColor"
            >
              <path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z"/>
            </svg>
            <div className="flex-1 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setApproach('yes_no');
                  if (automatic) setHealthMetric('');
                }}
                className={`flex-1 px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                  approach === 'yes_no'
                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                }`}
              >
                check
              </button>
              <button
                type="button"
                onClick={() => {
                  setApproach('goal');
                  setGoalType('quantity');
                }}
                className={`flex-1 px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                  approach === 'goal' && goalType === 'quantity'
                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                }`}
              >
                quantity
              </button>
              <button
                type="button"
                onClick={() => {
                  setApproach('goal');
                  setGoalType('time');
                  setHealthMetric('');
                }}
                className={`flex-1 px-4 py-3 rounded-xl text-body-large font-medium transition-colors ${
                  approach === 'goal' && goalType === 'time'
                    ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                    : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                }`}
              >
                time
              </button>
            </div>
          </div>

          {habitType === 'do' && (
            <div className="space-y-2 pl-8">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="habit-health" className="flex items-center gap-2 text-body-large text-on-surface-light dark:text-on-surface-dark">
                  <Activity className="w-5 h-5" aria-hidden="true"/> Health Connect
                </label>
                <select id="habit-health" value={healthMetric} onChange={e => selectMetric(e.target.value as HealthHabitMetric | '')}
                  className="rounded-xl px-3 py-2 bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark">
                  <option value="">Off</option><option value="water">Hydration</option><option value="steps">Steps</option><option value="distance">Distance</option>
                </select>
              </div>
              {healthMetric === 'water' && (
                <div className="flex items-center justify-between gap-2 text-body-medium text-on-surface-light dark:text-on-surface-dark">
                  <label htmlFor="water-volume">Volume per unit</label>
                  <input id="water-volume" type="number" min="1" max="5000" value={volumeMl} onChange={e => setVolumeMl(e.target.value)} className="w-24 p-2 rounded-xl bg-surface-container-light dark:bg-surface-container-dark text-right" />
                  <span>ml</span>
                </div>
              )}
              {healthMetric && <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark">
                {healthMetric === 'water' ? 'New marks for today are sent to Health Connect from Android; undo removes Todolnik entries. Old marks are not exported.' : 'Automatically read daily totals from Android and sync them to your Todolnik account.'}
              </p>}
            </div>
          )}
          {saveError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{saveError}</p>}

          {/* Daily Count (only for 'do' type with 'yes_no' approach) - not for 'avoid' */}
          {habitType === 'do' && approach === 'yes_no' && (
            <div className="flex items-center space-x-3">
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                viewBox="0 -960 960 960" 
                fill="currentColor"
              >
                <path d="M120-200v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Zm0-160v-80h720v80H120Z"/>
              </svg>
              <div className="flex-1 flex items-center space-x-3">
                <button
                  type="button"
                  onClick={handleDecreaseDailyCount}
                  disabled={dailyCount <= 1}
                  className="w-10 h-10 rounded-full bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4" />
                  </svg>
                </button>
                <span className="text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark min-w-[2rem] text-center">
                  {dailyCount}
                </span>
                <button
                  type="button"
                  onClick={handleIncreaseDailyCount}
                  disabled={dailyCount >= 10}
                  className="w-10 h-10 rounded-full bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                  </svg>
                </button>
                <span className="text-body-large text-on-surface-variant-light dark:text-on-surface-variant-dark ml-2">
                  per day
                </span>
              </div>
            </div>
          )}

          {/* Unit Input (only for 'do' type with dailyCount >= 2 and yes_no approach) */}
          {habitType === 'do' && approach === 'yes_no' && dailyCount >= 2 && (
            <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                viewBox="0 -960 960 960" 
                fill="currentColor"
              >
                <path d="M280-600v-80h560v80H280Zm0 160v-80h560v80H280Zm0 160v-80h560v80H280ZM160-600q-17 0-28.5-11.5T120-640q0-17 11.5-28.5T160-680q17 0 28.5 11.5T200-640q0 17-11.5 28.5T160-600Zm0 160q-17 0-28.5-11.5T120-480q0-17 11.5-28.5T160-520q17 0 28.5 11.5T200-480q0 17-11.5 28.5T160-440Zm0 160q-17 0-28.5-11.5T120-320q0-17 11.5-28.5T160-360q17 0 28.5 11.5T200-320q0 17-11.5 28.5T160-280Z"/>
              </svg>
              <textarea
                ref={unitTextareaRef}
                placeholder="Unit name (optional, e.g., glasses, times, cups)..."
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full text-body-large text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark bg-transparent focus:outline-none resize-none overflow-y-hidden"
                rows={1}
              />
            </div>
          )}

          {/* Quantity Goal Target (for both 'do' and 'avoid' types with 'goal' approach and 'quantity' goal type) */}
          {approach === 'goal' && goalType === 'quantity' && (
            <div className="flex items-center space-x-3">
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                viewBox="0 -960 960 960" 
                fill="currentColor"
              >
                <path d="M440-120v-240h80v80h320v80H520v80h-80Zm-320-80v-80h240v80H120Zm160-160v-80H120v-80h160v-80h80v240h-80Zm160-80v-80h400v80H440Zm160-160v-240h80v80h160v80H680v80h-80Zm-480-80v-80h400v80H120Z"/>
              </svg>
              <div className="flex-1 flex items-center space-x-3">
                <button
                  type="button"
                  onClick={handleDecreaseGoalTarget}
                  disabled={goalTarget <= 1}
                  className="w-10 h-10 rounded-full bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4" />
                  </svg>
                </button>
                <input
                  type="number"
                  min="1"
                  max={healthMetric === 'steps' ? 100000 : 10000}
                  value={goalTarget}
                  onChange={(e) => {
                    const value = parseInt(e.target.value, 10);
                    if (!isNaN(value) && value >= 1 && value <= (healthMetric === 'steps' ? 100000 : 10000)) {
                      setGoalTarget(value);
                    } else if (e.target.value === '') {
                      // Allow empty input temporarily
                      setGoalTarget(1);
                    }
                  }}
                  onBlur={(e) => {
                    const value = parseInt(e.target.value, 10);
                    if (isNaN(value) || value < 1) {
                      setGoalTarget(1);
                    } else if (value > (healthMetric === 'steps' ? 100000 : 10000)) {
                      setGoalTarget(healthMetric === 'steps' ? 100000 : 10000);
                    }
                  }}
                  className="text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark text-center bg-transparent focus:outline-none focus:ring-2 focus:ring-primary-light dark:focus:ring-primary-dark rounded-lg px-2 py-1 w-20"
                />
                <button
                  type="button"
                  onClick={handleIncreaseGoalTarget}
                  disabled={goalTarget >= (healthMetric === 'steps' ? 100000 : 10000)}
                  className="w-10 h-10 rounded-full bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark transition-colors"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {/* Quantity Goal Unit Input (for both 'do' and 'avoid' types with 'goal' approach and 'quantity' goal type) */}
          {approach === 'goal' && goalType === 'quantity' && (
            <div className="flex items-center space-x-3 text-on-surface-variant-light dark:text-on-surface-variant-dark">
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                viewBox="0 -960 960 960" 
                fill="currentColor"
              >
                <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h168q13-36 43.5-58t68.5-22q38 0 68.5 22t43.5 58h168q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm80-80h280v-80H280v80Zm0-160h400v-80H280v80Zm0-160h400v-80H280v80Zm200-190q13 0 21.5-8.5T510-820q0-13-8.5-21.5T480-850q-13 0-21.5 8.5T450-820q0 13 8.5 21.5T480-790ZM200-200v-560 560Z"/>
              </svg>
              <textarea
                ref={goalUnitTextareaRef}
                placeholder="Unit name (e.g., pages, glasses, cups)..."
                readOnly={automatic}
                value={goalUnit}
                onChange={(e) => setGoalUnit(e.target.value)}
                className="w-full text-body-large text-on-surface-light dark:text-on-surface-dark placeholder-on-surface-variant-light dark:placeholder-on-surface-variant-dark bg-transparent focus:outline-none resize-none overflow-y-hidden"
                rows={1}
              />
            </div>
          )}

          {/* Time Goal (for both 'do' and 'avoid' types with 'goal' approach and 'time' goal type) */}
          {approach === 'goal' && goalType === 'time' && (
            <div className="space-y-3">
              {/* Time templates */}
              <div className="flex items-center space-x-3">
                <svg 
                  xmlns="http://www.w3.org/2000/svg" 
                  className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                  viewBox="0 -960 960 960" 
                  fill="currentColor"
                >
                  <path d="m612-292 56-56-148-148v-184h-80v216l172 172ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-400Zm0 320q133 0 226.5-93.5T800-480q0-133-93.5-226.5T480-800q-133 0-226.5 93.5T160-480q0 133 93.5 226.5T480-160Z"/>
                </svg>
                <div className="flex-1 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-hide" style={{
                  scrollbarWidth: 'thin',
                  scrollbarColor: 'transparent transparent'
                }}>
                  <style>{`
                    .scrollbar-hide::-webkit-scrollbar {
                      height: 4px;
                    }
                    .scrollbar-hide::-webkit-scrollbar-track {
                      background: transparent;
                    }
                    .scrollbar-hide::-webkit-scrollbar-thumb {
                      background-color: rgba(0, 0, 0, 0.2);
                      border-radius: 2px;
                    }
                    .dark .scrollbar-hide::-webkit-scrollbar-thumb {
                      background-color: rgba(255, 255, 255, 0.2);
                    }
                  `}</style>
                  <div className="flex items-center space-x-2 min-w-max">
                    {[5, 10, 15, 30, 45, 60, 90, 120].map((minutes) => (
                      <button
                        key={minutes}
                        type="button"
                        onClick={() => setGoalTarget(minutes)}
                        className={`px-4 py-2 rounded-xl text-body-medium font-medium transition-colors whitespace-nowrap flex-shrink-0 ${
                          goalTarget === minutes
                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                            : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                        }`}
                        style={{ WebkitTapHighlightColor: 'transparent' }}
                      >
                        {minutes} {minutes === 1 ? 'min' : 'min'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              
              {/* Custom Slider */}
              <div className="px-3 py-2">
                <div className="relative">
                  {/* Minutes counter above slider */}
                  <div className="text-center mb-2">
                    <span className="text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark">
                      {goalTarget} {goalTarget === 1 ? 'minute' : 'minutes'}
                    </span>
                  </div>
                  
                  {/* Slider */}
                  <div className="relative flex items-center py-2">
                    <input
                      ref={timeGoalSliderRef}
                      type="range"
                      min="1"
                      max="600"
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(parseInt(e.target.value, 10))}
                      className="w-full h-1 rounded-full appearance-none cursor-pointer time-goal-slider"
                      style={{
                        WebkitTapHighlightColor: 'transparent',
                        background: isDarkMode
                          ? `linear-gradient(to right, #D0BCFF 0%, #D0BCFF ${((goalTarget - 1) / 599) * 100}%, #2B2930 ${((goalTarget - 1) / 599) * 100}%, #2B2930 100%)`
                          : `linear-gradient(to right, #6750A4 0%, #6750A4 ${((goalTarget - 1) / 599) * 100}%, #49454F ${((goalTarget - 1) / 599) * 100}%, #49454F 100%)`
                      }}
                    />
                    <style>{`
                      .time-goal-slider {
                        margin: 0;
                        padding: 0;
                      }
                      .time-goal-slider::-webkit-slider-thumb {
                        appearance: none;
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        background: #6750A4;
                        cursor: pointer;
                        border: 2px solid #FFFBFE;
                        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
                        transition: background 0.2s;
                        margin-top: -8px;
                      }
                      .dark .time-goal-slider::-webkit-slider-thumb {
                        background: #D0BCFF;
                        border-color: #1C1B1F;
                      }
                      .time-goal-slider::-moz-range-thumb {
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        background: #6750A4;
                        cursor: pointer;
                        border: 2px solid #FFFBFE;
                        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
                        transition: background 0.2s;
                      }
                      .dark .time-goal-slider::-moz-range-thumb {
                        background: #D0BCFF;
                        border-color: #1C1B1F;
                      }
                      .time-goal-slider::-webkit-slider-runnable-track {
                        height: 4px;
                        border-radius: 2px;
                      }
                      .time-goal-slider::-moz-range-track {
                        height: 4px;
                        border-radius: 2px;
                        background: transparent;
                      }
                    `}</style>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Challenge Mode */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                viewBox="0 -960 960 960" 
                fill="currentColor"
              >
                <path d="M280-120v-80h160v-124q-49-11-87.5-41.5T296-442q-75-9-125.5-65.5T120-640v-40q0-33 23.5-56.5T200-760h80v-80h400v80h80q33 0 56.5 23.5T840-680v40q0 76-50.5 132.5T664-442q-18 46-56.5 76.5T520-324v124h160v80H280Zm0-408v-152h-80v40q0 38 22 68.5t58 43.5Zm200 128q50 0 85-35t35-85v-240H360v240q0 50 35 85t85 35Zm200-128q36-13 58-43.5t22-68.5v-40h-80v152Zm-200-52Z"/>
              </svg>
              <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">
                challenge mode
              </span>
            </div>
            <button
              type="button"
              onClick={() => setChallengeMode(!challengeMode)}
              style={{
                WebkitTapHighlightColor: 'transparent',
                backgroundColor: challengeMode 
                  ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                  : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                transition: 'none'
              }}
              className={`relative inline-flex h-6 w-11 items-center rounded-full`}
              role="switch"
              aria-checked={challengeMode}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${challengeMode ? 'translate-x-5' : 'translate-x-1'}`}
              />
            </button>
          </div>

          {/* Challenge Days (only if challenge mode is enabled) */}
          {challengeMode && (
            <div className="space-y-3">
              <div className="flex items-center space-x-3">
                <svg 
                  xmlns="http://www.w3.org/2000/svg" 
                  className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                  viewBox="0 -960 960 960" 
                  fill="currentColor"
                >
                  <path d="M560-240v-80h160v80H560Zm0-160v-80h160v80H560ZM200-80q-33 0-56.5-23.5T120-160v-560q0-33 23.5-56.5T200-800h40v-80h80v80h320v-80h80v80h40q33 0 56.5 23.5T840-720v560q0 33-23.5 56.5T760-80H200Zm0-80h560v-400H200v400Zm0-480h560v-80H200v80Zm0 0v-80 80Z"/>
                </svg>
                <div className="flex-1 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-hide" style={{
                  scrollbarWidth: 'thin',
                  scrollbarColor: 'transparent transparent'
                }}>
                  <style>{`
                    .scrollbar-hide::-webkit-scrollbar {
                      height: 4px;
                    }
                    .scrollbar-hide::-webkit-scrollbar-track {
                      background: transparent;
                    }
                    .scrollbar-hide::-webkit-scrollbar-thumb {
                      background-color: rgba(0, 0, 0, 0.2);
                      border-radius: 2px;
                    }
                    .dark .scrollbar-hide::-webkit-scrollbar-thumb {
                      background-color: rgba(255, 255, 255, 0.2);
                    }
                  `}</style>
                  <div className="flex items-center space-x-2 min-w-max">
                    {[7, 14, 21, 30, 60, 90, 100, 180, 365].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setChallengeDays(days)}
                        className={`px-4 py-2 rounded-xl text-body-medium font-medium transition-colors whitespace-nowrap flex-shrink-0 ${
                          challengeDays === days
                            ? 'bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark'
                            : 'bg-surface-container-light dark:bg-surface-container-dark text-on-surface-light dark:text-on-surface-dark hover:bg-surface-container-high-light dark:hover:bg-surface-container-high-dark'
                        }`}
                        style={{ WebkitTapHighlightColor: 'transparent' }}
                      >
                        {days} {days === 1 ? 'day' : 'days'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              
              {/* Custom Slider */}
              <div className="py-2">
                <div className="flex items-center">
                  <div className="flex items-center space-x-3 flex-1">
                    <div className="w-5 h-5 flex-shrink-0"></div>
                    <div className="flex-1">
                      {/* Days counter above slider */}
                      <div className="text-center mb-2">
                        <span className="text-headline-small font-medium text-on-surface-light dark:text-on-surface-dark">
                          {challengeDays} {challengeDays === 1 ? 'day' : 'days'}
                        </span>
                      </div>
                      
                      {/* Slider */}
                      <div className="relative flex items-center py-2">
                    <input
                      ref={sliderRef}
                      type="range"
                      min="1"
                      max="365"
                      value={challengeDays}
                      onChange={(e) => setChallengeDays(parseInt(e.target.value, 10))}
                      className="w-full h-1 rounded-full appearance-none cursor-pointer challenge-slider"
                      style={{
                        WebkitTapHighlightColor: 'transparent',
                        background: isDarkMode
                          ? `linear-gradient(to right, #D0BCFF 0%, #D0BCFF ${((challengeDays - 1) / 364) * 100}%, #2B2930 ${((challengeDays - 1) / 364) * 100}%, #2B2930 100%)`
                          : `linear-gradient(to right, #6750A4 0%, #6750A4 ${((challengeDays - 1) / 364) * 100}%, #49454F ${((challengeDays - 1) / 364) * 100}%, #49454F 100%)`
                      }}
                    />
                    <style>{`
                      .challenge-slider {
                        margin: 0;
                        padding: 0;
                      }
                      .challenge-slider::-webkit-slider-thumb {
                        appearance: none;
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        background: #6750A4;
                        cursor: pointer;
                        border: 2px solid #FFFBFE;
                        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
                        transition: background 0.2s;
                        margin-top: -8px;
                      }
                      .dark .challenge-slider::-webkit-slider-thumb {
                        background: #D0BCFF;
                        border-color: #1C1B1F;
                      }
                      .challenge-slider::-moz-range-thumb {
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        background: #6750A4;
                        cursor: pointer;
                        border: 2px solid #FFFBFE;
                        box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
                        transition: background 0.2s;
                      }
                      .dark .challenge-slider::-moz-range-thumb {
                        background: #D0BCFF;
                        border-color: #1C1B1F;
                      }
                      .challenge-slider::-webkit-slider-runnable-track {
                        height: 4px;
                        border-radius: 2px;
                      }
                      .challenge-slider::-moz-range-track {
                        height: 4px;
                        border-radius: 2px;
                        background: transparent;
                      }
                    `}</style>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              
              {/* Reset Challenge on Failure Toggle */}
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <svg 
                    xmlns="http://www.w3.org/2000/svg" 
                    className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
                    viewBox="0 -960 960 960" 
                    fill="currentColor"
                  >
                    <path d="M440-122q-121-15-200.5-105.5T160-440q0-66 26-126.5T260-672l57 57q-38 34-57.5 79T240-440q0 88 56 155.5T440-202v80Zm80 0v-80q88-15 144-82.5T720-440q0-100-70-170t-170-70h-3l44 44-56 56-140-140 140-140 56 56-44 44h3q134 0 227 93t93 227q0 121-79.5 211.5T520-122Z"/>
                  </svg>
                  <div className="flex-1">
                    <span className="text-body-large text-on-surface-light dark:text-on-surface-dark">
                      Reset on failure
                    </span>
                    <p className="text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark mt-0.5">
                      challenge will restart if you fail
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setResetChallengeOnFailure(!resetChallengeOnFailure)}
                  style={{
                    WebkitTapHighlightColor: 'transparent',
                    backgroundColor: resetChallengeOnFailure 
                      ? (document.documentElement.classList.contains('dark') ? '#D0BCFF' : '#6750A4')
                      : (document.documentElement.classList.contains('dark') ? '#49454F' : '#E7E0EC'),
                    transition: 'none'
                  }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full flex-shrink-0`}
                  role="switch"
                  aria-checked={resetChallengeOnFailure}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ${resetChallengeOnFailure ? 'translate-x-5' : 'translate-x-1'}`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* Color Selection - Last item before Save */}
          <div className="flex items-center space-x-3">
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              className="h-5 w-5 flex-shrink-0 text-on-surface-variant-light dark:text-on-surface-variant-dark" 
              viewBox="0 -960 960 960" 
              fill="currentColor"
            >
              <path d="M480-80q-137 0-228.5-94T160-408q0-100 79.5-217.5T480-880q161 137 240.5 254.5T800-408q0 140-91.5 234T480-80Zm0-80q104 0 172-70.5T720-408q0-73-60.5-165T480-774Q361-665 300.5-573T240-408q0 107 68 177.5T480-160Z"/>
            </svg>
            <div className="flex-1 overflow-x-auto pb-2 -mx-4 px-4 scrollbar-hide" style={{
              scrollbarWidth: 'thin',
              scrollbarColor: 'transparent transparent'
            }}>
              <style>{`
                .scrollbar-hide::-webkit-scrollbar {
                  height: 4px;
                }
                .scrollbar-hide::-webkit-scrollbar-track {
                  background: transparent;
                }
                .scrollbar-hide::-webkit-scrollbar-thumb {
                  background-color: rgba(0, 0, 0, 0.2);
                  border-radius: 2px;
                }
                .dark .scrollbar-hide::-webkit-scrollbar-thumb {
                  background-color: rgba(255, 255, 255, 0.2);
                }
              `}</style>
              <div className="flex items-center space-x-2 min-w-max py-1">
                {listColorOptions.map((colorOption) => (
                  <button
                    key={colorOption.color}
                    type="button"
                    onClick={() => setSelectedColor(colorOption)}
                    className={`w-8 h-8 rounded-full ${colorOption.color} border-2 flex-shrink-0 transition-all ${
                      selectedColor.color === colorOption.color
                        ? 'border-primary-light dark:border-primary-dark ring-2 ring-primary-light/30 dark:ring-primary-dark/30 scale-110'
                        : 'border-transparent hover:scale-105'
                    }`}
                    aria-label={`Select ${colorOption.color} color`}
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    {selectedColor.color === colorOption.color && (
                      <div className="w-full h-full flex items-center justify-center">
                        <svg xmlns="http://www.w3.org/2000/svg" className={`h-4 w-4 ${colorOption.textColor}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      
      <footer className="fixed left-0 right-0 bottom-0 z-20 p-4 pb-[max(1rem,env(unsafe-area-inset-bottom,0px))] bg-surface-light dark:bg-surface-dark border-t border-outline-light/20 dark:border-outline-dark/20">
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || !title.trim()}
          className="w-full p-4 rounded-full font-bold hover:opacity-90 focus:outline-none ripple bg-primary-light dark:bg-primary-dark text-on-primary-light dark:text-on-primary-dark disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            WebkitTapHighlightColor: 'transparent',
            transition: 'none'
          }}
        >
          {isSaving ? 'saving...' : 'save'}
        </button>
      </footer>
    </div>
  );
};

export default AddHabitScreen;
