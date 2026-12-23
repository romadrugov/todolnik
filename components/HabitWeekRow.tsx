import React from 'react';
import type { Habit } from '../types';
import type { HabitCompletionAction } from '../utils/habitProgress';
import { getDayOfWeekAbbr, getToday } from '../utils/dateUtils';
import { isHabitScheduled, scheduledDates } from '../utils/habitSchedule';
import { getHabitDailyFraction, isHabitCompletedForDate } from '../utils/dailyHabitProgress';
import { isAutomaticHealthHabit } from '../utils/healthHabits';

interface Props {
    habit: Habit;
    visibleDays: string[];
    currentDate: string;
    onToggleHabit?: (habitId: string, date: string, index?: HabitCompletionAction) => void;
    onGoal?: (date: string) => void;
}

/** Shared weekly row, including historical completion and scheduled-day checks. */
export default function HabitWeekRow({habit,visibleDays,currentDate,onToggleHabit,onGoal}:Props) {
    const today = getToday();
    const completedOn=habit.completedOn || [];
    // Helper to get completion count for a date
    const getCompletionCount = (date: string): number => {
        // Future days should never be considered completed for any habit type
        if (date > today || !isHabitScheduled(habit,date)) {
            return 0;
        }

        if (habit.type === 'avoid') {
            // For Avoid habits: completedOn stores slips, so count is 0 if successful (not slipped)
            // Days before startDate should return 0 (not completed)
            if (date < habit.startDate) {
                return 0;
            }
            return completedOn.includes(date) ? 0 : 1;
        }
        if (habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1) {
            return completedOn.filter(d => d === date).length;
        } else {
            return completedOn.includes(date) ? 1 : 0;
        }
    };

    // Helper to check if day is fully completed
    // For Avoid habits: day is successful (completed) if NOT in completedOn (no slip) AND not today
    // For Do habits: day is completed if IN completedOn
    // For goal-based habits: check if currentProgress >= goalTarget
    const isDayFullyCompleted = (date:string) => isHabitCompletedForDate(habit,date,today);
    const getChallengeDay = (date:string):number|null => {
        if (!habit.challengeMode || !habit.challengeDays || !isHabitScheduled(habit,date)) return null;
        let day=0;
        for (const d of scheduledDates(habit,date)) {
            day++;
            if (d === date) break;
            if (habit.resetChallengeOnFailure && d < today && getHabitDailyFraction(habit,d,today)!==1) day=0;
        }
        return day>0 && day<=habit.challengeDays ? day : null;
    };
    return (
                <div className="flex items-center justify-between gap-2">
                {visibleDays.map((date) => {
            const completionCount = getCompletionCount(date);
            const isFullyCompleted = isDayFullyCompleted(date);
            const challengeDay = getChallengeDay(date);
            const dayAbbr = getDayOfWeekAbbr(date);
            const isToday = date === today;
            const isSelected = date === currentDate;
            const isFuture = date > today;
            const isBeforeStart = !isHabitScheduled(habit,date);
            const isDisabled = isFuture || isBeforeStart;

            return (
                <div key={date} data-weekly-date={date} className={`flex flex-col items-center gap-1.5 flex-1 ${isSelected ? 'py-2 rounded-xl bg-black/5 dark:bg-white/5' : ''}`}>
                    {/* Day of week label */}
                    <span className={`text-[10px] font-medium ${habit.textColor} ${isSelected ? 'opacity-100' : 'opacity-70'}`}>
                        {dayAbbr}
                    </span>

                    {/* Circle button - same style as Today view */}
                    {habit.type === 'do' && habit.dailyCount && habit.dailyCount > 1 ? (
                        // For habits with dailyCount > 1, use progress checkbox (same as Today view)
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (!isDisabled && onToggleHabit) {
                                    // If fully completed, reset (use index -1)
                                    if (isFullyCompleted) {
                                        onToggleHabit(habit.id, date, -1);
                                    } else {
                                        // Increment progress
                                        onToggleHabit(habit.id, date, 'increment');
                                    }
                                }
                            }}
                            disabled={isDisabled}
                            className={`flex items-center justify-center flex-shrink-0 ${isDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                            aria-label={
                                isFullyCompleted
                                    ? `Reset progress (${completionCount}/${habit.dailyCount}${habit.unit ? ` ${habit.unit}` : ''})`
                                    : `Mark completion ${completionCount + 1} of ${habit.dailyCount}${habit.unit ? ` ${habit.unit}` : ''}`
                            }
                        >
                            {/* Progress checkbox with circular progress bar - same size as task checkboxes (w-6 h-6) */}
                            <div className="relative w-6 h-6 flex items-center justify-center">
                                {/* Background fill for days before start */}
                                {isBeforeStart ? (
                                    <div className="absolute inset-0 w-6 h-6 rounded-full bg-outline-light/20 dark:bg-white/20 z-0" />
                                ) : (
                                /* SVG circle for progress bar */
                                <svg className="absolute inset-0 w-6 h-6 transform -rotate-90" viewBox="0 0 24 24">
                                    {/* Background circle */}
                                    <circle
                                        cx="12"
                                        cy="12"
                                        r="10"
                                        fill="none"
                                        strokeWidth="2.5"
                                        className="stroke-outline-light/20 dark:stroke-white/20"
                                    />
                                    {/* Progress circle - always show, fully filled when completed */}
                                    <circle
                                        cx="12"
                                        cy="12"
                                        r="10"
                                        fill="none"
                                        strokeWidth="2.5"
                                        strokeLinecap="round"
                                        className={`transition-all duration-300 ${
                                            isFullyCompleted
                                                ? 'stroke-primary-light dark:stroke-primary-dark'
                                                : 'stroke-primary-light/70 dark:stroke-primary-dark/70'
                                        }`}
                                        strokeDasharray={`${2 * Math.PI * 10}`}
                                        strokeDashoffset={`${2 * Math.PI * 10 * (1 - completionCount / habit.dailyCount)}`}
                                    />
                                </svg>
                                )}
                                {/* Background fill when fully completed */}
                                {isFullyCompleted && (
                                    <div className="absolute inset-0 w-6 h-6 rounded-full bg-primary-light dark:bg-primary-dark z-0" />
                                )}
                                {/* Challenge day number or checkmark */}
                                {challengeDay ? (
                                    isFullyCompleted && date < today ? (
                                        // For completed past days in challenge mode, show checkmark
                                        <div className="absolute inset-0 flex items-center justify-center z-10">
                                            <svg
                                                xmlns="http://www.w3.org/2000/svg"
                                                className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                                strokeWidth={3}
                                            >
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                            </svg>
                                        </div>
                                    ) : !isBeforeStart && date < today && !isFullyCompleted ? (
                                        // For past uncompleted days, show X
                                        <div className="absolute inset-0 flex items-center justify-center z-10">
                                            <svg
                                                xmlns="http://www.w3.org/2000/svg"
                                                className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                                strokeWidth={3}
                                            >
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                            </svg>
                                        </div>
                                    ) : (
                                        // For current/future days, show challenge day number
                                        <span className={`text-xs font-bold relative z-10 ${
                                            isFullyCompleted 
                                                ? 'text-on-primary-light dark:text-on-primary-dark' 
                                                : habit.textColor
                                        }`}>
                                            {challengeDay}
                                        </span>
                                    )
                                ) : isFullyCompleted ? (
                                    <div className="absolute inset-0 flex items-center justify-center z-10">
                                        <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            stroke="currentColor"
                                            strokeWidth={3}
                                        >
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                        </svg>
                                    </div>
                                ) : null}
                            </div>
                        </button>
                    ) : habit.approach === 'goal' && habit.goalType && habit.goalTarget ? (
                        // For goal-based habits, open modal on click (but same visual as regular Do habits)
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (!isDisabled && !isAutomaticHealthHabit(habit)) onGoal?.(date);
                            }}
                            disabled={isDisabled}
                            className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                                isDisabled ? 'opacity-50 cursor-not-allowed' : ''
                            } ${
                                isBeforeStart
                                    ? `bg-outline-light/20 dark:bg-white/20 border-0`
                                    : `border-2 ${
                                        isFullyCompleted
                                            ? `bg-primary-light dark:bg-primary-dark border-primary-light dark:border-primary-dark`
                                            : `border-outline-light/20 dark:border-white/20 ${habit.textColor}`
                                    }`
                            }`}
                            aria-disabled={isAutomaticHealthHabit(habit)}
                            aria-label={isAutomaticHealthHabit(habit) ? `Automatic progress for ${dayAbbr}` : `Update goal progress for ${dayAbbr}`}
                        >
                            {/* Challenge day number or checkmark or slip indicator */}
                            {challengeDay ? (
                                isFullyCompleted && date < today ? (
                                    // For completed past days in challenge mode, show checkmark
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                    </svg>
                                ) : habit.type === 'do' && !isBeforeStart && date < today && !isFullyCompleted ? (
                                    // For past uncompleted days, show X
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                    // For Avoid habits: show X when slipped
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                ) : (
                                    // For current/future days, show challenge day number
                                    <span className={`text-xs font-bold ${
                                        isFullyCompleted 
                                            ? 'text-on-primary-light dark:text-on-primary-dark' 
                                            : habit.textColor
                                    }`}>
                                        {challengeDay}
                                    </span>
                                )
                            ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                // For Avoid habits: show X when slipped
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={3}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            ) : isFullyCompleted ? (
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={3}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                            ) : habit.type === 'do' && !isBeforeStart && date < today && !isFullyCompleted ? (
                                // For non-challenge past uncompleted days, show X
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={3}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            ) : null}
                        </button>
                    ) : (
                        // For habits with dailyCount = 1 or no dailyCount, use single button (same as Today view)
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                if (!isDisabled && onToggleHabit) {
                                    // For Avoid habits: toggle slip (add/remove from completedOn)
                                    // For Do habits: toggle completion (add/remove from completedOn)
                                    onToggleHabit(habit.id, date);
                                }
                            }}
                            disabled={isDisabled}
                            className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                                isDisabled ? 'opacity-50 cursor-not-allowed' : ''
                            } ${
                                isBeforeStart
                                    ? `bg-outline-light/20 dark:bg-white/20 border-0`
                                    : `border-2 ${
                                        isFullyCompleted
                                            ? `bg-primary-light dark:bg-primary-dark border-primary-light dark:border-primary-dark`
                                            : `border-outline-light/20 dark:border-white/20 ${habit.textColor}`
                                    }`
                            }`}
                            aria-label={
                                habit.type === 'avoid'
                                    ? isToday
                                        ? `Record slip for ${dayAbbr}`
                                        : completedOn.includes(date)
                                        ? `Unmark slip for ${dayAbbr}`
                                        : `Mark slip for ${dayAbbr}`
                                    : isFullyCompleted
                                    ? `Mark as not completed for ${dayAbbr}`
                                    : `Mark as completed for ${dayAbbr}`
                            }
                        >
                            {/* Challenge day number or checkmark or slip indicator */}
                            {challengeDay ? (
                                isFullyCompleted && date < today ? (
                                    // For completed past days in challenge mode, show checkmark
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                    </svg>
                                ) : habit.type === 'do' && !isBeforeStart && date < today && !isFullyCompleted ? (
                                    // For past uncompleted days, show X
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                    // For Avoid habits: show X when slipped
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                        strokeWidth={3}
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                ) : (
                                    // For current/future days, show challenge day number
                                    <span className={`text-xs font-bold ${
                                        isFullyCompleted 
                                            ? 'text-on-primary-light dark:text-on-primary-dark' 
                                            : habit.textColor
                                    }`}>
                                        {challengeDay}
                                    </span>
                                )
                            ) : habit.type === 'avoid' && !isBeforeStart && completedOn.includes(date) ? (
                                // For Avoid habits: show X when slipped
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={3}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            ) : isFullyCompleted ? (
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-4 w-4 text-on-primary-light dark:text-on-primary-dark"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={3}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                            ) : habit.type === 'do' && !isBeforeStart && date < today && !isFullyCompleted ? (
                                // For non-challenge past uncompleted days, show X
                                <svg
                                    xmlns="http://www.w3.org/2000/svg"
                                    className="h-3 w-3 text-outline-light dark:text-white opacity-20"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={3}
                                >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            ) : null}
                        </button>
                    )}
                </div>
            );
        })}
        </div>
    );
}
