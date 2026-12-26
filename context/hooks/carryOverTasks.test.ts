import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayOfWeek, type RepeatConfig, type SubTask, type Task } from '../../types';
import { isSubtaskOnDay, isTaskForDate, movedTo, withMovesOfForm } from '../../utils/dateUtils';
import { mapAppTaskToSupabaseTask, mapSupabaseTaskToAppTask } from '../services/mapperService';
import type { SupabaseTaskRow } from '../types/supabaseTypes';
import { carryOverTasks } from './useDataLoading';

/** The rows of `tasks`, as the server has them. */
const server = vi.hoisted(() => ({ rows: [] as { id: string }[] }));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));
vi.mock('../../supabaseClient', () => ({
  supabase: {
    from: (table: string) => {
      const data = table === 'tasks' ? server.rows : table === 'lists' ? [{ id: 'home' }] : [];
      const query = {
        select: () => query, or: () => query, eq: () => query, in: () => query,
        upsert: async (rows: { id: string }[]) => {
          server.rows = server.rows.map(row => rows.find(({ id }) => id === row.id) ?? row);
          return { error: null };
        },
        then: (resolve: (result: unknown) => void) => resolve({ data, error: null }),
      };
      return query;
    },
  },
}));

const days = { yesterday: '2026-12-25', today: '2026-12-26', tomorrow: '2026-12-27' };
const { yesterday, today, tomorrow } = days;
const daily = { type: 'weekly', days: Object.values(DayOfWeek) } as RepeatConfig;
const step = (id: string, change: Partial<SubTask> = {}): SubTask => ({ id, title: id, completedOn: [], position: 0, carryOver: true, repeat: null, ...change });
const task = (dueDate: string, change: Partial<Task> = {}): Task =>
  ({ id: 'task', title: 'task', listId: 'home', dueDate, completedOn: [], repeat: null, position: 0, carryOver: true, userId: 'me', subtasks: [], ...change });
/** The task after the app was opened on this day. */
const opened = async (item: Task, day = today) => {
  vi.setSystemTime(new Date(`${day}T10:00:00`));
  server.rows = [mapAppTaskToSupabaseTask(item) as { id: string }];
  await carryOverTasks('me', () => true, () => {});
  return mapSupabaseTaskToAppTask(server.rows[0] as unknown as SupabaseTaskRow);
};
const pages = (item: Task) => Object.entries(days).filter(([, date]) => isTaskForDate(item, date)).map(([name]) => name);
const stepsOn = (item: Task, date: string) => item.subtasks!.filter(subtask => isSubtaskOnDay(subtask, item, date)).map(({ id }) => id);

beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe('a new task', () => {
  it('for today or later is not missed yesterday', async () => {
    expect(pages(await opened(task(today)))).toEqual(['today']);
    expect(pages(await opened(task(tomorrow)))).toEqual(['tomorrow']);
  });
  it('is not brought to yesterday by its subtasks', async () => {
    const item = await opened(task(today, { subtasks: [step('a'), step('b', { dueDate: today })] }));
    expect(pages(item)).toEqual(['today']);
    expect(stepsOn(item, today)).toEqual(['a', 'b']);
  });
  it('that repeats starts on its first day', async () => {
    expect(pages(await opened(task(today, { repeat: daily })))).toEqual(['today', 'tomorrow']);
    expect(pages(await opened(task(yesterday, { repeat: daily })))).toEqual(['yesterday', 'today', 'tomorrow']);
    expect(isTaskForDate(task(today, { repeat: daily }), '2026-12-10')).toBe(false);
  });
  it('is told from a running series whose due day an older app moved to today', async () => {
    const item = await opened(task(today, { repeat: daily, completedOn: ['2026-12-20'] }));
    expect([yesterday, '2026-12-22', '2026-12-19'].map(date => isTaskForDate(item, date))).toEqual([true, true, false]);
  });
});

describe('a one-off task missed yesterday', () => {
  it('stays there with its open subtasks once it is carried over to today', async () => {
    const before = task(yesterday, { subtasks: [step('open'), step('own day', { dueDate: yesterday }), step('done', { completedOn: [yesterday] })] });
    const item = await opened(before);
    expect(item).toMatchObject({ dueDate: today, movedDays: { [yesterday]: today } });
    expect(pages(item)).toEqual(['yesterday', 'today']);
    expect(stepsOn(item, yesterday)).toEqual(['open', 'own day', 'done']);
  });
  it('is there also when it was due long before, carried over or not yet', async () => {
    vi.setSystemTime(new Date(`${today}T10:00:00`));
    expect(pages(task('2026-12-01'))).toEqual(['yesterday', 'today']);
    expect(pages(await opened(task('2026-12-01')))).toEqual(['yesterday', 'today']);
  });
  it('stays there when it is then moved on, on the page or in the form', async () => {
    const item = await opened(task(yesterday));
    expect(pages(movedTo(item, tomorrow))).toEqual(['yesterday', 'tomorrow']);
    expect(pages(withMovesOfForm(item, { ...item, dueDate: tomorrow }))).toEqual(['yesterday', 'tomorrow']);
  });
  it('does not come back to a later yesterday that it was moved over', async () => {
    const item = movedTo(await opened(task(yesterday)), '2026-12-30');
    vi.setSystemTime(new Date('2026-12-28T10:00:00'));
    expect(isTaskForDate(item, '2026-12-27')).toBe(false);
  });
  it('forgets it when the task starts to repeat', async () => {
    const item = await opened(task(yesterday));
    expect(withMovesOfForm(item, { ...item, repeat: daily }).movedDays).toBeNull();
  });
});
