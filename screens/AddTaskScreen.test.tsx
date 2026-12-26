import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accentListColor } from '../utils/listColors';
import type { List } from '../types';
import AddTaskScreen from './AddTaskScreen';

const color = 'bg-blue-100 dark:bg-blue-700';
const list = (id: string, more: Partial<List> = {}): List => ({ id, name: id, color, textColor: '', position: 0, ownerId: 'me', ...more });
const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../context/AppContext', () => ({ useStore: () => store.current }));

let host: HTMLDivElement, root: Root;
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    store.current = {
        tasks: [], lists: [list('home'), list('team', { isShared: true, ownerId: 'anya' }), list('family', { isShared: true, ownerId: 'anya' })], defaultListId: 'home', user: { id: 'me' },
        addTask: vi.fn().mockResolvedValue(undefined), updateTask: vi.fn().mockResolvedValue(undefined), deleteTask: vi.fn().mockResolvedValue(undefined),
        addList: vi.fn(async ({ name }) => { store.current = { ...store.current, lists: [...store.current.lists, list('created', { name })] }; return list('created', { name }); }),
        uploadTaskImages: vi.fn(), getListRole: vi.fn(async (id: string) => id === 'family' ? 'view' : 'edit'),
    };
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = (props: Partial<React.ComponentProps<typeof AddTaskScreen>> = {}) => act(async () => root.render(<AddTaskScreen onDone={() => {}} {...props} />));
const button = (text: string) => [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === text || item.getAttribute('aria-label') === text)!;
const click = (text: string) => act(async () => button(text).click());
const type = (label: string, value: string) => act(async () => {
    const field = host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
});

it('saves a new task to the default list, with the subtask that is still being typed', async () => {
    const onDone = vi.fn();
    await render({ onDone, taskToEdit: { dueDate: '2026-12-24' } });
    await click('name the task first');
    expect(store.current.addTask).not.toHaveBeenCalled();
    await type('name', 'buy milk');
    await type('add a subtask', 'two bottles');
    await click('urgent');
    await click('12:00');
    await click('save task');
    expect(store.current.addTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'buy milk', listId: 'home', dueDate: '2026-12-24', urgency: 'urgent', reminder: '12:00',
        subtasks: [expect.objectContaining({ title: 'two bottles', completedOn: [] })] }));
    expect(onDone).toHaveBeenCalledOnce();
});
it('asks for a list when there is no default one, and creates the named list first', async () => {
    store.current.defaultListId = null;
    await render();
    await type('name', 'pack');
    await click('choose a list first');
    expect(store.current.addTask).not.toHaveBeenCalled();
    await click('new list');
    await type('list name', 'trip');
    await click('add');
    await click('save task');
    expect(store.current.addList).toHaveBeenCalledWith({ name: 'trip', ...accentListColor('violet') });
    expect(store.current.addTask).toHaveBeenCalledWith(expect.objectContaining({ listId: 'created' }));
});
it('stays open with the text when saving fails', async () => {
    const onDone = vi.fn();
    store.current.addTask.mockRejectedValue(new Error('offline'));
    await render({ onDone });
    await type('name', 'keep me');
    await click('save task');
    expect(onDone).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('offline');
    expect(button('save task').disabled).toBe(false);
});
it('does not offer view-only lists and blocks a task in one', async () => {
    await render();
    expect(button('familyview only').disabled).toBe(true);
    expect(button('teamshared').disabled).toBe(false);
    act(() => root.unmount());
    root = createRoot(host);
    await render({ taskToEdit: { id: 't', title: 'a', listId: 'family', dueDate: '2026-12-24', completedOn: [] } });
    expect(button('view only').disabled).toBe(true);
    expect(button('delete')).toBeUndefined();
});
it('does not lose the text when the lists are synced', async () => {
    await render();
    await type('name', 'typed');
    store.current = { ...store.current, lists: [...store.current.lists, list('new')] };
    await render();
    expect(host.querySelector<HTMLTextAreaElement>('[aria-label="name"]')!.value).toBe('typed');
});
it('waits for the task after a reload and keeps its form afterwards', async () => {
    const name = () => host.querySelector<HTMLTextAreaElement>('[aria-label="name"]')!.value;
    await render({ taskToEdit: { id: 't' } });
    await render({ taskToEdit: { id: 't', title: 'loaded', listId: 'home', dueDate: '2026-12-24', completedOn: [] } });
    expect(name()).toBe('loaded');
    await type('name', 'typed');
    await render({ taskToEdit: null });
    expect(name()).toBe('typed');
});
it('needs a change before it saves an old task, and deletes only after a question', async () => {
    const onDone = vi.fn();
    const taskToEdit = { id: 't', title: 'a', listId: 'home', dueDate: '2026-12-24', completedOn: [], position: 4 };
    await render({ onDone, taskToEdit });
    expect(button('no changes yet').disabled).toBe(true);
    await click('delete');
    await click('keep');
    expect(store.current.deleteTask).not.toHaveBeenCalled();
    await type('notes', 'more');
    await click('save task');
    expect(store.current.updateTask).toHaveBeenCalledWith(expect.objectContaining({ id: 't', position: 4, details: 'more' }));
    expect(onDone).toHaveBeenCalledOnce();
});
it('asks before it closes with unsaved text', async () => {
    const onDone = vi.fn();
    await render({ onDone });
    await type('name', 'half done');
    await click('close');
    await click('keep editing');
    expect(onDone).not.toHaveBeenCalled();
    await click('close');
    await click('leave');
    expect(onDone).toHaveBeenCalledOnce();
});
it('brings a finished task back instead of adding a second one, unless a new one is wanted', async () => {
    store.current.tasks = [{ id: 'old', title: 'buy milk', details: 'oat', listId: 'home', dueDate: '2026-12-01', completedOn: ['2026-12-01'], repeat: null, position: 0, carryOver: true, subtasks: [] }];
    await render({ taskToEdit: { dueDate: '2026-12-24' } });
    await type('name', 'buy');
    await act(async () => host.querySelector<HTMLButtonElement>('.th button, button.th-row')!.click());
    await click('bring back');
    expect(store.current.addTask).not.toHaveBeenCalled();
    expect(store.current.updateTask).toHaveBeenCalledWith(expect.objectContaining({ id: 'old', title: 'buy milk', details: 'oat', dueDate: '2026-12-24', completedOn: ['2026-12-01'] }));
});
it('saves an early reminder and a deadline, and offers a way out when the day is after it', async () => {
    await render({ taskToEdit: { id: 't', title: 'visa', listId: 'home', dueDate: '2026-12-24', deadline: '2026-12-22', reminder: '12:00', repeat: null, completedOn: [] } });
    expect(button('time: 12:00, reminder on time')).toBeDefined();
    await click('1 hour before');
    expect(button('time: 12:00, reminder 1 hour before')).toBeDefined();
    expect(host.textContent).toContain('after its deadline');
    await click('in a week');
    expect(host.textContent).not.toContain('after its deadline');
    await click('save task');
    expect(store.current.updateTask).toHaveBeenCalledWith(expect.objectContaining({ time: '12:00', reminder: '11:00', deadline: '2026-12-31', dueDate: '2026-12-24' }));
});
it('asks for notifications when a reminder is set, and says when it will not come', async () => {
    const note = () => host.querySelector('.ed-reminder-note')?.textContent;
    await render();
    await click('12:00');
    expect(note()).toContain('this browser cannot show notifications');

    const NotificationMock = { permission: 'default', requestPermission: vi.fn(async () => 'default') };
    vi.stubGlobal('Notification', NotificationMock);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { serviceWorker: { ready: new Promise(() => {}) } }));
    try {
        act(() => root.unmount()); root = createRoot(host);
        await render();
        expect(note()).toBeUndefined();
        await click('12:00');
        expect(NotificationMock.requestPermission).toHaveBeenCalledOnce();
        expect(note()).toContain('notifications are off');
        await click('15:00');
        expect(NotificationMock.requestPermission).toHaveBeenCalledOnce();
        NotificationMock.requestPermission.mockImplementation(async () => NotificationMock.permission = 'granted');
        await click('turn on notifications');
        expect(note()).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
});
