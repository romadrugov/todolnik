import React from 'react';
import { Chip } from './fields';
import { useStore } from '../../context/AppContext';
import { NOTIFICATION_HINTS, type NotificationAccess } from '../../screens/settings/NotificationsSection';
import { logger } from '../../utils/logger';
import { nativeReminders } from '../../utils/nativeReminders';
import { updateAllTaskReminders } from '../../utils/notifications';
import { saveNotificationSettings, useNotificationSettings } from '../../utils/notificationSettings';

/** Says why the reminder of a task will not come to this device. Renders nothing when it will. */
export default function ReminderNote({ access, requestAccess }: { access: NotificationAccess; requestAccess: () => Promise<NotificationAccess> }) {
    const { tasks, lists } = useStore();
    const settings = useNotificationSettings();
    if (access === 'granted' && settings.enabled && settings.reminders) return null;

    const canTurnOn = access === 'default' || access === 'granted';
    const turnOn = async () => {
        if (await requestAccess() !== 'granted') return;
        saveNotificationSettings({ enabled: true, reminders: true });
        // Other tasks may have been waiting for this too. The open one is scheduled when it is saved.
        updateAllTaskReminders(tasks, lists).catch(error => logger.error('Error updating task reminders', error, 'ReminderNote'));
    };
    return <div className="ed-row is-padded ed-reminder-note" role="status">
        <p className="ed-hint">{canTurnOn ? 'the reminder will not come: notifications are off on this device.' : `the reminder will not come here: ${NOTIFICATION_HINTS[access]}.`}</p>
        {canTurnOn && <Chip isOn onClick={() => void turnOn()}>turn on notifications</Chip>}
        {nativeReminders && access === 'denied' && <Chip isOn onClick={() => void nativeReminders!.openSettings()}>open phone settings</Chip>}
    </div>;
}
