import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Habit, List, Task } from '../types';
import { saveHabitMarks } from './useWidgets';
import { buildWidgetData } from './widgetData';

const settings = { accent: 'violet', look: 'color', doneLast: true, unified: true } as Parameters<typeof buildWidgetData>[0]['settings'];
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, title: id, listId: 'home', dueDate: '2026-12-26', completedOn: [], repeat: null, position: 0, ...more });
const habit = (more: Partial<Habit> = {}): Habit => ({
    id: 'habit', title: 'habit', type: 'do', startDate: '2026-12-01', completedOn: [], color: 'bg-teal-100', textColor: '', challengeMode: false, position: 0, ...more,
});
const list = (id: string, position: number, more: Partial<List> = {}) => ({ id, name: id, color: 'bg-blue-100', position, ownerId: 'me', ...more }) as List;
const build = (more: Partial<Parameters<typeof buildWidgetData>[0]>) =>
    buildWidgetData({ tasks: [], lists: [list('home', 1), list('work', 0)], habits: [], userId: 'me', settings, theme: 'system', ...more });
const ids = (data: ReturnType<typeof build>, day: number) => data.days[day].items.map(item => item.id);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 26, 10)); });
afterEach(() => { vi.useRealTimers(); });

describe('buildWidgetData', () => {
    it('describes today and the days ahead in the order of the feed', () => {
        const data = build({ tasks: [task('milk'), task('report', { listId: 'work' }), task('later', { dueDate: '2026-12-28', position: 1 })] });
        expect([data.days[0].date, data.days[13].date]).toEqual(['2026-12-26', '2027-01-08']);
        expect(ids(data, 0)).toEqual(['report', 'milk']);
        expect(ids(data, 2)).toEqual(['report', 'milk', 'later']);
        expect(data.lists.work).toEqual({ name: 'work', tone: 'blue' });
    });

    it('carries only what is not done and may be carried', () => {
        const data = build({ tasks: [task('open'), task('done', { completedOn: ['2026-12-26'] }), task('fixed', { carryOver: false })] });
        expect(ids(data, 0).sort()).toEqual(['done', 'fixed', 'open']);
        expect(data.days[1].items).toEqual([{ id: 'open', isCarried: true }]);
    });

    it('names what the phone counts by itself', () => {
        const walk = (metric: 'steps' | 'distance' | 'water', goalUnit?: string) => build({ habits: [habit({
            approach: 'goal', goalType: 'quantity', goalTarget: 5000, goalUnit, currentProgress: { '2026-12-26': 1200 }, healthConnect: { metric, sinceDate: '2026-12-01' },
        } as Partial<Habit>)] }).habits[0];
        expect(walk('steps')).toMatchObject({ metric: 'steps', unit: 'steps', tap: 'open', value: 1200 });
        expect(walk('distance')).toMatchObject({ metric: 'distance', unit: 'km' });
        expect(walk('water', 'glasses').metric).toBe(undefined);
    });

    it('tells when a tick of mine leaves a shared task open', () => {
        const shared = list('home', 0, { isShared: true, sharedWithAvatars: [{ userId: 'you' }] } as Partial<List>);
        const [item] = build({ lists: [shared], tasks: [task('all', { completionMode: 'all', completedBy: { '2026-12-26': ['me'] } })] }).days[0].items;
        expect(item.isDone).toBe(true);
        expect(item.isFull).toBe(undefined);
        expect(item.staysOpen).toBe(true);
    });

    it('marks what may only be looked at, a deadline and a time', () => {
        const { tasks } = build({ tasks: [task('milk', { time: '09:30', deadline: '2026-12-27', urgency: 'urgent' })], readOnly: ['home'] });
        expect(tasks.milk).toEqual({ title: 'milk', list: 'home', time: '09:30', deadline: '2026-12-27', isUrgent: true, isReadOnly: true });
    });

    it('gives the streak and the challenge without today', () => {
        const days = ['2026-12-24', '2026-12-25', '2026-12-26'];
        const [data] = build({ habits: [habit({ completedOn: days, startDate: '2026-12-24', challengeMode: true, challengeDays: 30 })] }).habits;
        expect(data).toMatchObject({ tap: 'tick', value: 1, streak: 2, challenge: { total: 30, completed: 2 } });
    });

    it('opens the app for what is typed in or comes by itself', () => {
        const tap = (more: Partial<Habit>) => build({ habits: [habit(more)] }).habits[0].tap;
        expect(tap({ dailyCount: 8 })).toBe('add');
        expect(tap({ approach: 'goal', goalType: 'quantity', goalTarget: 10 })).toBe('add');
        expect(tap({ approach: 'goal', goalType: 'quantity', goalTarget: 10000 })).toBe('open');
        expect(tap({ approach: 'goal', goalType: 'time', goalTarget: 10 })).toBe('open');
        expect(tap({ type: 'avoid' })).toBe('open');
    });
});

describe('saveHabitMarks', () => {
    const store = () => ({ toggleHabitCompletion: vi.fn(async () => undefined), updateGoalProgress: vi.fn(async () => undefined) });
    const mark = (n: number, isDone?: boolean) => ({ n, habitId: 'habit', date: '2026-12-26', ...(isDone !== undefined && { isDone }) });

    it('saves only the last tick, and only if it changes something', async () => {
        const calls = store();
        await saveHabitMarks(habit(), [mark(1, true), mark(2, false)], calls);
        expect(calls.toggleHabitCompletion).not.toHaveBeenCalled();
        await saveHabitMarks(habit(), [mark(3, true)], calls);
        expect(calls.toggleHabitCompletion).toHaveBeenCalledWith('habit', '2026-12-26');
    });

    it('adds every tap to a goal at once and to a count one by one', async () => {
        const calls = store();
        await saveHabitMarks(habit({ approach: 'goal', goalTarget: 8, currentProgress: { '2026-12-26': 2 } }), [mark(1), mark(2)], calls);
        expect(calls.updateGoalProgress).toHaveBeenCalledWith('habit', '2026-12-26', 4);
        await saveHabitMarks(habit({ dailyCount: 8 }), [mark(3), mark(4)], calls);
        expect(calls.toggleHabitCompletion.mock.calls).toEqual([['habit', '2026-12-26', 'extra'], ['habit', '2026-12-26', 'extra']]);
    });
});
