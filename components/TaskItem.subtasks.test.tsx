// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Task } from '../types';
import TaskItem from './TaskItem';

vi.mock('../context/AppContext', () => ({
  useStore: () => ({ uiState: { hiddenSubtasks: {} }, setSubtasksHidden: vi.fn(), user: { id: 'me' }, lists: [] }),
}));

const task = {
  id: 'task', title: 'Prepare slides', listId: 'work', dueDate: '2026-12-23', completedOn: [], position: 0, repeat: null,
  subtasks: [{ id: 'sub', title: 'Pick pictures', completedOn: [], carryOver: true, position: 0, repeat: null }],
} as unknown as Task;
let host: HTMLDivElement, root: Root;
const button = (text: string) => [...document.querySelectorAll('.fd-sheet button')].find(b => b.textContent === text) as HTMLButtonElement;
const title = (text: string) => [...host.querySelectorAll<HTMLElement>('[role="button"]')].find(b => b.textContent === text)!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it('keeps the field for a new subtask open and focused after the sheet has closed', async () => {
  const add = vi.fn(async () => {});
  await act(async () => root.render(<TaskItem task={task} currentDate="2026-12-23" onAddSubtask={add} />));
  title('Prepare slides').focus();
  await act(async () => title('Prepare slides').click());
  await act(async () => button('subtask').click());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 500)); });
  expect(document.querySelector('.fd-sheet')).toBeNull();
  const input = host.querySelector<HTMLInputElement>('.fd-quick input')!;
  expect(input).not.toBeNull();
  expect(document.activeElement).toBe(input);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Collect numbers');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  expect(add).toHaveBeenCalledWith('task', 'Collect numbers');
});

it('hands the typed text over to the full form without saving it', async () => {
  const add = vi.fn(async () => {}), edit = vi.fn();
  await act(async () => root.render(<TaskItem task={task} currentDate="2026-12-23" onAddSubtask={add} onEditSubtask={edit} />));
  await act(async () => title('Prepare slides').click());
  await act(async () => button('subtask').click());
  const input = host.querySelector<HTMLInputElement>('.fd-quick input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Collect numbers');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="more options"]')!.click());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 500)); });
  expect(edit).toHaveBeenCalledWith(expect.objectContaining({ id: '', title: 'Collect numbers' }), 'task');
  expect(host.querySelector('.fd-quick')).toBeNull();
  expect(add).not.toHaveBeenCalled();
});

it('opens a sheet by a tap on a subtask and deletes only after a second tap', async () => {
  const remove = vi.fn(), move = vi.fn();
  await act(async () => root.render(<TaskItem task={task} currentDate="2026-12-23" onDeleteSubtask={remove} onMoveSubtaskDate={move} />));
  await act(async () => title('Pick pictures').click());
  expect(document.querySelector('.fd-sheet')?.getAttribute('aria-label')).toBe('Pick pictures');
  expect(button('edit')).toBeUndefined();
  await act(async () => button('delete').click());
  expect(remove).not.toHaveBeenCalled();
  await act(async () => button('delete for good?').click());
  expect(remove).toHaveBeenCalledWith('task', 'sub');
  await act(async () => title('Pick pictures').click());
  await act(async () => button('move').click());
  expect(move).toHaveBeenCalledWith(task.subtasks![0], 'task');
});

it('opens the subtasks of a done task while completed ones are hidden', async () => {
  const day = '2026-12-23';
  const sub = (id: string, completedOn: string[]) => ({ ...task.subtasks![0], id, title: id, completedOn });
  const render = (subtasks: unknown[], completedOn: string[]) => act(async () => root.render(
    <TaskItem task={{ ...task, completedOn, subtasks } as Task} currentDate={day} showCompleted={false} />));
  const rows = () => host.querySelectorAll('.fd-subtasks [role="button"]').length;
  const more = () => host.querySelector<HTMLButtonElement>('.fd-more')!;
  await render([sub('one', [day]), sub('two', [])], []);
  expect(rows()).toBe(1);
  await render([sub('one', [day]), sub('two', [day])], [day]);
  expect(rows()).toBe(0);
  expect(more().getAttribute('aria-expanded')).toBe('false');
  await act(async () => more().click());
  expect(rows()).toBe(2);
  await act(async () => more().click());
  expect(rows()).toBe(0);
});
