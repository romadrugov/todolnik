import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Habit } from '../../types';
import { getToday, getTomorrow } from '../../utils/dateUtils';
import { DEFAULT_HABIT_DISPLAY } from '../../utils/unifiedHome';
import HabitCard from './HabitCard';

const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../../context/AppContext', () => ({ useStore: () => store.current }));
vi.mock('../../utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import DateSheet from './DateSheet';
import SnackbarHost from './snackbar';

const today = getToday();
const base = { id: 'h', title: 'read', type: 'do', startDate: '2026-01-01', completedOn: [], color: '', textColor: '', challengeMode: false, position: 0, approach: 'goal', goalType: 'quantity', goalTarget: 30, goalUnit: 'pages' } as Habit;
let host: HTMLDivElement, root: Root;
const progress = vi.fn(), update = vi.fn();
const sheet = () => document.querySelector<HTMLElement>('[role=dialog]');
const button = (name: string) => [...document.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent)?.trim() === name)!;
const click = (name: string) => act(async () => button(name).click());
const type = (value: string) => act(async () => {
    const input = sheet()!.querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
});
const show = (habit: Partial<Habit>) => act(async () => root.render(<>
    <HabitCard habit={{ ...base, ...habit }} display={DEFAULT_HABIT_DISPLAY} date={today} onProgress={progress} onUpdate={update} onEdit={() => {}} /><SnackbarHost />
</>));
const openGoal = () => act(async () => host.querySelector<HTMLButtonElement>('.fd-drop')!.click());
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ now: new Date(`${today}T12:00:00`) });
    progress.mockReset(); update.mockReset().mockResolvedValue(undefined);
    store.current = { updateGoalProgress: vi.fn() };
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); });

it('saves a typed amount, no more than the goal of a habit to do', async () => {
    await show({ currentProgress: { [today]: 12 } });
    await openGoal();
    await type('20');
    expect(sheet()!.textContent).toContain('10 pages to go');
    await type('99');
    await click('save');
    expect(progress).toHaveBeenLastCalledWith('h', today, 30);
    expect(sheet()).toBeNull();
});
it('lets a habit to avoid go over its limit', async () => {
    await show({ type: 'avoid' });
    await openGoal();
    await type('45');
    expect(sheet()!.textContent).toContain('over the limit of 30 pages');
    await click('save');
    expect(progress).toHaveBeenLastCalledWith('h', today, 45);
});
it('counts down, stops at zero and saves the goal', async () => {
    await show({ goalType: 'time', goalTarget: 2 });
    await openGoal();
    await click('start');
    await act(async () => { vi.advanceTimersByTime(61_000); });
    expect(sheet()!.textContent).toContain('00:59');
    await act(async () => { vi.advanceTimersByTime(120_000); });
    expect(sheet()!.querySelector('[aria-label="done"]')).not.toBeNull();
    await click('save 2 min');
    expect(progress).toHaveBeenCalledWith('h', today, 2);
});
it('keeps measured time when the sheet is closed, and can take it back', async () => {
    await show({ goalType: 'time', goalTarget: 60, currentProgress: { [today]: 10 } });
    await openGoal();
    await click('start');
    await act(async () => { vi.advanceTimersByTime(180_000); });
    await act(async () => document.querySelector<HTMLElement>('.fd-scrim')!.click());
    expect(progress).toHaveBeenCalledWith('h', today, 13);
    await click('undo');
    expect(store.current.updateGoalProgress).toHaveBeenCalledWith('h', today, 10);
});
it('does not save minutes that were only typed when the sheet is closed', async () => {
    await show({ goalType: 'time', goalTarget: 60 });
    await openGoal();
    await type('25');
    expect(sheet()!.textContent).toContain('35:00');
    await act(async () => document.querySelector<HTMLElement>('.fd-scrim')!.click());
    expect(progress).not.toHaveBeenCalled();
});
it('adds minutes to a running timer without losing its seconds', async () => {
    await show({ goalType: 'time', goalTarget: 60 });
    await openGoal();
    await click('start');
    await act(async () => { vi.advanceTimersByTime(10_000); });
    await click('plus 5');
    expect(sheet()!.textContent).toContain('54:50');
});
it('extends a finished challenge and starts it again', async () => {
    const days = Array.from({ length: 7 }, (_, i) => { const day = new Date(`${today}T12:00:00`); day.setDate(day.getDate() - i); return day.toLocaleDateString('sv'); });
    await show({ approach: 'yes_no', challengeMode: true, challengeDays: 7, startDate: days[6], completedOn: days });
    await click('extend');
    await click('+21 days');
    await click('extend to 28 days');
    expect(update.mock.calls[0][0]).toMatchObject({ challengeDays: 28, startDate: days[6] });
    await click('repeat');
    await click('start 7 days');
    expect(update.mock.calls[1][0]).toMatchObject({ challengeDays: 7, startDate: today, completedOn: days });
});
it('picks a day with one tap and goes through years', async () => {
    const pick = vi.fn();
    await act(async () => root.render(<DateSheet title="move task" value={today} hasShortcuts onPick={pick} onClose={() => {}} />));
    await act(async () => sheet()!.querySelectorAll<HTMLButtonElement>('.fd-views button')[1].click());
    expect(pick).toHaveBeenCalledWith(getTomorrow());
    await act(async () => root.render(<DateSheet key="2" title="choose a day" value="2026-12-24" onPick={pick} onClose={() => {}} />));
    await click('december 2026');
    await click('next year');
    await click('feb');
    await click('feb 28');
    expect(pick).toHaveBeenLastCalledWith('2027-02-28');
});
