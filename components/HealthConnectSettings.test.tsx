import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HealthConnectSettings from './HealthConnectSettings';
import { healthConnect, type HealthConnectAdapter, type HealthConnectStatus } from '../utils/healthConnect';

const disconnected: HealthConnectStatus = { availability: 'available', stepsAllowed: false, todaySteps: null };
const connected: HealthConnectStatus = { availability: 'available', stepsAllowed: true, todaySteps: 7428 };
let host: HTMLDivElement;
let root: Root;
const click = async (label: string) => {
  const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === label);
  expect(button).toBeTruthy();
  await act(async () => { button!.click(); });
};
const createAdapter = () => ({
  getStatus: vi.fn<HealthConnectAdapter['getStatus']>().mockResolvedValue(disconnected),
  requestAccess: vi.fn<HealthConnectAdapter['requestAccess']>().mockResolvedValue(connected),
  disconnect: vi.fn<HealthConnectAdapter['disconnect']>().mockResolvedValue(disconnected),
  openSettings: vi.fn<HealthConnectAdapter['openSettings']>().mockResolvedValue(undefined),
  installProvider: vi.fn<HealthConnectAdapter['installProvider']>().mockResolvedValue(undefined),
});

describe('Health Connect settings', () => {
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  it('hides the setting entirely in a web browser', async () => {
    await act(async () => { root.render(<HealthConnectSettings adapter={healthConnect} />); });
    expect(host.textContent).toBe('');
    expect(host.childElementCount).toBe(0);
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });
  it('requires explicit consent and reflects permission status and steps, then disconnects', async () => {
    const adapter = createAdapter();
    await act(async () => { root.render(<HealthConnectSettings adapter={adapter} />); });
    expect(host.textContent).toContain('not connected');
    await click('Connect');
    expect(adapter.requestAccess).not.toHaveBeenCalled();
    expect(host.textContent).toContain('sync daily totals');
    await click('Allow access');
    expect(adapter.requestAccess).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('connected on this device');
    expect(host.textContent).toContain((7428).toLocaleString());
    await click('Disconnect');
    expect(adapter.disconnect).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('not connected');
    expect(host.textContent).not.toContain('Steps today');
  });
  it('does not claim connection if system permission was refused', async () => {
    const adapter = createAdapter();
    adapter.requestAccess.mockResolvedValue(disconnected);
    await act(async () => { root.render(<HealthConnectSettings adapter={adapter} />); });
    await click('Connect');
    await click('Allow access');
    expect(host.textContent).toContain('not connected');
  });
  it('offers install/update for missing provider', async () => {
    const adapter = createAdapter();
    adapter.getStatus.mockResolvedValue({ ...disconnected, availability: 'update_required' });
    await act(async () => { root.render(<HealthConnectSettings adapter={adapter} />); });
    await click('Install or update');
    expect(adapter.installProvider).toHaveBeenCalledTimes(1);
  });
  it('refreshes revoked permissions when returning to the app', async () => {
    const adapter = createAdapter();
    adapter.getStatus.mockResolvedValueOnce(connected);
    await act(async () => { root.render(<HealthConnectSettings adapter={adapter} />); });
    expect(host.textContent).toContain('connected on this device');
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(host.textContent).toContain('not connected');
  });
});
