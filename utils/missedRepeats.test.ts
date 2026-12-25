import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayOfWeek, type RepeatConfig, type SubTask, type Task } from '../types';
import { isSubtaskForDate, isTaskForDate, isTaskShownOnRelativeTomorrowView } from './dateUtils';

const { M, T, W, Th, F, S, Su } = DayOfWeek;
const weekly = (...days: DayOfWeek[]) => ({ type: 'weekly', days }) as RepeatConfig;
const step = (id: string, change: Partial<SubTask> = {}): SubTask => ({ id, title: id, completedOn: [], position: 0, carryOver: true, repeat: null, ...change });
const task = (repeat: RepeatConfig | null, change: Partial<Task> = {}): Task =>
  ({ id: 'task', title: 'task', listId: 'home', dueDate: '2026-11-02', completedOn: [], repeat, position: 0, carryOver: true, userId: 'me', ...change });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** The days of December 2026 on which the task is there when that day is today. The 21st is a Monday. */
const daysOf = (item: Task, from: number, to: number) => {
  const days: number[] = [];
  for (let day = from; day <= to; day++) {
    vi.setSystemTime(new Date(2026, 11, day, 10));
    if (isTaskForDate(item, `2026-12-${day}`)) days.push(day);
  }
  return days;
};

describe('a repeating task done late', () => {
  it('waits every day until it is done, also with the first day of the series as its due day', () => {
    expect(daysOf(task(weekly(M), { completedOn: ['2026-12-14'] }), 21, 24)).toEqual([21, 22, 23, 24]);
  });
  it('comes back on its next day', () => {
    expect(daysOf(task(weekly(M), { completedOn: ['2026-12-14', '2026-12-23'] }), 24, 29)).toEqual([28, 29]);
  });
  it('keeps the occurrence on the very next day', () => {
    expect(daysOf(task(weekly(M, W, F), { completedOn: ['2026-12-18', '2026-12-22'] }), 23, 25)).toEqual([23, 24, 25]);
  });
  it('comes back on its next day when an older app has moved its due day', () => {
    expect(daysOf(task(weekly(M), { dueDate: '2026-12-23', completedOn: ['2026-12-14', '2026-12-23'] }), 24, 28)).toEqual([28]);
  });
  it('does not wait when it is not carried over', () => {
    expect(daysOf(task(weekly(M), { completedOn: ['2026-12-14'], carryOver: false }), 21, 24)).toEqual([21]);
  });
});

describe('the checklist of a task that comes every day', () => {
  it('is there again the day after it was ticked', () => {
    const item = task(weekly(M, T, W, Th, F, S, Su), { subtasks: [step('a', { completedOn: ['2026-12-20', '2026-12-21'] })] });
    for (const day of ['2026-12-21', '2026-12-22', '2026-12-23']) {
      vi.setSystemTime(new Date(`${day}T10:00:00`));
      expect(isSubtaskForDate(item.subtasks![0], item.dueDate, day, item.repeat)).toBe(true);
    }
  });
});

describe('a subtask set for tomorrow', () => {
  it('shows its task on tomorrow while the task itself is due today', () => {
    vi.setSystemTime(new Date('2026-12-21T10:00:00'));
    const item = task(null, { dueDate: '2026-12-21', subtasks: [step('tickets'), step('hotel', { dueDate: '2026-12-22' })] });
    expect(isTaskForDate(item, '2026-12-21') && isTaskForDate(item, '2026-12-22')).toBe(true);
    expect(isTaskShownOnRelativeTomorrowView(item, '2026-12-22', '2026-12-21')).toBe(true);
  });
});
