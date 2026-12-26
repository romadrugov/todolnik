import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { WidgetData } from './widgetData';

/** Marks made in a widget wait on the phone until the page has saved them. */
export interface WidgetTaskMark { taskId: string; dueDate: string; isDone: boolean }
export interface WidgetHabitMark { n: number; habitId: string; date: string; /** Without it: one more. */ isDone?: boolean }
/** What a tap on a widget asks to open: `today`, `new`, `stats`, `task:<id>` or `habit:<id>`. */
export type WidgetTarget = string;

interface WidgetsPlugin {
    /** Without data the widgets ask to open the app. */
    write(options: { data?: WidgetData }): Promise<void>;
    readTaskMarks(): Promise<{ marks: WidgetTaskMark[] }>;
    forgetTaskMark(options: WidgetTaskMark): Promise<void>;
    readHabitMarks(): Promise<{ marks: WidgetHabitMark[] }>;
    forgetHabitMarks(options: { marks: number[] }): Promise<void>;
    /** Gives the target once. */
    takeTarget(): Promise<{ target?: WidgetTarget }>;
    addListener(event: 'marked' | 'opened', listener: () => void): Promise<PluginListenerHandle>;
}

/** Null outside the Android app, see native/android/widgets. */
export const nativeWidgets = Capacitor.getPlatform() === 'android' ? registerPlugin<WidgetsPlugin>('TodolnikWidgets') : null;

/** Returns a function that stops listening. */
export function onWidget(event: 'marked' | 'opened', listener: () => void): () => void {
    const handle = nativeWidgets?.addListener(event, listener);
    return () => { void handle?.then(item => item.remove()); };
}
