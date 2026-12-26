import React, { useEffect, useState } from 'react';
import { AlarmClock, Clock, MoonStar, Send } from 'lucide-react';
import { nativeReminders } from '../../utils/nativeReminders';
import { useStore } from '../../context/AppContext';
import { showTestNotification, updateAllTaskReminders } from '../../utils/notifications';
import { getNotificationSettings, saveNotificationSettings, useNotificationSettings, type NotificationSettings } from '../../utils/notificationSettings';
import { logger } from '../../utils/logger';
import { SettingsButton, SettingsGroup, SettingsHint, SettingsRow, SettingsSwitch, SettingsTitle } from '../../components/settings/ui';

export type NotificationAccess = NotificationPermission | 'unsupported';
const readAccess = (): NotificationAccess => nativeReminders ? nativeReminders.lastAccess() :
    'Notification' in window && 'serviceWorker' in navigator ? Notification.permission : 'unsupported';

/** Browser permission; it can change in browser settings while the app is open. */
export function useNotificationAccess(): [NotificationAccess, () => Promise<NotificationAccess>] {
    const [access, setAccess] = useState(readAccess);
    useEffect(() => {
        const refresh = () => {
            if (!nativeReminders) return setAccess(readAccess());
            nativeReminders.readAccess().then(setAccess, error => logger.warn('Could not read the notification permission', error, 'NotificationsSection'));
        };
        if (nativeReminders) refresh();
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, []);
    const request = async () => {
        if (nativeReminders) await nativeReminders.requestAccess();
        else if (readAccess() === 'default') await Notification.requestPermission();
        const next = readAccess();
        setAccess(next);
        return next;
    };
    return [access, request];
}

export const notificationsStatus = (access: NotificationAccess, settings: NotificationSettings) =>
    access === 'unsupported' ? 'not available in this browser'
        : access === 'denied' ? nativeReminders ? 'blocked on the phone' : 'blocked in the browser'
            : access === 'granted' && settings.enabled ? 'on' : 'off on this device';

/** Also shown in the task form, see ReminderNote. */
export const NOTIFICATION_HINTS: Record<NotificationAccess, string> = {
    unsupported: 'this browser cannot show notifications. on iphone, add todolnik to the home screen first',
    denied: nativeReminders ? 'blocked. allow notifications for todolnik in the phone settings' : 'blocked. allow notifications for this site in the browser settings',
    default: nativeReminders ? 'the phone will ask for permission' : 'the browser will ask for permission',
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
            <span className="set-text"><span>on this device</span><span className="set-sub">{on ? nativeReminders ? 'allowed on this phone' : 'allowed in the browser' : NOTIFICATION_HINTS[access]}</span></span>
            <SettingsSwitch label="notifications on this device" checked={on} disabled={access === 'unsupported' || access === 'denied'} onChange={value => void toggleAll(value)} />
        </div>
        {nativeReminders && access === 'denied' && <SettingsButton variant="tonal" onClick={() => void nativeReminders!.openSettings()}>open phone settings</SettingsButton>}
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
        {test === 'sent' && <SettingsHint>{nativeReminders ? 'sent. if nothing appeared, check the notifications of todolnik in the phone settings.' : 'sent. if nothing appeared, check that the system allows notifications from this browser.'}</SettingsHint>}
        {test === 'failed' && <SettingsHint error>{nativeReminders ? 'the phone did not show it. check that notifications are allowed.' : 'the browser did not show it. reload the page and try again.'}</SettingsHint>}
        <SettingsHint>{nativeReminders ? 'reminders come also when the app is closed. what you change on another device counts here once the app is opened.' : 'notifications come while the browser is running. when it is fully closed they may be late or not come at all.'}</SettingsHint>
    </>;
}
