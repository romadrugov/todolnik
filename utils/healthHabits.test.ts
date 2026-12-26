import { describe, expect, it } from 'vitest';
import type { Habit } from '../types';
import { healthMetricsForHabit, isAutomaticHealthHabit, waterEventsForChange, withGoalProgress } from './healthHabits';
import { toLocalISOString } from './dateUtils';
import { isHabitCompletionOperation, withHabitCompletion } from './habitProgress';

const now = new Date(2026, 11, 22, 12);
const date = toLocalISOString(now);
const previous = '2026-12-21';
const base: Habit = {
  id: 'water', userId: 'u', title: 'Water', type: 'do', startDate: previous,
  completedOn: [previous, date], dailyCount: 5, color: '', textColor: '',
  challengeMode: false, position: 0, healthConnect: { metric: 'water', sinceDate: date, volumeMl: 250 },
};

describe('Health Connect habits', () => {
  it('limits available metrics to compatible habit types', () => {
    expect(healthMetricsForHabit('do', 'yes_no', 'quantity')).toEqual(['water']);
    expect(healthMetricsForHabit('do', 'yes_no', 'time')).toEqual(['water']);
    expect(healthMetricsForHabit('do', 'goal', 'quantity')).toEqual(['water', 'steps', 'distance']);
    expect(healthMetricsForHabit('do', 'goal', 'time')).toEqual([]);
    expect(healthMetricsForHabit('avoid', 'yes_no', 'quantity')).toEqual([]);
    expect(healthMetricsForHabit('avoid', 'goal', 'quantity')).toEqual([]);
    expect(healthMetricsForHabit('avoid', 'goal', 'time')).toEqual([]);
  });
  it('does not export old marks or an unchanged count when linking', () => {
    expect(waterEventsForChange(base, previous, 1, 2, now)).toBeUndefined();
    expect(waterEventsForChange(base, date, 1, 1, now)).toBeUndefined();
  });
  it('creates a stable new water event for each real tap, resets only its own events', () => {
    let habit = base;
    for (let i = 0; i < 4; i++) {
      habit = { ...habit, healthWaterEvents: waterEventsForChange(habit, date, i+1, i+2, now, () => String(i)) };
    }
    expect(habit.healthWaterEvents?.map(e => e.ml)).toEqual([250,250,250,250]);
    const reset = waterEventsForChange(habit, date, 5, 0, now)!;
    expect(reset.map(e => [e.id, e.deleted, e.revision])).toEqual(['0','1','2','3'].map(id => [id,true,2]));
    expect(reset.every(e => e.ml === 0)).toBe(true);
  });
  it('undo uses original volume even after a settings change', () => {
    const events = waterEventsForChange(base, date, 1, 2, now, () => 'x')!;
    const next = { ...base, healthConnect: { ...base.healthConnect!, volumeMl: 500 }, healthWaterEvents: events };
    const undone = waterEventsForChange(next, date, 2, 1, now)!;
    expect(undone[0]).toMatchObject({id:'x', deleted:true, ml:0, revision:2});
  });
  it('keeps actual automatic value over target and marks or unmarks completion', () => {
    const steps: Habit = {...base, completedOn: [previous], approach: 'goal', goalType: 'quantity', goalTarget: 5000,
      healthConnect: { metric: 'steps', sinceDate: date }};
    expect(isAutomaticHealthHabit(steps)).toBe(true);
    const achieved = withGoalProgress(steps, date, 6200);
    expect(achieved.currentProgress?.[date]).toBe(6200);
    expect(achieved.completedOn).toContain(date);
    expect(withGoalProgress(achieved, date, 4999).completedOn).toEqual([previous]);
  });
  it('keeps linked water over the goal and preserves automatic daily totals in queue snapshots', () => {
    const quantity = {...base, approach: 'goal' as const, goalType: 'quantity' as const, goalTarget: 5};
    const next = withGoalProgress(quantity, date, 7);
    expect(next.currentProgress?.[date]).toBe(7);
    expect(next.completedOn).toContain(date);
    expect(withHabitCompletion(base, next).currentProgress?.[date]).toBe(7);
    expect(isHabitCompletionOperation({id:'op', table:'habits', type:'update', timestamp:1, retries:0,
      data:{id:'water', user_id:'u', completed_on:next.completedOn, current_progress:next.currentProgress, health_water_events:next.healthWaterEvents}})).toBe(true);
  });
});
