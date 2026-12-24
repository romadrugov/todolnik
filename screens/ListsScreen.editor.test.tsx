import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { List } from '../types';
import { feedTone } from '../utils/listColors';
import { holdsBack } from '../utils/leaveGuard';
import ListsScreen from './ListsScreen';

const list = (id: string, more: Partial<List> = {}): List => ({ id, name: id, color: 'bg-blue-100 dark:bg-blue-700', textColor: 'text-blue-900', position: 0, ownerId: 'me', ...more });
const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../context/AppContext', () => ({ useStore: () => store.current }));
vi.mock('../utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

let host: HTMLDivElement, root: Root;
beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    store.current = {
        lists: [list('home'), list('team', { ownerId: 'anya', isShared: true }), list('family', { ownerId: 'anya', isShared: true })],
        tasks: [{ id: 't', listId: 'home', completedOn: [], dueDate: '2026-12-24' }], user: { id: 'me' }, initialDataStatus: 'ready',
        addList: vi.fn().mockResolvedValue({}), updateList: vi.fn().mockResolvedValue(undefined), deleteList: vi.fn().mockResolvedValue(undefined),
        getListRole: vi.fn(async (id: string) => id === 'team' ? 'admin' : 'view'), getListCollaborators: vi.fn(async () => []),
    };
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(<ListsScreen onSelectList={() => {}} onBack={() => {}} />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const editor = () => document.querySelector('.ed');
const buttons = () => [...document.querySelectorAll('button')];
const button = (text: string) => buttons().filter(item => item.textContent?.trim() === text || item.getAttribute('aria-label') === text).pop()!;
const click = (text: string) => act(async () => button(text).click());
const type = (value: string) => act(async () => {
    const field = document.querySelector<HTMLTextAreaElement>('[aria-label="name"]')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
});

it('creates a list in a color that no other list has', async () => {
    await click('create new list');
    await click('name the list first');
    expect(store.current.addList).not.toHaveBeenCalled();
    await type(' trip ');
    await click('create list');
    const [created] = store.current.addList.mock.calls[0];
    expect(created.name).toBe('trip');
    expect(feedTone(created.color)).not.toBe(feedTone('bg-blue-100'));
    expect(editor()).toBeNull();
});
it('keeps the color of a list that is only renamed, and stays open when that fails', async () => {
    store.current.updateList.mockRejectedValueOnce(new Error('offline'));
    await click('Edit home');
    expect(button('no changes yet').disabled).toBe(true);
    await type('house');
    await click('save list');
    expect(document.querySelector('.ed [role="alert"]')!.textContent).toContain('offline');
    await click('save list');
    expect(store.current.updateList).toHaveBeenLastCalledWith(list('home', { name: 'house' }));
    expect(editor()).toBeNull();
});
it('says how many tasks go with a deleted list', async () => {
    await click('Edit home');
    await click('delete');
    expect(document.querySelector('[role="alertdialog"]')!.textContent).toContain('1 task');
    expect(store.current.deleteList).not.toHaveBeenCalled();
    await click('delete');
    expect(store.current.deleteList).toHaveBeenCalledWith('home');
});
it('lets an admin change a list of another person but not delete it, and shows the others only the people', async () => {
    await click('Edit team');
    await type('crew');
    expect(button('save list').disabled).toBe(false);
    expect(button('delete')).toBeUndefined();
    await click('close');
    await click('leave');
    await click('Edit family');
    expect(editor()).toBeNull();
    expect(document.body.textContent).toContain('people & access');
});
it('closes one layer at a time on "back" and never leaves the screen', async () => {
    await click('Edit home');
    await click('share this listonly you');
    expect(document.body.textContent).toContain('people & access');
    await act(async () => { expect(holdsBack()).toBe(true); });
    expect(document.body.textContent).not.toContain('people & access');
    expect(editor()).not.toBeNull();
    await type('house');
    await act(async () => { expect(holdsBack()).toBe(true); });
    await click('keep editing');
    await act(async () => { holdsBack(); });
    await click('leave');
    expect(editor()).toBeNull();
    expect(holdsBack()).toBe(false);
});
