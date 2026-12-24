import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { List } from '../../types';
import { habitFormOf } from '../editor/habitForm';
import FirstRun from './FirstRun';
import SignInDemo from './SignInDemo';
import { HABIT_IDEAS } from './starters';

const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../../context/AppContext', () => ({ useStore: () => store.current }));
vi.mock('../../utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

let host: HTMLDivElement, root: Root;
const addTask = vi.fn(), addHabit = vi.fn();
let failOn = '';
/** Like the real store: a new list joins the ones that were known at the last render. */
function App() {
    const [lists, setLists] = useState<List[]>([]);
    store.current = {
        lists, user: { id: 'me' }, defaultListId: null, addTask,
        addList: async (data: Partial<List>) => {
            if (data.name === failOn) throw new Error('offline');
            const list = { ...data, id: data.name!, position: lists.length, ownerId: 'me' } as List;
            setLists([...lists, list]);
            return list;
        },
    };
    return <FirstRun date="2026-12-24" onAddTask={() => {}} onAddHabit={addHabit} />;
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    addTask.mockReset().mockResolvedValue(undefined); addHabit.mockReset(); failOn = '';
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const button = (text: string) => [...host.querySelectorAll('button')].find(item => item.textContent?.trim() === text)!;
const click = (text: string) => act(async () => button(text).click());
/** `act` shows changes only when it ends, so the wait is made of short ones. */
const settle = async () => {
    for (let i = 0; i < 100 && (i === 0 || button('creating…')); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
};
const names = () => store.current.lists.map((list: List) => list.name);

it('creates every picked list and puts the first task into the chosen one', async () => {
    await act(async () => root.render(<App />));
    expect(button('tap the ones you need').disabled).toBe(true);
    for (const name of ['home', 'work', 'travel', 'work', 'study']) await click(name);
    await click('create 3 lists');
    await settle();
    expect(names()).toEqual(['home', 'study', 'travel']);
    await click('study');
    const field = host.querySelector<HTMLInputElement>('[aria-label="first task"]')!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, ' read a chapter ');
        field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="add task"]')!.click());
    expect(addTask.mock.calls[0][0]).toMatchObject({ title: 'read a chapter', listId: 'study', dueDate: '2026-12-24', repeat: null });
});
it('says that a list was not created and lets try again', async () => {
    failOn = 'home';
    await act(async () => root.render(<App />));
    await click('home');
    await click('create 1 list');
    await settle();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('try again');
    failOn = '';
    await click('create 1 list');
    await settle();
    expect(names()).toEqual(['home']);
});
it('opens the form of a habit already filled in', async () => {
    await act(async () => root.render(<App />));
    await click('drink water');
    expect(habitFormOf({ startDate: '2026-12-24', ...addHabit.mock.calls[0][0] })).toMatchObject({ title: 'drink water', counting: 'check', dailyCount: 8, unit: 'glasses', startDate: '2026-12-24' });
    const read = HABIT_IDEAS.find(({ habit }) => habit.title === 'read')!.habit;
    expect(habitFormOf(read)).toMatchObject({ counting: 'time', minutes: 20 });
    expect(habitFormOf({ startDate: '2026-12-24' })).toEqual({ ...habitFormOf(null), startDate: '2026-12-24' });
});
it('counts tasks and habits of the demo together, one mark per tap', async () => {
    await act(async () => root.render(<SignInDemo />));
    const done = () => host.querySelector('.fd-progress-count')?.textContent;
    const tap = (label: string) => act(async () => host.querySelector<HTMLButtonElement>(`[aria-label^="${label}"]`)!.click());
    expect(host.textContent).toContain('of 3 done');
    expect(done()).toBe('1');
    await tap('book the dentist');
    expect(done()).toBe('2');
    await tap('update progress: drink water');
    expect(done()).toBe('2');
    await tap('update progress: drink water');
    expect(host.textContent).toContain('all done!');
    await tap('mark slip: no sweets');
    expect(host.textContent).toContain('all done!');
});
