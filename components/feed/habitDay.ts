import type { Habit } from '../../types';
import { getAvoidStreak } from '../../utils/avoidStreak';
import { getHabitDailyFraction, getHabitStreak, isHabitCompletedForDate } from '../../utils/dailyHabitProgress';
import { getToday } from '../../utils/dateUtils';
import { getChallenge } from '../../utils/habitChallenge';
import { isAutomaticHealthHabit } from '../../utils/healthHabits';
import { isHabitScheduled } from '../../utils/habitSchedule';

/** How one habit stands on one day, in the words and numbers of its card. */
export function habitDay(habit: Habit, date: string, today = getToday()) {
    const isGoal = habit.approach === 'goal' && (habit.goalTarget ?? 0) > 0;
    const target = isGoal ? habit.goalTarget! : habit.type === 'do' ? Math.max(1, habit.dailyCount ?? 1) : 1;
    const value = isGoal ? habit.currentProgress?.[date] ?? 0 : habit.completedOn.filter(day => day === date).length;
    const isScheduled = isHabitScheduled(habit, date);
    const isPast = date <= today;
    const isDone = isHabitCompletedForDate(habit, date, today);
    const isSlip = habit.type === 'avoid' && isScheduled && isPast && getHabitDailyFraction(habit, date, today) === 0;
    const unit = isGoal ? (habit.goalType === 'time' ? 'min' : habit.goalUnit || '') : habit.unit || '';
    return {
        value, target, unit, isGoal, isScheduled, isDone, isSlip,
        isCounted: isGoal || target > 1,
        isAutomatic: isAutomaticHealthHabit(habit),
        /** Only a scheduled day that has come can be marked. */
        canEdit: isScheduled && isPast && !isAutomaticHealthHabit(habit),
        fraction: isPast && isScheduled ? Math.min(1, value / target) : 0,
    };
}
export type HabitDay = ReturnType<typeof habitDay>;

/** The same habit with another progress on one day. */
export const withProgress = (habit: Habit, date: string, value: number): Habit =>
    ({ ...habit, currentProgress: { ...habit.currentProgress, [date]: value } });

/** About twenty steps to a goal of any size: 1, 5, 10, 50, 100, 500 and so on. */
export const goalStep = (habit: Habit): number => {
    const target = habit.goalTarget ?? 1;
    if (habit.goalType === 'time') return target > 10 ? 5 : 1;
    let step = 1;
    for (let i = 0; target / step > 20; i++) step *= i % 2 ? 2 : 5;
    return step;
};

export const habitStreak = (habit: Habit, date: string, today = getToday()): number =>
    habit.type === 'avoid' ? getAvoidStreak(habit, date, today).count : getHabitStreak(habit, date < today ? date : today);

/** 8342 as 8,342. */
export const formatAmount = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: value < 100 ? 2 : 0 });
/** For a small circle: 8342 as 8.3k. Rounded down, so that an open goal never looks reached. */
export const shortAmount = (value: number) => {
    const [size, letter] = value >= 1e6 ? [1e6, 'm'] : value >= 1e3 ? [1e3, 'k'] : [1, ''];
    if (size === 1) return formatAmount(value);
    const amount = value / size;
    return `${amount < 100 ? Math.floor(amount * 10) / 10 : Math.floor(amount)}${letter}`;
};

export const daysWord = (count: number) => (count === 1 ? 'day' : 'days');

export function habitNote(habit: Habit, date: string, today = getToday()): string {
    const day = habitDay(habit, date, today);
    if (!day.isScheduled) return 'rest day';
    if (date > today) return '';
    if (date === today && getChallenge(habit, today)?.restartsTomorrow) return 'no worries! try again tomorrow 🤘';
    if (day.isAutomatic && habit.currentProgress?.[date] == null) return 'waiting for data';
    const left = `${formatAmount(Math.max(0, day.target - day.value))} ${day.unit}`.trim();
    if (habit.type === 'avoid') {
        if (!day.isGoal) return day.isSlip ? 'slip recorded' : date === today ? 'no slips today' : 'no slips';
        if (day.isSlip) return `over the limit of ${formatAmount(day.target)} ${day.unit}`.trim();
        return day.value === day.target ? 'reached the limit' : `${left} left`;
    }
    if (day.isDone) return day.value > day.target && !day.isAutomatic ? `done · ${formatAmount(day.value)} of ${formatAmount(day.target)} ${day.unit}`.trim() : 'done';
    if (day.isCounted) return `${left} to go`;
    return date === today ? 'not yet today' : 'not done';
}
