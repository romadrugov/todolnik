import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
export type HealthConnectAvailability = 'web' | 'unavailable' | 'update_required' | 'available';
export interface HealthConnectStatus {
  availability: HealthConnectAvailability;
  stepsAllowed: boolean;
  /** Null means no measurements or no permission, not zero steps. */
  todaySteps: number | null;
}
export interface HealthConnectAdapter {
  getStatus(): Promise<HealthConnectStatus>;
  requestAccess(): Promise<HealthConnectStatus>;
  disconnect(): Promise<HealthConnectStatus>;
  openSettings(): Promise<void>;
  installProvider(): Promise<void>;
  subscribeToResume?(refresh: () => void): () => void;
}

/** Browser never requests Android permissions or claims a device is connected. */
const webStatus: HealthConnectStatus = {
  availability: 'web', stepsAllowed: false, todaySteps: null,
};
const webAdapter: HealthConnectAdapter = {
  getStatus: async () => webStatus,
  requestAccess: async () => webStatus,
  disconnect: async () => webStatus,
  openSettings: async () => {},
  installProvider: async () => {},
};

const nativeAdapter = registerPlugin<HealthConnectAdapter>('TodolnikHealthConnect');
export const healthConnect: HealthConnectAdapter =
  Capacitor.getPlatform() === 'android' && Capacitor.isNativePlatform() ? {
    getStatus: () => nativeAdapter.getStatus(),
    requestAccess: () => nativeAdapter.requestAccess(),
    disconnect: () => nativeAdapter.disconnect(),
    openSettings: () => nativeAdapter.openSettings(),
    installProvider: () => nativeAdapter.installProvider(),
    subscribeToResume: refresh => {
      const listener = App.addListener('resume', refresh);
      return () => { void listener.then(handle => handle.remove()).catch(() => {}); };
    },
  } : webAdapter;
