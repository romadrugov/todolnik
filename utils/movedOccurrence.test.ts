import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayOfWeek, type RepeatConfig, type SubTask, type Task } from '../types';
import { getNextDay, movedOccurrence } from './dateUtils';
import { getTasksForDate } from './dayProgress';
import { updateTaskCompletionFromSubtasks, withSubtasksOfForm } from './subtaskCompletion';

const { M, T, W, Th, F, S, Su } = DayOfWeek;
const weekly = (...days: DayOfWeek[]) => ({ type: 'weekly', days }) as RepeatConfig;
const everyDay = weekly(M, T, W, Th, F, S, Su);
const MON = '2026-12-21', TUE = '2026-12-22', WED = '2026-12-23';
const task = (change: Partial<Task> = {}): Task =>
  ({ id: 'task', title: 'task', listId: 'home', dueDate: '2026-11-02', completedOn: ['2026-12-18', '2026-12-19', '2026-12-20'], repeat: null, position: 0, carryOver: true, ...change });
const setToday = (day: string) => vi.setSystemTime(new Date(`${day}T10:00:00`));
/** Days from Monday, December 21, on whose pages the task is. */
const pages = (item: Task, length = 15) => {
  const days: number[] = [];
  for (let n = 0, day = MON; n < length; n++, day = getNextDay(day)) if (getTasksForDate([item], day).length) days.push(n);
  return days;
};
const moved = (item: Task, from: string, to: string) => ({ ...item, ...movedOccurrence(item, from, to) });

beforeEach(() => { vi.useFakeTimers(); setToday(MON); });
afterEach(() => { vi.useRealTimers(); });

describe('moving a repeating task', () => {
  it('to a day when it comes anyway frees the day it was on', () => {
    expect(pages(moved(task({ repeat: everyDay }), MON, TUE), 5)).toEqual([1, 2, 3, 4]);
    expect(pages(moved(task({ repeat: weekly(M, W, F) }), MON, WED), 8)).toEqual([2, 4, 7]);
  });
  it('to another day leaves only its own days in the calendar', () => {
    expect(pages(moved(task({ repeat: weekly(M) }), MON, WED))).toEqual([2, 7, 14]);
  });
  it('back to a day of its own ends the earlier move', () => {
    setToday(WED);
    const item = moved(moved(task({ repeat: weekly(M) }), MON, WED), WED, '2026-12-28');
    expect(pages(item).filter(n => n >= 2)).toEqual([7, 14]);
  });
  it('to an earlier day does not leave it on the later one', () => {
    expect(pages(moved(task({ repeat: weekly(M) }), '2026-12-28', '2026-12-26')).filter(n => n > 0)).toEqual([5, 14]);
  });
  it('to a day skipped before brings it back there', () => {
    expect(pages(moved(task({ repeat: everyDay, skippedOn: [TUE] }), MON, TUE), 3)).toEqual([1, 2]);
  });
  it('keeps the next occurrence waiting when that one is missed too', () => {
    const item = moved(task({ repeat: weekly(M) }), MON, WED);
    for (const day of ['2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']) {
      setToday(day);
      expect(getTasksForDate([item], day), day).toHaveLength(1);
    }
  });
});

it('an open task of Monday and Tuesday is on the page of Tuesday already on Monday', () => {
  expect(pages(task({ repeat: weekly(M, T) }), 3)).toEqual([0, 1]);
});

describe('the last subtask', () => {
  const step = (id: string, change: Partial<SubTask> = {}): SubTask => ({ id, title: id, completedOn: [], position: 0, carryOver: true, repeat: null, ...change });
  const oneOff = (...subtasks: SubTask[]) => task({ dueDate: MON, completedOn: [], subtasks });

  it('of a later day does not finish a task with a step left from today', () => {
    const later = step('later', { dueDate: WED, completedOn: [WED] });
    expect(updateTaskCompletionFromSubtasks(oneOff(step('now'), later), WED).completedOn).toEqual([]);
    expect(updateTaskCompletionFromSubtasks(oneOff(step('now', { completedOn: [MON] }), later), MON).completedOn.sort()).toEqual([MON, WED]);
  });
  it('of today finishes the day while another step waits for its own later day', () => {
    expect(updateTaskCompletionFromSubtasks(oneOff(step('now', { completedOn: [MON] }), step('later', { dueDate: WED })), MON).completedOn).toEqual([MON]);
  });
  it('is not held up by a missed step that is not carried over', () => {
    const item = oneOff(step('now', { completedOn: [MON] }), step('missed', { dueDate: '2026-12-16', carryOver: false }));
    expect(updateTaskCompletionFromSubtasks(item, MON).completedOn).toEqual([MON]);
  });
  it('ticked in the form finishes the task, and unticked there opens it again', () => {
    const [open, done] = [oneOff(step('a')), oneOff(step('a', { completedOn: [MON] }))];
    expect(withSubtasksOfForm(open, done).completedOn).toEqual([MON]);
    expect(withSubtasksOfForm({ ...done, completedOn: [MON] }, { ...open, completedOn: [MON] }).completedOn).toEqual([]);
  });
  it('a form saved without changes to the subtasks leaves the ticks alone', () => {
    const item = { ...oneOff(step('a')), completedOn: [MON] };
    expect(withSubtasksOfForm(item, { ...item, title: 'new' }).completedOn).toEqual([MON]);
  });
});
