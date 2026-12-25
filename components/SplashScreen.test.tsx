import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    vi.resetModules();
    vi.useFakeTimers();
    sessionStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); delete (window as any).Capacitor; });

/** Every call loads the module anew, like a reload of the page. */
async function open() {
    vi.resetModules();
    const { default: SplashScreen, useSplash } = await import('./SplashScreen');
    const Page = ({ isLoading }: { isLoading: boolean }) => useSplash(isLoading) ? <SplashScreen /> : <b>app</b>;
    return (isLoading: boolean) => act(async () => root.render(<Page isLoading={isLoading} />));
}
const isSplash = () => !!host.querySelector('.sp-screen');
const isUnrolling = () => !!host.querySelector('.lg-roll');

it('lets the logo unroll to the end, once per tab', async () => {
    let show = await open();
    await show(true);
    expect(isUnrolling()).toBe(true);
    await show(false);
    expect(isSplash()).toBe(true);
    await act(async () => vi.advanceTimersByTime(1300));
    expect(isSplash()).toBe(false);

    act(() => root.unmount()); root = createRoot(host);
    show = await open();
    await show(true);
    expect(isSplash()).toBe(true);
    expect(isUnrolling()).toBe(false);
    await show(false);
    expect(isSplash()).toBe(false);
});
it('stays while the app loads and does not unroll again', async () => {
    const show = await open();
    await show(true);
    await act(async () => vi.advanceTimersByTime(5000));
    expect(isSplash()).toBe(true);
    expect(isUnrolling()).toBe(false);
});
it('brings in the shapes in the Android app when the system splash is gone, with the whole logo', async () => {
    (window as any).Capacitor = { isNativePlatform: () => true };
    let isUp = true, goAway = () => {};
    const systemSplashGone = new Promise<void>(resolve => { goAway = () => { isUp = false; resolve(); }; });
    vi.doMock('../utils/systemSplash', () => ({ isSystemSplashUp: () => isUp, systemSplashGone }));
    const isWaiting = () => !!host.querySelector('.is-waiting');
    const show = await open();
    await show(true);
    expect(isUnrolling()).toBe(false);
    await show(false);
    await act(async () => vi.advanceTimersByTime(3000));
    expect(isWaiting()).toBe(true);

    await act(async () => goAway());
    expect(isSplash()).toBe(true);
    expect(isWaiting()).toBe(false);
    await act(async () => vi.advanceTimersByTime(1100));
    expect(isSplash()).toBe(false);
    vi.doUnmock('../utils/systemSplash');
});
