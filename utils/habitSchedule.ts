import { DayOfWeek, type Habit, type RepeatConfig, type HabitScheduleEntry } from '../types';
export const WEEKDAYS = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su];
export const dailyRepeat = (): RepeatConfig => ({type:'weekly', days:[...WEEKDAYS]});
export function normalizeRepeat(value?: RepeatConfig): RepeatConfig {
    if (value?.type === 'weekly' && Array.isArray(value.days)) {
        const days = WEEKDAYS.filter(d => value.days.includes(d));
        if (days.length) return {type:'weekly',days};
    }
    if (value?.type === 'monthly' && Array.isArray(value.days)) {
        const days = [...new Set(value.days.filter(d => Number.isInteger(d) && d >= 1 && d <= 31))].sort((a,b)=>a-b);
        if (days.length) return {type:'monthly',days};
    }
    return dailyRepeat();
}
export function repeatForDate(habit: Pick<Habit,'schedule'>, date: string): RepeatConfig {
    const entries = Array.isArray(habit.schedule) ? habit.schedule : [];
    const entry = entries.filter(e => e && e.from <= date).sort((a,b)=>b.from.localeCompare(a.from))[0];
    return normalizeRepeat(entry?.repeat);
}
type ScheduledHabit = Pick<Habit,'schedule'|'startDate'> & Partial<Pick<Habit,'type'|'approach'|'goalTarget'|'dailyCount'|'completedOn'|'currentProgress'>>;
const isFulfilled = (habit: ScheduledHabit, date: string) => habit.approach === 'goal' && (habit.goalTarget ?? 0) > 0
    ? (habit.currentProgress?.[date] ?? 0) >= habit.goalTarget!
    : (habit.completedOn ?? []).filter(d => d === date).length >= Math.max(1, habit.dailyCount ?? 1);
/** Days before a change of the schedule follow the old one, with one exception: a day that the
 * new schedule leaves out counts only when the habit was done. Otherwise a habit made daily and
 * later moved to Mon, Wed, Fri would have a miss on every Tuesday of its past. */
export function isHabitScheduled(habit: ScheduledHabit, date:string): boolean {
    if (date < habit.startDate || !repeatIncludesDate(repeatForDate(habit,date),date)) return false;
    if (habit.type !== 'do' || !Array.isArray(habit.schedule) || !habit.schedule.length) return true;
    return repeatIncludesDate(repeatForDate(habit,'9999-12-31'),date) || isFulfilled(habit,date);
}
export function repeatIncludesDate(repeat: RepeatConfig, date: string): boolean {
    const day = new Date(date+'T00:00:00Z');
    return repeat.type === 'weekly' ? repeat.days.includes(WEEKDAYS[(day.getUTCDay()+6)%7]) : repeat.days.includes(day.getUTCDate());
}
/** Show only the selected schedule's days in the weekly widget, without changing
 * the historical schedule used to record completions and calculate statistics. */
export function weeklyHabitDates(habit: ScheduledHabit, week: string[], anchor: string): string[] {
    const selected = repeatForDate(habit, anchor < habit.startDate ? habit.startDate : anchor);
    return week.filter(date => repeatIncludesDate(selected, date) && (date < habit.startDate || isHabitScheduled(habit,date)));
}
/** Update only from the effective date; what was done before keeps its original schedule. */
export function updateHabitSchedule(existing: HabitScheduleEntry[] | undefined, repeat: RepeatConfig, from:string): HabitScheduleEntry[] | undefined {
    const next = normalizeRepeat(repeat);
    if (JSON.stringify(repeatForDate({schedule:existing},from)) === JSON.stringify(next)) return existing;
    const isChallengeStart = existing?.some(e => e.from === from && e.isChallengeStart);
    return [...(existing ?? []).filter(e=>e.from < from), {from,repeat:next,...(isChallengeStart && {isChallengeStart})}];
}
/** The same schedule, with a challenge that starts again on the given day. */
export function restartChallenge(habit: Pick<Habit,'schedule'>, from: string): HabitScheduleEntry[] {
    const rest = (habit.schedule ?? []).filter(e => e.from !== from);
    return [...rest, {from,repeat:repeatForDate(habit,from),isChallengeStart:true}].sort((a,b)=>a.from.localeCompare(b.from));
}
/** The day from which the challenge counts, as of a day. */
export const challengeStart = (habit: Pick<Habit,'schedule'|'startDate'>, date: string): string =>
    (Array.isArray(habit.schedule) ? habit.schedule : []).filter(e => e?.isChallengeStart && e.from <= date)
        .reduce((start, e) => e.from > start ? e.from : start, habit.startDate);
export function scheduledDates(habit: ScheduledHabit, end:string, from=habit.startDate): string[] {
    const dates:string[] = [];
    const d = new Date((from < habit.startDate ? habit.startDate : from)+'T00:00:00Z');
    const last = new Date(end+'T00:00:00Z');
    while (d <= last) {
        const date=d.toISOString().slice(0,10);
        if (isHabitScheduled(habit,date)) dates.push(date);
        d.setUTCDate(d.getUTCDate()+1);
    }
    return dates;
}
