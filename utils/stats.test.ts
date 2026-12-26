import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Habit, List, Task } from '../types';
import { dayCounter, firstDay, habitStat, listStats, periodDays, periodStart, rate, shiftPeriod, sortBySteadiness, sumDays } from './stats';

// Wednesday
beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) }); });
afterEach(() => { vi.useRealTimers(); });
const list = { id: 'l', name: 'Home', color: 'c', textColor: 't', position: 0 } as List;
const task = (id: string, over: Partial<Task> = {}) => ({ id, title: id, listId: 'l', dueDate: '2026-12-23', completedOn: [], subtasks: [], position: 0, repeat: null, ...over }) as Task;
const habit = (over: Partial<Habit> = {}) => ({ id: 'h', title: 'h', type: 'do', startDate: '2026-12-20', completedOn: [], position: 0, ...over }) as Habit;

describe('periods', () => {
    it('start and move by the calendar', () => {
        expect(periodStart('week', '2026-12-23')).toBe('2026-12-21');
        expect(shiftPeriod('week', '2026-12-28', 1)).toBe('2027-01-04');
        expect(shiftPeriod('month', '2026-03-01', -1)).toBe('2026-02-01');
        expect(periodDays('month', '2026-02-01')).toHaveLength(28);
        expect(periodDays('year', '2028-01-01')).toHaveLength(366);
    });
});

describe('statistics', () => {
    const habits = [habit({ completedOn: ['2026-12-20', '2026-12-21', '2026-12-23'] })];
    const tasks = [task('old', { dueDate: '2026-12-21', completedOn: ['2026-12-21'] }), task('open')];
    it('count a missed habit, but not what is still open today or ahead', () => {
        const count = dayCounter(tasks, [list], habits);
        const week = periodDays('week', '2026-12-21').map(count);
        expect(week.slice(0, 4).map(day => [day.done, day.total])).toEqual([[2, 2], [0, 1], [1, 2], [0, 0]]);
        expect(sumDays(week)).toEqual({ done: 3, total: 4, active: 2, full: 1, bestRun: 1 });
        expect(rate(sumDays(week))).toBe(75);
        expect(count('2026-12-19')).toMatchObject({ total: 0 });
    });
    it('keep the run of full days when new tasks are set for today', () => {
        const kept = [task('old', { dueDate: '2026-12-22', completedOn: ['2026-12-22'] }), task('new'), task('daily', { repeat: { type: 'weekly', days: ['M', 'T', 'W', 'Th', 'F', 'S', 'Su'] } as unknown as Task['repeat'] })];
        expect(dayCounter(kept, [list], [])('2026-12-22')).toMatchObject({ done: 1, total: 1 });
        expect(dayCounter([...kept, task('missed', { movedDays: { '2026-12-22': '2026-12-23' } })], [list], [])('2026-12-22')).toMatchObject({ done: 1, total: 2 });
    });
    it('keep a run over free days and end it with a missed one', () => {
        const day = (date: string, done: number, total: number) => ({ date, done, total });
        expect(sumDays([day('2026-12-01', 1, 1), day('2026-12-02', 0, 0), day('2026-12-03', 2, 2), day('2026-12-04', 0, 1), day('2026-12-05', 1, 1)])).toMatchObject({ full: 3, bestRun: 2 });
        expect(rate(sumDays([]))).toBeNull();
    });
    it('begin with the first thing ever done', () => expect(firstDay([task('a', { completedOn: ['2026-11-02'] })], habits)).toBe('2026-11-02'));
    it('leave an open habit of today undecided and name the slips of an avoid habit', () => {
        const week = periodDays('week', '2026-12-21');
        expect(habitStat(habit({ completedOn: ['2026-12-21'] }), week)).toEqual({ done: 1, total: 2, slips: 0 });
        expect(habitStat(habit({ type: 'avoid', completedOn: ['2026-12-22'] }), week)).toEqual({ done: 2, total: 3, slips: 1 });
    });
    it('put the steadiest habit first, equal ones by their streak, and one without days last', () => {
        const days = periodDays('week', '2026-12-21'), both = ['2026-12-21', '2026-12-22'];
        const all = [habit({ id: 'loose', completedOn: ['2026-12-21'] }), habit({ id: 'new', startDate: '2026-12-23' }), habit({ id: 'steady', startDate: '2026-12-21', completedOn: both }),
            habit({ id: 'long', completedOn: ['2026-12-20', ...both] }), habit({ id: 'slip', type: 'avoid', completedOn: ['2026-12-21'] })];
        expect(sortBySteadiness(all, days).map(item => item.id)).toEqual(['long', 'steady', 'slip', 'loose', 'new']);
    });
    it('sort lists by the tasks done and leave out idle ones', () => {
        const other = { ...list, id: 'o' };
        const done = [task('a', { completedOn: ['2026-12-21'] }), task('b', { listId: 'o', completedOn: ['2026-12-21', '2026-12-22'] })];
        expect(listStats(done, [list, other, { ...list, id: 'idle' }], periodDays('week', '2026-12-21')).map(item => [item.list.id, item.done])).toEqual([['o', 2], ['l', 1]]);
    });
});
