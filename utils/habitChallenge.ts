import type { Habit } from '../types';
import { getToday } from './dateUtils';
import { getHabitDailyFraction, getHabitStreak } from './dailyHabitProgress';
import { challengeStart, isHabitScheduled, scheduledDates } from './habitSchedule';

/** Progress of a challenge as of today; null when there is none or its length is not valid. */
export function getChallenge(habit: Habit, today = getToday()) {
    const total = habit.challengeDays;
    if (!habit.challengeMode || typeof total !== 'number' || total < 1) return null;
    const dates = scheduledDates(habit, today, challengeStart(habit, today));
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
        /** Which day of the challenge it is, never 0. A rest day keeps the number of the day before it. */
        day: Math.min(total, Math.max(1, isScheduledToday ? todayNumber : completed)),
        /** Where today is on the way, counted from 1; null on a rest day and after the end. */
        today: isScheduledToday && todayNumber <= total
            ? { number: todayNumber, state: isSlipToday ? 'slip' as const : isTodayCounted ? 'counted' as const : 'open' as const } : null,
        /** The slip of today sends the challenge back to the start tomorrow. */
        restartsTomorrow: !!habit.resetChallengeOnFailure && isSlipToday,
    };
}

/** The challenge as the page of one day shows it: how it stood on a past day, or what comes next on a day ahead. */
export function getChallengeOn(habit: Habit, date: string, today = getToday()) {
    const now = getChallenge(habit, today);
    if (!now || now.isCompleted || date === today) return now && { ...now, isAhead: false };
    if (date < today) return { ...getChallenge(habit, date)!, isAhead: false };
    const completed = now.restartsTomorrow ? 0 : now.completed;
    const number = Math.min(now.total, completed + 1);
    const isScheduled = isHabitScheduled(habit, date);
    return {
        ...now, completed, day: isScheduled ? number : Math.max(1, completed),
        today: isScheduled ? { number, state: 'open' as const } : null,
        restartsTomorrow: false, isAhead: true,
    };
}

/** The longest run of successful scheduled days, the current one included. A slip is the last day of its run, as in getAvoidStreak. */
export function getBestStreak(habit: Habit, today = getToday()): number {
    let best = getHabitStreak(habit, today);
    let run = 0;
    for (const date of scheduledDates(habit, today)) {
        const isKept = getHabitDailyFraction(habit, date, today) === 1;
        if (isKept || habit.type === 'avoid') best = Math.max(best, run + 1);
        run = isKept ? run + 1 : 0;
    }
    return best;
}
