import { describe, expect, it } from 'vitest';
import type { SubTask, Task } from '../types';
import { taskFormOf, taskOfForm } from '../components/editor/taskForm';
import { getDayAfterTomorrow, getToday, getTomorrow, getYesterday, isSubtaskForDate, isTaskForDate, movedTo } from './dateUtils';

const today = getToday(), tomorrow = getTomorrow(), yesterday = getYesterday(), later = getDayAfterTomorrow();
const step = (id: string, change: Partial<SubTask> = {}): SubTask => ({ id, title: id, completedOn: [], position: 0, carryOver: true, repeat: null, ...change });
const task = (dueDate: string, subtasks: SubTask[], change: Partial<Task> = {}): Task =>
  ({ id: 'task', title: 'task', listId: 'home', dueDate, completedOn: [], repeat: null, position: 0, carryOver: true, userId: 'me', subtasks, ...change });
const shown = (item: Task, date: string) => item.subtasks!.filter(st => isSubtaskForDate(st, item.dueDate, date, item.repeat)).map(st => st.id);

describe('subtasks of a task set for a later day', () => {
  it('are shown there when their own day has passed and they are still open', () => {
    const item = task(tomorrow, [
      step('open', { dueDate: '2026-05-14' }),
      step('done', { dueDate: '2026-05-13', completedOn: ['2026-05-13'] }),
      step('done late', { dueDate: '2026-05-13', completedOn: ['2026-05-20'] }),
      step('not carried', { dueDate: '2026-05-14', carryOver: false }),
    ]);
    expect(shown(item, tomorrow)).toEqual(['open']);
    expect(shown(item, later)).toEqual([]);
    expect(isTaskForDate(item, today)).toBe(false);
  });
  it('keep a day of their own that has not passed', () => {
    expect(shown(task(later, [step('today', { dueDate: today }), step('tomorrow', { dueDate: tomorrow })]), later)).toEqual([]);
  });
});

describe('moving a one-off task', () => {
  const carried = task(today, [
    step('open', { dueDate: today }),
    step('done', { dueDate: today, completedOn: [today] }),
    step('own day', { dueDate: later }),
    step('repeating', { dueDate: today, repeat: { type: 'monthly', days: [1] } as unknown as SubTask['repeat'] }),
  ]);
  it('takes along the open subtasks of the same day and leaves the others', () => {
    const moved = movedTo(carried, tomorrow);
    expect(moved.dueDate).toBe(tomorrow);
    expect(moved.subtasks!.map(st => st.dueDate)).toEqual([undefined, today, later, today]);
    expect(shown(moved, tomorrow)).toContain('open');
    expect(shown(moved, today)).not.toContain('open');
  });
  it('comes back as it was', () => {
    expect(shown(movedTo(movedTo(carried, tomorrow), today), today)).toEqual(shown(carried, today));
  });
  it('works the same in the form, where an untouched date changes nothing', () => {
    const initial = taskFormOf(carried);
    expect(taskOfForm({ ...initial, dueDate: tomorrow }, 'home', initial, carried).subtasks).toEqual(movedTo(carried, tomorrow).subtasks);
    expect(taskOfForm(initial, 'home', initial, carried).subtasks).toBe(initial.subtasks);
  });
  it('leaves the subtasks of a repeating task alone', () => {
    const repeating = task(yesterday, [step('open', { dueDate: yesterday })], { repeat: { type: 'weekly', days: [] } as unknown as Task['repeat'] });
    expect(movedTo(repeating, tomorrow).subtasks).toBe(repeating.subtasks);
  });
});
