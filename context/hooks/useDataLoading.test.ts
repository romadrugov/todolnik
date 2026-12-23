import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadUserData } from './useDataLoading';

const mocks = vi.hoisted(() => ({ respond: vi.fn(), error: vi.fn() }));
vi.mock('../../utils/logger', () => ({
  logger: { error: mocks.error, warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../db', () => ({
  getSyncQueue: vi.fn().mockResolvedValue([]),
  saveLocalUserProfiles: vi.fn(),
  saveLocalListCollaborators: vi.fn(),
}));
vi.mock('../../supabaseClient', () => {
  const query: Record<string, unknown> = {};
  for (const method of ['select', 'or', 'eq', 'in', 'order']) query[method] = () => query;
  query.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
    mocks.respond().then(resolve, reject);
  return { supabase: { from: () => query } };
});

const timeoutLogs = () =>
  mocks.error.mock.calls.filter(([message]) => String(message).includes('Data loading timeout'));

describe('loadUserData timeout', () => {
  beforeEach(() => { vi.useFakeTimers(); mocks.error.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('does not report a timeout after a successful load', async () => {
    mocks.respond.mockImplementation(async () => ({ data: [], error: null }));
    await expect(loadUserData('u')).resolves.toMatchObject({ lists: [], tasks: [], habits: [] });
    await vi.advanceTimersByTimeAsync(60000);
    expect(timeoutLogs()).toHaveLength(0);
  });
});
