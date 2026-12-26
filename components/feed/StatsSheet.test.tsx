// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { Habit } from '../../types';

const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../../context/AppContext', () => ({ useStore: () => store.current }));
import DayProgress from './DayProgress';
import StatsSheet from './StatsSheet';

it('opens from the progress of the day, goes from a year to a month and opens a day', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
    store.current = { tasks: [], lists: [], habits: [{ id: 'h', title: 'read', type: 'do', startDate: '2026-11-01', completedOn: ['2026-11-05', '2026-12-22'], color: '', textColor: '', challengeMode: false, position: 0 } as Habit] };
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
    const onOpen = vi.fn(), onDay = vi.fn(), onClose = vi.fn();
    const click = (name: string) => act(async () => { [...document.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent) === name)!.click(); });
    await act(async () => root.render(<DayProgress day="2026-12-23" done={0} total={0} value={0} title="day" details="" onOpen={onOpen} />));
    expect(host.textContent).toBe('free day');
    await click('my progress');
    expect(onOpen).toHaveBeenCalledOnce();
    await act(async () => root.render(<StatsSheet onDay={onDay} onClose={onClose} />));
    await click('year');
    await click('november: 3% done');
    await click('november 5: 1 of 1 done');
    expect(document.querySelector('.sx-day')!.textContent).toContain('thursday, nov 5');
    await click('open');
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(onDay).toHaveBeenCalledWith('2026-11-05');
    expect(onClose).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
});
