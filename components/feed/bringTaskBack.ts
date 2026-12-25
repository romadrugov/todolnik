import type { Task } from '../../types';
import { broughtBack } from '../../utils/titleHints';
import { showSnack } from './snackbar';

/** Puts a finished task on the given day, at the end of its list, with an undo. */
export async function bringTaskBack(id: string, date: string, tasks: Task[], updateTask: (task: Task) => Promise<void>) {
  const task = tasks.find(item => item.id === id);
  if (!task) return;
  const position = Math.max(-1, ...tasks.filter(item => item.listId === task.listId).map(item => item.position ?? 0)) + 1;
  await updateTask({ ...broughtBack(task, date), position });
  showSnack(`“${task.title}” is back`, store => store.updateTask(task));
}
