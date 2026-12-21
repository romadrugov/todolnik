import { describe, expect, it } from 'vitest';
import type { Habit } from '../types';
import { mergeServerHabit, nextHabitCompletions } from './habitProgress';

const date = '2026-12-21';
const base: Habit = { id: 'h', userId: 'u', title: 'Water', type: 'do', startDate: date,
  completedOn: ['2026-12-20'], dailyCount: 5, color: '', textColor: '', challengeMode: false, position: 0 };

describe('habit completion intent', () => {
  it('keeps other dates and adds one per increment until the limit', () => {
    let habit = base;
    for (let i=0; i<8; i++) habit = { ...habit, completedOn: nextHabitCompletions(habit, date, 'increment') };
    expect(habit.completedOn).toEqual(['2026-12-20', ...Array(5).fill(date)]);
    expect(nextHabitCompletions(habit, date, -1)).toEqual(['2026-12-20']);
  });
  it('rejects an older server snapshot after acknowledgement, accepts newer remote progress', () => {
    const local = { ...base, updatedAt: '2026-12-21T12:00:02Z', completedOn: [date, date] };
    expect(mergeServerHabit(local, { ...base, updatedAt: '2026-12-21T12:00:01Z' }, new Map())).toEqual(local);
    const newer = { ...base, updatedAt: '2026-12-21T12:00:03Z' };
    expect(mergeServerHabit(local, newer, new Map())).toEqual(newer);
  });
});
