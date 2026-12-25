import { describe, expect, it } from 'vitest';
import type { SubTask, Task } from '../types';
import { dueOfTicked, getToday, getTomorrow, getYesterday, isPlainDueSatisfiedByCompletions, isSubtaskForDate, isTaskForDate } from './dateUtils';
import { broughtBack, subtaskHints, taskHints } from './titleHints';

const today = getToday();
const yesterday = getYesterday();
const tomorrow = getTomorrow();
const task = (title: string, change: Partial<Task> = {}): Task => ({ id: title, title, listId: 'home', dueDate: today, completedOn: [], repeat: null, position: 0, carryOver: true, userId: 'me', ...change });
const done = (title: string, day = yesterday, change: Partial<Task> = {}) => task(title, { dueDate: day, completedOn: [day], ...change });
const step = (title: string, completedOn: string[] = []): SubTask => ({ id: title, title, completedOn, position: 0, carryOver: true, repeat: null });

describe('hints for a title', () => {
  const titles = (query: string, tasks: Task[]) => taskHints(query, tasks, 'home').map(hint => hint.title);

  it('start with the second letter and match the start of any word', () => {
    const tasks = [done('Milk'), done('oat milk'), done('camomile')];
    expect(titles('m', tasks)).toEqual([]);
    expect(titles('mil', tasks)).toEqual(['Milk', 'oat milk']);
  });
  it('offer three at most, the exact one first and then the latest', () => {
    expect(titles('milk', [done('milk 1', '2026-01-01'), done('milk 2', '2026-01-02'), done('milk 3', '2026-01-03'), done('milk', '2025-01-01')])).toEqual(['milk', 'milk 3', 'milk 2']);
  });
  it('offer one of several with the same name', () => {
    expect(taskHints('milk', [done('Milk', '2026-01-01', { id: 'old' }), done('milk', '2026-01-02', { id: 'new' })], 'home').map(hint => hint.id)).toEqual(['new']);
  });
  it('leave out other lists, repeating tasks and unfinished ones of another name', () => {
    expect(titles('mil', [done('milk', yesterday, { listId: 'work' }), done('milk', yesterday, { repeat: { type: 'weekly', days: ['mon'] } as unknown as Task['repeat'] }), task('milk')])).toEqual([]);
  });
  it('only mention an unfinished one with exactly this name', () => {
    expect(taskHints('Milk ', [task('milk')], 'home')).toEqual([{ id: 'milk', title: 'milk', note: 'already in this list, for today', isOpen: true }]);
  });
  it('offer finished subtasks of the same task', () => {
    expect(subtaskHints('br', [step('bread', [today]), step('brush')], today).map(hint => hint.title)).toEqual(['bread']);
  });
});

describe('a task brought back', () => {
  it.each([['yesterday', yesterday], ['today', today], ['long ago', '2026-01-01']])('is open today when it was done %s, with its notes and subtasks', (_, day) => {
    const back = broughtBack(done('milk', day, { details: 'oat', completedBy: { [day]: 'me' }, subtasks: [step('two', [day])] }), today);
    expect(isTaskForDate(back, today)).toBe(true);
    expect(isPlainDueSatisfiedByCompletions(back.dueDate, back.completedOn)).toBe(false);
    expect(back.details).toBe('oat');
    expect(isSubtaskForDate(back.subtasks![0], back.dueDate, today)).toBe(true);
    expect(Object.keys(back.completedBy!)).toEqual(back.completedOn);
  });
  it('still counts as done on the day before', () => {
    const back = broughtBack(done('milk'), today);
    expect(back.completedOn).toEqual([yesterday]);
    expect(isTaskForDate(back, yesterday)).toBe(true);
  });
  it('can go to tomorrow, and then is not shown today', () => {
    const back = broughtBack(done('milk'), tomorrow);
    expect(isTaskForDate(back, tomorrow)).toBe(true);
    expect(isTaskForDate(back, today)).toBe(false);
  });
});

describe('the due day after a tick', () => {
  it('goes back to the day of the tick when the task was carried over, so it is not due again today', () => {
    const carried = task('milk');
    const ticked = { ...carried, dueDate: dueOfTicked(carried, yesterday), completedOn: [yesterday] };
    expect(ticked.dueDate).toBe(yesterday);
    expect(isTaskForDate(ticked, today)).toBe(false);
  });
  it('stays for a repeating task and for one that was moved ahead', () => {
    expect(dueOfTicked(task('milk', { repeat: { type: 'weekly', days: ['mon'] } as unknown as Task['repeat'] }), yesterday)).toBe(today);
    expect(dueOfTicked(task('milk', { dueDate: tomorrow }), yesterday)).toBe(tomorrow);
  });
});
