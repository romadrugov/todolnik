import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AddHabitScreen from './AddHabitScreen';
import type { Habit } from '../types';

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
    mocks.getStatus.mockClear();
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
  it('clears an incompatible saved link without asking for permissions', async () => {
    await act(async () => root.render(<AddHabitScreen onDone={() => {}} habitToEdit={base}/>));
    await click('time');
    await click('save');
    expect(mocks.updateHabit).toHaveBeenCalledWith(expect.objectContaining({ healthConnect: null, goalType: 'time' }));
    expect(mocks.getStatus).not.toHaveBeenCalled();
  });
});
