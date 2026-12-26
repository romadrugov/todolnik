import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Task } from '../types';
import { isReminderDay, toLocalISOString } from './dateUtils';
import type { CheckinRecord } from './eveningCheckin';
import { logger } from './logger';
import { reminderMoment, taskTime } from './taskTime';
import { remindersAllowed } from './notificationSettings';

/** What the phone has to show and when, see native/android/reminders. It does so without the page. */
export interface NativeRecord {
    id: string;
    group: 'task' | 'checkin';
    title: string;
    body: string;
    /** Local time, YYYY-MM-DDTHH:mm. */
    at: string;
    dueDate: string;
    taskId?: string;
    listId?: string;
    /** HH:mm of the task, only when the reminder comes earlier. */
    time?: string;
}
export type NativeAccess = 'granted' | 'denied' | 'default';
export interface NativeNoted { taskId: string; dueDate: string; timestamp: number }

interface RemindersPlugin {
    read(): Promise<{ records: NativeRecord[] }>;
    /** Replaces all records. */
    write(options: { records: NativeRecord[] }): Promise<void>;
    readNoted(): Promise<{ noted: NativeNoted[] }>;
    forgetNoted(options: { taskId: string; dueDate: string }): Promise<void>;
    hide(options: { id: string }): Promise<void>;
    showTest(): Promise<{ isShown: boolean }>;
    readAccess(): Promise<{ access: NativeAccess }>;
    requestAccess(): Promise<{ access: NativeAccess }>;
    openSettings(): Promise<void>;
    addListener(event: 'noted', listener: () => void): Promise<PluginListenerHandle>;
}

type ReminderTask = Pick<Task, 'id' | 'title' | 'dueDate' | 'completedOn'> & Partial<Pick<Task, 'reminder' | 'time' | 'repeat' | 'skippedOn' | 'listId'>>;

/** Longer than in the browser: the app plans anew only when it is opened. */
const HORIZON_DAYS = 90;
const NOTED_FOR = 7 * 24 * 60 * 60 * 1000;
const ASKED_KEY = 'todolnik.reminders.asked';

const recordId = (taskId: string, date: string) => `${taskId}-${date}`;
const bodyFor = (listName?: string, time?: string) => time ? `At ${time}${listName ? `, from «${listName}»` : ''}` : listName ? `Don't forget to complete this task from «${listName}»` : "Don't forget to complete this task";
const localMinute = (moment: Date) => `${toLocalISOString(moment)}T${[moment.getHours(), moment.getMinutes()].map(part => String(part).padStart(2, '0')).join(':')}`;
const recordOf = (task: ReminderTask, date: string, listName?: string): NativeRecord => {
    const own = taskTime(task);
    const time = own?.before ? own.time : undefined;
    return {
        id: recordId(task.id, date), group: 'task', title: task.title, body: bodyFor(listName, time),
        at: localMinute(reminderMoment(task, date)), dueDate: date, taskId: task.id, listId: task.listId, ...(time && { time }),
    };
};

export function planReminders(tasks: ReminderTask[], lists: Array<{ id: string; name: string }> = [], now = new Date()): NativeRecord[] {
    const days = Array.from({ length: HORIZON_DAYS }, (_, n) => toLocalISOString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12)));
    return tasks.filter(task => task.reminder).flatMap(task => {
        const listName = lists.find(list => list.id === task.listId)?.name;
        return days.filter(day => isReminderDay(task, day)).map(day => recordOf(task, day, listName));
    });
}

export function createNativeReminders(plugin: RemindersPlugin) {
    let last: Promise<void> = Promise.resolve();
    /** Changes run one after another, each over what the previous one has left. */
    const change = (next: (records: NativeRecord[]) => NativeRecord[]): Promise<void> => {
        last = last.then(async () => {
            const { records } = await plugin.read();
            await plugin.write({ records: next(records) });
        }).catch(error => logger.error('The phone did not take the reminders', error, 'nativeReminders'));
        return last;
    };

    let access: NativeAccess = 'default';
    const take = (answer: { access: NativeAccess }) => access = answer.access;
    const readAccess = () => plugin.readAccess().then(take);
    const requestAccess = () => plugin.requestAccess().then(take);

    /** Reminders set earlier or on another device never led to the question. It is asked once, the task form asks again. */
    const askOnce = async () => {
        if (localStorage.getItem(ASKED_KEY) || await readAccess() !== 'default') return;
        localStorage.setItem(ASKED_KEY, '1');
        await requestAccess();
    };

    return {
        /** As of the last answer of the phone. */
        lastAccess: () => access,
        readAccess,
        requestAccess,
        openSettings: () => plugin.openSettings(),

        async replaceTasks(tasks: ReminderTask[], lists?: Array<{ id: string; name: string }>) {
            const planned = remindersAllowed() ? planReminders(tasks, lists) : [];
            await change(records => [...records.filter(record => record.group !== 'task'), ...planned]);
            if (planned.length) await askOnce().catch(error => logger.warn('Could not ask for notifications', error, 'nativeReminders'));
        },
        replaceCheckins: (checkins: CheckinRecord[]) => change(records => [
            ...records.filter(record => record.group !== 'checkin'),
            ...checkins.map(({ id, taskTitle, body, dueDate, scheduledFor }): NativeRecord => {
                return { id, group: 'checkin', title: taskTitle, body, dueDate, at: localMinute(new Date(scheduledFor)) };
            }),
        ]),
        add: (task: ReminderTask, date: string, listName?: string) => change(records =>
            remindersAllowed() ? [...records.filter(record => record.id !== recordId(task.id, date)), recordOf(task, date, listName)] : records),
        /** Without a day: all of the task. */
        async cancel(taskId: string, date?: string) {
            await change(records => records.filter(record => record.taskId !== taskId || (date !== undefined && record.dueDate !== date)));
            if (date) await plugin.hide({ id: recordId(taskId, date) });
        },
        cancelList: (listId: string) => change(records => records.filter(record => record.group !== 'task' || record.listId !== listId)),
        renameList: (listId: string, name: string) => change(records => records.map(record => record.listId === listId ? { ...record, body: bodyFor(name, record.time) } : record)),

        showTest: async () => (await plugin.showTest()).isShown,

        async readNoted() {
            const { noted } = await plugin.readNoted();
            // The task of an old one is gone, or belongs to another account.
            const old = noted.filter(item => Date.now() - item.timestamp > NOTED_FOR);
            for (const { taskId, dueDate } of old) await plugin.forgetNoted({ taskId, dueDate });
            return noted.filter(item => !old.includes(item)).map(({ taskId, dueDate }) => ({ taskId, dueDate }));
        },
        forgetNoted: (taskId: string, dueDate: string) => plugin.forgetNoted({ taskId, dueDate }),
        /** Calls back when a tick is made while the page is alive. Returns a function that stops it. */
        onNoted(listener: () => void) {
            const handle = plugin.addListener('noted', listener);
            return () => { void handle.then(item => item.remove()); };
        },
    };
}

/** Null outside the Android app: a browser shows reminders with the service worker, see notifications.ts. */
export const nativeReminders = Capacitor.getPlatform() === 'android' ? createNativeReminders(registerPlugin<RemindersPlugin>('TodolnikReminders')) : null;
nativeReminders?.readAccess().catch(error => logger.warn('Could not read the notification permission', error, 'nativeReminders'));
