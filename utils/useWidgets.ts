import { useCallback, useEffect, useRef, useState } from 'react';
import { useStore } from '../context/AppContext';
import type { Habit } from '../types';
import { useAppSettings } from './appSettings';
import { useTheme } from './appearance';
import { logger } from './logger';
import { nativeWidgets, onWidget, type WidgetHabitMark, type WidgetTarget } from './nativeWidgets';
import { useToday } from './useToday';
import { buildWidgetData } from './widgetData';

type Store = Pick<ReturnType<typeof useStore>, 'toggleHabitCompletion' | 'updateGoalProgress'>;

/** Saves what was marked for one habit on one day. */
export async function saveHabitMarks(habit: Habit, marks: WidgetHabitMark[], { toggleHabitCompletion, updateGoalProgress }: Store) {
    const { date } = marks[0];
    const wanted = marks.filter(mark => mark.isDone !== undefined).pop();
    const added = marks.filter(mark => mark.isDone === undefined).length;
    if (wanted && wanted.isDone !== habit.completedOn.includes(date)) await toggleHabitCompletion(habit.id, date);
    if (!added) return;
    if (habit.approach === 'goal') await updateGoalProgress(habit.id, date, (habit.currentProgress?.[date] ?? 0) + added);
    else for (let i = 0; i < added; i++) await toggleHabitCompletion(habit.id, date, 'extra');
}

/** Keeps the widgets of the Android app in line with the tasks and habits, and saves the habits marked in them.
 * Their ticks of tasks go the way of the ticks in notifications, see useNotedCompletions.
 * Returns whether there is something for a tap on a widget to open. */
export function useWidgets() {
    const { user, isFetching, initialDataStatus, tasks, lists, habits, toggleHabitCompletion, updateGoalProgress, getListRole } = useStore();
    const settings = useAppSettings();
    const theme = useTheme();
    const today = useToday();
    const userId = user?.id;
    const isReady = !!userId && initialDataStatus === 'ready';
    const isSignedOut = !userId && !isFetching;

    const sharedIds = !nativeWidgets ? '' : lists.filter(list => list.ownerId && list.ownerId !== userId).map(list => list.id).sort().join('|');
    const [readOnly, setReadOnly] = useState<string[]>([]);
    useEffect(() => {
        if (!nativeWidgets || !userId || !sharedIds) return setReadOnly([]);
        let isGone = false;
        void Promise.all(sharedIds.split('|').map(async id => await getListRole(id, userId).catch(() => null) === 'view' ? [id] : []))
            .then(ids => { if (!isGone) setReadOnly(ids.flat()); });
        return () => { isGone = true; };
    }, [sharedIds, userId, getListRole]);

    const latest = useRef({ tasks, lists, habits, userId, settings, theme, readOnly, toggleHabitCompletion, updateGoalProgress });
    latest.current = { tasks, lists, habits, userId, settings, theme, readOnly, toggleHabitCompletion, updateGoalProgress };
    const work = useRef({ isBusy: false, isAgain: false });

    /** One run at a time: the data written has everything saved before it, so nothing marked is counted twice. */
    const update = useCallback(async () => {
        if (!nativeWidgets) return;
        if (work.current.isBusy) { work.current.isAgain = true; return; }
        work.current.isBusy = true;
        try {
            do {
                work.current.isAgain = false;
                const { marks } = await nativeWidgets.readHabitMarks();
                const groups = new Map<string, WidgetHabitMark[]>();
                marks.forEach(mark => groups.set(mark.habitId + mark.date, [...groups.get(mark.habitId + mark.date) ?? [], mark]));
                for (const group of groups.values()) {
                    // Not loaded yet, or gone.
                    const habit = latest.current.habits.find(item => item.id === group[0].habitId);
                    if (!habit) continue;
                    await saveHabitMarks(habit, group, latest.current).catch(error => logger.error('Failed to save a habit marked in a widget', error, 'useWidgets'));
                    await nativeWidgets.forgetHabitMarks({ marks: group.map(mark => mark.n) });
                }
                // The store shows what was saved after its next render.
                if (groups.size) await new Promise(resolve => { setTimeout(resolve, 50); });
                const { userId, ...data } = latest.current;
                if (userId) await nativeWidgets.write({ data: buildWidgetData({ ...data, userId }) });
            } while (work.current.isAgain);
        } catch (error) {
            logger.error('The widgets did not take the data', error, 'useWidgets');
        } finally {
            work.current.isBusy = false;
        }
    }, []);

    useEffect(() => {
        if (!nativeWidgets || !isReady) return;
        // Data arrives in bursts while loading and syncing.
        const timer = window.setTimeout(update, 400);
        return () => window.clearTimeout(timer);
    }, [isReady, tasks, lists, habits, settings, theme, readOnly, today, userId, update]);

    useEffect(() => {
        if (!nativeWidgets || !isReady) return;
        const run = () => { void update(); };
        // On the way out there may be no time for the timer.
        document.addEventListener('visibilitychange', run);
        const stop = onWidget('marked', run);
        return () => { document.removeEventListener('visibilitychange', run); stop(); };
    }, [isReady, update]);

    // The phone would go on showing the tasks of this account.
    useEffect(() => {
        if (isSignedOut) void nativeWidgets?.write({}).catch(error => logger.error('The widgets kept the data', error, 'useWidgets'));
    }, [isSignedOut]);

    // Without the network the tasks kept on the phone are enough to open one.
    return isReady || (!!userId && (tasks.length > 0 || habits.length > 0));
}

/** Calls back with what a tap on a widget wants to see, once there is something to show. */
export function useWidgetTarget(isReady: boolean, open: (target: WidgetTarget) => void) {
    const latest = useRef(open);
    latest.current = open;
    useEffect(() => {
        if (!nativeWidgets || !isReady) return;
        const take = () => { void nativeWidgets!.takeTarget().then(({ target }) => { if (target) latest.current(target); })
            .catch(error => logger.error('Failed to read what a widget opens', error, 'useWidgets')); };
        take();
        return onWidget('opened', take);
    }, [isReady]);
}
