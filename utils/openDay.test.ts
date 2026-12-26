import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isSeenMidnight, readOpenDay, saveOpenDay } from './openDay';

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 21, 22)); });
afterEach(() => { vi.useRealTimers(); });

it('keeps the open day over a reload, and begins the next day with today', () => {
  saveOpenDay('tasksCurrentDate', '2027-01-07');
  expect(readOpenDay('tasksCurrentDate')).toBe('2027-01-07');
  vi.setSystemTime(new Date(2026, 11, 22, 8));
  expect(readOpenDay('tasksCurrentDate')).toBe('2026-12-22');
  saveOpenDay('habitsCurrentDate', '2026-12-22');
  expect(readOpenDay('tasksCurrentDate')).toBe('2026-12-22');
});
it('begins with today when an older version left a day', () => {
  localStorage.setItem('tasksCurrentDate', '2027-01-07');
  expect(readOpenDay('tasksCurrentDate')).toBe('2026-12-21');
});
it('knows a midnight on the screen from a morning after', () => {
  expect(isSeenMidnight(new Date(2026, 11, 22, 0, 0, 1))).toBe(true);
  expect(isSeenMidnight(new Date(2026, 11, 22, 8))).toBe(false);
});
