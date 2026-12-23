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
        } else if (habit.resetChallengeOnFailure && (date < today || habit.type === 'avoid')) completed = 0;
    });
    return {
        total, completed, isCompleted: completed >= total,
        missed: habit.resetChallengeOnFailure ? 0 : Math.max(0, reachedOn - total),
        /** The slip of today has just sent the challenge back to the start. */
        justReset: !!habit.resetChallengeOnFailure && habit.type === 'avoid' && completed === 0
            && dates[dates.length - 1] === today && getHabitDailyFraction(habit, today, today) === 0,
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
