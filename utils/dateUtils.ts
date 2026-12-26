import { Task, SubTask, RepeatConfig, DayOfWeek } from '../types';
import { getAppSettings } from './appSettings';

// Helper to reliably format a Date object into a 'YYYY-MM-DD' string in the local timezone.
export const toLocalISOString = (date: Date): string => {
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const getToday = (): string => toLocalISOString(new Date());

/**
 * Create a Date in the **local timezone** from a calendar date (YYYY-MM-DD)
 * and time (HH:mm). This avoids смешения UTC/локального времени и должна
 * использоваться для вычисления момента показа локальных уведомлений.
 */
export const createLocalDateTimeFromDateAndTime = (
    dateStr: string,
    timeStr: string
): Date => {
    const [year, month, day] = dateStr.split('-').map(Number);
    const [hours, minutes] = timeStr.split(':').map(Number);
    return new Date(year, month - 1, day, hours, minutes, 0, 0);
};

export const getTomorrow = (): string => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return toLocalISOString(tomorrow);
};

export const getYesterday = (): string => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return toLocalISOString(yesterday);
};

export const getDayAfterTomorrow = (): string => {
    const dayAfterTomorrow = new Date();
    dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 2);
    return toLocalISOString(dayAfterTomorrow);
};

// Helper function to get next/previous day relative to a given date string
export const getNextDay = (dateStr: string): string => {
    const date = new Date(`${dateStr}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return toLocalISOString(date);
};

export const getPreviousDay = (dateStr: string): string => {
    const date = new Date(`${dateStr}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return toLocalISOString(date);
};

// Get last 7 days including today
export const getLast7Days = (): string[] => {
    const days: string[] = [];
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        days.push(toLocalISOString(date));
    }
    return days;
};

/** Position of a day in its week, 0..6, for the week start chosen in settings. */
export const daysSinceWeekStart = (date: Date): number =>
    (date.getDay() + (getAppSettings().weekStart === 'sun' ? 0 : 6)) % 7;

/** Puts Monday-first items (day buttons, labels) in the order chosen in settings. Display only. */
export const orderWeekdays = <T,>(mondayFirst: readonly T[]): T[] =>
    getAppSettings().weekStart === 'sun' ? [mondayFirst[6], ...mondayFirst.slice(0, 6)] : [...mondayFirst];

/** Days of the current week. */
export const getCurrentWeekDays = (): string[] => getMultipleWeeks(1)[0];

// Get multiple weeks (current week + previous weeks)
// weeksCount: number of weeks to return (e.g., 1 = current week only, 4 = current + 3 previous)
export const getMultipleWeeks = (weeksCount: number = 1, anchorDate?: string): string[][] => {
    const today = anchorDate ? new Date(`${anchorDate}T12:00:00`) : new Date();
    const offset = daysSinceWeekStart(today);
    const weeks: string[][] = [];
    
    for (let weekIndex = weeksCount - 1; weekIndex >= 0; weekIndex--) {
        const days: string[] = [];
        for (let i = 0; i < 7; i++) {
            const date = new Date(today);
            date.setDate(today.getDate() - offset - weekIndex * 7 + i);
            days.push(toLocalISOString(date));
        }
        weeks.push(days);
    }
    
    return weeks;
};

// Get day of week abbreviation (Mon, Tue, Wed, etc.)
export const getDayOfWeekAbbr = (dateStr: string): string => {
    const date = new Date(`${dateStr}T12:00:00.000Z`);
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return dayNames[date.getUTCDay()];
};

// Helper function to check if a date matches the repeat pattern.
// date is a local calendar date (YYYY-MM-DD); we use local day-of-week and day-of-month.
export const doesDateMatchRepeatPattern = (date: string, repeat: RepeatConfig | null | undefined): boolean => {
    if (!repeat || typeof repeat !== 'object') return false;

    const parts = date.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return false;
    const [y, m, d] = parts;
    const dateObj = new Date(y, m - 1, d); // local midnight

    if (repeat.type === 'weekly') {
        const days = repeat.days;
        if (!Array.isArray(days) || days.length === 0) return false;
        const dayOfWeek = (dateObj.getDay() + 6) % 7; // Monday = 0 (JS: Sunday = 0)
        const dayMap = [DayOfWeek.M, DayOfWeek.T, DayOfWeek.W, DayOfWeek.Th, DayOfWeek.F, DayOfWeek.S, DayOfWeek.Su];
        const localDay = dayMap[dayOfWeek];
        // Accept string (DayOfWeek) and numeric as JS getDay() (0=Sun..6=Sat) -> our index (0=Mon..6=Sun)
        const normalizedDays = days.map((d: unknown) =>
            typeof d === 'number' && d >= 0 && d <= 6 ? dayMap[(d + 6) % 7] : (d as string)
        );
        return normalizedDays.includes(localDay);
    }

    if (repeat.type === 'monthly') {
        const days = repeat.days;
        if (!Array.isArray(days) || days.length === 0) return false;
        const dayOfMonth = dateObj.getDate();
        return days.some((day: unknown) => Number(day) === dayOfMonth);
    }

    return false;
};

/** The last day of the pattern up to `date`, not earlier than `notBefore`. */
const lastPatternDay = (date: string, repeat: RepeatConfig, notBefore: string): string | null => {
    let day = date;
    for (let i = 0; i < 400 && day >= notBefore; i++, day = getPreviousDay(day)) {
        if (doesDateMatchRepeatPattern(day, repeat)) return day;
    }
    return null;
};

/** A one-off subtask of a repeating task with a day of its own: it can bring the task to a day where it would not be. */
const isOnOwnDay = (subtask: SubTask, date: string): boolean => {
    if (subtask.completedOn.includes(date) || subtask.dueDate === date) return true;
    return !!subtask.dueDate && subtask.dueDate < date && (date === getToday() || date === getYesterday()) &&
        subtask.carryOver !== false && !isPlainDueSatisfiedByCompletions(subtask.dueDate, subtask.completedOn);
};

/**
 * A subtask of a repeating task that does not repeat itself is a line of a checklist: every occurrence of the task
 * brings it back, and a tick settles it only until the next occurrence. Whether the task is there on `date` is up to the task.
 */
const isChecklistItemForDate = (subtask: SubTask, parentDueDate: string, date: string, parentRepeat: RepeatConfig): boolean => {
    if (isOnOwnDay(subtask, date)) return true;
    if (subtask.dueDate && subtask.dueDate > date) return false;
    const isCarryDay = !doesDateMatchRepeatPattern(date, parentRepeat) && date !== parentDueDate;
    if (isCarryDay && subtask.carryOver === false) return false;
    const patternDay = lastPatternDay(date, parentRepeat, '') ?? date;
    // A task moved to another day starts its occurrence there.
    const start = parentDueDate <= date && parentDueDate > patternDay ? parentDueDate : patternDay;
    return !subtask.completedOn.some(day => day >= start && day < date);
};

/** A repeating subtask missed together with its repeating task waits on the days to which the task is carried. */
const isMissedWithTask = (subtask: SubTask, parentDueDate: string, date: string, parentRepeat: RepeatConfig): boolean => {
    if (date !== getToday() || subtask.carryOver === false || doesDateMatchRepeatPattern(date, parentRepeat)) return false;
    const missed = lastPatternDay(date, subtask.repeat!, subtask.dueDate || parentDueDate);
    const occurrence = lastPatternDay(date, parentRepeat, parentDueDate);
    return !!missed && !!occurrence && missed >= occurrence && missed < date && !subtask.completedOn.some(day => day >= missed);
};

/**
 * Whether a one-off task was left undone on `date` and carried over from it. Carrying it over writes today into its
 * due day, so without this mark it looks the same as a new task for today, which was never on the day before.
 */
const wasCarriedFrom = (task: Partial<Pick<Task, 'repeat' | 'movedDays'>>, date: string): boolean =>
    !task.repeat && !!task.movedDays?.[date];

/**
 * Whether a subtask should be shown on a given date.
 * @param isCarried - its one-off task was carried over from `date`, see `wasCarriedFrom`
 */
export const isSubtaskForDate = (subtask: SubTask, parentTaskDueDate: string, date: string, parentTaskRepeat?: RepeatConfig | null, isCarried = false): boolean => {
    // Use subtask's own dueDate if it exists, otherwise use parent's
    // But be careful: if subtask was completed yesterday, it shouldn't use parent's dueDate if parent was moved
    const subtaskDueDate = subtask.dueDate || parentTaskDueDate;

    if (parentTaskRepeat) {
        if (!subtask.repeat) return isChecklistItemForDate(subtask, parentTaskDueDate, date, parentTaskRepeat);
        if (isMissedWithTask(subtask, parentTaskDueDate, date, parentTaskRepeat)) return true;
    }
    
    // For non-repeating subtasks
    if (!subtask.repeat) {
        const today = toLocalISOString(new Date());
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = toLocalISOString(yesterday);
        
        const wasCompletedYesterday = subtask.completedOn.includes(yesterdayStr);
        
        // CRITICAL: If subtask was completed yesterday, it should NOT show on today
        // even if its dueDate (or parent's dueDate) is today
        if (date === today && wasCompletedYesterday) {
            return false; // Don't show completed subtasks on today
        }
        
        // Show if dueDate matches (current location)
        if (subtaskDueDate === date) {
            return true;
        }
        
        // ВАЖНО: Если подзадача не имеет собственного dueDate и использует dueDate родительской задачи,
        // и родительская задача на текущую дату, то подзадача тоже должна отображаться на эту дату
        if (!subtask.dueDate) {
            if (parentTaskDueDate === date) {
                // Для неповторяющейся родительской задачи проверяем точное совпадение даты
                // Проверяем, не была ли подзадача выполнена на эту дату
                if (!subtask.completedOn.includes(date)) {
                    return true;
                }
            }
        }
        
        // An overdue subtask waits for the day its task has been moved to. Otherwise no day at all would show it.
        if (date > today && parentTaskDueDate === date && subtask.carryOver !== false &&
            subtaskDueDate < today && !isPlainDueSatisfiedByCompletions(subtaskDueDate, subtask.completedOn)) {
            return true;
        }
        
        // ВАЖНО: Для сегодня - показывать подзадачи, если родительская задача должна быть на сегодня
        // (даже если родительская задача еще не была перенесена через carryOverTasks)
        if (date === today && (subtask.carryOver === undefined || subtask.carryOver !== false)) {
            // Если родительская задача должна быть на сегодня (dueDate = today ИЛИ dueDate < today и не выполнена)
            const carryOverEnabled = subtask.carryOver === undefined || subtask.carryOver === true;
            const parentShouldBeOnToday = parentTaskDueDate === today || 
                (parentTaskDueDate < today && carryOverEnabled);
            
            if (parentShouldBeOnToday) {
                // Если у подзадачи нет собственного dueDate, она использует dueDate родительской задачи
                // Родительская задача должна быть на сегодня, значит подзадача тоже должна быть на сегодня
                if (!subtask.dueDate) {
                    // Проверяем, не была ли подзадача выполнена на старую дату родительской задачи
                    const oldParentDueDate = parentTaskDueDate < today ? parentTaskDueDate : null;
                    if (oldParentDueDate) {
                        const wasCompletedOnOldDate = subtask.completedOn.includes(oldParentDueDate);
                        if (!wasCompletedOnOldDate) {
                            // Подзадача не была выполнена на старую дату, показываем на сегодня
                            return true;
                        }
                    } else {
                        // Родительская задача уже на сегодня, показываем подзадачу на сегодня, если не выполнена
                        if (!subtask.completedOn.includes(today)) {
                            return true;
                        }
                    }
                } else if (subtask.dueDate < today) {
                    // У подзадачи есть собственный dueDate в прошлом
                    // Проверяем, была ли подзадача выполнена на её старую дату
                    const wasCompletedOnOldDate = subtask.completedOn.includes(subtask.dueDate);
                    if (!wasCompletedOnOldDate) {
                        // Подзадача не была выполнена на старую дату, показываем на сегодня
                        return true;
                    }
                } else if (subtask.dueDate === today) {
                    // Подзадача уже перенесена на сегодня, показываем, если не выполнена
                    if (!subtask.completedOn.includes(today)) {
                        return true;
                    }
                }
            }
        }
        
        // Show on yesterday if it was there originally (for history)
        if (date === yesterdayStr) {
            const wasNotCompletedYesterday = !wasCompletedYesterday;
            
            // Show on yesterday if:
            // 1. It was completed yesterday (for history), OR
            // 2. It was carried over to today (dueDate = today) and not completed yesterday
            //    (meaning it was on yesterday and carried over to today), OR
            // 3. It should be carried over to today (dueDate < today and not completed)
            if (wasCompletedYesterday) {
                return true;
            }
            
            // ВАЖНО: Показываем подзадачу на вчера для истории, если она была или должна быть перенесена на сегодня
            if (subtask.carryOver !== false) {
                // Если подзадача была перенесена на сегодня (dueDate = today)
                if (isCarried && subtask.dueDate === today) {
                    // Подзадача была перенесена на сегодня, значит она была на вчера или раньше
                    // Показываем на вчера для истории, если не была выполнена вчера
                    if (!wasCompletedYesterday) {
                        return true;
                    }
                }
                
                // Если подзадача должна быть перенесена на сегодня (dueDate < today и не выполнена)
                if (subtask.dueDate && subtask.dueDate < today) {
                    const wasCompletedOnDueDate = subtask.completedOn.includes(subtask.dueDate);
                    if (!wasCompletedOnDueDate && !wasCompletedYesterday) {
                        // Подзадача не была выполнена на её dueDate, значит она должна быть перенесена на сегодня
                        // Показываем на вчера для истории
                        return true;
                    }
                }
                
                // Если подзадача не имеет собственного dueDate и использует dueDate родительской задачи,
                // и родительская задача должна быть на сегодня (перенесена или должна быть перенесена),
                // показываем подзадачу на вчера для истории
                if (!subtask.dueDate) {
                    // Родительская задача должна быть на сегодня, если:
                    // 1. dueDate = today и она перенесена со вчера, а не создана на сегодня, ИЛИ
                    // 2. dueDate < today и не была выполнена (должна быть перенесена)
                    const parentShouldBeOnToday = (isCarried && parentTaskDueDate === today) ||
                        (parentTaskDueDate < today);
                    
                    if (parentShouldBeOnToday && !wasCompletedYesterday) {
                        // Проверяем, была ли подзадача выполнена на старую дату родительской задачи
                        const oldParentDueDate = parentTaskDueDate < today ? parentTaskDueDate : null;
                        if (oldParentDueDate) {
                            const wasCompletedOnOldDate = subtask.completedOn.includes(oldParentDueDate);
                            if (!wasCompletedOnOldDate) {
                                // Подзадача не была выполнена на старую дату, показываем на вчера для истории
                                return true;
                            }
                        } else {
                            // Родительская задача уже на сегодня, показываем подзадачу на вчера для истории
                            return true;
                        }
                    }
                }
            }
            
            // Also check: if subtask doesn't have its own dueDate and uses parent's,
            // and parent was on yesterday, show subtask on yesterday too
            // (for uncompleted subtasks that use parent's dueDate)
            if (!subtask.dueDate && parentTaskDueDate === yesterdayStr && wasNotCompletedYesterday) {
                return true;
            }
        }
        
        // Also show if subtask was completed on this date (for history)
        if (subtask.completedOn.includes(date)) {
            return true;
        }
        
        return false;
    }

    // For repeating subtasks, use the same logic as tasks
    const dueDateMatchesPattern = doesDateMatchRepeatPattern(subtaskDueDate, subtask.repeat);
    
    if (!dueDateMatchesPattern) {
        // Show on the dueDate (where it was moved to)
        if (subtaskDueDate === date) {
            return true;
        }
        // Also show on days that match the repeat pattern (for future occurrences)
        const targetDate = new Date(`${date}T12:00:00.000Z`);
        const dueDate = new Date(`${subtaskDueDate}T12:00:00.000Z`);
        // Only show future scheduled days, not past ones
        if (targetDate >= dueDate) {
            return doesDateMatchRepeatPattern(date, subtask.repeat);
        }
        return false;
    }
    
    // If dueDate matches the pattern, show it on days that match the repeat pattern
    const targetDate = new Date(`${date}T12:00:00.000Z`);
    const dueDate = new Date(`${subtaskDueDate}T12:00:00.000Z`);

    // A repeating subtask is not active before its start date
    if (targetDate < dueDate) {
        return false;
    }
    
    // Check against the repeat pattern
    return doesDateMatchRepeatPattern(date, subtask.repeat);
};

/** First calendar day strictly after `dueDateStr` that matches `repeat` (up to 60 days). */
function getFirstPatternDayStrictlyAfter(dueDateStr: string, repeat: RepeatConfig): string | null {
    const due = new Date(`${dueDateStr}T12:00:00.000Z`);
    for (let i = 1; i <= 60; i++) {
        const checkDate = new Date(due);
        checkDate.setUTCDate(checkDate.getUTCDate() + i);
        const checkStr = toLocalISOString(checkDate);
        if (doesDateMatchRepeatPattern(checkStr, repeat)) {
            return checkStr;
        }
    }
    return null;
}

/**
 * Whether the repeating occurrence anchored on pattern calendar day `P` is done:
 * completed/skipped on `P`, or completed/skipped on a calendar day strictly between `P`
 * and the next pattern day (late check-off for the May 9 Sat instance on May 11 Mon).
 */
export function isRepeatOccurrenceClearedForDay(task: Task, P: string, repeat: RepeatConfig): boolean {
    const completed = task.completedOn ?? [];
    const skipped = task.skippedOn ?? [];
    if (skipped.includes(P) || completed.includes(P)) return true;
    const nextP = getFirstPatternDayStrictlyAfter(P, repeat);
    if (nextP) {
        if (completed.some((c) => c > P && c < nextP)) return true;
        if (skipped.some((s) => s > P && s < nextP)) return true;
    } else {
        if (completed.some((c) => c > P)) return true;
        if (skipped.some((s) => s > P)) return true;
    }
    return false;
}

/**
 * Repeating task + carryOver when `due_date` does NOT lie on the repeat pattern (moved / odd anchor).
 * Take **P** = the most recent calendar day ≤ `date` that matches the repeat pattern (walk backward once).
 * If `P` is cleared (completed or skipped), there is no open occurrence to roll — return false.
 * Otherwise show on non-pattern days after `P` and on `P` itself (carry after a missed Thu until done).
 * `takenDay` is a pattern day whose place the move has taken (Wed move → skip the following Thu once).
 */
function isRepeatingMissedOccurrenceCarriedToDate(
    task: Task,
    date: string,
    dueDateStr: string,
    takenDay: string | null
): boolean {
    if (!task.repeat) return false;

    let P: string | null = null;
    let d = date;
    for (let i = 0; i < 400; i++) {
        if (d < dueDateStr) break;
        if (doesDateMatchRepeatPattern(d, task.repeat)) {
            P = d;
            break;
        }
        d = getPreviousDay(d);
    }
    if (!P) return false;
    if (takenDay && P === takenDay) {
        return false;
    }
    if (isRepeatOccurrenceClearedForDay(task, P, task.repeat)) {
        return false;
    }
    // Still owe occurrence P: show on P and on later days until cleared (non-pattern days = carry pile).
    return !doesDateMatchRepeatPattern(date, task.repeat) || date === P;
}

/**
 * For one-off tasks: the current due is "settled" if the user checked off on that due day
 * or any later calendar day (late completion). ISO YYYY-MM-DD strings compare lexicographically.
 * Stops shopping-style rows from resurfacing when carry bumped due_date without that date in completedOn.
 */
export const isPlainDueSatisfiedByCompletions = (
    dueDate: string | undefined,
    completedOn: string[] | undefined
): boolean => {
    const due = (dueDate || '').slice(0, 10);
    if (due.length !== 10) return false;
    for (const raw of completedOn || []) {
        const c = (raw || '').slice(0, 10);
        if (c.length === 10 && c >= due) return true;
    }
    return false;
};

/**
 * The due day of a one-off task once it is ticked for `date`. An overdue task that was carried over to a later day
 * goes back to the day it was done, so that a due day after the last tick always means that the task is wanted again.
 */
export const dueOfTicked = (task: Task, date: string): string =>
    !task.repeat && task.dueDate > date && task.dueDate <= getToday() ? date.slice(0, 10) : task.dueDate;

/**
 * A one-off task moved to another day. Its open subtasks set for the same day go with it: carrying a task over
 * writes the day into them, so it is not a day chosen for the subtask.
 */
export const movedTo = (task: Task, dueDate: string): Task => task.repeat ? { ...task, dueDate } : {
    ...task,
    dueDate,
    subtasks: task.subtasks?.map(subtask =>
        !subtask.repeat && subtask.dueDate === task.dueDate && !isPlainDueSatisfiedByCompletions(subtask.dueDate, subtask.completedOn)
            ? { ...subtask, dueDate: undefined } : subtask),
};

const movesOf = (task: Partial<Pick<Task, 'repeat' | 'movedDays'>>): [string, string][] =>
    task.repeat ? Object.entries(task.movedDays ?? {}) : [];

/** The task without its moved occurrences: for the rest of the series, each of them is skipped on the day it was on. */
const withoutMoved = <T extends Partial<Pick<Task, 'skippedOn' | 'movedDays'>>>(task: T): T =>
    ({ ...task, movedDays: null, skippedOn: [...(task.skippedOn ?? []), ...Object.keys(task.movedDays ?? {})] });

/** The move whose occurrence is the current one on `date`: it lasts until the next one, moved or not. */
const currentMove = (task: Pick<Task, 'repeat' | 'movedDays'>, date: string): [string, string] | undefined => {
    const move = movesOf(task).filter(([, to]) => to <= date).sort((a, b) => a[1].localeCompare(b[1])).pop();
    if (!move) return undefined;
    for (let day = date; day > move[1]; day = getPreviousDay(day)) {
        if (doesDateMatchRepeatPattern(day, task.repeat) && !task.movedDays?.[day]) return undefined;
    }
    return move;
};

/** Whether a moved occurrence is on the page of `date`: on its new day and, when missed there, on the days it is carried to. */
const isMovedOccurrenceOn = (task: Task, date: string): boolean => {
    if (task.skippedOn?.includes(date)) return false;
    if (movesOf(task).some(([, to]) => to === date)) return true;
    const move = currentMove(task, date);
    return !!move && task.carryOver !== false && (date === getToday() || date === getYesterday()) &&
        ![...(task.completedOn ?? []), ...(task.skippedOn ?? [])].some(day => day >= move[1] && day < date);
};

/** Whether a subtask is on the page of `date`, when its task is there. */
export const isSubtaskOnDay = (subtask: SubTask, task: Pick<Task, 'dueDate' | 'repeat' | 'movedDays'>, date: string): boolean => {
    const move = task.repeat ? currentMove(task, date) : undefined;
    if (!move) return isSubtaskForDate(subtask, task.dueDate, date, task.repeat, wasCarriedFrom(task, date));
    const [from, to] = move;
    // The steps go with their occurrence: what was ticked since it came is done.
    const patternDay = lastPatternDay(from, task.repeat!, '') ?? from;
    const occurrence = task.dueDate <= from && task.dueDate > patternDay ? task.dueDate : patternDay;
    const start = occurrence < to ? occurrence : to;
    const isOpen = (date === to || subtask.carryOver !== false) && !subtask.completedOn.some(day => day >= start && day < date);
    if (!subtask.repeat) return isOnOwnDay(subtask, date) || (!(subtask.dueDate && subtask.dueDate > date) && isOpen);
    return isSubtaskForDate(subtask, task.dueDate, date) || (isOpen && !!lastPatternDay(from, subtask.repeat, occurrence));
};

/**
 * A repeating task moved from the day `from` to another one: the fields that change.
 * On a day when it comes anyway, the move only frees `from`. For any other day it is kept in `movedDays`.
 */
export const movedOccurrence = (task: Task, from: string, to: string): Pick<Task, 'dueDate' | 'skippedOn' | 'movedDays'> => {
    const skipped = new Set((task.skippedOn ?? []).filter(day => day !== to));
    const current = isMovedOccurrenceOn(task, from) ? movesOf(task).filter(([, day]) => day === (currentMove(task, from)?.[1] ?? from)) : [];
    const movedDays = Object.fromEntries(movesOf(task).filter(move => !current.some(([day]) => day === move[0])));
    const days = current.map(([day]) => day);
    // An occurrence of the series itself can be on the same day.
    if (!days.length || isTaskForDate({ ...withoutMoved(task), subtasks: [] }, from)) days.push(from);

    const isOwnDay = doesDateMatchRepeatPattern(to, task.repeat) && !movedDays[to];
    for (const day of days) {
        if (day === to) continue; // back where it was
        if (isOwnDay) skipped.add(day); else movedDays[day] = to;
    }
    // A due day off the pattern is left from a move made before 0.22. It had taken the place of a pattern day right after it.
    const isOldMove = !doesDateMatchRepeatPattern(task.dueDate, task.repeat);
    if (isOldMove && !isOwnDay && from === task.dueDate && doesDateMatchRepeatPattern(getNextDay(from), task.repeat)) skipped.add(getNextDay(from));
    return {
        dueDate: isOldMove && isOwnDay ? to : task.dueDate,
        skippedOn: [...skipped],
        movedDays: Object.keys(movedDays).length ? movedDays : null,
    };
};

/** A task saved in its form with another start or repeat is a new series: moves of the old one mean nothing in it. A one-off task keeps the day it was missed on. */
export const withMovesOfForm = (before: Task, after: Task): Task =>
    before.movedDays && (before.repeat || after.repeat) && (before.dueDate !== after.dueDate || JSON.stringify(before.repeat) !== JSON.stringify(after.repeat))
        ? { ...after, movedDays: null } : after;

/**
 * A skip settles the current occurrence even when performed on a carried-over
 * (off-pattern) day. The next actual pattern date starts a new occurrence.
 * Check before subtasks and every carry-over branch.
 */
export function isRepeatCycleSkipped(task: Partial<Pick<Task, 'repeat' | 'skippedOn'>>, date: string): boolean {
    if (!task.repeat) return false;
    const lastSkip = (task.skippedOn ?? []).filter(day => day <= date).sort().pop();
    if (!lastSkip) return false;
    if (lastSkip === date) return true;
    const next = getFirstPatternDayStrictlyAfter(lastSkip, task.repeat);
    return !next || date < next;
}

/**
 * A task moved to the day before its pattern day and done there has nothing left to do on the pattern day.
 */
const isDoneAheadOfPattern = (task: Task, dueDate: string, patternDay: string): boolean =>
    !doesDateMatchRepeatPattern(dueDate, task.repeat) && getNextDay(dueDate) === patternDay && task.completedOn.includes(dueDate);

/**
 * Whether the reminder of a task belongs to `date`. It has to hold ahead of time, for a day weeks away,
 * so unlike `isTaskForDate` it knows nothing about today and about missed days carried to it.
 */
export const isReminderDay = (task: Pick<Task, 'dueDate' | 'completedOn'> & Partial<Pick<Task, 'skippedOn' | 'repeat' | 'movedDays'>>, date: string): boolean => {
    if (movesOf(task).length) {
        if (movesOf(task).some(([, to]) => to === date)) return !task.completedOn.includes(date) && !task.skippedOn?.includes(date);
        return isReminderDay(withoutMoved(task), date);
    }
    const due = (task.dueDate || '').slice(0, 10);
    if (!due || date < due || task.completedOn.includes(date) || task.skippedOn?.includes(date)) return false;
    if (isRepeatCycleSkipped(task, date)) return false;
    if (date === due) return true;
    // Moved to the day right before its pattern day, a task has taken the place of that day.
    return doesDateMatchRepeatPattern(date, task.repeat) && (doesDateMatchRepeatPattern(due, task.repeat) || getNextDay(due) !== date);
};

// --- TASK FILTERING LOGIC ---
export const isTaskForDate = (task: Task, date: string): boolean => {
    if (movesOf(task).length) {
        if (isMovedOccurrenceOn(task, date)) return true;
        const isSkipped = !!task.skippedOn?.includes(date) || isRepeatCycleSkipped(task, date);
        if (!isSkipped && !task.movedDays![date]) {
            // A day in the history, or a subtask with a day of its own.
            if (task.completedOn.includes(date) || task.subtasks?.some(subtask => subtask.dueDate === date || subtask.completedOn.includes(date))) return true;
            // From the new day on, repeating subtasks come on their days again.
            if (currentMove(task, date) && task.subtasks?.some(subtask => subtask.repeat && isSubtaskForDate(subtask, task.dueDate, date))) return true;
        }
        return isTaskForDate(withoutMoved(task), date);
    }

    const today = toLocalISOString(new Date());
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = toLocalISOString(yesterday);
    
    // CRITICAL: Check if task was skipped on this date
    // If skipped, don't show the task on this date (and carryOver won't work)
    if (task.skippedOn?.includes(date) || isRepeatCycleSkipped(task, date)) {
        return false;
    }
    
    // Check if task has subtasks that should be shown on this date
    // If so, show the task even if its own dueDate doesn't match
    if (task.subtasks && task.subtasks.length > 0) {
        const hasSubtaskForDate = task.subtasks.some(
            // The checklist of a repeating task follows the task, it does not bring it to other days.
            subtask => task.repeat && !subtask.repeat ? isOnOwnDay(subtask, date) : isSubtaskForDate(subtask, task.dueDate, date, null, wasCarriedFrom(task, date))
        );
        if (hasSubtaskForDate) {
            return true;
        }
    }
    
    // For non-repeating tasks
    if (!task.repeat) {
        // CRITICAL FIX: Check if task was completed on the date being viewed (for history)
        // This MUST come before dueDate check to handle cases where task was moved to a new date and completed there
        // BUT: Don't show on today if task is already moved to tomorrow or later (dueDate > today)
        // This prevents tasks moved to tomorrow from appearing on today
        if (task.completedOn.includes(date)) {
            // CRITICAL: If checking today and task was moved to tomorrow or later, don't show it
            // even if it was completed today (it's completed, but scheduled for tomorrow)
            if (date === today && task.dueDate > today) {
                return false;
            }
            // Task was completed on this date - show it for history
            return true;
        }
        
        // Show task if dueDate matches (current location)
        if (task.dueDate === date) {
            return true;
        }
        
        // CRITICAL FIX: For today, show tasks with past dueDate if:
        // - carryOver is enabled (not explicitly disabled)
        // - task was NOT completed on its original dueDate
        // - task is NOT already moved to a future date (dueDate > today means it's already moved to tomorrow or later)
        // Это работает даже если задача еще не была перенесена через carryOverTasks
        if (date === today && task.dueDate < today && task.carryOver !== false) {
            const dueClearedByCompletion = isPlainDueSatisfiedByCompletions(
                task.dueDate,
                task.completedOn
            );
            if (!dueClearedByCompletion) {
                // Задача должна быть на сегодня, даже если она еще не была перенесена в базе данных
                return true;
            }
        }
        
        // ВАЖНО: Показывать задачу на вчера для истории, если:
        // 1. Задача была выполнена вчера (для истории выполненных задач), ИЛИ
        // 2. Задача была на вчера или раньше и не была выполнена вчера
        //    (для истории всех невыполненных задач, которые "потащились" вперёд carryOver‑ом),
        //    даже если позже dueDate был вручную перенесён дальше.
        // Задача, поставленная на сегодня или позже, вчера не была, и пропущенной там не считается.
        if (date === yesterdayStr && task.carryOver !== false) {
            const wasCompletedYesterday = task.completedOn.includes(yesterdayStr);
            
            // Показываем на вчера, если задача была выполнена вчера
            if (wasCompletedYesterday) {
                return true;
            }
            
            // ВАЖНО: Показываем на вчера, если задача была на вчера (dueDate = вчера)
            // и не была выполнена вчера
            // Это для истории невыполненных задач, которые были на вчера
            if (task.dueDate === yesterdayStr && !wasCompletedYesterday) {
                return true;
            }
            
            // Если задача не была выполнена ни на dueDate, ни вчера, и carryOver включён,
            // считаем, что она "зависла" как невыполненная на вчера и должна быть видна в истории,
            // независимо от того, куда её потом перенесли (на сегодня, завтра и т.д.).
            if (task.dueDate < yesterdayStr || wasCarriedFrom(task, yesterdayStr)) {
                const dueClearedByCompletion = isPlainDueSatisfiedByCompletions(
                    task.dueDate,
                    task.completedOn
                );
                if (!dueClearedByCompletion) {
                    // Задача не была выполнена на её dueDate и не была выполнена вчера —
                    // показываем на вчера для истории.
                    return true;
                }
            }
        }
        
        return false;
    }

    // For repeating tasks: normalize due_date to YYYY-MM-DD to avoid timezone/timestamp issues
    const dueDateStr = (task.dueDate || '').slice(0, 10);
    if (dueDateStr.length !== 10) return false;
    const targetDate = new Date(`${date}T12:00:00.000Z`);
    const dueDate = new Date(`${dueDateStr}T12:00:00.000Z`);

    const latestSkip = (task.skippedOn ?? []).filter(day => day < date).sort().pop();
    if (latestSkip && date >= dueDateStr &&
        date === getFirstPatternDayStrictlyAfter(latestSkip, task.repeat)) {
        return true;
    }

    // CRITICAL: Carry-over for repeating tasks — show on TODAY only when YESTERDAY was a scheduled
    // occurrence (by repeat pattern) and the task was not completed (or skipped) then. We must
    // restrict to date === today so we don't show the task on "tomorrow" or future dates just
    // because the previous day is a pattern day (e.g. don't show Mon task on next Tue when
    // viewing next Tuesday; don't show Wed task on Thu when viewing tomorrow).
    if (task.carryOver !== false && date === today && date >= dueDateStr) {
      const previousDay = getPreviousDay(date); // yesterday when date === today
      const wasSkippedOnPreviousDay = task.skippedOn && task.skippedOn.includes(previousDay);
      const wasCompletedOnPreviousDay = task.completedOn.includes(previousDay);
      const previousDayMatchesPattern = doesDateMatchRepeatPattern(previousDay, task.repeat);
      const previousDayWasScheduled =
        dueDateStr <= previousDay &&
        (previousDayMatchesPattern || (dueDateStr === previousDay && doesDateMatchRepeatPattern(dueDateStr, task.repeat)));
      if (
        !wasSkippedOnPreviousDay &&
        !wasCompletedOnPreviousDay &&
        previousDayWasScheduled &&
        !isDoneAheadOfPattern(task, dueDateStr, previousDay)
      ) {
        return true;
      }
    }

    // Если смотрим на "сегодня" и задача была отмечена выполненной "вчера",
    // и СЕГОДНЯ не входит в паттерн повторения, не показываем её на сегодня.
    // Это покрывает кейс, когда задача перенеслась с понедельника на вторник
    // (вторник не в паттерне), но пользователь задним числом отметил её
    // выполненной в понедельник. Для ежедневных или других паттернов,
    // где today является запланированным днём, это правило не срабатывает.
    if (
        date === today &&
        task.completedOn.includes(yesterdayStr) &&
        !doesDateMatchRepeatPattern(today, task.repeat)
    ) {
        return false;
    }

    // CRITICAL: Check if task was completed on the date being viewed (for history)
    // This MUST come before pattern checks to handle cases where task was moved and completed
    if (task.completedOn.includes(date)) {
        // Task was completed on this date - show it for history
        // Note: For repeating tasks, completedOn can contain multiple dates
        return true;
    }

    // A missed occurrence waits every day until it is done or skipped, or until the next one comes.
    if (
        task.carryOver !== false &&
        (date === today || date === yesterdayStr) &&
        doesDateMatchRepeatPattern(dueDateStr, task.repeat) &&
        isRepeatingMissedOccurrenceCarriedToDate(task, date, dueDateStr, null)
    ) {
        return true;
    }

    // The same when due_date is off-pattern: multi-day carry until done/skipped.
    // A pattern day right after due_date is not missed: the task was moved from it to its eve.
    // Later days show only their own occurrences, today's debt is not on them yet.
    if (
        task.carryOver !== false &&
        (date === today || date === yesterdayStr || doesDateMatchRepeatPattern(date, task.repeat)) &&
        !doesDateMatchRepeatPattern(dueDateStr, task.repeat)
    ) {
        const dayAfterDue = getNextDay(dueDateStr);
        const takenDay = doesDateMatchRepeatPattern(dayAfterDue, task.repeat) ? dayAfterDue : null;
        if (date !== takenDay && isRepeatingMissedOccurrenceCarriedToDate(task, date, dueDateStr, takenDay)) {
            return true;
        }
    }
    
    // ВАЖНО: Показывать задачу на вчера для истории, если она была там запланирована по паттерну,
    // НО только если текущий dueDate не позже вчерашнего дня.
    // Идея:
    // - если dueDate <= вчера, мы считаем, что вчерашняя дата действительно была актуальным
    //   запланированным днём (просрочка / carry-over) → показываем на вчера;
    // - если dueDate позже, серия вчера ещё не началась (новая задача с сегодняшнего дня)
    //   или её "перепланировали" вперёд → НЕ показываем на вчера.
    if (task.carryOver !== false && date === yesterdayStr) {
        const yesterdayWasScheduled = doesDateMatchRepeatPattern(yesterdayStr, task.repeat);
        if (yesterdayWasScheduled && dueDateStr <= yesterdayStr) {
            return true;
        }
    }
    
    // CRITICAL: Check if dueDate matches the repeat pattern
    // If dueDate does NOT match the pattern, task was moved to a specific date.
    const dueDateMatchesPattern = doesDateMatchRepeatPattern(dueDateStr, task.repeat);
    
    // Show on today when task was scheduled yesterday (or dueDate was yesterday), not completed, and carryOver is on.
    // This runs early so carry-over is visible even if "next occurrence" logic below would hide the task.
    if (date === today && task.carryOver !== false && dueDateStr < today) {
        const wasSkippedYesterday = task.skippedOn && task.skippedOn.includes(yesterdayStr);
        const wasCompletedYesterday = task.completedOn.includes(yesterdayStr);
        const yesterdayWasScheduled = doesDateMatchRepeatPattern(yesterdayStr, task.repeat);
        const wasCompletedOnDueDate = task.completedOn.includes(dueDateStr);
        if (!wasSkippedYesterday && !wasCompletedYesterday && (yesterdayWasScheduled || dueDateStr === yesterdayStr) && !wasCompletedOnDueDate) {
            return true;
        }
    }
    
    if (!dueDateMatchesPattern) {
        // Task was moved to a specific date that doesn't match the pattern
        // Show it ONLY on the dueDate (where it was moved to)
        if (dueDateStr === date) {
            return true;
        }
        
        // CRITICAL FIX: After moving a task, it should only appear on the moved date,
        // and then on the NEXT scheduled occurrence after completion, NOT on all dates >= dueDate
        // that match the pattern.
        //
        // Example: monthly repeat on 15 and 30, moved to 14.
        // - Show on 14 (dueDate) - this is already handled above
        // - After completion on 14, show ONLY on 30 (next scheduled occurrence after 15, which was skipped)
        // - Do NOT show on 15, 30, and all subsequent 15/30 dates before completion
        //
        // To determine if we should show on a future date:
        // 1. Check if task was completed on the moved date (dueDate)
        // 2. If yes, find the next scheduled occurrence AFTER the first scheduled occurrence after dueDate
        //    (because the first one was the one we moved from, so we skip it)
        // 3. Only show on that specific next occurrence, not on all pattern-matching dates
        
        if (targetDate > dueDate) {
            // Check if task was completed on the moved date
            const wasCompletedOnMovedDate = task.completedOn.includes(dueDateStr);
            
            if (wasCompletedOnMovedDate) {
                // Task was completed on moved date - find the next scheduled occurrence
                // First, find the first scheduled occurrence after dueDate (this is the one we moved from, skip it)
                let firstScheduledAfterDueDate: string | null = null;
                for (let i = 1; i <= 60; i++) {
                    const checkDate = new Date(dueDate);
                    checkDate.setUTCDate(checkDate.getUTCDate() + i);
                    const checkDateStr = toLocalISOString(checkDate);
                    if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                        firstScheduledAfterDueDate = checkDateStr;
                        break;
                    }
                }
                
                // Now find the next scheduled occurrence AFTER the first one (this is where task should appear next)
                let nextScheduledAfterFirst: string | null = null;
                if (firstScheduledAfterDueDate) {
                    const firstScheduledDateObj = new Date(`${firstScheduledAfterDueDate}T12:00:00.000Z`);
                    for (let i = 1; i <= 60; i++) {
                        const checkDate = new Date(firstScheduledDateObj);
                        checkDate.setUTCDate(checkDate.getUTCDate() + i);
                        const checkDateStr = toLocalISOString(checkDate);
                        if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                            nextScheduledAfterFirst = checkDateStr;
                            break;
                        }
                    }
                }
                
                // Check if task was completed on the next scheduled occurrence after the first (skipped) one
                // If yes, task should return to normal repeating cycle
                const wasCompletedOnNextScheduled = nextScheduledAfterFirst && task.completedOn.includes(nextScheduledAfterFirst);
                
                if (wasCompletedOnNextScheduled) {
                    // Task was completed on the next scheduled occurrence - return to normal repeating cycle
                    // Find the most recent completed date that matches the pattern
                    const completedDates = task.completedOn
                        .filter(d => d <= date && doesDateMatchRepeatPattern(d, task.repeat))
                        .sort()
                        .reverse();
                    
                    if (completedDates.length > 0) {
                        const lastCompletedDate = completedDates[0];
                        const lastCompletedDateObj = new Date(`${lastCompletedDate}T12:00:00.000Z`);
                        
                        // Find the next scheduled occurrence after the last completed date
                        let nextScheduledAfterLastCompleted: string | null = null;
                        for (let i = 1; i <= 60; i++) {
                            const checkDate = new Date(lastCompletedDateObj);
                            checkDate.setUTCDate(checkDate.getUTCDate() + i);
                            const checkDateStr = toLocalISOString(checkDate);
                            if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                                nextScheduledAfterLastCompleted = checkDateStr;
                                break;
                            }
                        }
                        
                        // Only show on the next scheduled occurrence after last completion
                        if (nextScheduledAfterLastCompleted && date === nextScheduledAfterLastCompleted) {
                            return true;
                        }
                        
                        // If we're past the next scheduled occurrence, show on current date if it matches pattern
                        if (nextScheduledAfterLastCompleted && targetDate > new Date(`${nextScheduledAfterLastCompleted}T12:00:00.000Z`)) {
                            if (doesDateMatchRepeatPattern(date, task.repeat)) {
                                return true;
                            }
                        }
                    }
                    
                    return false;
                }
                
                // When due_date does NOT match the pattern and is not the day before first occurrence (e.g. last completion Sat → show this Thu)
                // When due_date is the day before first occurrence (moved to Wed, first Thu next day), skip that first Thu
                const daysToFirst =
                    firstScheduledAfterDueDate &&
                    (new Date(`${firstScheduledAfterDueDate}T12:00:00.000Z`).getTime() - dueDate.getTime()) / (24 * 60 * 60 * 1000);
                if (firstScheduledAfterDueDate && date === firstScheduledAfterDueDate && !dueDateMatchesPattern && (daysToFirst ?? 0) > 1) {
                    return true;
                }
                // Show on the next scheduled occurrence after the first (skipped) one
                if (nextScheduledAfterFirst && date === nextScheduledAfterFirst) {
                    return true;
                }
                
                // Also check if we're past the next scheduled occurrence (user might have skipped it)
                // In this case, show the task on the current date if it matches the pattern
                // and is after the next scheduled occurrence
                if (nextScheduledAfterFirst && targetDate > new Date(`${nextScheduledAfterFirst}T12:00:00.000Z`)) {
                    if (doesDateMatchRepeatPattern(date, task.repeat)) {
                        return true;
                    }
                }
                
                return false;
            } else {
                // Task was NOT completed on moved date
                // Handle carryOver logic for moved tasks
                
                if (task.carryOver !== false) {
                    // CarryOver is enabled - task should carry over to next day if not completed
                    // Check if this date is the next day after dueDate (carry over)
                    const nextDayAfterDueDate = getNextDay(dueDateStr);
                    
                    if (date === nextDayAfterDueDate) {
                        // If next day matches the repeat pattern, it's the "skipped" scheduled occurrence — don't show
                        if (doesDateMatchRepeatPattern(date, task.repeat)) return false;
                        // NEW BEHAVIOR: если перенесённая повторяющаяся задача попала на дату,
                        // которая не входит в паттерн (например, повтор по понедельникам, перенесли
                        // на среду, а затем наступает четверг), мы больше не считаем этот
                        // "следующий день" валидным carry-over для будущих дат.
                        //
                        // Пользователь уже явно выбрал новую дату (среду), поэтому задача
                        // должна появиться только:
                        // - в день переноса;
                        // - при необходимости один раз как carry-over "сегодня" (обрабатывается выше);
                        // - и в следующую дату по паттерну (следующий понедельник).
                        //
                        // Поэтому не показываем задачу на следующем непаттерновом дне.
                        return false;
                    }
                    
                    // Check if task was completed on any date between dueDate and current date
                    // If yes, find the next scheduled occurrence after completion
                    const completedDatesBetween = task.completedOn
                        .filter(d => d > dueDateStr && d <= date)
                        .sort();
                    
                    if (completedDatesBetween.length > 0) {
                        // Task was completed on some date after dueDate
                        // Find the next scheduled occurrence after the last completion
                        const lastCompletedDate = completedDatesBetween[completedDatesBetween.length - 1];
                        const lastCompletedDateObj = new Date(`${lastCompletedDate}T12:00:00.000Z`);
                        
                        // Find first scheduled occurrence after dueDate (the one we moved from, skip it)
                        let firstScheduledAfterDueDate: string | null = null;
                        for (let i = 1; i <= 60; i++) {
                            const checkDate = new Date(dueDate);
                            checkDate.setUTCDate(checkDate.getUTCDate() + i);
                            const checkDateStr = toLocalISOString(checkDate);
                            if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                                firstScheduledAfterDueDate = checkDateStr;
                                break;
                            }
                        }
                        
                        // Find next scheduled occurrence after first (skipped) one
                        let nextScheduledAfterFirst: string | null = null;
                        if (firstScheduledAfterDueDate) {
                            const firstScheduledDateObj = new Date(`${firstScheduledAfterDueDate}T12:00:00.000Z`);
                            for (let i = 1; i <= 60; i++) {
                                const checkDate = new Date(firstScheduledDateObj);
                                checkDate.setUTCDate(checkDate.getUTCDate() + i);
                                const checkDateStr = toLocalISOString(checkDate);
                                if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                                    nextScheduledAfterFirst = checkDateStr;
                                    break;
                                }
                            }
                        }
                        
                        // Done late, but before the next occurrence: that one stands. Only a task moved to the day
                        // right before its pattern day has taken the place of it.
                        if (
                            firstScheduledAfterDueDate &&
                            date === firstScheduledAfterDueDate &&
                            lastCompletedDate < date &&
                            getNextDay(dueDateStr) !== date
                        ) {
                            return true;
                        }
                        
                        // Only show on the next scheduled occurrence after the first (skipped) one
                        if (nextScheduledAfterFirst && date === nextScheduledAfterFirst) {
                            return true;
                        }
                        
                        // If we're past the next scheduled occurrence, show on current date if it matches pattern
                        if (nextScheduledAfterFirst && targetDate > new Date(`${nextScheduledAfterFirst}T12:00:00.000Z`)) {
                            if (doesDateMatchRepeatPattern(date, task.repeat)) {
                                return true;
                            }
                        }
                        
                        return false;
                    }
                    
                    // Task not completed yet - check if current date is a carry-over day.
                    // IMPORTANT: carry-over для перенесённых повторяющихся задач имеет смысл
                    // только для "сегодня", а не для всех будущих дат.
                    // Поэтому дальше мы ограничиваемся date === today.
                    //
                    // First, find the first scheduled occurrence after dueDate
                    let firstScheduledAfterDueDate: string | null = null;
                    for (let i = 1; i <= 60; i++) {
                        const checkDate = new Date(dueDate);
                        checkDate.setUTCDate(checkDate.getUTCDate() + i);
                        const checkDateStr = toLocalISOString(checkDate);
                        if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                            firstScheduledAfterDueDate = checkDateStr;
                            break;
                        }
                    }
                    
                    // If current date is before the first scheduled occurrence and it's TODAY,
                    // it's a carry-over day (перенос с перенесённой даты до первой даты по паттерну).
                    if (
                        firstScheduledAfterDueDate &&
                        date === today &&
                        targetDate < new Date(`${firstScheduledAfterDueDate}T12:00:00.000Z`)
                    ) {
                        return true;
                    }
                    
                    // Show task on the first scheduled occurrence after the moved date.
                    // Это важно для сценария "повтор по понедельникам, перенесли на среду":
                    // задача должна появиться и в следующий понедельник по паттерну.
                    if (
                        firstScheduledAfterDueDate &&
                        date === firstScheduledAfterDueDate &&
                        doesDateMatchRepeatPattern(date, task.repeat)
                    ) {
                        return true;
                    }
                    
                    // If we're past the first scheduled occurrence (skipped), show on the next one and all following
                    if (firstScheduledAfterDueDate) {
                        const firstScheduledDateObj = new Date(`${firstScheduledAfterDueDate}T12:00:00.000Z`);
                        let nextScheduledAfterFirst: string | null = null;
                        for (let i = 1; i <= 60; i++) {
                            const checkDate = new Date(firstScheduledDateObj);
                            checkDate.setUTCDate(checkDate.getUTCDate() + i);
                            const checkDateStr = toLocalISOString(checkDate);
                            if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                                nextScheduledAfterFirst = checkDateStr;
                                break;
                            }
                        }
                        if (nextScheduledAfterFirst && date >= nextScheduledAfterFirst && doesDateMatchRepeatPattern(date, task.repeat)) {
                            return true;
                        }
                    }
                    return false;
                } else {
                    // CarryOver is disabled - task stays on dueDate, only appears on next scheduled occurrence
                    // Find the first scheduled occurrence after dueDate (the one we moved from, skip it)
                    let firstScheduledAfterDueDate: string | null = null;
                    for (let i = 1; i <= 60; i++) {
                        const checkDate = new Date(dueDate);
                        checkDate.setUTCDate(checkDate.getUTCDate() + i);
                        const checkDateStr = toLocalISOString(checkDate);
                        if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                            firstScheduledAfterDueDate = checkDateStr;
                            break;
                        }
                    }
                    
                    // Find next scheduled occurrence after first (skipped) one
                    let nextScheduledAfterFirst: string | null = null;
                    if (firstScheduledAfterDueDate) {
                        const firstScheduledDateObj = new Date(`${firstScheduledAfterDueDate}T12:00:00.000Z`);
                        for (let i = 1; i <= 60; i++) {
                            const checkDate = new Date(firstScheduledDateObj);
                            checkDate.setUTCDate(checkDate.getUTCDate() + i);
                            const checkDateStr = toLocalISOString(checkDate);
                            if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                                nextScheduledAfterFirst = checkDateStr;
                                break;
                            }
                        }
                    }
                    
                    // Only show on the next scheduled occurrence after the first (skipped) one
                    if (nextScheduledAfterFirst && date === nextScheduledAfterFirst) {
                        return true;
                    }
                    
                    // If we're past the next scheduled occurrence, show on current date if it matches pattern
                    if (nextScheduledAfterFirst && targetDate > new Date(`${nextScheduledAfterFirst}T12:00:00.000Z`)) {
                        if (doesDateMatchRepeatPattern(date, task.repeat)) {
                            return true;
                        }
                    }
                    
                    return false;
                }
            }
        }
        
        return false;
    }

    // CRITICAL: Handle carryOver for repeating tasks BEFORE checking targetDate < dueDate
    // This ensures that tasks moved to today (dueDate = today) are still shown on yesterday for history
    // Note: yesterday and yesterdayStr are already declared at the top of the function
    
    // Check if today matches the repeat pattern (for regular scheduled occurrence)
    const todayMatchesPattern = doesDateMatchRepeatPattern(today, task.repeat);
    
    // CRITICAL FIX: If task was moved to a future date (even if that date matches the pattern),
    // don't show it on dates before the dueDate. This prevents tasks from appearing on days
    // before they were moved to, even if those days match the repeat pattern.
    // Exception: if viewing date matches the pattern and dueDateStr matches the pattern (same weekday),
    // show the task — fixes timezone/off-by-one or due_date stored as any future occurrence.
    if (date < dueDateStr) {
        // A past day needs a trace of the series from before it: older apps moved the due day of a running series ahead,
        // while a new one has missed nothing on the days before it began.
        return doesDateMatchRepeatPattern(date, task.repeat) && doesDateMatchRepeatPattern(dueDateStr, task.repeat) &&
            (date >= today || [...(task.completedOn ?? []), ...(task.skippedOn ?? [])].some(day => day < date));
    }
    
    // CRITICAL: First check if the date matches the repeat pattern (regular scheduled occurrence)
    // This handles tasks that repeat on specific days (e.g., daily tasks appear every day)
    // For repeating tasks, each day that matches the pattern is a NEW scheduled occurrence
    // BUT: We need to check if task was already completed or skipped on a previous occurrence
    // If task was completed or skipped, it should only show on the NEXT scheduled occurrence after that
    if (doesDateMatchRepeatPattern(date, task.repeat)) {
        // Collect all dates that should be considered (completed or skipped)
        const relevantDates: string[] = [];
        if (task.completedOn && task.completedOn.length > 0) {
            relevantDates.push(...task.completedOn);
        }
        if (task.skippedOn && task.skippedOn.length > 0) {
            relevantDates.push(...task.skippedOn);
        }
        
        // Check if task was completed or skipped on any date
        // If yes, we need to ensure this is the next scheduled occurrence after the last relevant date
        if (relevantDates.length > 0) {
            // Find the most recent relevant date (completed or skipped) that is on or before current date
            const relevantDatesBeforeCurrent = relevantDates
                .filter(d => d <= date)
                .sort()
                .reverse(); // Sort descending to get the most recent first
            
            if (relevantDatesBeforeCurrent.length > 0) {
                const lastRelevantDate = relevantDatesBeforeCurrent[0];
                const lastRelevantDateObj = new Date(`${lastRelevantDate}T12:00:00.000Z`);
                const currentDateObj = new Date(`${date}T12:00:00.000Z`);
                
                // Find the next scheduled date after the last relevant date (completed or skipped)
                // Check up to 60 days ahead to find the next occurrence
                let nextScheduledDate: string | null = null;
                for (let i = 1; i <= 60; i++) {
                    const checkDate = new Date(lastRelevantDateObj);
                    checkDate.setUTCDate(checkDate.getUTCDate() + i);
                    const checkDateStr = toLocalISOString(checkDate);
                    
                    if (doesDateMatchRepeatPattern(checkDateStr, task.repeat)) {
                        nextScheduledDate = checkDateStr;
                        break;
                    }
                }
                
                // Only show task if current date is the next scheduled occurrence after last relevant date
                if (nextScheduledDate && date === nextScheduledDate) {
                    return true;
                }
                
                // Don't show if current date is before the next scheduled date
                // (this prevents showing task on dates between last relevant date and next scheduled occurrence)
                if (nextScheduledDate && currentDateObj < new Date(`${nextScheduledDate}T12:00:00.000Z`)) {
                    return false;
                }
                
                // If current date is after next scheduled date, it means user skipped a scheduled occurrence
                // In this case, show the task (it's a valid scheduled occurrence)
                if (nextScheduledDate && currentDateObj >= new Date(`${nextScheduledDate}T12:00:00.000Z`)) {
                    return true;
                }
            }
        }
        
        // If task was never completed or skipped, show it (this is a scheduled occurrence for this date)
        return true;
    }
    
    // Handle carryOver: if task was scheduled yesterday but not completed, show on today
    // BUT only if today does NOT match the repeat pattern
    // (if today matches pattern, it's already handled above as a regular scheduled occurrence)
    if (task.carryOver !== false && date === today && !todayMatchesPattern) {
        const wasCompletedYesterday = task.completedOn.includes(yesterdayStr);
        const yesterdayWasScheduled = doesDateMatchRepeatPattern(yesterdayStr, task.repeat);
        
        // If task was scheduled yesterday (matches pattern) but not completed, show on today
        if (yesterdayWasScheduled && !wasCompletedYesterday && !task.skippedOn?.includes(yesterdayStr)) {
            // Task was scheduled yesterday but not completed, should show on today (carryOver)
            return true;
        }
        
        // If task was moved to today (dueDate = today), show it on today
        // even if today doesn't match the repeat pattern, BUT only if not completed yesterday
        if (dueDateStr === today && !wasCompletedYesterday) {
            return true;
        }
    }
    
    // (блок "Show on yesterday for history" перенесён выше, чтобы
    // срабатывать и для задач с перенесённым dueDate, поэтому здесь он больше не нужен.)

    // A repeating task is not active before its start date.
    // But we check this AFTER carryOver logic to allow showing moved tasks on yesterday
    if (targetDate < dueDate) {
        return false;
    }
    
    return false;
};

/**
 * The page of tomorrow shows what is set for tomorrow. A task that is also on today's list stays there too when tomorrow
 * is a day of its own: its due day, a day of its pattern, or a day of one of its subtasks. An overdue one is only on today.
 */
export function isTaskShownOnRelativeTomorrowView(
    task: Task,
    viewDate: string,
    realToday: string = getToday()
): boolean {
    const calendarTomorrow =
        realToday === getToday() ? getTomorrow() : getNextDay(realToday);
    if (viewDate !== calendarTomorrow) {
        return true;
    }
    if (!isTaskForDate(task, realToday)) {
        return true;
    }
    if (!isTaskForDate(task, viewDate)) {
        return true;
    }

    // A subtask set for that day is shown there, also while its task is on today's list.
    if (task.subtasks?.some(subtask => !subtask.repeat && subtask.dueDate === viewDate)) {
        return true;
    }

    if (!task.repeat) {
        return (task.dueDate || '').slice(0, 10) === viewDate;
    }

    return doesDateMatchRepeatPattern(viewDate, task.repeat) || movesOf(task).some(([, to]) => to === viewDate);
}

/**
 * Current streak for an "avoid" habit: consecutive days without a slip (day not in completedOn),
 * counting backwards from yesterday. Used so profile can show best streak even when stored
 * bestStreak hasn't been updated (stored value only updates on toggle).
 */
export const getAvoidHabitCurrentStreak = (
    startDate: string,
    completedOn: string[],
    today: string
): number => {
    const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
    const startDateObj = new Date(startYear, startMonth - 1, startDay);
    startDateObj.setHours(0, 0, 0, 0);

    const todayDate = new Date(today + 'T12:00:00.000Z');
    let currentDate = new Date(todayDate);
    currentDate.setUTCDate(currentDate.getUTCDate() - 1); // yesterday
    const currentDateOnly = new Date(currentDate);
    currentDateOnly.setHours(0, 0, 0, 0);

    let streak = 0;
    while (currentDateOnly >= startDateObj) {
        const dateStr = toLocalISOString(currentDate);
        if (!completedOn.includes(dateStr)) {
            streak++;
            currentDate.setUTCDate(currentDate.getUTCDate() - 1);
            currentDateOnly.setUTCDate(currentDateOnly.getUTCDate() - 1);
        } else {
            break;
        }
    }
    return streak;
};