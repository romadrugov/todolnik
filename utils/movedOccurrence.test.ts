import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayOfWeek, type RepeatConfig, type SubTask, type Task } from '../types';
import { getNextDay, isReminderDay, isSubtaskOnDay, movedOccurrence, withMovesOfForm } from './dateUtils';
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
    expect(item.movedDays).toBeNull();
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

describe('a move to a day when the task would not come', () => {
  const mondays = task({ repeat: weekly(M) });
  const plus = (days: number) => { let day = MON; for (let n = 0; n < days; n++) day = getNextDay(day); return day; };

  it('of a far occurrence leaves all the others where they are', () => {
    expect(pages(moved(mondays, plus(21), plus(23)), 32)).toEqual([0, 7, 14, 23, 28]);
    expect(pages(moved(mondays, plus(21), plus(19)), 32)).toEqual([0, 7, 14, 19, 28]);
    expect(pages(moved(task({ repeat: { type: 'monthly', days: [1] } as RepeatConfig }), '2027-02-01', '2027-02-03'), 45)).toEqual([11, 44]);
  });
  it('can be made for several occurrences', () => {
    const item = moved(moved(moved(mondays, plus(7), plus(9)), plus(21), plus(24)), MON, TUE);
    expect(pages(item, 32)).toEqual([1, 9, 14, 24, 28]);
    expect(item.dueDate).toBe(mondays.dueDate);
  });
  it('past the next occurrence keeps both', () => {
    expect(pages(moved(mondays, plus(7), plus(16)), 25)).toEqual([0, 14, 16, 21]);
  });
  it('made again moves the same occurrence, and back leaves no trace', () => {
    const once = moved(mondays, plus(7), plus(9));
    expect(moved(once, plus(9), plus(11)).movedDays).toEqual({ [plus(7)]: plus(11) });
    const back = moved(once, plus(9), plus(7));
    expect([back.movedDays, back.skippedOn]).toEqual([null, []]);
  });
  it('onto a day that another occurrence has left', () => {
    expect(pages(moved(moved(mondays, plus(14), plus(16)), plus(7), plus(14)), 22)).toEqual([0, 14, 16, 21]);
  });
  it('from a day to which two are carried takes both', () => {
    const item = moved(task({ repeat: weekly(M, Th) }), MON, plus(4));
    setToday(plus(4));
    expect(pages(moved(item, plus(4), plus(5)), 8).filter(n => n >= 4)).toEqual([5, 7]);
  });
  it('waits when missed, until it is done, skipped or the next one comes', () => {
    const item = moved(mondays, MON, WED);
    setToday(plus(4));
    expect(pages(item, 8)).toEqual([2, 3, 4, 7]);
    expect(pages({ ...item, carryOver: false }, 8)).toEqual([2, 7]);
    expect(pages({ ...item, skippedOn: [plus(3)] }, 8)).toEqual([2, 7]);
    const done = { ...item, completedOn: [plus(3)] };
    expect(pages(done, 8)).toEqual([2, 3, 7]);
    setToday(plus(20));
    expect(pages(done, 8)).toContain(3);
  });
  it('done on the new day does not come back', () => {
    const item = { ...moved(mondays, plus(7), plus(5)), completedOn: [plus(5)] };
    for (const day of [plus(6), plus(7), plus(8)]) {
      setToday(day);
      expect(getTasksForDate([item], day), day).toHaveLength(0);
    }
    setToday(plus(14));
    expect(getTasksForDate([item], plus(14))).toHaveLength(1);
  });
  it('of an old move, kept in the due day, frees the days before it', () => {
    const old = task({ repeat: weekly(M), dueDate: WED });
    expect(pages(moved(old, WED, plus(17)), 22)).toEqual([7, 14, 17, 21]);
  });
  it('brings the reminder along', () => {
    const item = moved(mondays, plus(7), plus(9));
    expect(Array.from({ length: 15 }, (_, n) => n).filter(n => isReminderDay(item, plus(n)))).toEqual([0, 9, 14]);
    expect(isReminderDay({ ...item, completedOn: [plus(9)] }, plus(9))).toBe(false);
  });
  it('brings the subtasks along', () => {
    const step = (change: Partial<SubTask> = {}): SubTask => ({ id: 's', title: 's', completedOn: [], position: 0, carryOver: true, repeat: null, ...change });
    const item = moved(mondays, plus(7), plus(9));
    expect(isSubtaskOnDay(step({ completedOn: [MON] }), item, plus(9))).toBe(true);
    expect(isSubtaskOnDay(step({ repeat: weekly(M) }), item, plus(9))).toBe(true);
    expect(isSubtaskOnDay(step({ repeat: weekly(F) }), item, plus(9))).toBe(false);
    const early = moved(mondays, plus(7), plus(5));
    expect(isSubtaskOnDay(step({ completedOn: [MON] }), early, plus(5))).toBe(true);
    setToday(plus(6));
    expect(isSubtaskOnDay(step({ completedOn: [plus(5)] }), early, plus(6))).toBe(false);
    expect(isSubtaskOnDay(step({ completedOn: [plus(5)] }), early, plus(14))).toBe(true);
  });
  it('is forgotten when the form gives the series another start or repeat', () => {
    const item = moved(mondays, plus(7), plus(9));
    expect(withMovesOfForm(item, { ...item, title: 'new' }).movedDays).toEqual(item.movedDays);
    expect(withMovesOfForm(item, { ...item, repeat: weekly(F) }).movedDays).toBeNull();
    expect(withMovesOfForm(item, { ...item, dueDate: plus(7) }).movedDays).toBeNull();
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
