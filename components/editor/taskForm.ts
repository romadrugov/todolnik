import type { RepeatConfig, SubTask, Task, TaskImage, Urgency } from '../../types';
import { getAppSettings } from '../../utils/appSettings';
import { getToday, movedTo } from '../../utils/dateUtils';
import { reminderFor, taskTime } from '../../utils/taskTime';
import { isEveryDay } from './format';

export interface TaskForm {
    title: string;
    details: string;
    /** Empty until the user picks a list; the default list is used meanwhile. */
    listId: string;
    /** Lists named in the form. They are created together with the task. */
    newLists: { id: string; name: string }[];
    dueDate: string;
    repeat: RepeatConfig | null;
    carryOver: boolean;
    subtasks: SubTask[];
    time: string | null;
    remindBefore: number | null;
    deadline: string | null;
    urgency: Urgency;
    completionMode: 'any' | 'all';
    images: TaskImage[];
}

/** Older rows keep images as addresses, as JSON text or as a mix of both. */
export function readImages(value: unknown): TaskImage[] {
    if (typeof value === 'string') {
        if (/^[{[]/.test(value)) {
            try { return readImages(JSON.parse(value)); } catch { /* A plain address. */ }
        }
        return value ? [{ url: value, caption: '' }] : [];
    }
    if (Array.isArray(value)) return value.flatMap(readImages);
    if (value && typeof value === 'object' && 'url' in value) {
        const caption = 'caption' in value && typeof value.caption === 'string' ? value.caption : '';
        return readImages(value.url).slice(0, 1).map(image => ({ url: image.url, caption: image.caption || caption }));
    }
    return [];
}

/** `currentDate` is the day on the screen: a repeating task shows it instead of its first day. */
export function taskFormOf(task: Partial<Task> | null | undefined, currentDate?: string): TaskForm {
    const isNew = !task?.id;
    const time = isNew ? null : taskTime(task);
    return {
        title: (!isNew && task.title) || '',
        details: (!isNew && task.details) || '',
        listId: task?.listId || '',
        newLists: [],
        dueDate: (!isNew && task.repeat && currentDate) || task?.dueDate || getToday(),
        repeat: (!isNew && task.repeat) || null,
        // A task that comes every day is saved as not carried over: with the repeat turned off the setting applies again.
        carryOver: isNew || isEveryDay(task.repeat ?? null) ? getAppSettings().carryForward : task.carryOver ?? true,
        subtasks: !isNew && Array.isArray(task.subtasks) ? task.subtasks : [],
        time: time?.time ?? null,
        // The first time that is picked comes with a reminder at that moment.
        remindBefore: time ? time.before : 0,
        deadline: (!isNew && !task.repeat && task.deadline) || null,
        urgency: (!isNew && task.urgency) || null,
        completionMode: (!isNew && task.completionMode) || 'any',
        images: isNew ? [] : readImages(task.images),
    };
}

/** What is saved. `initial` is the form as it was opened. */
export function taskOfForm(form: TaskForm, listId: string, initial: TaskForm, task: Partial<Task> | null | undefined): Omit<Task, 'id' | 'completedOn' | 'position' | 'userId'> {
    // The form of a repeating task shows the open day, so an untouched date must not move its start.
    // Without the repeat it becomes a task for that day.
    const isStartKept = !!task?.id && !!task.repeat && !!form.repeat && !!task.dueDate && form.dueDate === initial.dueDate;
    const isMoved = !!task?.id && !task.repeat && !form.repeat && form.dueDate !== task.dueDate;
    return {
        title: form.title.trim(),
        details: form.details,
        listId,
        dueDate: isStartKept ? task.dueDate! : form.dueDate,
        repeat: form.repeat,
        // A task that comes every day has nothing to move.
        carryOver: form.carryOver && !isEveryDay(form.repeat),
        subtasks: isMoved ? movedTo({ ...task, subtasks: form.subtasks } as Task, form.dueDate).subtasks : form.subtasks,
        time: form.time,
        reminder: reminderFor(form.time, form.remindBefore),
        deadline: form.repeat ? null : form.deadline,
        urgency: form.urgency,
        completionMode: form.completionMode,
        images: form.images,
    };
}
