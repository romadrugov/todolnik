import React, { useState, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Habit, SyncOperation, User } from '../../types';
import { mergeServerHabit, type PendingHabitCompletion } from '../../utils/habitProgress';
import { useHabits } from './useHabits';

const mocks = vi.hoisted(() => ({
  queueHabitCompletion: vi.fn<(op: SyncOperation) => Promise<void>>(),
  sync: vi.fn<() => Promise<void>>(),
  direct: vi.fn(),
}));
vi.mock('../../db', () => ({ queueHabitCompletion: mocks.queueHabitCompletion, addToSyncQueue: vi.fn(), getSyncQueue: vi.fn().mockResolvedValue([]), removeFromSyncQueue: vi.fn() }));
vi.mock('../../supabaseClient', () => ({ supabase: {
  from: () => ({ update: (patch: Record<string, unknown>) => ({
    eq: () => ({ eq: () => ({ select: () => ({ maybeSingle: () => mocks.direct(patch) }) }) }),
  }) }),
} }));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));

const date = '2026-12-21';
const base: Habit = {
  id: 'water', title: 'Water', type: 'do', startDate: date, completedOn: [],
  dailyCount: 5, color: 'bg-blue-100', textColor: 'text-blue-900',
  challengeMode: false, position: 0, userId: 'user',
};
const other = { ...base, id: 'other', dailyCount: 1 };
const count = (habit: Habit) => habit.completedOn.filter(d => d === date).length;

describe('habit completion burst', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let toggle: ReturnType<typeof useHabits>['toggleHabitCompletion'];
  let visible: Habit[];
  let pending: Map<string, PendingHabitCompletion>;
  let receiveServer: (habit: Habit) => void;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    mocks.queueHabitCompletion.mockReset();
    mocks.sync.mockReset().mockResolvedValue(undefined);
    mocks.direct.mockReset().mockResolvedValue({ data: { updated_at: '2026-12-21T00:00:00Z' }, error: null });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    pending = new Map();
    function Harness() {
      const [habits, setHabits] = useState([base, other]);
      const habitsRef = useRef(habits);
      useEffect(() => { habitsRef.current = habits; }, [habits]);
      visible = habits;
      receiveServer = server => setHabits(prev => prev.map(h =>
        h.id === server.id ? mergeServerHabit(h, server, pending) : h));
      toggle = useHabits({
        habits, habitsRef, pendingHabitCompletions: pending, syncPendingOperations: mocks.sync,
        setHabits, isOnline: true, isMutating: true, setIsMutating: vi.fn(),
        updateLastSyncSuccessAt: vi.fn(), getCurrentUserId: () => 'user',
        userRef: { current: { id: 'user' } as User },
      }).toggleHabitCompletion;
      return null;
    }
    act(() => root.render(<Harness/>));
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  it('accepts all five taps in one render while persistence is still pending, caps at target', async () => {
    const releases: Array<() => void> = [];
    mocks.queueHabitCompletion.mockImplementation(() => new Promise<void>(resolve => releases.push(resolve)));
    let writes: Promise<void>[] = [];
    act(() => {
      writes = Array.from({ length: 7 }, () => toggle('water', date, 'increment'));
    });
    expect(count(visible[0])).toBe(5);
    expect(count(visible[1])).toBe(0);
    expect(mocks.queueHabitCompletion.mock.calls.map(([op]) => (op.data.completed_on as string[]).length)).toEqual([1, 2, 3, 4, 5]);
    act(() => receiveServer({ ...base, completedOn: [date] }));
    expect(count(visible[0])).toBe(5);
    await act(async () => { releases.forEach(done => done()); await Promise.all(writes); });
    expect(count(visible[0])).toBe(5);
  });

  it('marks and unmarks a regular habit with a broken IndexedDB queue', async () => {
    mocks.queueHabitCompletion.mockRejectedValue(new Error('DatabaseClosedError'));
    await act(async () => { await toggle('other', date); });
    expect(count(visible[1])).toBe(1);
    expect(mocks.direct).toHaveBeenLastCalledWith({ completed_on: [date] });
    await act(async () => { await toggle('other', date); });
    expect(count(visible[1])).toBe(0);
    expect(mocks.direct).toHaveBeenLastCalledWith({ completed_on: [] });
    expect(pending.size).toBe(0);
  });
  it('serializes the direct fallback and never loses rapid taps', async () => {
    mocks.queueHabitCompletion.mockRejectedValue(new Error('QuotaExceededError'));
    let finish!: (value: unknown) => void;
    mocks.direct.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    let first!: Promise<void>;
    await act(async () => { first = toggle('water', date, 'increment'); });
    expect(count(visible[0])).toBe(1);
    let rest: Promise<void>[] = [];
    await act(async () => { rest = Array.from({ length: 4 }, () => toggle('water', date, 'increment')); });
    expect(count(visible[0])).toBe(5);
    expect(mocks.direct).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ data: { updated_at: '2026-12-21T00:00:00Z' }, error: null });
      await Promise.all([first, ...rest]);
    });
    expect(mocks.direct.mock.calls.map(([patch]) => patch.completed_on.length)).toEqual([1, 5]);
    expect(count(visible[0])).toBe(5);
    expect(pending.size).toBe(0);
  });

  it('preserves the explicit reset and subsequent increment during pending writes', async () => {
    mocks.queueHabitCompletion.mockResolvedValue(undefined);
    await act(async () => {
      await Promise.all([
        toggle('water', date, 'increment'), toggle('water', date, 'increment'),
        toggle('water', date, -1), toggle('water', date, 'increment'), toggle('other', date),
      ]);
    });
    expect(count(visible[0])).toBe(1);
    expect(count(visible[1])).toBe(1);
    expect(mocks.queueHabitCompletion.mock.calls.slice(0,4).map(([op]) => (op.data.completed_on as string[]).length)).toEqual([1,2,0,1]);
  });
});
