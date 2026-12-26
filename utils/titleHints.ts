import type { SubTask, Task } from '../types';
import { repeatText, shortDate } from '../components/editor/format';
import { getToday, getTomorrow, isPlainDueSatisfiedByCompletions } from './dateUtils';

/** Something of the same name that the user can bring back, or only a word that it is already there. */
export interface TitleHint {
  id: string;
  title: string;
  note: string;
  isOpen: boolean;
}

const MAX_HINTS = 3;
const plain = (text: string) => text.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
const startsAWord = (title: string, query: string) => title.startsWith(query) || title.includes(` ${query}`);
const dayText = (date: string) => date === getToday() ? 'today' : date === getTomorrow() ? 'tomorrow' : shortDate(date);
const lastDay = (days: string[] | undefined) => [...(days ?? [])].sort().pop() ?? '';

type Item = { id: string; title: string; isDone: boolean; day: string; note: string };

/** Finished ones whose title has a word starting with the text, the latest first; before them, an unfinished one with exactly this title. */
function hintsFor(query: string, items: Item[]): TitleHint[] {
  const text = plain(query);
  if (text.length < 2) return [];
  const open = items.find(item => !item.isDone && plain(item.title) === text);
  const seen = new Set<string>();
  const done = items.filter(item => item.isDone && startsAWord(plain(item.title), text))
    .sort((a, b) => Number(plain(b.title) === text) - Number(plain(a.title) === text) || b.day.localeCompare(a.day))
    .filter(item => !seen.has(plain(item.title)) && seen.add(plain(item.title)));
  return [...(open ? [open] : []), ...done].slice(0, MAX_HINTS).map(({ id, title, note, isDone }) => ({ id, title, note, isOpen: !isDone }));
}

/** Repeating tasks come back by themselves, so they are never offered. */
export const taskHints = (query: string, tasks: Task[], listId: string): TitleHint[] => hintsFor(query, tasks.filter(task => task.listId === listId).map(task => {
  const isDone = !task.repeat && (isPlainDueSatisfiedByCompletions(task.dueDate, task.completedOn) || !!task.skippedOn?.includes(task.dueDate));
  const day = lastDay(task.completedOn) || task.dueDate;
  const steps = task.subtasks?.length ?? 0;
  return {
    id: task.id, title: task.title, isDone, day,
    note: !isDone ? `already in this list, ${task.repeat ? repeatText(task.repeat) : `for ${dayText(task.dueDate)}`}`
      : [task.completedOn.length ? `done ${dayText(day)}` : 'skipped', steps && `${steps} ${steps === 1 ? 'subtask' : 'subtasks'}`, task.details?.trim().split('\n')[0]].filter(Boolean).join(' · '),
  };
}));

export const subtaskHints = (query: string, subtasks: SubTask[], date: string): TitleHint[] => hintsFor(query, subtasks.map(subtask => {
  const isDone = subtask.completedOn.includes(date);
  return { id: subtask.id, title: subtask.title, isDone, day: lastDay(subtask.completedOn), note: isDone ? ['done', subtask.details?.trim().split('\n')[0]].filter(Boolean).join(' · ') : 'already in this task' };
}));

/** The same task for another day: nothing is ticked, the notes and the days before stay.
 * Subtasks forget their days: one done yesterday would count as done in a task that is only carried over. */
export function broughtBack(task: Task, date: string): Task {
  const before = (days: string[] | undefined) => (days ?? []).filter(day => day < date);
  const byBefore = <T,>(byDay: Record<string, T> | undefined) => byDay && Object.fromEntries(Object.entries(byDay).filter(([day]) => day < date));
  return {
    // A deadline of the time before has passed.
    ...task, dueDate: date, deadline: task.deadline && task.deadline >= date ? task.deadline : null, completedOn: before(task.completedOn), skippedOn: before(task.skippedOn), movedDays: null,
    completedBy: byBefore(task.completedBy), acknowledgedBy: byBefore(task.acknowledgedBy),
    subtasks: task.subtasks?.map(subtask => ({ ...subtask, completedOn: [], dueDate: undefined })),
  };
}
