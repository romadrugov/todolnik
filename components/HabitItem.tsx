import { isAutomaticHealthHabit } from '../utils/healthHabits';
import { Activity, Check } from 'lucide-react';
import type { HabitCompletionAction } from '../utils/habitProgress';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import type { Habit, HabitView } from '../types';
import { getToday, getYesterday, toLocalISOString } from '../utils/dateUtils';
import QuantityGoalModal from './QuantityGoalModal';
import TimeGoalModal from './TimeGoalModal';
import RepeatChallengeModal from './RepeatChallengeModal';
import ExtendChallengeModal from './ExtendChallengeModal';
import ConfettiRain from './ConfettiRain';
import { HabitDisplayMenuItem } from './HabitDisplayMenu';
import { isHabitCompletedForDate } from '../utils/dailyHabitProgress';

interface HabitItemProps {
  habit: Habit;
  onToggle?: (habitId: string, date: string, index?: HabitCompletionAction) => void;
  onUpdateGoalProgress?: (habitId: string, date: string, progress: number) => void;
  onEdit?: (habit: Habit) => void;
  onDelete?: (habitId: string) => void;
  onUpdateHabit?: (habit: Habit) => Promise<void>;
  onArchiveHabit?: (habitId: string) => void;
  currentDate?: string;
  isExpanded?: boolean;
  onToggleExpanded?: () => void;
  habitView?: HabitView;
  onDisplay?: () => void;
  showCompletionMark?: boolean;
  /** The mixed home list owns spacing between its cards. */
  inMixedHome?: boolean;
}

const HabitItem: React.FC<HabitItemProps> = ({
  habit,
  onToggle,
  onUpdateGoalProgress,
  onEdit,
  onDelete,
  onUpdateHabit,
  onArchiveHabit,
  currentDate = getToday(),
  isExpanded = true,
  onToggleExpanded,
  habitView,
  onDisplay,
  showCompletionMark = false,
  inMixedHome = false,
}) => {
  const [isButtonPressed, setIsButtonPressed] = useState(false);
  const actionButtonRef = useRef<HTMLButtonElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [isQuantityModalOpen, setIsQuantityModalOpen] = useState(false);
  const [isTimeModalOpen, setIsTimeModalOpen] = useState(false);
  const [isRepeatModalOpen, setIsRepeatModalOpen] = useState(false);
  const [isExtendModalOpen, setIsExtendModalOpen] = useState(false);
  const [showConfettiRain, setShowConfettiRain] = useState(false);
  const prevChallengeCompletedRef = useRef<number | null>(null);

  const today = getToday();

  // Get current progress for goal-based habits
  const currentProgress = useMemo(() => {
    if (habit.approach === 'goal' && habit.currentProgress) {
      return habit.currentProgress[currentDate] || 0;
    }
    return 0;
  }, [habit.approach, habit.currentProgress, currentDate]);

  // Check if goal is completed for today
  // For Do habits: completed when progress >= goalTarget
  // For Avoid habits: completed when progress <= goalTarget (reached or under limit)
  const isGoalCompleted = useMemo(() => {
    if (habit.approach === 'goal' && habit.goalTarget) {
      if (habit.type === 'do') {
        return currentProgress >= habit.goalTarget;
      } else {
        // For Avoid habits: success if progress <= goalTarget (reached or under limit)
        // Only failure if progress > goalTarget (exceeded limit)
        return currentProgress <= habit.goalTarget;
      }
    }
    return false;
  }, [habit.approach, habit.goalTarget, habit.type, currentProgress]);
  
  // Check if limit is exceeded (only for Avoid habits)
  const isLimitExceeded = useMemo(() => {
    if (habit.type === 'avoid' && habit.approach === 'goal' && habit.goalTarget) {
      return currentProgress > habit.goalTarget;
    }
    return false;
  }, [habit.type, habit.approach, habit.goalTarget, currentProgress]);

  // For habits with dailyCount > 1, count how many times it was completed today
  // We store the date multiple times in completedOn array (once per completion)
  const completedOn = habit.completedOn || [];

  // For Avoid habits: completedOn stores SLIPS (failures), so day is successful if NOT in completedOn
  // For Do habits: completedOn stores completions, so day is completed if IN completedOn
  const completedCountToday = habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1
    ? completedOn.filter(date => date === currentDate).length
    : (completedOn.includes(currentDate) ? 1 : 0);

  // For Avoid habits: day is successful (completed) if NOT in completedOn AND it's not today
  // Today is not yet completed (will be completed tomorrow if no slip)
  // For Do habits: day is completed if IN completedOn
  const isCompletedToday = habit.type === 'avoid'
    ? currentDate !== today && !completedOn.includes(currentDate)  // Avoid: successful if NOT today AND NOT slipped
    : completedCountToday > 0;  // Do: completed if in completedOn

  // Helper function to check if a day is fully completed (all checkboxes checked)
  // For Avoid habits: day is successful if NOT in completedOn (no slip) AND not today
  // For Do habits: day is completed if IN completedOn
  const isDayFullyCompleted = useCallback((date: string): boolean => {
    if (habit.type === 'avoid') {
      // For Avoid habits: successful if NOT today AND NOT slipped (not in completedOn)
      // Today is not yet completed (will be completed tomorrow if no slip)
      return date !== today && !completedOn.includes(date);
    }
    if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
      // For habits with dailyCount > 1, check if all repetitions are completed
      const completionsForDate = completedOn.filter(d => d === date).length;
      return completionsForDate >= habit.dailyCount;
    } else {
      // For habits with dailyCount = 1 or no dailyCount, just check if date exists
      return completedOn.includes(date);
    }
  }, [habit.type, habit.dailyCount, today, completedOn]);

  // Get all unique dates that are fully completed
  const getFullyCompletedDates = (): string[] => {
    if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
      // For habits with dailyCount > 1, count only days where all repetitions are completed
      const dateCounts = new Map<string, number>();
      completedOn.forEach(date => {
        dateCounts.set(date, (dateCounts.get(date) || 0) + 1);
      });
      return Array.from(dateCounts.entries())
        .filter(([_, count]) => count >= habit.dailyCount!)
        .map(([date, _]) => date);
    } else {
      // For habits with dailyCount = 1 or no dailyCount, return unique dates
      return Array.from(new Set(completedOn));
    }
  };

  // Calculate challenge progress if challenge mode is enabled
  // Only count days where all checkboxes are completed
  const fullyCompletedDates = getFullyCompletedDates();
  const challengeProgress = useMemo(() => {
    const days = Number(habit.challengeDays);
    if (!habit.challengeMode || !habit.challengeDays || days < 1) {
      return null;
    }

    // If resetChallengeOnFailure is enabled, count consecutive completed days from last failure
    if (habit.resetChallengeOnFailure) {
      const startDate = new Date(`${habit.startDate}T12:00:00.000Z`);
      const todayDate = new Date(`${today}T12:00:00.000Z`);
      
      let consecutiveCompleted = 0;
      
      // Go through all days from startDate to yesterday to find last failure
      const checkDate = new Date(startDate);
      const yesterdayDate = new Date(todayDate);
      yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      
      while (checkDate <= yesterdayDate) {
        const checkDateStr = toLocalISOString(checkDate);
        
        // Check if this day was a failure
        let wasFailure = false;
        if (habit.type === 'avoid') {
          // For avoid habits: failure = slip (in completedOn)
          wasFailure = completedOn.includes(checkDateStr);
        } else if (habit.type === 'do') {
          // For do habits: failure = not completed
          wasFailure = !isDayFullyCompleted(checkDateStr);
        }
        
        if (wasFailure) {
          consecutiveCompleted = 0;
        } else if (checkDateStr >= habit.startDate) {
          // Count completed days after last failure
          consecutiveCompleted++;
        }
        
        checkDate.setDate(checkDate.getDate() + 1);
      }
      
      // Check today: only count today if actually completed (or for Avoid: not slipped)
      const todayHasFailure = habit.type === 'avoid' 
        ? completedOn.includes(today)
        : !isDayFullyCompleted(today); // For Do: "failure" = not completed yet
      
      if (!todayHasFailure) {
        // Today completed (Do) or no slip (Avoid) — count it
        consecutiveCompleted++;
      } else if (habit.type === 'avoid') {
        // Avoid: slipped today = real failure, reset and show "No worries!"
        consecutiveCompleted = 0;
      }
      // Do: today not completed is NOT a failure (day not over) — keep streak, show 6/7
      
      return {
        total: habit.challengeDays,
        completed: consecutiveCompleted,
        percentage: Math.min(
          (consecutiveCompleted / habit.challengeDays) * 100,
          100
        ),
        hasResetMessage: habit.type === 'avoid' && completedOn.includes(today) && consecutiveCompleted === 0,
      };
    } else {
      // No reset: count completed days within challenge period (>= startDate, <= today)
      const completedInPeriod = fullyCompletedDates.filter(
        (d) => d >= habit.startDate && d <= today
      );
      let completed = completedInPeriod.length;
      // When startDate is today (first day of new challenge), count today as day 1 in progress
      if (habit.startDate === today && !completedInPeriod.includes(today)) {
        completed = 1;
      }
      return {
        total: habit.challengeDays,
        completed,
        percentage: Math.min(
          (completed / habit.challengeDays) * 100,
          100
        ),
        hasResetMessage: false,
      };
    }
  }, [habit, fullyCompletedDates, today, completedOn, isDayFullyCompleted]);

  // Challenge completion stats (when completed >= total)
  const challengeCompletedStats = useMemo(() => {
    if (!challengeProgress || challengeProgress.completed < challengeProgress.total) {
      return null;
    }
    const { completed: successfulDays, total: targetDays } = challengeProgress;

    if (habit.resetChallengeOnFailure) {
      // Winning streak had no failures
      return {
        successfulDays,
        unsuccessfulDays: 0,
        totalDays: targetDays,
      };
    }

    // Without reset: find completion date and count unsuccessful days in the period
    if (habit.type === 'avoid') {
      // For Avoid: completedOn = slips. Successful days = days NOT in completedOn.
      // Find completion date = the targetDays-th successful day from startDate
      const startDateObj = new Date(`${habit.startDate}T12:00:00.000Z`);
      const slipsSet = new Set(completedOn);
      let successfulCount = 0;
      let completionDate: string | null = null;
      const checkDate = new Date(startDateObj);

      while (successfulCount < targetDays) {
        const dateStr = toLocalISOString(checkDate);
        if (dateStr > today) break;
        if (!slipsSet.has(dateStr)) {
          successfulCount++;
          if (successfulCount === targetDays) {
            completionDate = dateStr;
            break;
          }
        }
        checkDate.setDate(checkDate.getDate() + 1);
      }

      if (!completionDate) {
        return { successfulDays: targetDays, unsuccessfulDays: 0, totalDays: targetDays };
      }

      const completionDateObj = new Date(`${completionDate}T12:00:00.000Z`);
      const totalDays = Math.floor(
        (completionDateObj.getTime() - startDateObj.getTime()) / (1000 * 60 * 60 * 24)
      ) + 1;
      const unsuccessfulDays = Math.max(0, totalDays - targetDays);

      return { successfulDays: targetDays, unsuccessfulDays, totalDays };
    }

    // For Do: fullyCompletedDates = successful days
    const sortedCompleted = [...fullyCompletedDates].sort();
    const completionDate = sortedCompleted[targetDays - 1];
    if (!completionDate) {
      return { successfulDays: targetDays, unsuccessfulDays: 0, totalDays: targetDays };
    }

    const startDateObj = new Date(`${habit.startDate}T12:00:00.000Z`);
    const completionDateObj = new Date(`${completionDate}T12:00:00.000Z`);
    const totalDays = Math.floor(
      (completionDateObj.getTime() - startDateObj.getTime()) / (1000 * 60 * 60 * 24)
    ) + 1;
    const unsuccessfulDays = Math.max(0, totalDays - targetDays);

    return {
      successfulDays: targetDays,
      unsuccessfulDays,
      totalDays,
    };
  }, [challengeProgress, habit.resetChallengeOnFailure, habit.startDate, habit.type, fullyCompletedDates, completedOn, today]);

  // Only treat as completed when challengeDays is valid (>= 1); prevents "0-day challenge" from corrupted/legacy data
  const isValidChallengeDays = typeof habit.challengeDays === 'number' && habit.challengeDays >= 1;
  const isChallengeCompleted =
    challengeProgress != null &&
    challengeProgress.completed >= challengeProgress.total &&
    isValidChallengeDays;

  // Confetti rain when completing last day of Do habit challenge (Today view only)
  useEffect(() => {
    if (habit.type !== 'do' || habitView !== 'Today' || !challengeProgress) return;
    const { completed, total } = challengeProgress;
    const prev = prevChallengeCompletedRef.current;
    prevChallengeCompletedRef.current = completed;
    if (prev !== null && prev < total && completed >= total) {
      setShowConfettiRain(true);
    }
  }, [habit.type, habitView, challengeProgress]);

  // Calculate streak (consecutive days)
  const calculateStreak = (): number => {
    if (habit.type === 'avoid') {
      // For Avoid habits: count consecutive days WITHOUT slip (without completion)
      // Count backwards from yesterday (today hasn't passed yet)
      // Parse startDate in local time to avoid timezone issues
      const [startYear, startMonth, startDay] = habit.startDate.split('-').map(Number);
      const startDateObj = new Date(startYear, startMonth - 1, startDay);
      startDateObj.setHours(0, 0, 0, 0);

      const todayDate = new Date(today + 'T12:00:00.000Z');
      let currentDate = new Date(todayDate);
      currentDate.setUTCDate(currentDate.getUTCDate() - 1); // Start from yesterday
      const currentDateOnly = new Date(currentDate);
      currentDateOnly.setHours(0, 0, 0, 0);

      let streak = 0;
      while (currentDateOnly >= startDateObj) {
        const dateStr = toLocalISOString(currentDate);
        if (!completedOn.includes(dateStr)) {
          streak++;
          currentDate.setUTCDate(currentDate.getUTCDate() - 1);
          currentDateOnly.setUTCDate(currentDateOnly.getUTCDate() - 1);
        } else {
          break;
        }
      }
      return streak;
    } else {
      // For Do habits: count consecutive days WITH completion
      // Get only fully completed dates
      const fullyCompletedDates = getFullyCompletedDates();
      if (fullyCompletedDates.length === 0) return 0;

      const completedDatesSet = new Set(fullyCompletedDates);
      let streak = 0;

      // Start from today and count backwards
      const todayDate = new Date(today + 'T12:00:00.000Z');

      // Check if today is completed, if not start from yesterday
      let currentDate = new Date(todayDate);
      if (!completedDatesSet.has(today)) {
        currentDate.setUTCDate(currentDate.getUTCDate() - 1);
      }

      // Count consecutive completed days backwards
      while (completedDatesSet.has(toLocalISOString(currentDate))) {
        streak++;
        currentDate.setUTCDate(currentDate.getUTCDate() - 1);
      }

      return streak;
    }
  };

  // Always calculate streak dynamically for accurate results
  const streak = calculateStreak();

  const handleToggle = (e: React.MouseEvent, index?: number) => {
    e.stopPropagation();
    // Force blur to remove focus state that causes background to disappear
    if (actionButtonRef.current) {
      actionButtonRef.current.blur();
    }
    if (onToggle) {
      onToggle(habit.id, currentDate, index);
    }
  };

  const handleGoalButtonClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (habit.approach === 'goal' && habit.goalType) {
      if (habit.goalType === 'quantity') {
        setIsQuantityModalOpen(true);
      } else if (habit.goalType === 'time') {
        setIsTimeModalOpen(true);
      }
    }
  };

  const handleQuantitySave = (quantity: number) => {
    if (onUpdateGoalProgress) {
      onUpdateGoalProgress(habit.id, currentDate, quantity);
    }
    setIsQuantityModalOpen(false);
  };

  const handleTimeSave = (minutes: number) => {
    if (onUpdateGoalProgress) {
      onUpdateGoalProgress(habit.id, currentDate, minutes);
    }
    setIsTimeModalOpen(false);
  };

  // Handle toggle for progress checkbox (for habits with dailyCount > 1)
  const handleProgressToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onToggle) return;

    // If fully completed, reset all progress (use index -1 as special value)
    if (completedCountToday >= (habit.dailyCount || 1)) {
      // Reset all progress for this date
      onToggle(habit.id, currentDate, -1);
    } else {
      // Increment progress by toggling the next checkbox
      onToggle(habit.id, currentDate, 'increment');
    }
  };

  const handleEdit = () => {
    if (onEdit) {
      onEdit(habit);
    }
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onDelete) {
      onDelete(habit.id);
    }
    setIsMenuOpen(false);
    setMenuPosition(null);
  };

  const handleRepeatChallenge = (days: number) => {
    if (!onUpdateHabit) return;
    const validDays = typeof days === 'number' && days >= 1 && days <= 365 ? days : 30;
    onUpdateHabit({
      ...habit,
      startDate: today,
      challengeDays: validDays,
      // Keep completedOn and currentProgress — preserve history for weekly/overall/stats
    });
    setIsRepeatModalOpen(false);
  };

  const handleExtendChallenge = (newTotalDays: number) => {
    if (!onUpdateHabit) return;
    const validDays = Math.min(365, Math.max(1, newTotalDays));
    onUpdateHabit({
      ...habit,
      challengeDays: validDays,
      // No startDate change, no clearing — just extend the target
    });
    setIsExtendModalOpen(false);
  };

  const handleArchiveClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onArchiveHabit) {
      onArchiveHabit(habit.id);
    }
    // Stub: archive not implemented yet — button visible, no action when onArchiveHabit not passed
  };

  const handleUndoTodayCompletion = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (habit.type !== 'do') return;
    if (habit.approach === 'goal' && onUpdateGoalProgress) {
      onUpdateGoalProgress(habit.id, today, 0);
    } else if (onToggle) {
      onToggle(habit.id, today, habit.dailyCount && habit.dailyCount > 1 ? -1 : undefined);
    }
  };

  // Handle click outside menu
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

  // Update menu position when it opens
  useEffect(() => {
    if (isMenuOpen && menuButtonRef.current) {
      const updatePosition = () => {
        if (menuButtonRef.current) {
          const rect = menuButtonRef.current.getBoundingClientRect();
          setMenuPosition({
            top: onDisplay ? Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 160)) : rect.bottom + 4,
            left: Math.max(8, rect.right - 160)
          });
        }
      };

      updatePosition();
      window.addEventListener('scroll', updatePosition, true);
      window.addEventListener('resize', updatePosition);

      return () => {
        window.removeEventListener('scroll', updatePosition, true);
        window.removeEventListener('resize', updatePosition);
      };
    }
  }, [isMenuOpen]);

  return (
    <>
      {showConfettiRain && (
        <ConfettiRain
          active={showConfettiRain}
          onComplete={() => setShowConfettiRain(false)}
        />
      )}
    <div
      className={`relative rounded-2xl ${habit.color} p-4 ${inMixedHome ? "" : "mb-3"}`}
    >
      {/* Header with title and type badge */}
      <div
        className={`flex items-center justify-between ${isExpanded ? 'mb-3' : ''} ${onToggleExpanded ? 'cursor-pointer' : ''}`}
        onClick={onToggleExpanded ? (e) => {
          // Only toggle if clicking on the header itself, not on buttons
          if ((e.target as HTMLElement).closest('button')) {
            return;
          }
          onToggleExpanded();
        } : undefined}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3
              className={`text-title-medium font-bold ${habit.textColor} truncate user-text`}
            >
              {habit.title}
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${habit.type === 'do'
                  ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                  : 'bg-red-500/20 text-red-700 dark:text-red-400'
                }`}
            >
              {habit.type === 'do' ? 'Do' : 'Avoid'}
            </span>
            {showCompletionMark && isHabitCompletedForDate(habit, currentDate, today) && <Check size={20} className="shrink-0 text-green-600 dark:text-green-400" aria-label="habit completed"/>}
            {streak > 0 ? (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium bg-black/10 dark:bg-white/10 ${habit.textColor}`}
              >
                🔥 {streak} {streak === 1 ? 'day' : 'days'}
              </span>
            ) : currentDate === habit.startDate && currentDate === today ? (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium bg-black/10 dark:bg-white/10 ${habit.textColor}`}
              >
                🤘 first day
              </span>
            ) : null}
          </div>
        </div>
        {/* Action buttons */}
        <div className="flex items-center gap-1 ml-2 flex-shrink-0">
          {/* Menu button */}
          {(onEdit || onDelete) && (
            <div className="relative">
              <button
                ref={menuButtonRef}
                onClick={(e) => {
                  e.stopPropagation();
                  if (menuButtonRef.current) {
                    const rect = menuButtonRef.current.getBoundingClientRect();
                    setMenuPosition({
                      top: onDisplay ? Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 160)) : rect.bottom + 4,
                      left: Math.max(8, rect.right - 160)
                    });
                  }
                  setIsMenuOpen(prev => !prev);
                }}
                aria-label="more actions"
                className={`rounded-full ${habit.textColor} hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center h-9 w-9`}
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
                    left: `${menuPosition.left}px`,
                    maxHeight: onDisplay ? "calc(100dvh - 16px)" : undefined, overflowY: onDisplay ? "auto" : undefined
                  }}
                  ref={menuRef}
                >
                  <div className="py-1">
                    {onEdit && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEdit();
                          setIsMenuOpen(false);
                          setMenuPosition(null);
                        }}
                        className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-on-surface-light dark:text-on-surface-dark hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          className="h-5 w-5"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"
                          />
                        </svg>
                        <span>edit</span>
                      </button>
                    )}
                    {onDisplay && <HabitDisplayMenuItem onOpen={() => { setIsMenuOpen(false); setMenuPosition(null); onDisplay(); }}/> }
                    {onDelete && (
                      <button
                        onClick={handleDeleteClick}
                        className="flex items-center space-x-2 w-full text-left px-3 py-2 text-body-large text-error-light dark:text-error-dark hover:bg-error-container-light/30 dark:hover:bg-error-container-dark/30 transition-colors"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        <span>delete</span>
                      </button>
                    )}
                  </div>
                </div>,
                document.body
              )}
            </div>
          )}
          {/* Expand/Collapse button */}
          {onToggleExpanded && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpanded();
              }}
              aria-label={isExpanded ? 'collapse habit details' : 'expand habit details'}
              className={`rounded-full ${habit.textColor} hover:bg-black/10 dark:hover:bg-white/10 opacity-90 hover:opacity-100 transition-opacity flex items-center justify-center h-9 w-9`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className={`h-5 w-5 transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible content */}
      <div
        className={`overflow-hidden transition-all duration-300 ease-in-out ${isExpanded ? 'max-h-[5000px] opacity-100' : 'max-h-0 opacity-0'
          }`}
        style={{
          transitionProperty: 'max-height, opacity',
          transitionDuration: '300ms',
          transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)'
        }}
      >
        {/* Details */}
        {habit.details && (
          <p
            className={`user-text text-body-small ${habit.textColor} opacity-80 line-clamp-2 mb-3`}
          >
            {habit.details}
          </p>
        )}

        {/* Challenge progress or completed challenge view */}
        {challengeProgress && isChallengeCompleted && challengeCompletedStats ? (
          /* Completed challenge view */
          <div className="mb-3 space-y-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-2xl" aria-hidden>🏆</span>
                <span className={`text-body-large font-semibold ${habit.textColor}`}>
                  {challengeCompletedStats.totalDays}-day challenge completed!
                </span>
              </div>
              <div className={`flex items-center gap-3 ${habit.textColor} opacity-80`}>
                <span className="text-body-small">
                  {challengeCompletedStats.successfulDays} successful · {challengeCompletedStats.unsuccessfulDays} missed
                </span>
                {!isAutomaticHealthHabit(habit) && habit.type === 'do' && habitView === 'Today' && currentDate === today && (onToggle || (habit.approach === 'goal' && onUpdateGoalProgress)) && (
                  <button
                    type="button"
                    onClick={handleUndoTodayCompletion}
                    className="text-body-small underline underline-offset-2 hover:opacity-100 opacity-80 transition-opacity"
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    undo today
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsExtendModalOpen(true);
                  }}
                  disabled={!onUpdateHabit}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl text-body-medium font-medium transition-all active:scale-[0.98] min-h-[44px] ${
                    onUpdateHabit
                      ? 'bg-primary-light/20 dark:bg-primary-dark/20 text-primary-light dark:text-primary-dark hover:bg-primary-light/30 dark:hover:bg-primary-dark/30'
                      : 'bg-black/5 dark:bg-white/5 opacity-60 cursor-not-allowed'
                  }`}
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                  extend
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsRepeatModalOpen(true);
                  }}
                  disabled={!onUpdateHabit}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl text-body-medium font-medium transition-all active:scale-[0.98] min-h-[44px] ${
                    onUpdateHabit
                      ? 'bg-primary-light/20 dark:bg-primary-dark/20 text-primary-light dark:text-primary-dark hover:bg-primary-light/30 dark:hover:bg-primary-dark/30'
                      : 'bg-black/5 dark:bg-white/5 opacity-60 cursor-not-allowed'
                  }`}
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                  repeat
                </button>
              </div>

              <button
                type="button"
                onClick={handleArchiveClick}
                className="flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl text-body-medium font-medium bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 transition-colors min-h-[44px]"
                style={{ WebkitTapHighlightColor: 'transparent' }}
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 8v13H3V8" />
                  <path d="M1 3h22v5H1z" />
                  <path d="M10 12h4" />
                </svg>
                complete & archive
              </button>
            </div>
          </div>
        ) : challengeProgress ? (
          /* In-progress challenge */
          <div className="mb-3">
            <div className={`flex items-center ${habitView === 'Today' ? 'justify-start' : 'justify-between'} mb-1`}>
              {challengeProgress.hasResetMessage && habitView === 'Today' && currentDate === today ? (
                <span className={`text-body-small font-medium ${habit.textColor} opacity-80`}>
                  no worries! try again tomorrow 🤘
                </span>
              ) : (
                <>
                  <span className={`text-body-small font-medium ${habit.textColor} opacity-80`}>
                    challenge: {challengeProgress.completed} / {challengeProgress.total} days
                  </span>
                  {habitView !== 'Today' && (
                    <span className={`text-body-small font-medium ${habit.textColor} opacity-80`}>
                      {Math.round(challengeProgress.percentage)}%
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="w-full h-2 bg-black/10 dark:bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${Math.min(challengeProgress.percentage, 100)}%`,
                  backgroundColor: 'rgba(0, 0, 0, 0.2)',
                }}
              />
            </div>
          </div>
        ) : null}

        {/* Actions (hide when challenge completed) */}
        {!isChallengeCompleted && currentDate <= today && (
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-black/10 dark:border-white/10">
          {/* Goal-based habits (for both 'do' and 'avoid' types) */}
          {isAutomaticHealthHabit(habit) ? (
            <div className="flex-1">
              <div className={`flex justify-between items-center gap-2 ${habit.textColor}`}>
                <span className="text-body-medium font-medium flex items-center gap-1"><Activity className="w-4 h-4"/> {habit.currentProgress?.[currentDate] == null ? 'Waiting for data' : `${currentProgress.toLocaleString()} / ${habit.goalTarget?.toLocaleString()} ${habit.goalUnit}`}</span>
                {isGoalCompleted && <span>✓</span>}
              </div>
              <div className="h-2 rounded-full mt-2 bg-black/10 dark:bg-white/10 overflow-hidden">
                <div className="h-full rounded-full bg-primary-light dark:bg-primary-dark" style={{width: `${Math.min(100, 100 * currentProgress / (habit.goalTarget || 1))}%`}}/>
              </div>
            </div>
          ) : habit.approach === 'goal' && habit.goalType && habit.goalTarget ? (
            habit.goalType === 'quantity' ? (
              // Quantity goal button
              <button
                ref={actionButtonRef}
                onClick={handleGoalButtonClick}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(true);
                }}
                onTouchEnd={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                  const button = e.currentTarget as HTMLButtonElement;
                  button.blur();
                  setTimeout(() => {
                    handleGoalButtonClick(e as unknown as React.MouseEvent);
                  }, 0);
                }}
                onTouchCancel={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                  (e.currentTarget as HTMLButtonElement).blur();
                }}
                onBlur={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(true);
                }}
                onMouseUp={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                }}
                onMouseLeave={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                }}
                tabIndex={-1}
                style={{
                  WebkitTapHighlightColor: 'transparent',
                  touchAction: 'manipulation'
                }}
                className={`flex items-center gap-2 px-5 py-3 rounded-xl transition-all focus:outline-none active:!bg-inherit ${isButtonPressed
                    ? 'scale-95'
                    : ''
                  } ${isLimitExceeded
                    ? 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                    : isGoalCompleted && habit.type === 'avoid' && currentProgress === habit.goalTarget!
                      ? 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                      : isGoalCompleted && habit.type === 'do'
                        ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                        : 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                  }`}
                aria-label={`update progress: ${currentProgress}/${habit.goalTarget} ${habit.goalUnit || 'units'}`}
              >
                {isLimitExceeded ? (
                  // Limit exceeded - show normal state with fully filled circular progress and cross icon
                  <>
                    <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                      <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          className="stroke-outline-light/20 dark:stroke-white/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                          strokeDasharray={`${2 * Math.PI * 8}`}
                          strokeDashoffset="0"
                        />
                      </svg>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-3 w-3 absolute stroke-primary-light/70 dark:stroke-primary-dark/70"
                        viewBox="0 0 24 24"
                        fill="none"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </div>
                    <span className="text-body-medium font-medium">
                      {(() => {
                        const unit = habit.goalUnit;
                        return (
                          <>
                            {`over limit (${currentProgress}/${habit.goalTarget!}`}
                            {unit ? <span className="user-text">{` ${unit}`}</span> : ''}
                            )
                          </>
                        );
                      })()}
                    </span>
                  </>
                ) : isGoalCompleted && habit.type === 'avoid' && currentProgress === habit.goalTarget! ? (
                  // Reached limit exactly - show normal state with fully filled circular progress
                  <>
                    <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                      <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          className="stroke-outline-light/20 dark:stroke-white/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                          strokeDasharray={`${2 * Math.PI * 8}`}
                          strokeDashoffset="0"
                        />
                      </svg>
                    </div>
                    <span className="text-body-medium font-medium">
                      {(() => {
                        const unit = habit.goalUnit;
                        return (
                          <>
                            {`you reach limit (${currentProgress}/${habit.goalTarget!}`}
                            {unit ? <span className="user-text">{` ${unit}`}</span> : ''}
                            )
                          </>
                        );
                      })()}
                    </span>
                  </>
                ) : isGoalCompleted && habit.type === 'do' ? (
                  // Do habit completed
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        fillRule="evenodd"
                        d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <span className="text-body-medium font-medium">completed</span>
                  </>
                ) : (
                  // In progress - show circular progress and text
                  <>
                    <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                      <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          className="stroke-outline-light/20 dark:stroke-white/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                          strokeDasharray={`${2 * Math.PI * 8}`}
                          strokeDashoffset={`${2 * Math.PI * 8 * (1 - (habit.type === 'do' ? currentProgress / habit.goalTarget : Math.min(currentProgress / habit.goalTarget, 1)))}`}
                        />
                      </svg>
                    </div>
                    <span className="text-body-medium font-medium">
                      {(() => {
                        if (habit.type === 'do') {
                          const remaining = Math.max(0, habit.goalTarget! - currentProgress);
                          const gu = habit.goalUnit;
                          if (remaining <= 0) return 'completed';
                          return (
                            <>
                              {remaining}{' '}
                              {gu ? <span className="user-text">{gu}</span> : 'units'}
                              {' more'}
                            </>
                          );
                        }
                        const remaining = Math.max(0, habit.goalTarget! - currentProgress);
                        const unit = habit.goalUnit;
                        if (remaining > 0) {
                          return unit ? (
                            <>
                              {remaining}
                              {' more '}
                              <span className="user-text">{unit}</span>
                              {' max'}
                            </>
                          ) : (
                            `${remaining} more max.`
                          );
                        }
                        return unit ? (
                          <>
                            {currentProgress}/{habit.goalTarget!}{' '}
                            <span className="user-text">{unit}</span>
                          </>
                        ) : (
                          `${currentProgress}/${habit.goalTarget!}`
                        );
                      })()}
                    </span>
                  </>
                )}
              </button>
            ) : (
              // Time goal button
              <button
                ref={actionButtonRef}
                onClick={handleGoalButtonClick}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(true);
                }}
                onTouchEnd={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                  const button = e.currentTarget as HTMLButtonElement;
                  button.blur();
                  setTimeout(() => {
                    handleGoalButtonClick(e as unknown as React.MouseEvent);
                  }, 0);
                }}
                onTouchCancel={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                  (e.currentTarget as HTMLButtonElement).blur();
                }}
                onBlur={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(true);
                }}
                onMouseUp={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                }}
                onMouseLeave={(e) => {
                  e.stopPropagation();
                  setIsButtonPressed(false);
                }}
                tabIndex={-1}
                style={{
                  WebkitTapHighlightColor: 'transparent',
                  touchAction: 'manipulation'
                }}
                className={`flex items-center gap-2 px-5 py-3 rounded-xl transition-all focus:outline-none active:!bg-inherit ${isButtonPressed
                    ? 'scale-95'
                    : ''
                  } ${isLimitExceeded
                    ? 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                    : isGoalCompleted && habit.type === 'avoid' && currentProgress === habit.goalTarget!
                      ? 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                      : isGoalCompleted && habit.type === 'do'
                        ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                        : 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                  }`}
                aria-label={`update progress: ${currentProgress}/${habit.goalTarget} min`}
              >
                {isLimitExceeded ? (
                  // Limit exceeded - show normal state with fully filled circular progress and cross icon
                  <>
                    <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                      <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          className="stroke-outline-light/20 dark:stroke-white/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                          strokeDasharray={`${2 * Math.PI * 8}`}
                          strokeDashoffset="0"
                        />
                      </svg>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-3 w-3 absolute stroke-primary-light/70 dark:stroke-primary-dark/70"
                        viewBox="0 0 24 24"
                        fill="none"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </div>
                    <span className="text-body-medium font-medium">
                      Over limit ({currentProgress}/{habit.goalTarget!} min)
                    </span>
                  </>
                ) : isGoalCompleted && habit.type === 'avoid' && currentProgress === habit.goalTarget! ? (
                  // Reached limit exactly - show normal state with fully filled circular progress
                  <>
                    <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                      <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          className="stroke-outline-light/20 dark:stroke-white/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                          strokeDasharray={`${2 * Math.PI * 8}`}
                          strokeDashoffset="0"
                        />
                      </svg>
                    </div>
                    <span className="text-body-medium font-medium">
                      You reach limit ({currentProgress}/{habit.goalTarget!} min)
                    </span>
                  </>
                ) : isGoalCompleted && habit.type === 'do' ? (
                  // Do habit completed
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        fillRule="evenodd"
                        d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <span className="text-body-medium font-medium">completed</span>
                  </>
                ) : (
                  // In progress - show circular progress and text
                  <>
                    <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                      <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          className="stroke-outline-light/20 dark:stroke-white/20"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="8"
                          fill="none"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                          strokeDasharray={`${2 * Math.PI * 8}`}
                          strokeDashoffset={`${2 * Math.PI * 8 * (1 - (habit.type === 'do' ? currentProgress / habit.goalTarget : Math.min(currentProgress / habit.goalTarget, 1)))}`}
                        />
                      </svg>
                    </div>
                    <span className="text-body-medium font-medium">
                      {(() => {
                        if (habit.type === 'do') {
                          const remaining = Math.max(0, habit.goalTarget! - currentProgress);
                          return remaining > 0 ? `${remaining} min more` : 'completed';
                        } else {
                          // For Avoid habits: show remaining max time
                          const remaining = Math.max(0, habit.goalTarget! - currentProgress);
                          return remaining > 0 ? `${remaining} min more max.` : `${currentProgress}/${habit.goalTarget!} min`;
                        }
                      })()}
                    </span>
                  </>
                )}
              </button>
            )
          ) : habit.type === 'do' && (habit.approach === 'yes_no' || !habit.approach) && habit.dailyCount && habit.dailyCount > 1 ? (
            /* For habits with dailyCount > 1 (yes_no approach), show button with text and circular progress */
            <button
              ref={actionButtonRef}
              type="button"
              onClick={handleProgressToggle}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              style={{
                WebkitTapHighlightColor: 'transparent',
                touchAction: 'manipulation'
              }}
              className={`flex items-center gap-2 px-5 py-3 rounded-xl transition-all active:scale-95 focus-visible:ring-2 focus-visible:ring-primary-light dark:focus-visible:ring-primary-dark ${completedCountToday >= habit.dailyCount
                  ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                  : 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                }`}
              aria-label={
                completedCountToday >= habit.dailyCount
                  ? `reset progress (${completedCountToday}/${habit.dailyCount}${habit.unit ? ` ${habit.unit}` : ''})`
                  : `mark completion ${completedCountToday + 1} of ${habit.dailyCount}${habit.unit ? ` ${habit.unit}` : ''}`
              }
            >
              {completedCountToday >= habit.dailyCount ? (
                // Fully completed: show Completed button like regular habits
                <>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-6 w-6"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
                      clipRule="evenodd"
                    />
                  </svg>
                  <span className="text-body-medium font-medium">completed</span>
                </>
              ) : (
                // Not fully completed: show progress indicator and Done (X/Y)
                <>
                  {/* Circular progress indicator */}
                  <div className="relative w-6 h-6 flex items-center justify-center flex-shrink-0">
                    <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                      {/* Background circle */}
                      <circle
                        cx="12"
                        cy="12"
                        r="8"
                        fill="none"
                        strokeWidth="2"
                        className="stroke-outline-light/20 dark:stroke-white/20"
                      />
                      {/* Progress circle */}
                      <circle
                        cx="12"
                        cy="12"
                        r="8"
                        fill="none"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className="transition-all duration-300 stroke-primary-light/70 dark:stroke-primary-dark/70"
                        strokeDasharray={`${2 * Math.PI * 8}`}
                        strokeDashoffset={`${2 * Math.PI * 8 * (1 - completedCountToday / habit.dailyCount)}`}
                      />
                    </svg>
                  </div>
                  {/* Text: X units more */}
                  <span className="text-body-medium font-medium">
                    {(() => {
                      const remaining = Math.max(0, habit.dailyCount - completedCountToday);
                      const unit = habit.unit || '';
                      if (remaining <= 0) return 'completed';
                      return (
                        <>
                          {remaining}
                          {unit ? <span className="user-text">{` ${unit}`}</span> : ''}
                          {' more'}
                        </>
                      );
                    })()}
                  </span>
                </>
              )}
            </button>
          ) : (
            /* For habits with dailyCount = 1 or no dailyCount, show single button */
            <button
              ref={actionButtonRef}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                handleToggle(e);
              }}
              onTouchStart={(e) => {
                e.stopPropagation();
                setIsButtonPressed(true);
              }}
              onTouchEnd={(e) => {
                e.stopPropagation();
                e.preventDefault();
                setIsButtonPressed(false);
                // Force blur and remove focus state immediately
                const button = e.currentTarget as HTMLButtonElement;
                button.blur();
                // Use setTimeout to ensure blur completes before handling toggle
                setTimeout(() => {
                  handleToggle(e as unknown as React.MouseEvent);
                }, 0);
              }}
              onTouchCancel={(e) => {
                e.stopPropagation();
                setIsButtonPressed(false);
                // Blur button to remove focus state on mobile
                (e.currentTarget as HTMLButtonElement).blur();
              }}
              onBlur={(e) => {
                e.stopPropagation();
                setIsButtonPressed(false);
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                setIsButtonPressed(true);
              }}
              onMouseUp={(e) => {
                e.stopPropagation();
                setIsButtonPressed(false);
              }}
              onMouseLeave={(e) => {
                e.stopPropagation();
                setIsButtonPressed(false);
              }}
              tabIndex={-1}
              style={{
                WebkitTapHighlightColor: 'transparent',
                touchAction: 'manipulation'
              }}
              className={`flex items-center gap-2 px-5 py-3 rounded-xl transition-all focus:outline-none active:!bg-inherit ${isButtonPressed
                  ? 'scale-95'
                  : ''
                } ${habit.type === 'avoid'
                  ? 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                  : isCompletedToday
                    ? 'bg-green-500/20 text-green-700 dark:text-green-400'
                    : 'bg-black/5 dark:bg-white/5 ' + habit.textColor
                }`}
              aria-label={
                habit.type === 'avoid'
                  ? completedOn.includes(currentDate)
                    ? 'unmark slip'
                    : 'mark slip'
                  : isCompletedToday
                    ? 'mark as not completed'
                    : 'mark as completed'
              }
            >
              {habit.type === 'avoid' ? (
                // For Avoid habits: show slip state (cross) or record state (checkmark)
                completedOn.includes(currentDate) ? (
                  // Slip recorded: show cross and unmark text
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                    <span className="text-body-medium font-medium">unmark slip</span>
                  </>
                ) : (
                  // No slip: show slip icon and mark text
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      viewBox="0 -960 960 960"
                      fill="currentColor"
                    >
                      <path d="M534.67-61.33 468-74.67 499.33-244 354-353.33l-54-236L200.67-504 232-354.67l-66.67 13.34-38-185.34L302.67-683q21.66-19.33 50.83-15.5 29.17 3.83 56.83 15.17 33.34 14 68.84 20.33 35.5 6.33 71.16 1.33 33.67-5 62.5-22.66 28.84-17.67 55.17-39l42 52q-28 21.66-58 41-30 19.33-64.33 29-34.34 9.66-70.17 8.5-35.83-1.17-70.17-9.84l31.34 141.34 152-28.67 200 142-40 53.33-169.34-118-161.33 32 116.67 86-42 233.34ZM320-753.33q-30.33 0-51.83-21.5t-21.5-51.84q0-30.33 21.5-51.83T320-900q30.33 0 51.83 21.5t21.5 51.83q0 30.34-21.5 51.84-21.5 21.5-51.83 21.5Z" />
                    </svg>
                    <span className="text-body-medium font-medium">mark slip</span>
                  </>
                )
              ) : (
                // For Do habits: normal completion logic
                isCompletedToday ? (
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path
                        fillRule="evenodd"
                        d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12zm13.36-1.814a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <span className="text-body-medium font-medium">completed</span>
                  </>
                ) : (
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                      />
                    </svg>
                    <span className="text-body-medium font-medium">mark done</span>
                  </>
                )
              )}
            </button>
          )}
        </div>
        )}
      </div>

      {/* Extend Challenge Modal */}
      {habit.challengeMode && habit.challengeDays && (
        <ExtendChallengeModal
          isOpen={isExtendModalOpen}
          onClose={() => setIsExtendModalOpen(false)}
          onConfirm={handleExtendChallenge}
          currentChallengeDays={habit.challengeDays}
          habitTitle={habit.title}
        />
      )}

      {/* Repeat Challenge Modal */}
      {habit.challengeMode && (
        <RepeatChallengeModal
          isOpen={isRepeatModalOpen}
          onClose={() => setIsRepeatModalOpen(false)}
          onConfirm={handleRepeatChallenge}
          currentChallengeDays={habit.challengeDays ?? 30}
          habitTitle={habit.title}
        />
      )}

      {/* Modals */}
      {habit.approach === 'goal' && habit.goalType === 'quantity' && habit.goalTarget && (
        <QuantityGoalModal
          isOpen={isQuantityModalOpen}
          onClose={() => setIsQuantityModalOpen(false)}
          onSave={handleQuantitySave}
          currentProgress={currentProgress}
          goalTarget={habit.goalTarget}
          goalUnit={habit.goalUnit || 'units'}
          habitTitle={habit.title}
          habitType={habit.type}
        />
      )}
      {habit.approach === 'goal' && habit.goalType === 'time' && habit.goalTarget && (
        <TimeGoalModal
          isOpen={isTimeModalOpen}
          onClose={() => setIsTimeModalOpen(false)}
          onSave={handleTimeSave}
          currentProgress={currentProgress}
          goalTarget={habit.goalTarget}
          habitTitle={habit.title}
          habitType={habit.type}
        />
      )}
    </div>
    </>
  );
};

export default HabitItem;
