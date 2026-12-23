import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SettingsScreen from './SettingsScreen';

const store = vi.hoisted(() => ({
    user: { id: 'u', name: 'Ann', email: 'ann@example.com' }, tasks: [], lists: [], habits: [], defaultListId: null,
    getUserInvites: async () => [], uploadAvatar: vi.fn(), logout: vi.fn(), deleteAccount: vi.fn(async () => ({ error: null })),
    pendingSyncCount: 0, failedSyncCount: 0, isOnline: true, isSyncing: false,
}));
vi.mock('../../context/AppContext', () => ({ useStore: () => store }));
vi.mock('../../context/HomePreferencesContext', () => ({ useSettings: () => [{ accent: 'violet', weekStart: 'mon', unified: true, carryForward: true }, vi.fn()] }));
vi.mock('../../utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('../../components/AvatarCropModal', () => ({ default: () => null }));

let host: HTMLDivElement, root: Root;
const onBack = vi.fn();
beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    onBack.mockClear();
    window.history.replaceState({ view: 'profile' }, '', '/#profile');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const render = (windowed: boolean) => act(async () => root.render(<SettingsScreen onBack={onBack} windowed={windowed} />));
const button = (text: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.includes(text) || b.getAttribute('aria-label') === text)!;
const click = (text: string) => act(async () => button(text).click());

it('opens a section as its own screen on a phone and returns with browser Back', async () => {
    await render(false);
    expect(document.querySelector('main')).toBeNull();
    await click('about');
    expect(document.querySelector('nav')).toBeNull();
    expect(document.querySelector('main')?.textContent).toContain('privacy policy');
    expect(window.history.state).toMatchObject({ view: 'profile', settingsSection: 'about', settingsPushed: true });
    const back = { view: 'profile' };
    window.history.replaceState(back, '');
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate', { state: back })); });
    expect(document.querySelector('nav')).not.toBeNull();
    expect(onBack).not.toHaveBeenCalled();
});

it('shows the list and a section side by side on desktop without extra history entries', async () => {
    const entries = window.history.length;
    await render(true);
    expect(document.querySelector('main')?.textContent).toContain('ann@example.com');
    await click('notifications');
    expect(document.querySelector('nav')).not.toBeNull();
    expect(document.querySelector('nav [aria-current="page"]')?.textContent).toContain('notifications');
    expect(window.history.length).toBe(entries);
    await click('close');
    expect(onBack).toHaveBeenCalledOnce();
});

it('restores the open section after a reload', async () => {
    window.history.replaceState({ view: 'profile', settingsSection: 'about' }, '');
    await render(false);
    expect(document.querySelector('main')?.textContent).toContain('terms of service');
});

it('deletes the account only after a second confirmation', async () => {
    await render(true);
    await click('delete account');
    expect(store.deleteAccount).not.toHaveBeenCalled();
    await click('delete forever');
    expect(store.deleteAccount).toHaveBeenCalledOnce();
});
