import { useEffect, useRef } from 'react';
import type { Habit, List, Task } from '../types';
import { getToday } from './dateUtils';
import { getDayProgress } from './dayProgress';
import { buildCheckins } from './eveningCheckin';
import { nativeReminders } from './nativeReminders';
import { replaceCheckins } from './notifications';
import { useNotificationSettings } from './notificationSettings';

/** Keeps the scheduled evening check-in in line with what is still open. */
export function useEveningCheckin(tasks: Task[] | undefined, habits: Habit[] | undefined, lists: List[] | undefined, userId: string | undefined, ready: boolean) {
    const { enabled, checkin, checkinTime } = useNotificationSettings();
    const active = enabled && checkin && !!userId;
    const scheduled = useRef(true);
    useEffect(() => {
        if (!ready || (!nativeReminders && (!('serviceWorker' in navigator) || !('Notification' in window)))) return;
        const update = () => {
            const on = active && (!!nativeReminders || Notification.permission === 'granted');
            if (!on && !scheduled.current) return;
            scheduled.current = on;
            void replaceCheckins(on ? buildCheckins(checkinTime, getDayProgress(tasks ?? [], lists ?? [], habits ?? [], getToday(), userId)) : []);
        };
        // Data arrives in bursts while loading and syncing.
        const timer = window.setTimeout(update, 1000);
        // A tab left open overnight gets fresh records when the person returns.
        const onVisible = () => { if (document.visibilityState === 'visible') update(); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [active, checkinTime, tasks, habits, lists, userId, ready]);
}
