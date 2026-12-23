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
export function isHabitScheduled(habit: Pick<Habit,'schedule'|'startDate'>, date:string): boolean {
    if (date < habit.startDate) return false;
    return repeatIncludesDate(repeatForDate(habit,date),date);
}
export function repeatIncludesDate(repeat: RepeatConfig, date: string): boolean {
    const day = new Date(date+'T00:00:00Z');
    return repeat.type === 'weekly' ? repeat.days.includes(WEEKDAYS[(day.getUTCDay()+6)%7]) : repeat.days.includes(day.getUTCDate());
}
/** Show only the selected schedule's days in the weekly widget, without changing
 * the historical schedule used to record completions and calculate statistics. */
export function weeklyHabitDates(habit: Pick<Habit,'schedule'|'startDate'>, week: string[], anchor: string): string[] {
    const selected = repeatForDate(habit, anchor < habit.startDate ? habit.startDate : anchor);
    return week.filter(date => repeatIncludesDate(selected, date) && (date < habit.startDate || isHabitScheduled(habit,date)));
}
/** Update only from the effective date; previous activity keeps its original schedule. */
export function updateHabitSchedule(existing: HabitScheduleEntry[] | undefined, repeat: RepeatConfig, from:string): HabitScheduleEntry[] | undefined {
    const next = normalizeRepeat(repeat);
    if (JSON.stringify(repeatForDate({schedule:existing},from)) === JSON.stringify(next)) return existing;
    return [...(existing ?? []).filter(e=>e.from < from), {from,repeat:next}];
}
export function scheduledDates(habit: Pick<Habit,'schedule'|'startDate'>, end:string, from=habit.startDate): string[] {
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
