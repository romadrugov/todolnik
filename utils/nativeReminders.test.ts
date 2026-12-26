import { beforeEach, expect, it, vi } from 'vitest';
import { DayOfWeek as D, type Task } from '../types';
import { toLocalISOString } from './dateUtils';
import { buildCheckins } from './eveningCheckin';
import { createNativeReminders, planReminders, type NativeAccess, type NativeRecord } from './nativeReminders';
import { saveNotificationSettings } from './notificationSettings';

const day = (n: number) => { const now = new Date(); return toLocalISOString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12)); };
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, title: id, listId: 'home', position: 0, dueDate: day(1), completedOn: [], repeat: null, carryOver: true, reminder: '09:00', ...more } as Task);
const lists = [{ id: 'home', name: 'home' }, { id: 'work', name: 'work' }];
const everyDay = { type: 'weekly' as const, days: [D.M, D.T, D.W, D.Th, D.F, D.S, D.Su] };

/** Keeps records like the phone does. */
function phone(access: NativeAccess = 'granted') {
    const state = { records: [] as NativeRecord[], noted: [] as { taskId: string; dueDate: string; timestamp: number }[], access, hidden: [] as string[] };
    const plugin = {
        read: async () => ({ records: state.records }), write: async ({ records }: { records: NativeRecord[] }) => { await Promise.resolve(); state.records = records; },
        readNoted: async () => ({ noted: state.noted }),
        forgetNoted: async ({ taskId, dueDate }: { taskId: string; dueDate: string }) => { state.noted = state.noted.filter(item => item.taskId !== taskId || item.dueDate !== dueDate); },
        hide: async ({ id }: { id: string }) => { state.hidden.push(id); }, showTest: async () => ({ isShown: true }), openSettings: async () => {},
        readAccess: async () => ({ access: state.access }), requestAccess: vi.fn(async () => ({ access: state.access = 'granted' as NativeAccess })),
        addListener: async () => ({ remove: async () => {} }),
    };
    return { state, plugin, reminders: createNativeReminders(plugin) };
}
const ids = (records: NativeRecord[]) => records.map(record => record.id);

beforeEach(() => localStorage.clear());

it('plans the days of a task in local time, three months ahead', () => {
    expect(planReminders([task('milk'), task('no reminder', { reminder: null })], lists)).toEqual([
        { id: `milk-${day(1)}`, group: 'task', title: 'milk', body: "Don't forget to complete this task from «home»", at: `${day(1)}T09:00`, dueDate: day(1), taskId: 'milk', listId: 'home' }]);
    const daily = planReminders([task('run', { repeat: everyDay, dueDate: day(0), completedOn: [day(0)], skippedOn: [day(2)] })]);
    expect(daily).toHaveLength(88);
    expect(daily[0].dueDate).toBe(day(1));
    expect(daily[1].dueDate).toBe(day(3));
});
it('comes before the time of the task, and says that time also after the list is renamed', async () => {
    const { state, reminders } = phone();
    const early = [task('doctor', { time: '10:00' }), task('train', { time: '00:05', reminder: '23:55' })];
    await reminders.replaceTasks(early, lists);
    expect(state.records.map(record => [record.at, record.dueDate, record.body])).toEqual([
        [`${day(1)}T09:00`, day(1), 'At 10:00, from «home»'], [`${day(0)}T23:55`, day(1), 'At 00:05, from «home»']]);
    await reminders.renameList('home', 'house');
    expect(state.records[0].body).toBe('At 10:00, from «house»');
    await reminders.add(early[0], day(1));
    expect(state.records.at(-1)!.body).toBe('At 10:00');
});
it('keeps tasks and evening check-ins apart', async () => {
    const { state, reminders } = phone();
    const noon = new Date(); noon.setHours(12, 0, 0, 0);
    await reminders.replaceTasks([task('milk')], lists);
    await reminders.replaceCheckins(buildCheckins('21:30', { openTasks: ['milk'], openHabits: [] } as never, noon));
    expect(state.records).toHaveLength(8);
    expect(state.records[1]).toMatchObject({ group: 'checkin', body: 'Still open: milk', at: `${day(0)}T21:30` });
    await reminders.replaceTasks([]);
    expect(state.records.every(record => record.group === 'checkin')).toBe(true);
    await reminders.replaceCheckins([]);
    expect(state.records).toEqual([]);
});
it('changes single reminders without losing one that comes at the same time', async () => {
    const { state, reminders } = phone();
    await reminders.replaceTasks([task('milk'), task('run', { repeat: everyDay }), task('call', { listId: 'work' })], lists);
    await Promise.all([reminders.cancel('run', day(1)), reminders.cancel('milk'), reminders.renameList('work', 'office'), reminders.add(task('bread'), day(1), 'home')]);
    expect(ids(state.records)).not.toContain(`run-${day(1)}`);
    expect(ids(state.records)).toEqual(expect.arrayContaining([`run-${day(2)}`, `bread-${day(1)}`]));
    expect(ids(state.records)).not.toContain(`milk-${day(1)}`);
    expect(state.records.find(record => record.taskId === 'call')!.body).toContain('«office»');
    expect(state.hidden).toEqual([`run-${day(1)}`]);
    await reminders.cancelList('work');
    expect(state.records.some(record => record.taskId === 'call')).toBe(false);
});
it('plans nothing while reminders are turned off', async () => {
    const { state, reminders } = phone();
    saveNotificationSettings({ reminders: false });
    await reminders.replaceTasks([task('milk')], lists);
    await reminders.add(task('milk'), day(1));
    expect(state.records).toEqual([]);
});
it('asks for permission by itself once, and only when there is something to show', async () => {
    const { state, plugin, reminders } = phone('default');
    await reminders.replaceTasks([]);
    expect(plugin.requestAccess).not.toHaveBeenCalled();
    await reminders.replaceTasks([task('milk')]);
    expect(reminders.lastAccess()).toBe('granted');
    state.access = 'default';
    await reminders.replaceTasks([task('milk')]);
    expect(plugin.requestAccess).toHaveBeenCalledOnce();
});
it('hands over the ticks and drops those older than a week', async () => {
    const { state, reminders } = phone();
    state.noted = [{ taskId: 'gone', dueDate: day(-9), timestamp: Date.now() - 9 * 86400000 }, { taskId: 'milk', dueDate: day(0), timestamp: Date.now() }];
    expect(await reminders.readNoted()).toEqual([{ taskId: 'milk', dueDate: day(0) }]);
    expect(state.noted).toHaveLength(1);
    await reminders.forgetNoted('milk', day(0));
    expect(state.noted).toEqual([]);
});
