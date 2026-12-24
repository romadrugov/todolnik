import type { Habit } from '../types';
import { getToday } from './dateUtils';
import { getHabitDailyFraction, getHabitStreak } from './dailyHabitProgress';
import { scheduledDates } from './habitSchedule';

/** Progress of a challenge as of today; null when there is none or its length is not valid. */
export function getChallenge(habit: Habit, today = getToday()) {
    const total = habit.challengeDays;
    if (!habit.challengeMode || typeof total !== 'number' || total < 1) return null;
    const dates = scheduledDates(habit, today);
    let completed = 0;
    let reachedOn = 0;
    dates.forEach((date, i) => {
        if (getHabitDailyFraction(habit, date, today) === 1) {
            completed++;
            if (completed === total) reachedOn = i + 1;
        // A slip of today keeps the way walked so far: the challenge starts over only tomorrow.
        } else if (habit.resetChallengeOnFailure && date < today) completed = 0;
    });
    const isScheduledToday = dates[dates.length - 1] === today;
    const isTodayCounted = isScheduledToday && getHabitDailyFraction(habit, today, today) === 1;
    const isSlipToday = isScheduledToday && habit.type === 'avoid' && !isTodayCounted;
    const todayNumber = isTodayCounted ? completed : completed + 1;
    return {
        total, completed, isCompleted: completed >= total,
        missed: habit.resetChallengeOnFailure ? 0 : Math.max(0, reachedOn - total),
        /** Where today is on the way, counted from 1; null on a rest day and after the end. */
        today: isScheduledToday && todayNumber <= total
            ? { number: todayNumber, state: isSlipToday ? 'slip' as const : isTodayCounted ? 'counted' as const : 'open' as const } : null,
        /** The slip of today sends the challenge back to the start tomorrow. */
        restartsTomorrow: !!habit.resetChallengeOnFailure && isSlipToday,
    };
}

/** The longest run of successful scheduled days, the current one included. */
export function getBestStreak(habit: Habit, today = getToday()): number {
    let best = getHabitStreak(habit, today);
    let run = 0;
    for (const date of scheduledDates(habit, today)) {
        // An avoid habit gets today's point only tomorrow.
        if (habit.type === 'avoid' && date === today) break;
        run = getHabitDailyFraction(habit, date, today) === 1 ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return best;
}
