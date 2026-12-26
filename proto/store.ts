import { useSyncExternalStore } from 'react';
import type { List, SubTask, Task } from '../types';
import { toLocalISOString } from '../utils/dateUtils';

const day = (shift: number) => { const d = new Date(); d.setDate(d.getDate() + shift); return toLocalISOString(d); };
let n = 100;
const step = (title: string, done: string[] = [], details = ''): SubTask => ({ id: `s${n++}`, title, details, completedOn: done, position: n, carryOver: true, repeat: null });
const daily = { type: 'weekly', days: ['M', 'T', 'W', 'Th', 'F', 'S', 'Su'] } as Task['repeat'];
const seed = () => {
  const task = (id: string, listId: string, title: string, change: Partial<Task>): Task => ({ id, listId, title, dueDate: day(0), completedOn: [], repeat: null, carryOver: true, position: n++, userId: 'me', subtasks: [], ...change });
  const done = (shift: number) => ({ dueDate: day(shift), completedOn: [day(shift)] });
  return {
    lists: [
      { id: 'todo', name: 'Дела', color: 'bg-indigo-100 dark:bg-indigo-700', textColor: '', position: 0, userId: 'me', ownerId: 'me' },
      { id: 'home', name: 'Дом', color: 'bg-green-100 dark:bg-green-700', textColor: '', position: 1, userId: 'me', ownerId: 'me' },
    ] as List[],
    tasks: [
      task('docs', 'todo', 'Сдать документы на визу', { deadline: day(3), subtasks: [step('Фото 3×4'), step('Справка с работы'), step('Анкета')] }),
      task('dentist', 'todo', 'Стоматолог', { time: '10:00', remindBefore: 60, details: 'взять снимок' }),
      task('call', 'todo', 'Позвонить родителям', {}),
      task('parcel', 'todo', 'Забрать посылку', { time: '18:30', remindBefore: null, deadline: day(2) }),
      task('net', 'todo', 'Оплатить интернет', { deadline: day(0) }),
      task('ticket', 'todo', 'Купить билеты', { ...done(0), time: '09:00', remindBefore: 0 }),
      task('books', 'home', 'Вернуть книги в библиотеку', { deadline: day(-1) }),
      task('money', 'home', 'Вписать расходы', { repeat: daily, dueDate: day(-30), time: '23:00', remindBefore: 0, carryOver: false }),
      task('plants', 'home', 'Полить цветы', {}),
      task('team', 'todo', 'Созвон с командой', { dueDate: day(1), time: '15:30', remindBefore: 10 }),
      task('gift', 'todo', 'Выбрать подарок', { dueDate: day(1), deadline: day(9) }),
      task('meters', 'home', 'Передать показания счётчиков', { dueDate: day(4), deadline: day(6) }),
    ],
    uiState: { expandedLists: {} as Record<string, boolean>, hiddenCompletedLists: {} as Record<string, boolean>, hiddenSubtasks: {} as Record<string, boolean> },
  };
};
let state = seed();
const listeners = new Set<() => void>();
const set = (change: Partial<typeof state>) => { state = { ...state, ...change }; snapshot = build(); listeners.forEach(run => run()); };
export const reset = () => set(seed());
const mapTask = (id: string, change: (task: Task) => Task) => set({ tasks: state.tasks.map(task => task.id === id ? change(task) : task) });
const flip = (days: string[], date: string) => days.includes(date) ? days.filter(item => item !== date) : [...days, date];
const mapStep = (taskId: string, id: string, change: (item: SubTask) => SubTask) => mapTask(taskId, task => ({ ...task, subtasks: task.subtasks?.map(item => item.id === id ? change(item) : item) }));
const ui = (key: keyof typeof state.uiState, id: string, value: boolean) => set({ uiState: { ...state.uiState, [key]: { ...state.uiState[key], [id]: value } } });

const user = { id: 'me', name: 'Рома', email: '' };
const nothing = async () => undefined;
const actions: Record<string, unknown> = {
  addTask: async (data: Partial<Task>) => { set({ tasks: [...state.tasks, { ...data, id: `t${n++}`, completedOn: [], position: n++, userId: 'me' } as Task] }); },
  updateTask: async (task: Task) => mapTask(task.id, () => task),
  deleteTask: async (id: string) => set({ tasks: state.tasks.filter(task => task.id !== id) }),
  updateTaskOrder: async (next: Task[]) => { const at = new Map(next.map(task => [task.id, task])); set({ tasks: state.tasks.map(task => at.get(task.id) ?? task) }); },
  toggleTaskCompletion: async (id: string, date: string) => mapTask(id, task => {
    const completedOn = flip(task.completedOn, date), isDone = completedOn.includes(date);
    return { ...task, completedOn, subtasks: task.subtasks?.map(item => item.completedOn.includes(date) === isDone ? item : { ...item, completedOn: flip(item.completedOn, date) }) };
  }),
  skipTask: async (id: string, date: string) => mapTask(id, task => ({ ...task, skippedOn: [...(task.skippedOn ?? []), date] })),
  toggleSubtaskCompletion: async (id: string, stepId: string, date: string) => mapTask(id, task => {
    const subtasks = task.subtasks?.map(item => item.id === stepId ? { ...item, completedOn: flip(item.completedOn, date) } : item);
    const isOpen = subtasks?.some(item => !item.completedOn.includes(date));
    return { ...task, subtasks, completedOn: isOpen ? task.completedOn.filter(item => item !== date) : task.completedOn };
  }),
  addSubtask: async (id: string, data: Partial<SubTask>) => mapTask(id, task => ({ ...task, subtasks: [...(task.subtasks ?? []), { ...data, id: `s${n++}`, completedOn: [], position: n++ } as SubTask] })),
  updateSubtask: async (id: string, item: SubTask) => mapStep(id, item.id, () => item),
  deleteSubtask: async (id: string, stepId: string) => mapTask(id, task => ({ ...task, subtasks: task.subtasks?.filter(item => item.id !== stepId) })),
  updateSubtaskOrder: async (id: string, subtasks: SubTask[]) => mapTask(id, task => ({ ...task, subtasks })),
  completeAllTasksInList: async (id: string, date: string) => set({ tasks: state.tasks.map(task => task.listId === id && task.dueDate === date && !task.completedOn.includes(date) ? { ...task, completedOn: [...task.completedOn, date] } : task) }),
  uncompleteAllTasksInList: async (id: string, date: string) => set({ tasks: state.tasks.map(task => task.listId === id ? { ...task, completedOn: task.completedOn.filter(item => item !== date) } : task) }),
  addList: async (list: Partial<List>) => { const made = { ...list, id: `l${n++}`, position: n++, userId: 'me', ownerId: 'me' } as List; set({ lists: [...state.lists, made] }); return made; },
  updateList: async (list: List) => set({ lists: state.lists.map(item => item.id === list.id ? list : item) }),
  deleteList: async (id: string) => set({ lists: state.lists.filter(item => item.id !== id), tasks: state.tasks.filter(task => task.listId !== id) }),
  updateListOrder: async (ids: string[]) => set({ lists: state.lists.map(list => ({ ...list, position: ids.indexOf(list.id) })) }),
  toggleListExpanded: (id: string) => ui('expandedLists', id, !(state.uiState.expandedLists[id] ?? true)),
  setAllListsExpanded: (ids: string[], value: boolean) => ids.forEach(id => ui('expandedLists', id, value)),
  toggleHiddenCompleted: (id: string) => ui('hiddenCompletedLists', id, !state.uiState.hiddenCompletedLists[id]),
  setSubtasksHidden: (id: string, value: boolean) => ui('hiddenSubtasks', id, value),
  getTasksByList: (id: string) => state.tasks.filter(task => task.listId === id),
  getListRole: async () => null, getListCollaborators: async () => [], getUserInvites: async () => [], uploadTaskImages: async () => [],
};
const build = (): any => new Proxy({
  ...actions, ...state, user, habits: [], defaultListId: 'todo', isFetching: false, initialDataStatus: 'ready', isMutating: false, isLoggingOut: false,
  syncStatus: 'synced', pendingChanges: 0, failedSyncCount: 0, lastSyncSuccessAt: null,
}, { get: (target, key) => key in target ? target[key as keyof typeof target] : nothing });
let snapshot = build();
export const useStore = () => useSyncExternalStore(run => { listeners.add(run); return () => { listeners.delete(run); }; }, () => snapshot);
