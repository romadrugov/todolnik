import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayOfWeek as D, type RepeatConfig, type Task } from '../types';
import { isReminderDay, isTaskForDate, toLocalISOString } from './dateUtils';

const weekly = (...days: D[]): RepeatConfig => ({ type: 'weekly', days });
const mondays = weekly(D.M);
const everyDay = weekly(D.M, D.T, D.W, D.Th, D.F, D.S, D.Su);
const task = (more: Partial<Task>): Task => ({ id: 'a', title: 'a', listId: 'home', position: 0, dueDate: '2026-11-02', completedOn: [], skippedOn: [], repeat: null, carryOver: true, ...more } as Task);
/** Days from Monday, December 21. */
const day = (n: number) => toLocalISOString(new Date(2026, 11, 21 + n, 12));
const reminders = (more: Partial<Task>, length = 14) => Array.from({ length }, (_, n) => n).filter(n => isReminderDay(task(more), day(n)));

describe('days of a reminder', () => {
    it('is the due day of a one-off task until it is done', () => {
        expect(reminders({ dueDate: day(2) })).toEqual([2]);
        expect(reminders({ dueDate: day(2), completedOn: [day(2)] })).toEqual([]);
    });
    it('follows the pattern, without the days that are done or skipped', () => {
        expect(reminders({ repeat: mondays })).toEqual([0, 7]);
        expect(reminders({ repeat: everyDay, completedOn: [day(0)], skippedOn: [day(1)] }, 5)).toEqual([2, 3, 4]);
    });
    it('is silent before the start', () => {
        expect(reminders({ repeat: everyDay, dueDate: day(3) }, 6)).toEqual([3, 4, 5]);
    });
    it('moves together with the task', () => {
        expect(reminders({ repeat: mondays, dueDate: day(2) })).toEqual([2, 7]);
        // On Sunday instead of the Monday right after it.
        expect(reminders({ repeat: mondays, dueDate: day(6) }, 21)).toEqual([6, 14]);
    });
    it('is silent on the rest of a skipped occurrence', () => {
        expect(reminders({ repeat: mondays, dueDate: day(2), skippedOn: [day(2)] })).toEqual([7]);
    });
});

describe('a reminder planned ahead', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    const repeats = { mondays, everyDay, mondayTuesday: weekly(D.M, D.T), monWedFri: weekly(D.M, D.W, D.F), monthly: { type: 'monthly', days: [5, 28] } as RepeatConfig };
    const states: Record<string, Partial<Task>> = {
        plain: {}, 'done last week': { completedOn: ['2026-12-14'] }, 'moved ahead': { dueDate: day(2) }, 'on the eve': { dueDate: day(6) }, 'skipped today': { skippedOn: [day(0)] },
        'without carrying': { carryOver: false }, 'moved and done': { dueDate: day(2), completedOn: [day(2)] },
    };
    for (const [repeatName, repeat] of Object.entries(repeats)) for (const [name, state] of Object.entries(states)) {
        it(`comes on a day when the app shows the task: ${repeatName}, ${name}`, () => {
            const item = task({ repeat, ...state });
            for (let n = 0; n < 30; n++) {
                vi.setSystemTime(new Date(2026, 11, 21 + n, 10));
                if (isReminderDay(item, day(n))) expect(isTaskForDate(item, day(n)), day(n)).toBe(true);
            }
        });
    }
});
