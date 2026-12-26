import { useSyncExternalStore } from 'react';
import type { Habit, List, SubTask, Task } from '../types';
import { toLocalISOString } from '../utils/dateUtils';

const day = (shift: number) => { const d = new Date(); d.setDate(d.getDate() + shift); return toLocalISOString(d); };
let n = 100;
const step = (title: string, done: string[] = [], details = ''): SubTask => ({ id: `s${n++}`, title, details, completedOn: done, position: n, carryOver: true, repeat: null });
const daily = { type: 'weekly', days: ['M', 'T', 'W', 'Th', 'F', 'S', 'Su'] } as Task['repeat'];
/** The same numbers on every start. */
const random = (key: number) => { const x = Math.sin(key * 127.1) * 43758.5453; return x - Math.floor(x); };
const AGO = 250;
/** Days done lately more often than long ago. */
const doneDays = (key: number, from: number, chance: number, fits = (_: Date) => true) => Array.from({ length: from }, (_, i) => i + 1)
  .filter(ago => { const d = new Date(); d.setDate(d.getDate() - ago); return fits(d) && ([3, 4, 6, 9, 10, 11, 17].includes(ago) || random(key * 1000 + ago) < chance - ago / 900); }).map(ago => day(-ago));
const ONE_OFFS: [string, string[]][] = [
  ['buy', ['Хлеб', 'Кофе', 'Лампочки', 'Подарок маме', 'Корм коту', 'Фильтр для воды', 'Батарейки']],
  ['work', ['Ответить на письма', 'Созвон с дизайнером', 'Отчёт за неделю', 'Правки в презентацию', 'Счёт клиенту', 'План спринта']],
  ['home', ['Поменять постельное', 'Полить цветы', 'Разобрать шкаф', 'Вызвать мастера', 'Вынести коробки']],
];
const seed = () => {
  const task = (id: string, listId: string, title: string, change: Partial<Task>): Task => ({ id, listId, title, dueDate: day(0), completedOn: [], repeat: null, carryOver: true, position: n++, userId: 'me', subtasks: [], ...change });
  const list = (id: string, name: string, color: string, position: number) => ({ id, name, color: `bg-${color}-100 dark:bg-${color}-700`, textColor: '', position, userId: 'me', ownerId: 'me' });
  const habit = (id: string, title: string, color: string, from: number, change: Partial<Habit>): Habit => ({ id, title, type: 'do', startDate: day(-from), completedOn: [], color: `bg-${color}-100 dark:bg-${color}-700`, textColor: '', challengeMode: false, position: n++, userId: 'me', ...change });
  const water = Object.fromEntries(Array.from({ length: AGO + 1 }, (_, ago) => [day(-ago), ago === 0 ? 5 : [3, 4, 6, 9, 10, 11, 17].includes(ago) || random(ago + 7) < .8 ? 8 + Math.floor(random(ago) * 3) : 3 + Math.floor(random(ago) * 5)]));
  const isGymDay = (d: Date) => [1, 3, 5].includes(d.getDay());
  return {
    lists: [list('buy', 'Покупки', 'green', 0), list('work', 'Работа', 'blue', 1), list('home', 'Дом', 'orange', 2)] as List[],
    tasks: [
      task('bread', 'buy', 'Хлеб', { completedOn: [day(0)] }), task('milk', 'buy', 'Молоко', {}),
      task('call', 'work', 'Созвон с дизайнером', { completedOn: [day(0)] }), task('deck', 'work', 'Дописать презентацию', {}),
      task('money', 'home', 'Вписать расходы', { repeat: daily, dueDate: day(-AGO), carryOver: false, completedOn: doneDays(1, AGO, .93) }),
      ...Array.from({ length: AGO }, (_, i) => i + 1).flatMap(ago => Array.from({ length: Math.floor(random(ago + 300) * 4) }, (_, i) => {
        const [listId, names] = ONE_OFFS[Math.floor(random(ago * 7 + i) * 3)];
        return task(`old${ago}-${i}`, listId, names[Math.floor(random(ago * 11 + i) * names.length)], { dueDate: day(-ago), completedOn: [day(-ago)] });
      })),
    ],
    habits: [
      habit('water', 'Вода', 'blue', AGO, { approach: 'goal', goalType: 'quantity', goalTarget: 8, goalUnit: 'glasses', currentProgress: water }),
      habit('read', 'Читать 20 минут', 'indigo', 140, { completedOn: [day(0), ...doneDays(2, 140, .9)] }),
      habit('gym', 'Зал', 'teal', 190, { schedule: [{ from: day(-190), repeat: { type: 'weekly', days: ['M', 'W', 'F'] } as any }], completedOn: doneDays(3, 190, .88, isGymDay) }),
      habit('sugar', 'Без сладкого', 'rose', 90, { type: 'avoid', completedOn: [day(-19), day(-33), day(-41), day(-66)] }),
    ] as Habit[],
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
  toggleHabitCompletion: async (id: string, date: string) => set({ habits: state.habits.map(habit => habit.id === id ? { ...habit, completedOn: flip(habit.completedOn, date) } : habit) }),
  updateGoalProgress: async (id: string, date: string, value: number) => set({ habits: state.habits.map(habit => habit.id === id ? { ...habit, currentProgress: { ...habit.currentProgress, [date]: value } } : habit) }),
  updateHabit: async (habit: Habit) => set({ habits: state.habits.map(item => item.id === habit.id ? habit : item) }),
  deleteHabit: async (id: string) => set({ habits: state.habits.filter(item => item.id !== id) }),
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
  ...actions, ...state, user, defaultListId: 'buy', isFetching: false, initialDataStatus: 'ready', isMutating: false, isLoggingOut: false,
  syncStatus: 'synced', pendingChanges: 0, failedSyncCount: 0, lastSyncSuccessAt: null,
}, { get: (target, key) => key in target ? target[key as keyof typeof target] : nothing });
let snapshot = build();
export const useStore = () => useSyncExternalStore(run => { listeners.add(run); return () => { listeners.delete(run); }; }, () => snapshot);
