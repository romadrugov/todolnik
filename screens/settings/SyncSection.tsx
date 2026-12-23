import React, { useEffect, useState } from 'react';
import { CloudAlert, CloudCheck, CloudOff, Download, RefreshCw } from 'lucide-react';
import HealthConnectSettings from '../../components/HealthConnectSettings';
import { useStore } from '../../context/AppContext';
import { APP_VERSION } from '../../utils/appInfo';
import { getToday } from '../../utils/dateUtils';
import { buildExport, downloadJson } from '../../utils/exportData';
import { logger } from '../../utils/logger';
import { SettingsButton, SettingsGroup, SettingsHeading, SettingsHint, SettingsRow, SettingsTitle } from '../../components/settings/ui';

const changes = (n: number) => `${n} change${n === 1 ? '' : 's'}`;
type Sync = Pick<ReturnType<typeof useStore>, 'syncStatus' | 'pendingChanges' | 'failedSyncCount'>;
export function syncTitle({ syncStatus, pendingChanges, failedSyncCount }: Sync): string {
    if (failedSyncCount > 0) return `${changes(failedSyncCount)} not saved`;
    if (syncStatus === 'offline') return pendingChanges > 0 ? `offline, ${changes(pendingChanges)} waiting` : 'offline';
    if (pendingChanges > 0 || syncStatus === 'syncing') return 'saving changes';
    return syncStatus === 'error' ? 'could not sync' : 'everything is saved';
}
export function lastSyncText(at: number | null, now = Date.now()): string {
    if (!at) return 'your data is in the cloud';
    const minutes = Math.floor((now - at) / 60_000);
    if (minutes < 1) return 'last sync just now';
    if (minutes < 60) return `last sync ${minutes} min ago`;
    return `last sync at ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export default function SyncSection() {
    const { tasks, lists, habits, syncStatus, pendingChanges, failedSyncCount, lastSyncSuccessAt, syncNow, retryFailedSyncOperations } = useStore();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    const [exportFailed, setExportFailed] = useState(false);
    const [, tick] = useState(0);
    useEffect(() => {
        const timer = window.setInterval(() => tick(n => n + 1), 30_000);
        return () => window.clearInterval(timer);
    }, []);
    const offline = syncStatus === 'offline';
    const problem = failedSyncCount > 0 || syncStatus === 'error' || error;
    const Icon = offline ? CloudOff : problem ? CloudAlert : CloudCheck;
    const exportData = async () => {
        setExportFailed(false);
        try {
            await downloadJson(`todolnik-${getToday()}.json`, buildExport({ tasks, lists, habits }, APP_VERSION));
        } catch (reason) {
            logger.warn('Export failed', reason, 'SyncSection');
            setExportFailed(true);
        }
    };
    const run = async () => {
        setBusy(true);
        setError(false);
        try {
            if (failedSyncCount > 0) await retryFailedSyncOperations();
            await syncNow();
        } catch (reason) {
            logger.warn('Manual sync failed', reason, 'SyncSection');
            setError(true);
        } finally { setBusy(false); }
    };

    return <>
        <SettingsTitle>sync & data</SettingsTitle>
        <div className={`set-status ${problem && !busy ? 'is-error' : ''}`} role="status">
            {busy ? <RefreshCw size={40} className="set-spin" aria-hidden="true" /> : <Icon size={40} aria-hidden="true" />}
            <span className="set-hero-title">{busy ? 'syncing' : error ? 'could not reach the server' : syncTitle({ syncStatus, pendingChanges, failedSyncCount })}</span>
            <span className="set-sub">{busy ? 'checking for changes' : offline ? 'changes are kept on this device and sent when you are back online'
                : failedSyncCount > 0 ? 'they are kept on this device. try sending them again' : error ? 'look at your connection and try again' : lastSyncText(lastSyncSuccessAt)}</span>
            <SettingsButton disabled={busy || offline} onClick={() => void run()}>{failedSyncCount > 0 || error ? 'try again' : 'sync now'}</SettingsButton>
        </div>
        <SettingsHeading>your data</SettingsHeading>
        <SettingsGroup>
            <SettingsRow icon={Download} title="export" subtitle="tasks, lists and habits in one file"
                onClick={() => void exportData()} />
        </SettingsGroup>
        {exportFailed && <SettingsHint error>could not export the file. please try again.</SettingsHint>}
        {/* Renders nothing in a browser: Health Connect exists only in the Android app. */}
        <div className="set-health"><HealthConnectSettings linkedMetrics={habits.flatMap(habit => habit.healthConnect ? [habit.healthConnect.metric] : [])} /></div>
        <SettingsHint>photos stay in the cloud, the file has links to them.</SettingsHint>
    </>;
}
