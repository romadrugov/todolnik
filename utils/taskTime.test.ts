import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { taskFormOf, taskOfForm } from '../components/editor/taskForm';
import { mapAppTaskToSupabaseTask, mapSupabaseTaskToAppTask } from '../context/services/mapperService';
import { normalizeTaskSyncPayload } from '../context/services/taskSyncService';
import { deadlineMark } from './deadline';
import { getToday, toLocalISOString } from './dateUtils';
import { reminderFor, reminderMoment, taskTime } from './taskTime';
import { broughtBack } from './titleHints';

const task = (more: Partial<Task>): Task => ({ id: 'a', title: 'a', listId: 'l', dueDate: '2026-12-28', completedOn: [], repeat: null, position: 0, ...more });
const day = (shift: number) => { const date = new Date(); date.setDate(date.getDate() + shift); return toLocalISOString(date); };

describe('time of a task', () => {
    it('is that of the reminder in a task made by an older version', () => {
        expect(taskTime({ reminder: '09:30' })).toEqual({ time: '09:30', before: 0 });
        expect(taskTime({ reminder: '9:05', time: null })).toEqual({ time: '09:05', before: 0 });
        expect(taskTime({})).toBeNull();
        expect(taskTime({ reminder: '' })).toBeNull();
    });
    it('comes back with every reminder, also across midnight', () => {
        for (const time of ['10:00', '00:05', '00:00', '23:59'])
            for (const before of [null, 0, 10, 60]) expect(taskTime({ time, reminder: reminderFor(time, before) })).toEqual({ time, before });
    });
    it('follows a reminder that an older version changed or took off', () => {
        expect(taskTime({ time: '10:00', reminder: '15:00' })).toEqual({ time: '15:00', before: 0 });
        expect(taskTime({ time: '10:00', reminder: null })).toEqual({ time: '10:00', before: null });
    });
    it('puts a reminder before midnight on the day before', () => {
        const at = (time: string, before: number) => reminderMoment({ time, reminder: reminderFor(time, before) }, '2027-01-01');
        expect(at('00:05', 10)).toEqual(new Date(2026, 11, 31, 23, 55));
        expect(at('10:00', 60)).toEqual(new Date(2027, 0, 1, 9, 0));
        expect(reminderMoment({ reminder: '23:55' }, '2027-01-01')).toEqual(new Date(2027, 0, 1, 23, 55));
    });
});

describe('time and deadline in the form', () => {
    it('keeps an untouched task as it is, except that an old reminder gets its time', () => {
        const old = task({ reminder: '09:00' }), form = taskFormOf(old);
        expect(taskOfForm(form, 'l', form, old)).toMatchObject({ reminder: '09:00', time: '09:00', deadline: null });
        const own = task({ time: '10:00', reminder: '09:00', deadline: '2026-12-30' }), ownForm = taskFormOf(own);
        expect(taskOfForm(ownForm, 'l', ownForm, own)).toMatchObject({ reminder: '09:00', time: '10:00', deadline: '2026-12-30' });
    });
    it('takes the reminder off with the time, and the deadline off with a repeat', () => {
        const own = task({ time: '10:00', reminder: '09:00', deadline: '2026-12-30' }), form = taskFormOf(own);
        expect(taskOfForm({ ...form, time: null, repeat: { type: 'monthly', days: [1] } }, 'l', form, own)).toMatchObject({ reminder: null, time: null, deadline: null });
    });
});

describe('time and deadline on the server', () => {
    it('are sent and read, also from the queue of offline changes', () => {
        const row = normalizeTaskSyncPayload(mapAppTaskToSupabaseTask(task({ time: '10:00', deadline: '2026-12-30' })));
        expect(row).toMatchObject({ due_time: '10:00', deadline: '2026-12-30' });
        expect(mapSupabaseTaskToAppTask(row as never)).toMatchObject({ time: '10:00', deadline: '2026-12-30' });
        expect(normalizeTaskSyncPayload({ time: '10:00' })).toEqual({ due_time: '10:00' });
    });
    it('are left alone by a task cached before they existed', () => {
        const row = mapAppTaskToSupabaseTask(task({ reminder: '09:00' }));
        expect(row).not.toHaveProperty('due_time');
        expect(row).not.toHaveProperty('deadline');
        expect(row).not.toHaveProperty('moved_days');
    });
    it('go together with the moves of a repeating task', () => {
        const movedDays = { '2027-01-04': '2027-01-06' };
        const row = normalizeTaskSyncPayload(mapAppTaskToSupabaseTask(task({ movedDays })));
        expect(row).toMatchObject({ moved_days: movedDays });
        expect(mapSupabaseTaskToAppTask(row as never)).toMatchObject({ movedDays });
        expect(mapAppTaskToSupabaseTask(task({ movedDays: null }))).toMatchObject({ moved_days: null });
    });
});

describe('deadline', () => {
    it('stands out from its last day on, but not in a finished task', () => {
        expect(deadlineMark(day(1))).toEqual({ text: 'by tomorrow', isDue: false });
        expect(deadlineMark(getToday())).toEqual({ text: 'last day', isDue: true });
        expect(deadlineMark(day(-1))).toEqual({ text: '1 day late', isDue: true });
        expect(deadlineMark(day(-3), getToday(), true).isDue).toBe(false);
        expect(deadlineMark(day(1), day(2))).toEqual({ text: 'after deadline', isDue: true });
    });
    it('that has passed does not come back with a finished task', () => {
        expect(broughtBack(task({ deadline: '2026-12-20' }), '2026-12-28').deadline).toBeNull();
        expect(broughtBack(task({ deadline: '2026-12-30' }), '2026-12-28').deadline).toBe('2026-12-30');
    });
});
