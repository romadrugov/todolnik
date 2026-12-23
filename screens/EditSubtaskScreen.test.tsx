import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SubTask } from '../types';
import { getToday, getTomorrow } from '../utils/dateUtils';
import EditSubtaskScreen from './EditSubtaskScreen';

const subtask: SubTask = { id: 's', title: 'candles', completedOn: [], position: 3, carryOver: true, repeat: null };
const store = vi.hoisted(() => ({ current: {} as any }));
vi.mock('../context/AppContext', () => ({ useStore: () => store.current }));
vi.mock('../utils/logger', () => ({ logger: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

let host: HTMLDivElement, root: Root;
const onDone = vi.fn();
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    onDone.mockReset();
    store.current = {
        lists: [{ id: 'home', color: 'bg-blue-100' }], tasks: [{ id: 't', title: 'cake', listId: 'home', dueDate: getToday(), subtasks: [{ ...subtask, completedOn: ['2026-12-01'] }] }],
        addSubtask: vi.fn().mockResolvedValue(undefined), updateSubtask: vi.fn().mockResolvedValue(undefined), deleteSubtask: vi.fn().mockResolvedValue(undefined),
    };
    host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = (item: SubTask) => act(async () => root.render(<EditSubtaskScreen onDone={onDone} subtask={item} taskId="t" />));
const button = (text: string) => [...host.querySelectorAll('button')].filter(item => item.textContent?.trim() === text || item.getAttribute('aria-label') === text).pop()!;
const click = (text: string) => act(async () => button(text).click());
const type = (value: string) => act(async () => {
    const field = host.querySelector<HTMLTextAreaElement>('[aria-label="name"]')!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
});

it('creates a subtask from the text of the quick field, on its own day', async () => {
    await render({ ...subtask, id: '', title: 'plates' });
    await click('on its own day');
    await click('tomorrow');
    await click('save subtask');
    expect(store.current.addSubtask).toHaveBeenCalledWith('t', { title: 'plates', details: undefined, dueDate: getTomorrow(), repeat: null, carryOver: true });
    expect(onDone).toHaveBeenCalledOnce();
});
it('does not save a new subtask without a name', async () => {
    await render({ ...subtask, id: '', title: '' });
    await click('name the subtask first');
    expect(store.current.addSubtask).not.toHaveBeenCalled();
});
it('saves changes over the current state and treats the day of the task as no own day', async () => {
    await render(subtask);
    expect(button('no changes yet').disabled).toBe(true);
    await click('on its own day');
    expect(button('no changes yet').disabled).toBe(true);
    await type('ten candles');
    await click('save subtask');
    expect(store.current.updateSubtask).toHaveBeenCalledWith('t', expect.objectContaining({ id: 's', title: 'ten candles', position: 3, completedOn: ['2026-12-01'], dueDate: undefined }));
});
it('stays open with the text when saving fails, and deletes after a question', async () => {
    store.current.updateSubtask.mockRejectedValue(new Error('offline'));
    await render(subtask);
    await type('keep me');
    await click('save subtask');
    expect(onDone).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('offline');
    await click('delete');
    expect(store.current.deleteSubtask).not.toHaveBeenCalled();
    await click('delete');
    expect(store.current.deleteSubtask).toHaveBeenCalledWith('t', 's');
    expect(onDone).toHaveBeenCalledOnce();
});
