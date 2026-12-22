import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HabitsScreen from './HabitsScreen';
import CreateItemMenu from '../components/CreateItemMenu';
import { readHabitDisplays, saveHabitDisplays, setUnifiedHomeEnabled, unifiedHomeEnabled } from '../utils/unifiedHome';
import type { Habit } from '../types';
vi.mock('../context/AppContext', () => ({ useStore: () => ({ user: { id: 'test' }, initialDataStatus: 'ready' }) }));
const habits: Habit[] = ['daily','weekly','overall'].map((id, position) => ({
  id, title: id + ' habit', type: 'do', startDate: '2025-01-01', completedOn: [],
  approach: 'yes_no', dailyCount: 1, color: 'bg-purple-100', textColor: 'text-purple-800', challengeMode: false, position
}));
let host: HTMLDivElement, root: Root;
const card = (id: string) => host.querySelector<HTMLElement>('[data-habit-id="' + id + '"]')!;
describe('unified home', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    saveHabitDisplays('test', { weekly: { view: 'Weekly', weeks: 2 }, overall: { view: 'Overall', weeks: 1 } });
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); localStorage.clear(); });
  it('renders mixed habit views and edits a past day without changing the legacy preference', async () => {
    localStorage.setItem('habitsView','Overall');
    const toggle = vi.fn();
    await act(async () => root.render(<HabitsScreen embedded habits={habits} currentDate="2026-01-02" onToggleHabit={toggle}/>));
    expect(card('daily').textContent).toContain('daily habit');
    expect(card('weekly').textContent).toContain('weekly habit');
    expect(card('overall').querySelectorAll('[title]').length).toBeGreaterThan(50);
    expect(card('weekly').querySelectorAll('button').length).toBeGreaterThan(8);
    await act(async () => card('daily').querySelector<HTMLButtonElement>('[aria-label="mark as completed"]')!.click());
    expect(toggle.mock.calls[0].slice(0,2)).toEqual(['daily','2026-01-02']);
    await act(async () => card('daily').querySelector<HTMLButtonElement>('[aria-label="more actions"]')!.click());
    const choice = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === 'weekly')!;
    await act(async () => choice.click());
    expect(readHabitDisplays('test').daily.view).toBe('Weekly');
    expect(card('daily').querySelectorAll('button').length).toBeGreaterThan(7);
    expect(localStorage.getItem('habitsView')).toBe('Overall');
  });
  it('keeps legacy global view and the saved layout independent', async () => {
    setUnifiedHomeEnabled(false);
    expect(unifiedHomeEnabled()).toBe(false);
    expect(readHabitDisplays('other')).toEqual({});
    localStorage.setItem('habitsView','Overall');
    await act(async () => root.render(<HabitsScreen habits={habits}/>));
    expect(card('daily').querySelectorAll('[title]').length).toBeGreaterThan(50);
    setUnifiedHomeEnabled(true);
    expect(unifiedHomeEnabled()).toBe(true);
    expect(readHabitDisplays('test').weekly.weeks).toBe(2);
  });
  it('offers both creation choices and closes after selecting', async () => {
    const task = vi.fn(), habit = vi.fn();
    await act(async () => root.render(<CreateItemMenu onAddTask={task} onAddHabit={habit}/>));
    const open = () => host.querySelector<HTMLButtonElement>('[aria-label="create task or habit"]')!.click();
    await act(async () => open());
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'habit')!.click());
    expect(habit).toHaveBeenCalledOnce(); expect(task).not.toHaveBeenCalled();
    expect(host.querySelector('[role="group"]')).toBeNull();
    await act(async () => open());
    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === 'task')!.click());
    expect(task).toHaveBeenCalledOnce();
  });
});
