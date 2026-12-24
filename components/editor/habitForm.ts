import type { Habit, HealthHabitMetric, HabitType, RepeatConfig } from '../../types';
import { getToday } from '../../utils/dateUtils';
import { dailyRepeat, repeatForDate, updateHabitSchedule } from '../../utils/habitSchedule';
import { healthMetricsForHabit } from '../../utils/healthHabits';
import { getAppSettings } from '../../utils/appSettings';
import { accentListColor } from '../../utils/listColors';
import { dateText, minutesText, repeatText } from './format';

export type HabitCounting = 'check' | 'quantity' | 'time';
export interface HabitForm {
    title: string;
    details: string;
    type: HabitType;
    counting: HabitCounting;
    dailyCount: number;
    unit: string;
    quantity: number;
    quantityUnit: string;
    minutes: number;
    metric: HealthHabitMetric | '';
    volumeMl: string;
    repeat: RepeatConfig;
    startDate: string;
    challengeMode: boolean;
    challengeDays: number;
    resetChallengeOnFailure: boolean;
    color: string;
    textColor: string;
}

export const MAX_QUANTITY = 999999;
export const MAX_MINUTES = 600;
export const MAX_DAILY_COUNT = 10;
export const MAX_CHALLENGE_DAYS = 365;
const DEFAULT_QUANTITY = { quantity: 10, quantityUnit: '' };

export const habitFormOf = (habit: Partial<Habit> | null | undefined): HabitForm => {
    const form: HabitForm = {
        title: '', details: '', type: 'do', counting: 'check', dailyCount: 1, unit: '', ...DEFAULT_QUANTITY, minutes: 30,
        metric: '', volumeMl: '250', repeat: dailyRepeat(), startDate: habit?.startDate || getToday(),
        challengeMode: false, challengeDays: 30, resetChallengeOnFailure: false, 
        // An old habit without a color looks violet everywhere, so it opens violet too.
        ...accentListColor(habit?.id ? 'violet' : getAppSettings().accent),
    };
    if (!habit) return form;
    const isGoal = habit.approach === 'goal';
    const isTime = isGoal && habit.goalType === 'time';
    const today = getToday();
    return withAllowedMetric({
        ...form,
        title: habit.title || '',
        details: habit.details || '',
        type: habit.type || 'do',
        counting: isTime ? 'time' : isGoal ? 'quantity' : 'check',
        dailyCount: habit.dailyCount || 1,
        unit: habit.unit || '',
        ...(isTime ? { minutes: habit.goalTarget || 1 } : isGoal ? { quantity: habit.goalTarget || 1, quantityUnit: habit.goalUnit || '' } : {}),
        metric: habit.healthConnect?.metric ?? '',
        volumeMl: String(habit.healthConnect?.volumeMl ?? 250),
        repeat: repeatForDate(habit, form.startDate > today ? form.startDate : today),
        challengeMode: habit.challengeMode || false,
        challengeDays: habit.challengeDays || 30,
        resetChallengeOnFailure: habit.resetChallengeOnFailure || false,
        ...(habit.color ? { color: habit.color, textColor: habit.textColor || form.textColor } : {}),
    });
};

const goalOf = (counting: HabitCounting) => ({ approach: counting === 'check' ? 'yes_no' : 'goal', goalType: counting === 'time' ? 'time' : 'quantity' } as const);
export const metricsFor = ({ type, counting }: Pick<HabitForm, 'type' | 'counting'>): HealthHabitMetric[] => {
    const { approach, goalType } = goalOf(counting);
    return healthMetricsForHabit(type, approach, goalType);
};
/** The phone counts these, so their unit is fixed. */
export const isAutomaticMetric = (metric: HabitForm['metric']): boolean => metric === 'steps' || metric === 'distance';

/** Drops the health metric that the new type or way of counting cannot have, with the target it brought. */
export function withAllowedMetric(form: HabitForm): HabitForm {
    if (!form.metric || metricsFor(form).includes(form.metric)) return form;
    return { ...form, metric: '', ...(isAutomaticMetric(form.metric) ? DEFAULT_QUANTITY : {}) };
}
export function withMetric(form: HabitForm, metric: HabitForm['metric']): HabitForm {
    if (metric === form.metric) return form;
    const target = metric === 'steps' ? { quantity: 10000, quantityUnit: 'steps' } : metric === 'distance' ? { quantity: 5, quantityUnit: 'km' }
        : isAutomaticMetric(form.metric) ? DEFAULT_QUANTITY : {};
    return { ...form, metric, ...target };
}

const quantityUnit = (form: HabitForm) => form.quantityUnit.trim() || (form.quantity === 1 ? 'time' : 'times');
/** The habit in one sentence. */
export function habitSummary(form: HabitForm): string {
    const goal = form.counting === 'time' ? minutesText(form.minutes) : `${form.quantity.toLocaleString('en-US')} ${quantityUnit(form)}`;
    const amount = form.counting !== 'check' ? `${form.type === 'do' ? '' : 'no more than '}${goal} a day`
        : form.type === 'avoid' ? 'no slips'
        : form.dailyCount > 1 ? `${form.dailyCount} ${form.unit.trim() || 'times'} a day` : 'once a day';
    const rule = [amount, repeatText(form.repeat), `from ${dateText(form.startDate)}`].join(', ');
    return form.challengeMode ? `${rule}. ${form.challengeDays}-day challenge` : rule;
}
/** The number inside the shape of the card, if the habit has one. */
export function habitBadge(form: HabitForm): { value: string; unit: string } | null {
    if (form.counting === 'time') {
        const isHours = form.minutes >= 60;
        return { value: String(isHours ? +(form.minutes / 60).toFixed(1) : form.minutes), unit: isHours ? (form.minutes === 60 ? 'hour' : 'hours') : 'min' };
    }
    if (form.counting === 'quantity')
        return { value: form.quantity < 1000 ? String(form.quantity) : `${+(form.quantity / 1000).toFixed(1)}k`, unit: quantityUnit(form) };
    return form.type === 'do' && form.dailyCount > 1 ? { value: String(form.dailyCount), unit: form.unit.trim() || 'times' } : null;
}

/** What is saved. */
export function habitOfForm(form: HabitForm, habit: Partial<Habit> | null | undefined) {
    const { approach, goalType } = goalOf(form.counting);
    const isGoal = approach === 'goal';
    const isRepeated = form.type === 'do' && !isGoal;
    const today = getToday();
    return {
        title: form.title.trim(),
        // Past days keep their schedule: a change counts from today.
        schedule: updateHabitSchedule(habit?.schedule, form.repeat, habit?.id && today > form.startDate ? today : form.startDate),
        healthConnect: form.metric ? {
            metric: form.metric,
            sinceDate: habit?.healthConnect?.metric === form.metric ? habit.healthConnect.sinceDate : today,
            ...(form.metric === 'water' ? { volumeMl: Number(form.volumeMl) } : {}),
        } : habit?.healthConnect ? null : undefined,
        details: form.details.trim() || undefined,
        type: form.type,
        approach,
        dailyCount: isRepeated ? form.dailyCount : undefined,
        unit: isRepeated && form.dailyCount >= 2 ? form.unit.trim() || undefined : undefined,
        goalType: isGoal ? goalType : undefined,
        goalTarget: isGoal ? (goalType === 'time' ? form.minutes : form.quantity) : undefined,
        goalUnit: isGoal ? (goalType === 'time' ? 'min' : form.quantityUnit.trim() || undefined) : undefined,
        color: form.color,
        textColor: form.textColor,
        challengeMode: form.challengeMode,
        challengeDays: form.challengeMode ? form.challengeDays : undefined,
        resetChallengeOnFailure: form.challengeMode ? form.resetChallengeOnFailure : undefined,
        startDate: form.startDate,
    };
}
