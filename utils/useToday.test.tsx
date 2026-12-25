import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useToday } from './useToday';

let root: ReturnType<typeof createRoot>;
let today = '';
function Harness() { today = useToday(); return null; }

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 21, 23, 50));
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Harness />));
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); });

it('changes at midnight, every day', () => {
  expect(today).toBe('2026-12-21');
  act(() => { vi.advanceTimersByTime(11 * 60_000); });
  expect(today).toBe('2026-12-22');
  act(() => { vi.advanceTimersByTime(24 * 60 * 60_000); });
  expect(today).toBe('2026-12-23');
});
it('changes when the app is opened again after a sleep', () => {
  vi.setSystemTime(new Date(2026, 11, 23, 9, 0));
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(today).toBe('2026-12-23');
});
