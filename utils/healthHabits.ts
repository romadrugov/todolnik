import { v4 as uuid } from 'uuid';
import type { Habit, HabitType, HabitApproach, HabitGoalType, HealthHabitMetric, HealthWaterEvent } from '../types';
import { toLocalISOString } from './dateUtils';

/** Only check (hydration) and quantity (hydration, steps, distance) do-habits support Health Connect. */
export function healthMetricsForHabit(type: HabitType, approach: HabitApproach, goalType: HabitGoalType): HealthHabitMetric[] {
  if (type !== 'do') return [];
  if (approach === 'yes_no') return ['water'];
  return goalType === 'quantity' ? ['water', 'steps', 'distance'] : [];
}

export const isAutomaticHealthHabit = (habit: Pick<Habit, 'healthConnect'>) =>
  habit.healthConnect?.metric === 'steps' || habit.healthConnect?.metric === 'distance';

export const healthMetricLabel = (metric: HealthHabitMetric) =>
  ({ water: 'Hydration', steps: 'Steps', distance: 'Distance' })[metric];

/** Keep old progress local, export only intentional post-opt-in changes.
 * Undo consumes newest exported units first, and produces tombstones for
 * Android to delete only Todolnik's own records. */
export function waterEventsForChange(
  habit: Habit, date: string, before: number, after: number,
  now = new Date(), makeId = uuid,
): HealthWaterEvent[] | undefined {
  const config = habit.healthConnect;
  if (config?.metric !== 'water' || !config.volumeMl || date < config.sinceDate || before === after)
    return habit.healthWaterEvents;
  const delta = after - before;
  const events = [...(habit.healthWaterEvents ?? [])];
  if (delta > 0) {
    // Historic checkmarks have no known drinking time; do not invent it.
    if (date !== toLocalISOString(now)) return habit.healthWaterEvents;
    // Native HydrationRecord has a bounded volume; split large quantity edits
    // into separate stable records instead of silently losing a valid edit.
    let remainingUnits = delta;
    while (remainingUnits > 1e-8) {
      const units = Math.min(remainingUnits, 100000 / config.volumeMl);
      events.push({ id: makeId(), date, at: now.toISOString(), ml: units * config.volumeMl, units, revision: 1 });
      remainingUnits -= units;
    }
  } else {
    let remaining = -delta;
    for (let i = events.length - 1; i >= 0 && remaining > 0; i--) {
      const e = events[i];
      if (e.date !== date || e.deleted) continue;
      const amount = Math.min(remaining, e.units);
      remaining -= amount;
      const units = e.units - amount;
      events[i] = { ...e, units, ml: e.ml * units / e.units, deleted: units < 1e-8, revision: e.revision + 1 };
    }
  }
  return events;
}

export function withGoalProgress(habit: Habit, date: string, progress: number): Habit {
  const value = habit.healthConnect?.metric === 'water' ? Math.min(progress, habit.goalTarget!) : progress;
  const complete = habit.type === 'do' ? value >= habit.goalTarget! : value > habit.goalTarget!;
  const completedOn = habit.completedOn.filter(d => d !== date);
  if (complete) completedOn.push(date);
  return { ...habit,
    currentProgress: { ...habit.currentProgress, [date]: value }, completedOn,
    healthWaterEvents: waterEventsForChange(habit, date, habit.currentProgress?.[date] ?? 0, value),
  };
}
