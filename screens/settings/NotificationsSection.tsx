import React, { useEffect, useState } from 'react';
import { AlarmClock, Clock, MoonStar, Send } from 'lucide-react';
import { isNativeTodolnik } from '../../utils/nativeOAuth';
import { useStore } from '../../context/AppContext';
import { showTestNotification, updateAllTaskReminders } from '../../utils/notifications';
import { getNotificationSettings, saveNotificationSettings, useNotificationSettings, type NotificationSettings } from '../../utils/notificationSettings';
import { logger } from '../../utils/logger';
import { SettingsButton, SettingsGroup, SettingsHint, SettingsRow, SettingsSwitch, SettingsTitle } from '../../components/settings/ui';

export type NotificationAccess = NotificationPermission | 'unsupported';
const readAccess = (): NotificationAccess =>
    'Notification' in window && 'serviceWorker' in navigator ? Notification.permission : 'unsupported';

/** Browser permission; it can change in browser settings while the app is open. */
export function useNotificationAccess(): [NotificationAccess, () => Promise<NotificationAccess>] {
    const [access, setAccess] = useState(readAccess);
    useEffect(() => {
        const refresh = () => setAccess(readAccess());
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);
    const request = async () => {
        if (readAccess() === 'default') await Notification.requestPermission();
        const next = readAccess();
        setAccess(next);
        return next;
    };
    return [access, request];
}

export const notificationsStatus = (access: NotificationAccess, settings: NotificationSettings) =>
    access === 'unsupported' ? isNativeTodolnik ? 'not in the android app yet' : 'not available in this browser'
        : access === 'denied' ? 'blocked in the browser'
            : access === 'granted' && settings.enabled ? 'on' : 'off on this device';

/** Also shown in the task form, see ReminderNote. */
export const NOTIFICATION_HINTS: Record<NotificationAccess, string> = {
    unsupported: isNativeTodolnik ? 'the android app cannot show notifications yet. reminders work in the browser' : 'this browser cannot show notifications. on iphone, add todolnik to the home screen first',
    denied: 'blocked. allow notifications for this site in the browser settings',
    default: 'the browser will ask for permission',
    granted: 'nothing will be shown',
};

export default function NotificationsSection() {
    const { tasks, lists } = useStore();
    const settings = useNotificationSettings();
    const [access, requestAccess] = useNotificationAccess();
    const [test, setTest] = useState<'sent' | 'failed' | null>(null);
    const on = access === 'granted' && settings.enabled;

    const save = (changes: Partial<NotificationSettings>) => {
        const before = getNotificationSettings();
        saveNotificationSettings(changes);
        const after = getNotificationSettings();
        // The evening check-in follows its settings by itself, see useEveningCheckin.
        if (before.enabled !== after.enabled || before.reminders !== after.reminders || changes.enabled) {
            updateAllTaskReminders(tasks, lists).catch(error => logger.error('Error updating task reminders', error, 'NotificationsSection'));
        }
    };
    const toggleAll = async (enabled: boolean) => {
        setTest(null);
        if (enabled && await requestAccess() !== 'granted') return;
        save({ enabled });
    };

    return <>
        <SettingsTitle>notifications</SettingsTitle>
        <div className="set-master">
            <span className="set-text"><span>on this device</span><span className="set-sub">{on ? 'allowed in the browser' : NOTIFICATION_HINTS[access]}</span></span>
            <SettingsSwitch label="notifications on this device" checked={on} disabled={access === 'unsupported' || access === 'denied'} onChange={value => void toggleAll(value)} />
        </div>
        <SettingsGroup>
            <SettingsRow icon={AlarmClock} tone="primary" title="task reminders" subtitle="at the time set in the task"
                end={<SettingsSwitch label="task reminders" disabled={!on} checked={on && settings.reminders} onChange={reminders => save({ reminders })} />} />
            <SettingsRow icon={MoonStar} tone="primary" title="evening check-in" subtitle="what is still open today"
                end={<SettingsSwitch label="evening check-in" disabled={!on} checked={on && settings.checkin} onChange={checkin => save({ checkin })} />} />
            {on && settings.checkin && <SettingsRow icon={Clock} tone="primary" title="check-in time"
                end={<input type="time" className="set-time" aria-label="check-in time" value={settings.checkinTime}
                    onChange={event => { if (event.target.value) save({ checkinTime: event.target.value }); }} />} />}
        </SettingsGroup>
        <SettingsButton variant="tonal" disabled={!on} onClick={async () => setTest(await showTestNotification() ? 'sent' : 'failed')}>
            <Send size={18} aria-hidden="true" />send a test
        </SettingsButton>
        {test === 'sent' && <SettingsHint>sent. if nothing appeared, check that the system allows notifications from this browser.</SettingsHint>}
        {test === 'failed' && <SettingsHint error>the browser did not show it. reload the page and try again.</SettingsHint>}
        {!isNativeTodolnik && <SettingsHint>notifications come while the browser is running. when it is fully closed they may be late or not come at all.</SettingsHint>}
    </>;
}
