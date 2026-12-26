import React, { act, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Habit, User } from '../../types';
import { useHabits } from './useHabits';

const server = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[][], answers: [] as Promise<{ error: unknown }>[] }));
vi.mock('../../db', () => ({ queueHabitCompletion: vi.fn(), addToSyncQueue: vi.fn(), getSyncQueue: vi.fn(), removeFromSyncQueue: vi.fn() }));
vi.mock('../../supabaseClient', () => {
  const reply = (rows: Record<string, unknown>[]) => { server.rows.push(rows); return server.answers.shift() ?? Promise.resolve({ error: null }); };
  return { supabase: { from: () => ({ upsert: reply, insert: reply, delete: () => ({ eq: () => reply([]) }) }) } };
});
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));

const habit = (id: string, position: number): Habit => ({
  id, title: id, type: 'do', startDate: '2026-12-01', completedOn: [], color: 'bg-blue-100', textColor: 'text-blue-900', challengeMode: false, position, userId: 'user',
});
const [water, walk] = [habit('water', 0), habit('walk', 1)];
let api: ReturnType<typeof useHabits>, habits: Habit[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  server.rows = [];
  server.answers = [];
  function Harness() {
    const [state, setHabits] = useState([water, walk]);
    const habitsRef = useRef(state);
    habitsRef.current = state;
    habits = state;
    api = useHabits({
      habits: state, habitsRef, pendingHabitCompletions: new Map(), syncPendingOperations: vi.fn(), setHabits, isOnline: true, setIsMutating: vi.fn(),
      updateLastSyncSuccessAt: vi.fn(), getCurrentUserId: () => 'user', userRef: { current: { id: 'user' } as User },
    });
    return null;
  }
  act(() => createRoot(document.createElement('div')).render(<Harness />));
});
const held = () => { let finish!: (answer: { error: unknown }) => void; server.answers.push(new Promise(resolve => { finish = resolve; })); return finish; };
const titles = () => habits.map(item => item.title);

describe('an edit of a habit', () => {
  it('waits for the one being saved and is saved after it', async () => {
    const finish = held();
    let edits!: Promise<void>[];
    await act(async () => { edits = [api.updateHabit({ ...walk, title: 'run' }), api.updateHabit({ ...water, title: 'tea' })]; });
    expect(server.rows).toHaveLength(1);
    await act(async () => { finish({ error: null }); await Promise.all(edits); });
    expect(server.rows.map(rows => rows[0].title)).toEqual(['run', 'tea']);
    expect(titles()).toEqual(['tea', 'run']);
  });
  it('is not undone by a new order made before it was saved', async () => {
    await act(async () => { await Promise.all([api.updateHabit({ ...water, title: 'tea' }), api.updateHabitOrder([walk, water])]); });
    expect(server.rows[1].map(row => [row.title, row.position])).toEqual([['walk', 0], ['tea', 1]]);
    expect(titles()).toEqual(['walk', 'tea']);
  });
  it('is saved also when the one before it failed', async () => {
    const finish = held();
    let first!: Promise<unknown>, second!: Promise<void>;
    await act(async () => { first = api.updateHabit({ ...walk, title: 'run' }).catch(error => error); second = api.updateHabit({ ...water, title: 'tea' }); });
    await act(async () => { finish({ error: { message: 'refused' } }); await second; });
    expect(await first).toEqual({ message: 'refused' });
    expect(titles()).toEqual(['tea', 'walk']);
  });
  it('a habit that could not be deleted comes back once', async () => {
    server.answers.push(Promise.resolve({ error: { message: 'refused' } }));
    await act(async () => { await api.deleteHabit('walk').catch(() => {}); });
    expect(titles()).toEqual(['water', 'walk']);
  });
});
