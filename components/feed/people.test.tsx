import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { List } from '../../types';

const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../../context/AppContext', () => ({ useStore: () => store.current }));
vi.mock('../../utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
import PeopleSheet from './PeopleSheet';

const list = { id: 'l', name: 'home', color: '', textColor: '', position: 0, ownerId: 'me' } as List;
const anya = { id: '1', listId: 'l', userId: 'anya', role: 'view', status: 'accepted', userName: 'Anya', userEmail: 'anya@example.com' };
let host: HTMLDivElement, root: Root;
const onLeft = vi.fn();
const sheet = () => document.querySelector<HTMLElement>('[role=dialog]')!;
const button = (name: string) => [...sheet().querySelectorAll('button')].filter(item => item.textContent?.trim() === name).pop()!;
const click = (name: string) => act(async () => button(name).click());
const type = (value: string) => act(async () => {
    const input = sheet().querySelector('input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
});
const show = (isOwner: boolean) => act(async () => root.render(<PeopleSheet list={list} isOwner={isOwner} onClose={() => {}} onLeft={onLeft} />));
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    onLeft.mockReset();
    store.current = {
        user: { id: 'me', name: 'Roma', email: 'me@example.com' }, getListCollaborators: vi.fn(async () => [anya]), inviteUser: vi.fn(async () => ({})),
        updateCollaboratorRole: vi.fn(async () => {}), removeCollaborator: vi.fn(async () => {}), leaveList: vi.fn(async () => {}),
    };
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

it('invites only a whole address, with the chosen role', async () => {
    await show(true);
    await type('ann@');
    expect(button('finish the email').disabled).toBe(true);
    await type(' ann@example.com ');
    await act(async () => [...sheet().querySelectorAll<HTMLButtonElement>('[aria-label="role of the invited person"] button')][1].click());
    await click('send invite');
    expect(store.current.inviteUser).toHaveBeenCalledWith('l', 'ann@example.com', 'edit');
    expect(sheet().querySelector('input')!.value).toBe('');
});
it('keeps the address and says why when the invite fails', async () => {
    store.current.inviteUser.mockRejectedValue(new Error('no such user'));
    await show(true);
    await type('ann@example.com');
    await click('send invite');
    expect(sheet().querySelector('[role=alert]')!.textContent).toBe('no such user');
    expect(sheet().querySelector('input')!.value).toBe('ann@example.com');
});
it('puts the old role back when the change fails', async () => {
    store.current.updateCollaboratorRole.mockRejectedValue(new Error('offline'));
    await show(true);
    const roles = () => [...sheet().querySelectorAll<HTMLButtonElement>('[aria-label="role of Anya"] button')];
    await act(async () => roles()[2].click());
    expect(store.current.updateCollaboratorRole).toHaveBeenCalledWith('l', 'anya', 'admin');
    expect(roles()[0].getAttribute('aria-pressed')).toBe('true');
});
it('removes a person and leaves a list only after a second tap', async () => {
    await show(true);
    await click('remove access');
    expect(store.current.removeCollaborator).not.toHaveBeenCalled();
    await click('remove from this list?');
    expect(store.current.removeCollaborator).toHaveBeenCalledWith('l', 'anya');
    expect(sheet().textContent).not.toContain('Anya');

    await show(false);
    expect(sheet().querySelector('input')).toBeNull();
    await click('leave list');
    expect(store.current.leaveList).not.toHaveBeenCalled();
    await click('leave for good?');
    expect(onLeft).toHaveBeenCalledOnce();
});
