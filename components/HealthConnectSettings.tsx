import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity } from 'lucide-react';
import { healthConnect, type HealthConnectAdapter, type HealthConnectStatus } from '../utils/healthConnect';

export default function HealthConnectSettings({ adapter = healthConnect, linkedMetrics = [] }: { adapter?: HealthConnectAdapter; linkedMetrics?: import('../types').HealthHabitMetric[] }) {
  const [status, setStatus] = useState<HealthConnectStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmAccess, setConfirmAccess] = useState(false);
  const active = useRef(false);
  const request = useRef(false);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    if (request.current) return;
    const id = ++sequence.current;
    try {
      const result = await adapter.getStatus();
      if (active.current && id === sequence.current) {
        setStatus(result);
        setFailed(false);
      }
    } catch {
      if (active.current && id === sequence.current) {
        setStatus(null);
        setFailed(true);
      }
    }
  }, [adapter]);

  useEffect(() => {
    active.current = true;
    void load();
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const stopResume = adapter.subscribeToResume?.(() => void load());
    return () => {
      active.current = false;
      sequence.current++;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      stopResume?.();
    };
  }, [load, adapter]);

  const run = async (action: () => Promise<HealthConnectStatus | void>) => {
    if (request.current) return;
    request.current = true;
    ++sequence.current;
    setBusy(true);
    setFailed(false);
    try {
      const next = await action();
      if (active.current && next) setStatus(next);
    } catch {
      if (active.current) { setFailed(true); setStatus(null); }
    } finally {
      request.current = false;
      if (active.current) { setBusy(false); setConfirmAccess(false); }
      // Re-read after system UI returns; granted permissions, not a local flag, are authoritative.
    }
  };

  // The browser offers no connection controls; never render a placeholder row.
  if (status?.availability === 'web' || (!status && !failed)) return null;

  const available = status?.availability === 'available';
  const connected = available && (status.stepsAllowed || status.distanceAllowed || status.waterAllowed);
  const secondary = 'text-body-small text-on-surface-variant-light dark:text-on-surface-variant-dark';
  const actionClass = 'px-3 py-2 rounded-xl text-body-medium font-medium bg-primary-container-light dark:bg-primary-container-dark text-on-primary-container-light dark:text-on-primary-container-dark disabled:opacity-50';
  const statusLabel = busy ? 'updating…' : failed ? 'could not check connection' : !status ? 'checking…' :
    status.availability === 'unavailable' ? 'not available on this device' :
    status.availability === 'update_required' ? 'installation or update required' :
    connected ? 'connected on this device' : 'not connected';

  return (
    <div className="px-4 py-3 border-b border-outline-light/10 dark:border-outline-dark/10 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-secondary-container-light dark:bg-secondary-container-dark flex items-center justify-center shrink-0">
          <Activity className="h-4 w-4 text-secondary-light dark:text-secondary-dark" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-body-large font-medium text-on-surface-light dark:text-on-surface-dark">Health Connect</div>
          <div className={secondary} role="status">{statusLabel}</div>
        </div>
      </div>
      {connected && status.stepsAllowed && (
        <div className={secondary}>Steps today: {status.todaySteps == null ? 'no data yet' : status.todaySteps.toLocaleString()}</div>
      )}
      {confirmAccess && available && !connected && (
        <div className="space-y-2" role="group" aria-label="Health Connect permission">
          <p className={secondary}>Todolnik will read your daily step count to show it in settings and prepare automatic step goals. Linked step and distance habits sync daily totals to your Todolnik account.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => adapter.requestAccess())}>Allow access</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => setConfirmAccess(false)}>Cancel</button>
          </div>
        </div>
      )}
      {!confirmAccess && available && !connected && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={actionClass} disabled={busy} onClick={() => setConfirmAccess(true)}>Connect</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => adapter.openSettings())}>Manage permissions</button>
        </div>
      )}
      {connected && (
        <div className="flex flex-wrap gap-3 items-center">
          <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => adapter.openSettings())}>Manage permissions</button>
          <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => adapter.disconnect())}>Disconnect</button>
        </div>
      )}
      {available && (
        <div className="flex flex-wrap gap-2">
          {!status.stepsAllowed && connected && <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => adapter.requestAccess({metric: 'steps'}))}>Allow steps</button>}
          {linkedMetrics.includes('distance') && !status.distanceAllowed && <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => adapter.requestAccess({metric: 'distance'}))}>Allow distance (sync daily km)</button>}
          {linkedMetrics.includes('water') && !status.waterAllowed && <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => adapter.requestAccess({metric: 'water'}))}>Allow hydration (export water)</button>}
        </div>
      )}
      {status?.availability === 'update_required' && (
        <button type="button" className={actionClass} disabled={busy} onClick={() => void run(() => adapter.installProvider())}>Install or update</button>
      )}
      {failed && <button type="button" className={actionClass} disabled={busy} onClick={() => void load()}>Try again</button>}
    </div>
  );
}
