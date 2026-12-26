import { habitDay, habitStreak } from '../components/feed/habitDay';
import type { Habit, List, Task } from '../types';
import type { AppSettings } from './appSettings';
import type { Theme } from './appearance';
import { getToday, toLocalISOString } from './dateUtils';
import { getTasksForDate } from './dayProgress';
import { getChallenge } from './habitChallenge';
import { isHabitScheduled, scheduledDates } from './habitSchedule';
import { feedTone } from './listColors';
import { isTaskFullyCompletedForDate } from './taskCompletionUtils';
import { taskTime } from './taskTime';

/** What the widgets of the Android app show, see native/android/widgets. They have to do without the page for days,
 * so every day ahead is described as well. What is marked in a widget meanwhile the phone counts in by itself. */
export interface WidgetTask {
    title: string;
    list: string;
    time?: string;
    deadline?: string;
    isUrgent?: true;
    /** Somebody else's list that may only be looked at. */
    isReadOnly?: true;
}
export interface WidgetItem {
    id: string;
    /** As its checkbox shows it. */
    isDone?: true;
    /** Counted as finished: in a shared list the others may have to tick it too. */
    isFull?: true;
    /** A tick does not finish it, the others are still to come. */
    staysOpen?: true;
    /** Here only because it was not done the days before. */
    isCarried?: true;
}
export interface WidgetHabit {
    id: string;
    title: string;
    tone: string;
    isAvoid?: true;
    /** What a tap on its button does: a tick, one more, or the app opens to choose a number. */
    tap: 'tick' | 'add' | 'open';
    target: number;
    isGoal?: true;
    isTime?: true;
    /** The phone counts it, so the widget can go on without the page. */
    metric?: 'steps' | 'distance';
    unit?: string;
    /** Of the first day. */
    value: number;
    isSlip?: true;
    /** The days ahead when it is on. */
    days: string[];
    /** Without the first day: it can still change. */
    streak: number;
    /** A slip has ended this streak, and the next one starts on the next day when it is on. */
    isOver?: true;
    challenge?: { total: number; completed: number; resets?: true };
}
export interface WidgetData {
    version: 1;
    today: string;
    theme: Theme;
    accent: string;
    isCalm: boolean;
    lists: Record<string, { name: string; tone: string }>;
    tasks: Record<string, WidgetTask>;
    /** In the order of the feed. */
    days: { date: string; items: WidgetItem[] }[];
    habits: WidgetHabit[];
}

const DAYS = 14;
/** Bigger goals are typed in, as on the card of a habit. */
const MAX_TAPS = 20;
const NO_LIST = '__uncategorized__';
const toneOf = (color: string) => feedTone(color).split(' tone-')[1];

const participants = (map: Task['completedBy'] | Task['acknowledgedBy'], date: string): string[] => [map?.[date] ?? []].flat();

function itemOf(task: Task, list: List | null, date: string, userId: string): WidgetItem {
    const isFull = isTaskFullyCompletedForDate(task, list, date, userId);
    const isForAll = task.completionMode === 'all' && !!list?.isShared;
    const mine = [...participants(task.completedBy, date), ...participants(task.acknowledgedBy, date)].includes(userId);
    const ticked: Task = {
        ...task, completedOn: [...task.completedOn, date],
        completedBy: { ...task.completedBy, [date]: [...participants(task.completedBy, date), userId] },
        subtasks: task.subtasks?.map(subtask => ({ ...subtask, completedOn: [...subtask.completedOn, date] })),
    };
    return {
        id: task.id,
        ...((isForAll ? mine : isFull) && { isDone: true }), ...(isFull && { isFull: true }),
        ...(!isTaskFullyCompletedForDate(ticked, list, date, userId) && { staysOpen: true }),
    };
}

function habitOf(habit: Habit, dates: string[]): WidgetHabit {
    const [today] = dates;
    const day = habitDay(habit, today, today);
    const isAvoid = habit.type === 'avoid';
    const metric = day.isAutomatic && day.isGoal ? habit.healthConnect!.metric as 'steps' | 'distance' : undefined;
    const challenge = getChallenge(habit, today);
    const isKept = day.isScheduled && (isAvoid ? !day.isSlip : day.isDone);
    // The streak of an avoid habit has the day in it from its start on, also after a slip.
    const last = scheduledDates(habit, today).pop();
    const isInStreak = isAvoid ? day.isScheduled : isKept;
    return {
        id: habit.id, title: habit.title, tone: toneOf(habit.color), ...(isAvoid && { isAvoid }),
        tap: isAvoid || day.isAutomatic ? 'open' : !day.isCounted ? 'tick' : !day.isGoal || (habit.goalType === 'quantity' && day.target <= MAX_TAPS) ? 'add' : 'open',
        target: day.target, ...(day.isGoal && { isGoal: true }), ...(day.unit === 'min' && { isTime: true }),
        ...(metric && { metric, unit: day.unit || (metric === 'distance' ? 'km' : 'steps') }),
        value: day.value, ...(day.isSlip && { isSlip: true }),
        days: dates.filter(date => isHabitScheduled(habit, date)),
        streak: habitStreak(habit, today, today) - (isInStreak ? 1 : 0),
        ...(isAvoid && !day.isScheduled && last && habitDay(habit, last, today).isSlip && { isOver: true as const }),
        ...(challenge && { challenge: {
            total: challenge.total, completed: challenge.completed - (isKept ? 1 : 0), ...(habit.resetChallengeOnFailure && { resets: true }),
        } }),
    };
}

export function buildWidgetData({ tasks, lists, habits, userId, settings, theme, readOnly = [] }: {
    tasks: Task[]; lists: List[]; habits: Habit[]; userId: string;
    settings: Pick<AppSettings, 'accent' | 'look' | 'doneLast' | 'unified'>; theme: Theme; readOnly?: string[];
}): WidgetData {
    const [year, month, day] = getToday().split('-').map(Number);
    const dates = Array.from({ length: DAYS }, (_, i) => toLocalISOString(new Date(year, month - 1, day + i, 12)));
    const listOf = new Map(lists.map(list => [list.id, list]));
    const position = (task: Task) => listOf.get(task.listId)?.position ?? Infinity;

    const shown = new Map<string, Task>();
    let open: Task[] = [];
    const days = dates.map(date => {
        const own = getTasksForDate(tasks, date);
        const carried = open.filter(task => !own.includes(task));
        const entries = [...own, ...carried].map(task => ({ task, item: { ...itemOf(task, listOf.get(task.listId) ?? null, date, userId), ...(carried.includes(task) && { isCarried: true as const }) } }));
        entries.forEach(({ task }) => shown.set(task.id, task));
        open = entries.filter(({ task, item }) => !item.isFull && task.carryOver !== false).map(({ task }) => task);
        const isOpenList = new Set(entries.filter(({ item }) => !item.isFull).map(({ task }) => task.listId));
        const isDoneList = (task: Task) => settings.doneLast && !isOpenList.has(task.listId) ? 1 : 0;
        entries.sort((a, b) => isDoneList(a.task) - isDoneList(b.task) || (position(a.task) === position(b.task) ? 0 : position(a.task) - position(b.task))
            || a.task.listId.localeCompare(b.task.listId) || Number(!!a.item.isDone) - Number(!!b.item.isDone) || (a.task.position ?? 0) - (b.task.position ?? 0));
        return { date, items: entries.map(({ item }) => item) };
    });

    return {
        version: 1, today: dates[0], theme, accent: settings.accent, isCalm: settings.look === 'calm',
        lists: Object.fromEntries([...shown.values()].map(({ listId }) => {
            const list = listOf.get(listId);
            return list ? [list.id, { name: list.name, tone: toneOf(list.color) }] : [NO_LIST, { name: 'Uncategorized', tone: 'violet' }];
        })),
        tasks: Object.fromEntries([...shown.values()].map(task => [task.id, {
            title: task.title, list: listOf.has(task.listId) ? task.listId : NO_LIST,
            ...(taskTime(task) && { time: taskTime(task)!.time }), ...(!task.repeat && task.deadline && { deadline: task.deadline }),
            ...(task.urgency === 'urgent' && { isUrgent: true as const }), ...(readOnly.includes(task.listId) && { isReadOnly: true as const }),
        }])),
        days,
        habits: habits.filter(habit => dates[DAYS - 1] >= habit.startDate).sort((a, b) => a.position - b.position).map(habit => habitOf(habit, dates)),
    };
}
