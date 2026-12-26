import { useEffect, useRef, useState } from 'react';
import type { Task } from '../../types';
import { logger } from '../../utils/logger';
import { nativeReminders } from '../../utils/nativeReminders';
import { onWidget } from '../../utils/nativeWidgets';
import { forgetNotedCompletion, readNotedCompletions, type NotedCompletion } from '../../utils/notifications';

const isSame = (a: NotedCompletion, b: NotedCompletion) => a.taskId === b.taskId && a.dueDate === b.dueDate && a.isDone === b.isDone;
/** Whether the task is already as the tick, or the tick taken off, wants it. */
const isSaved = (task: Task, { dueDate, isDone }: NotedCompletion) => isDone === false ? !task.completedOn.includes(dueDate)
  : task.completedOn.some(day => (task.repeat ? day === dueDate : day >= dueDate));

/** Saves the ticks made by the button of a notification and in the widgets of the phone, also those made while the app was closed.
 * Not before `isLoaded`: tasks of an answer that was on its way would put the old ones back. */
export function useNotedCompletions(tasks: Task[], toggleTaskCompletion: (taskId: string, date: string) => Promise<void>, isLoaded: boolean) {
  const [noted, setNoted] = useState<NotedCompletion[]>([]);
  const isSaving = useRef(false);

  useEffect(() => {
    if (!nativeReminders && !('serviceWorker' in navigator)) return;
    let isGone = false;
    const add = (items: NotedCompletion[]) => {
      if (!isGone && items.length) setNoted(current => [...current, ...items.filter(item => !current.some(other => isSame(other, item)))]);
    };
    const readAll = () => { void readNotedCompletions().then(add).catch(error => logger.error('Failed to read ticks from notifications', error, 'useNotedCompletions')); };
    const read = () => { if (!document.hidden) readAll(); };
    const onMessage = ({ data }: MessageEvent) => {
      // A service worker of an earlier version sends both and keeps nothing.
      if ((data?.type === 'TASK_COMPLETED_FROM_NOTIFICATION' || data?.type === 'MARK_TASK_COMPLETE') && data.taskId && data.dueDate)
        add([{ taskId: data.taskId, dueDate: data.dueDate }]);
    };
    read();
    // In the Android app a tick can be saved at once also while the page is in the background.
    const stopNative = nativeReminders?.onNoted(readAll);
    const stopWidgets = onWidget('marked', readAll);
    if (!nativeReminders) navigator.serviceWorker.addEventListener('message', onMessage);
    document.addEventListener('visibilitychange', read);
    return () => {
      isGone = true;
      stopNative?.();
      stopWidgets();
      if (!nativeReminders) navigator.serviceWorker.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);

  // One at a time: the next one needs the tasks as the previous one has left them. Those of tasks not loaded yet wait.
  useEffect(() => {
    if (isSaving.current || !isLoaded) return;
    const item = noted.find(({ taskId }) => tasks.some(task => task.id === taskId));
    if (!item) return;
    isSaving.current = true;
    const save = async () => {
      try {
        if (!isSaved(tasks.find(task => task.id === item.taskId)!, item)) await toggleTaskCompletion(item.taskId, item.dueDate);
        await forgetNotedCompletion(item);
      } catch (error) {
        // Stays with the service worker for the next start.
        logger.error('Failed to save a tick from a notification', error, 'useNotedCompletions');
      } finally {
        isSaving.current = false;
        setNoted(current => current.filter(other => !isSame(other, item)));
      }
    };
    void save();
  }, [noted, tasks, toggleTaskCompletion, isLoaded]);
}
