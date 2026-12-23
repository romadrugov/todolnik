import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLingering } from './motion';

let host: HTMLDivElement, root: Root;
const List = ({ done, day = 'a' }: { done: string[]; day?: string }) =>
    <>{[...useLingering(['1', '2'], id => done.includes(id), day, 750)].join()}</>;
const show = (done: string[], day?: string) => act(async () => root.render(<List done={done} day={day} />));
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    host = document.createElement('div'); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('keeps an item that was completed on the screen for a moment', async () => {
    await show(['1']);
    expect(host.textContent).toBe('');
    await show(['1', '2']);
    expect(host.textContent).toBe('2');
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(host.textContent).toBe('');
});
it('forgets it when it is undone or the day changes', async () => {
    await show([]); await show(['1']); await show([]);
    expect(host.textContent).toBe('');
    await show(['1']); await show(['1'], 'b');
    expect(host.textContent).toBe('');
});
it('moves at once for people who asked for less motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await show([]); await show(['1']);
    expect(host.textContent).toBe('');
});
