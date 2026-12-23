import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { getTomorrow } from './utils/dateUtils';

const store = vi.hoisted(() => ({
    user: { id: 'me' }, isFetching: false, tasks: [], habits: [], defaultListId: 'home',
    lists: [{ id: 'home', name: 'home', color: 'bg-blue-100', textColor: '', position: 0, ownerId: 'me' }, { id: 'work', name: 'work', color: 'bg-pink-100', textColor: '', position: 1, ownerId: 'me' }],
    addTask: vi.fn(), addHabit: vi.fn(), getListRole: vi.fn(),
}));
vi.mock('./context/AppContext', () => ({ useStore: () => store }));
vi.mock('./utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('./components/Header', () => ({ default: () => null }));
vi.mock('./components/BottomNav', () => ({ default: () => null }));
vi.mock('./screens/HabitsScreen', () => ({ default: () => null }));
vi.mock('./screens/TasksScreen', () => ({ default: ({ onAddTask, navigateTo }: any) => <><button onClick={() => onAddTask()}>create task</button><button onClick={() => navigateTo('lists')}>lists</button></> }));

let host: HTMLDivElement, root: Root;
beforeEach(async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear(); sessionStorage.clear();
    store.addTask.mockReset().mockResolvedValue(undefined); store.addHabit.mockReset().mockResolvedValue(undefined);
    window.history.replaceState(null, '', '/');
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    // Strict mode mounts effects twice, as in the development build.
    await act(async () => root.render(<React.StrictMode><App /></React.StrictMode>));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const settle = () => new Promise(resolve => setTimeout(resolve, 60));
const button = (text: string) => [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === text || item.getAttribute('aria-label') === text);
const click = (text: string) => act(async () => { button(text)!.click(); await settle(); });
const back = () => act(async () => { window.history.back(); await settle(); });
const name = () => host.querySelector<HTMLTextAreaElement>('[aria-label="name"]');
const type = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(name(), value);
    name()!.dispatchEvent(new Event('input', { bubbles: true }));
});

it('takes the name along between task and habit and keeps the rest for the way back', async () => {
    await click('create task');
    await type('run');
    await click('work');
    await click('tomorrow');
    await click('habit');
    expect(window.location.hash).toBe('#addHabit');
    expect(name()!.value).toBe('run');
    await click('avoidcount days without a slip');
    await type('run a mile');
    await click('task');
    expect(name()!.value).toBe('run a mile');
    expect(button('list: work')).toBeDefined();
    await click('habit');
    await click('save habit');
    expect(store.addHabit).toHaveBeenCalledWith(expect.objectContaining({ title: 'run a mile', type: 'avoid', startDate: getTomorrow() }));
    expect(name()).toBeNull();
    await click('create task');
    expect(name()!.value).toBe('');
});
it.each(['task', 'habit'])('asks on the "back" of the browser when a new %s would be lost', async kind => {
    await click('create task');
    if (kind === 'habit') await click('habit');
    const { hash } = window.location;
    await type('half done');
    await back();
    expect(name()!.value).toBe('half done');
    expect(window.location.hash).toBe(hash);
    await click('keep editing');
    await back();
    await click('leave');
    expect(name()).toBeNull();
    expect(window.location.hash).toBe('');
});
it('goes back at once when nothing was typed', async () => {
    await click('create task');
    await back();
    expect(name()).toBeNull();
});
it('closes the list form on "back", stays on the lists and leaves no extra step behind', async () => {
    const find = (text: string) => [...document.querySelectorAll('button')].filter(item => item.textContent?.trim() === text || item.getAttribute('aria-label') === text).pop()!;
    const press = (text: string) => act(async () => { find(text).click(); await settle(); });
    const form = () => document.querySelector('.ed');
    await click('lists');
    await press('create new list');
    expect(window.history.state.editorLayer).toBe(true);
    await back();
    expect(form()).toBeNull();
    expect(find('create new list')).toBeDefined();
    expect(window.history.state.editorLayer).toBeUndefined();
    await press('Edit home');
    await press('pink');
    await back();
    expect(form()).not.toBeNull();
    await press('leave');
    expect(form()).toBeNull();
    expect(window.history.state).toMatchObject({ view: 'lists' });
    expect(window.history.state.editorLayer).toBeUndefined();
});
