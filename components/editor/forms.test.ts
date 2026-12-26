import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayOfWeek, type Habit, type Task } from '../../types';
import { dailyRepeat } from '../../utils/habitSchedule';
import { accentListColor, feedTone } from '../../utils/listColors';
import { ACCENTS } from '../../utils/appSettings';
import { repeatText } from './format';
import { habitFormOf, habitOfForm, habitSummary } from './habitForm';
import { readImages, taskFormOf, taskOfForm } from './taskForm';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 23, 23, 30)); });
afterEach(() => vi.useRealTimers());

const task: Partial<Task> = { id: 't', title: 'Water', listId: 'l', dueDate: '2026-12-01', repeat: { type: 'weekly', days: [DayOfWeek.W] }, carryOver: true, reminder: '09:00', completedOn: [] };

describe('task form', () => {
    it('shows the open day for a repeating task and keeps its first day unless the date was changed', () => {
        const form = taskFormOf(task, '2026-12-23');
        expect(form.dueDate).toBe('2026-12-23');
        expect(taskOfForm(form, 'l', form, task).dueDate).toBe('2026-12-01');
        expect(taskOfForm({ ...form, dueDate: '2026-12-30' }, 'l', form, task).dueDate).toBe('2026-12-30');
        const single = { ...task, repeat: null };
        expect(taskFormOf(single, '2026-12-23').dueDate).toBe('2026-12-01');
    });
    it('leaves a task on the open day, and carries it over, when its repeat is turned off', () => {
        const daily = { ...task, repeat: dailyRepeat(), carryOver: false };
        const form = taskFormOf(daily, '2026-12-23');
        expect(taskOfForm({ ...form, repeat: null }, 'l', form, daily)).toMatchObject({ dueDate: '2026-12-23', repeat: null, carryOver: true });
    });
    it('uses the local day for a new task and saves the moved date of a single one', () => {
        const form = taskFormOf(null);
        expect(form.dueDate).toBe('2026-12-23');
        expect(taskOfForm({ ...form, title: ' a ', dueDate: '2026-12-25' }, 'l', form, null)).toMatchObject({ title: 'a', dueDate: '2026-12-25', repeat: null, reminder: null, time: null, deadline: null, urgency: null, completionMode: 'any' });
    });
    it('does not carry over a task that comes every day', () => {
        const form = taskFormOf(task);
        expect(taskOfForm(form, 'l', form, task).carryOver).toBe(true);
        expect(taskOfForm({ ...form, repeat: dailyRepeat() }, 'l', form, task).carryOver).toBe(false);
    });
    it('reads images in all their old formats', () => {
        const image = { url: 'https://a/1.jpg', caption: 'one' };
        const plain = { url: 'https://a/2.jpg', caption: '' };
        expect(readImages(null)).toEqual([]);
        expect(readImages(plain.url)).toEqual([plain]);
        expect(readImages(JSON.stringify([image, plain.url]))).toEqual([image, plain]);
        expect(readImages([JSON.stringify(image), plain.url, { url: JSON.stringify(image) }, { url: '' }, null])).toEqual([image, plain, image]);
    });
});

describe('habit form', () => {
    const habit: Partial<Habit> = { id: 'h', title: 'Read', type: 'do', approach: 'goal', goalType: 'time', goalTarget: 45, goalUnit: 'min', startDate: '2026-12-01',
        color: 'bg-unknown', textColor: 'text-unknown', challengeMode: true, challengeDays: 21, resetChallengeOnFailure: true };
    it('gives back an untouched habit, also with a color that the form does not offer', () => {
        expect(habitOfForm(habitFormOf(habit), habit)).toMatchObject({ approach: 'goal', goalType: 'time', goalTarget: 45, goalUnit: 'min', dailyCount: undefined, unit: undefined,
            color: 'bg-unknown', textColor: 'text-unknown', challengeDays: 21, resetChallengeOnFailure: true, schedule: undefined, healthConnect: undefined });
    });
    it('changes the schedule of an old habit from today', () => {
        const form = { ...habitFormOf(habit), repeat: { type: 'monthly' as const, days: [1, 15] } };
        expect(habitOfForm(form, habit).schedule).toEqual([{ from: '2026-12-23', repeat: form.repeat }]);
    });
    it('saves the unit of a check only for several times a day', () => {
        const form = { ...habitFormOf(null), title: 'a', unit: 'cups' };
        expect(habitOfForm(form, null)).toMatchObject({ approach: 'yes_no', dailyCount: 1, unit: undefined, startDate: '2026-12-23' });
        expect(habitOfForm({ ...form, dailyCount: 3 }, null)).toMatchObject({ dailyCount: 3, unit: 'cups' });
        expect(habitOfForm({ ...form, dailyCount: 3, type: 'avoid' }, null)).toMatchObject({ dailyCount: undefined, unit: undefined });
    });
    it('has a color for every accent, violet for an old habit without one', () => {
        expect(ACCENTS.map(accent => feedTone(accentListColor(accent).color))).toEqual(ACCENTS.map(accent => `fd-tone tone-${accent}`));
        expect(feedTone(habitFormOf({ id: 'h' }).color)).toBe('fd-tone tone-violet');
    });
    it('says the rules in one sentence', () => {
        expect(habitSummary(habitFormOf(habit))).toBe('45 min a day, every day, from tue, dec 1. 21-day challenge');
        expect(habitSummary({ ...habitFormOf(null), type: 'avoid', counting: 'quantity', quantity: 2, quantityUnit: 'coffees' })).toBe('no more than 2 coffees a day, every day, from today');
        expect(repeatText({ type: 'weekly', days: [DayOfWeek.F, DayOfWeek.M] })).toBe('mon, fri');
        expect(repeatText({ type: 'monthly', days: [15, 1] })).toBe('monthly on 1, 15');
    });
});
