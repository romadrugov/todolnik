import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AddHabitScreen from './AddHabitScreen';
import type { Habit, HealthHabitMetric } from '../types';

const mocks = vi.hoisted(() => ({ addHabit: vi.fn(), updateHabit: vi.fn(), getStatus: vi.fn() }));
vi.mock('../context/AppContext', () => ({ useStore: () => ({ addHabit: mocks.addHabit, updateHabit: mocks.updateHabit, habits: [] }) }));
vi.mock('../utils/healthConnect', () => ({ healthConnect: { getStatus: mocks.getStatus }, metricAllowed: () => true }));

const base: Partial<Habit> = { id: 'h', title: 'Steps', type: 'do', approach: 'goal', goalType: 'quantity', goalTarget: 10000,
  healthConnect: { metric: 'steps', sinceDate: '2026-12-21' }, startDate: '2026-12-21' };

describe('habit editor health integration', () => {
  let host: HTMLDivElement;
  let root: Root;
  const button = (label: string) => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === label)!;
  const toggle = () => host.querySelector('[role="switch"][aria-label="health connect"]');
  const click = async (label: string) => { await act(async () => button(label).click()); };
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    mocks.updateHabit.mockReset().mockResolvedValue(undefined);
    mocks.getStatus.mockReset().mockResolvedValue({ availability: 'unavailable' });
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  it('shows the control only for do-check and do-quantity', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={base}/>));
    expect(toggle()).not.toBeNull();
    await click('time');
    expect(toggle()).toBeNull();
    await click('check');
    expect(toggle()).not.toBeNull();
    expect(toggle()?.getAttribute('aria-checked')).toBe('false');
    await click('avoid');
    expect(toggle()).toBeNull();
    await click('quantity');
    expect(toggle()).toBeNull();
    await click('do');
    expect(toggle()).not.toBeNull();
  });
  it.each([undefined, 'steps', 'distance', 'water'] as (HealthHabitMetric | undefined)[])('accepts and saves 999999 for %s quantity', async (metric) => {
    const habit: Partial<Habit> = { ...base, goalTarget: 999998,
      healthConnect: metric ? { metric, sinceDate: '2026-12-21', ...(metric === 'water' ? { volumeMl: 250 } : {}) } : undefined };
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={habit}/>));
    const increase = host.querySelector<HTMLButtonElement>('[aria-label="increase quantity"]')!;
    await act(async () => increase.click());
    expect(host.querySelector<HTMLInputElement>('[aria-label="quantity target"]')?.value).toBe('999999');
    expect(increase.disabled).toBe(true);
    await click('save');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({ goalTarget: 999999, goalType: 'quantity' }));
  });
  it('edits the default daily schedule to Monday, Wednesday and Friday', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={base}/>));
    const repeat = host.querySelector<HTMLButtonElement>('[aria-label="repeat"]')!;
    expect(repeat.textContent).toContain('every day');
    await act(async () => repeat.click());
    for (const day of ['tue','thu','sat','sun']) {
      const dayButton = host.querySelector<HTMLButtonElement>(`[aria-label="${day}"]`)!;
      expect(dayButton.getAttribute('aria-pressed')).toBe('true');
      await act(async () => dayButton.click());
    }
    await click('save');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({schedule:[expect.objectContaining({repeat:{type:'weekly',days:['M','W','F']}})]}));
  });
  it('clears an incompatible saved link without asking for permissions', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={base}/>));
    await click('time');
    await click('save');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({ healthConnect: null, goalType: 'time' }));
    expect(mocks.getStatus).not.toHaveBeenCalled();
  });
});
