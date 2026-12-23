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
  const health = () => host.querySelector('[aria-label^="health connect: "]')?.getAttribute('aria-label');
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
    expect(health()).toBe('health connect: steps');
    await click('time');
    expect(health()).toBeUndefined();
    await click('check');
    expect(health()).toBe('health connect: off');
    await click('avoidcount days without a slip');
    expect(health()).toBeUndefined();
    await click('quantity');
    expect(health()).toBeUndefined();
    await click('dobuild it up day by day');
    expect(health()).toBe('health connect: off');
  });
  it.each([undefined, 'steps', 'distance', 'water'] as (HealthHabitMetric | undefined)[])('accepts and saves 999999 for %s quantity', async (metric) => {
    const habit: Partial<Habit> = { ...base, goalTarget: 999998,
      healthConnect: metric ? { metric, sinceDate: '2026-12-21', ...(metric === 'water' ? { volumeMl: 250 } : {}) } : undefined };
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={habit}/>));
    const increase = host.querySelector<HTMLButtonElement>('[aria-label="increase quantity"]')!;
    await act(async () => increase.click());
    expect(host.querySelector<HTMLInputElement>('[aria-label="quantity target"]')?.value).toBe('999999');
    expect(increase.disabled).toBe(true);
    await click('save habit');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({ goalTarget: 999999, goalType: 'quantity' }));
  });
  it('edits the default daily schedule to Monday, Wednesday and Friday', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={base}/>));
    const repeat = host.querySelector<HTMLButtonElement>('[aria-label^="repeat: "]')!;
    expect(repeat.textContent).toContain('every day');
    await act(async () => repeat.click());
    for (const day of ['tue','thu','sat','sun']) {
      const dayButton = button(day);
      expect(dayButton.getAttribute('aria-pressed')).toBe('true');
      await act(async () => dayButton.click());
    }
    await click('save habit');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({schedule:[expect.objectContaining({repeat:{type:'weekly',days:['M','W','F']}})]}));
  });
  it('takes the target of a metric, writes water with its volume and keeps other targets', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={{ ...base, healthConnect: undefined, goalTarget: 20, goalUnit: 'pages' }}/>));
    const target = () => host.querySelector<HTMLInputElement>('[aria-label="quantity target"]')!.value;
    await click('hydration');
    expect(target()).toBe('20');
    await click('distance');
    expect(target()).toBe('5');
    expect(host.querySelector('[aria-label="unit"]')).toBeNull();
    await click('hydration');
    expect(target()).toBe('10');
    await click('save habit');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({ goalTarget: 10, healthConnect: expect.objectContaining({ metric: 'water', volumeMl: 250 }) }));
  });
  it('allows clearing and retyping the target', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={{ ...base, healthConnect: undefined }}/>));
    const input = host.querySelector<HTMLInputElement>('[aria-label="quantity target"]')!;
    const type = (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await type('');
    expect(input.value).toBe('');
    await type('34567');
    expect(input.value).toBe('34567');
    await type('1000000');
    expect(input.value).toBe('34567');
  });
  it('clears an incompatible saved link without asking for permissions', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={base}/>));
    await click('time');
    await click('save habit');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({ healthConnect: null, goalType: 'time' }));
    expect(mocks.getStatus).not.toHaveBeenCalled();
  });
});
