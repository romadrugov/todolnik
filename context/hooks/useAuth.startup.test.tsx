import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Habit, Task, List, User } from '../../types';
import type { Session } from '@supabase/supabase-js';
import { useAuth } from './useAuth';
import { saveToCache, loadFromCache } from '../services/cacheService';
import { defaultUiState } from '../types/uiStateTypes';

const mocks = vi.hoisted(() => ({
  session: { user: { id: 'user', email: 'person@example.invalid', user_metadata: {} } } as { user: { id: string; email: string; user_metadata: object } } | null,
  native: false,
  nativeSignIn: vi.fn().mockResolvedValue(undefined),
  authCallback: null as null | ((event: string, session: unknown) => Promise<void>),
  initialEvent: Promise.resolve() as Promise<unknown>,
  load: vi.fn(),
  signOut: vi.fn().mockResolvedValue({ error: null }),
}));
vi.mock('../../supabaseClient', () => ({
  supabase: {
    auth: {
      signOut: mocks.signOut,
      onAuthStateChange: (callback: (event: string, session: unknown) => Promise<void>) => {
        mocks.authCallback = callback;
        mocks.initialEvent = Promise.resolve().then(() => callback('INITIAL_SESSION', mocks.session));
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      // Simulate the auth lock: getSession cannot resolve until INITIAL_SESSION returns.
      getSession: async () => { await mocks.initialEvent; return { data: { session: mocks.session }, error: null }; },
    },
    from: () => ({ upsert: async () => ({ error: null }) }),
  },
}));
vi.mock('../../utils/nativeOAuth', () => ({ get isNativeTodolnik() { return mocks.native; }, signInWithGoogleOnAndroid: mocks.nativeSignIn }));
vi.mock('../../db', () => ({ clearLocalData: vi.fn(), preservePendingSyncForUser: vi.fn() }));
vi.mock('../../utils/notifications', () => ({ updateAllTaskReminders: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../utils/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), debug: vi.fn(), info: vi.fn() } }));

const habit = { id: 'water', userId: 'user', completedOn: ['2026-12-22'] } as Habit;
const task = { id: 'task', listId: 'list' } as Task;
const list = { id: 'list' } as List;
const saved = { lists: [list], tasks: [task], habits: [habit] };
const empty = { lists: [], tasks: [], habits: [] };
let resolveLoad: (data: typeof saved) => void;
let rejectLoad: (error: Error) => void;

describe('authenticated cold startup', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let state: { status: string; habits: Habit[]; tasks: Task[]; snapshot: boolean; signIn: () => Promise<void>; logout: () => Promise<void> };
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    mocks.native = false;
    mocks.session = { user: { id: 'user', email: 'person@example.invalid', user_metadata: {} } };
    mocks.nativeSignIn.mockClear();
    window.history.replaceState(null, '', '/#habits');
    mocks.load.mockReset().mockImplementation(() => new Promise((resolve, reject) => { resolveLoad = resolve; rejectLoad = reject; }));
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); });
  async function start() {
    const stable = {
      setUiState: vi.fn(), setDefaultListIdState: vi.fn(),
      userRef: { current: null as User | null }, sessionRef: { current: null as Session | null },
      dataLoadedRef: { current: false }, isLoadingDataRef: { current: false },
      tasksRef: { current: [] as Task[] }, listsRef: { current: [] as List[] },
      loadUserData: mocks.load, loadUiStateForUser: vi.fn().mockResolvedValue({ uiState: defaultUiState, defaultListId: null }),
      carryOverTasks: vi.fn().mockResolvedValue(undefined), setupRealtimeSubscription: vi.fn(),
      cleanupRealtimeSubscription: vi.fn(), isOnline: false, saveToCache,
    };
    function Harness() {
      const [tasks, setTasks] = useState<Task[]>([]);
      const [, setLists] = useState<List[]>([]);
      const [habits, setHabits] = useState<Habit[]>([]);
      const auth = useAuth({ ...stable, setTasks, setLists, setHabits });
      state = { logout: auth.logout, status: auth.initialDataStatus, habits, tasks, snapshot: auth.hasDataSnapshot, signIn: auth.signInWithGoogle };
      return null;
    }
    await act(async () => { root.render(<Harness/>); });
  }
  it('shows cached habits and tasks before the server resolves, then accepts a confirmed empty result', async () => {
    saveToCache('user', saved.lists, saved.tasks, defaultUiState, saved.habits);
    await start();
    expect(state).toMatchObject({ status: 'loading', habits: [habit], tasks: [task], snapshot: true });
    expect(mocks.load).toHaveBeenCalledTimes(1);
    await act(async () => resolveLoad(empty));
    expect(state).toMatchObject({ status: 'ready', habits: [], tasks: [], snapshot: true });
    expect(loadFromCache('user')?.habits).toEqual([]);
  });
  it('does not confuse an old cache with confirmed empty habits', async () => {
    saveToCache('user', saved.lists, saved.tasks, defaultUiState);
    await start();
    expect(state).toMatchObject({ status: 'loading', tasks: [task], habits: [], snapshot: false });
    await act(async () => resolveLoad(saved));
    expect(state).toMatchObject({ status: 'ready', habits: [habit], snapshot: true });
  });
  it('keeps a complete snapshot when a refresh fails', async () => {
    saveToCache('user', saved.lists, saved.tasks, defaultUiState, saved.habits);
    await start();
    await act(async () => rejectLoad(new Error('offline')));
    expect(state).toMatchObject({ status: 'ready', tasks: [task], habits: [habit], snapshot: true });
  });
  it('shows an error instead of an empty state if the first load fails', async () => {
    await start();
    expect(state).toMatchObject({ status: 'loading', snapshot: false });
    await act(async () => rejectLoad(new Error('offline')));
    expect(state).toMatchObject({ status: 'error', snapshot: false });
    expect(loadFromCache('user')).toBeNull();
  });
  it('hydrates after fresh native OAuth returns to the already mounted WebView', async () => {
    mocks.native = true;
    const session = mocks.session;
    mocks.session = null;
    await start();
    expect(mocks.load).not.toHaveBeenCalled();
    await act(async () => state.signIn());
    expect(mocks.nativeSignIn).toHaveBeenCalledOnce();
    mocks.session = session;
    await act(async () => {
      mocks.initialEvent = mocks.authCallback!('SIGNED_IN', session);
      await mocks.initialEvent;
      await new Promise(resolve => setTimeout(resolve, 15));
    });
    expect(mocks.load).toHaveBeenCalledOnce();
    await act(async () => resolveLoad(saved));
    expect(state).toMatchObject({ status: 'ready', tasks: [task], habits: [habit], snapshot: true });
    expect(loadFromCache('user')?.habits).toEqual([habit]);
  });
  it('signs out on this device only and leaves other sessions alone', async () => {
    await start();
    await act(async () => resolveLoad(saved));
    await act(async () => state.logout());
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(state).toMatchObject({ tasks: [], habits: [] });
  });
});
