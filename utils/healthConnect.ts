import type { HealthHabitMetric, HealthWaterEvent } from '../types';
export type HealthConnectAvailability = 'web' | 'unavailable' | 'update_required' | 'available';
export interface HealthConnectStatus {
  availability: HealthConnectAvailability;
  stepsAllowed: boolean;
  distanceAllowed?: boolean;
  waterAllowed?: boolean;
  /** Null means no measurements or no permission, not zero steps. */
  todaySteps: number | null;
}
export interface HealthConnectAdapter {
  getStatus(): Promise<HealthConnectStatus>;
  requestAccess(options?: { metric: HealthHabitMetric }): Promise<HealthConnectStatus>;
  readDaily?(options: { metric: 'steps' | 'distance'; date: string }): Promise<{ value: number | null }>;
  writeWater?(event: HealthWaterEvent): Promise<void>;
  disconnect(): Promise<HealthConnectStatus>;
  openSettings(): Promise<void>;
  installProvider(): Promise<void>;
  subscribeToResume?(refresh: () => void): () => void;
}

/** Browser never requests Android permissions or claims a device is connected. */
const webStatus: HealthConnectStatus = {
  availability: 'web', stepsAllowed: false, todaySteps: null,
};
export const healthConnect: HealthConnectAdapter = {
  getStatus: async () => webStatus,
  requestAccess: async () => webStatus,
  disconnect: async () => webStatus,
  openSettings: async () => {},
  installProvider: async () => {},
};

export function metricAllowed(status: HealthConnectStatus, metric: HealthHabitMetric): boolean {
  return !!(metric === 'steps' ? status.stepsAllowed : metric === 'distance' ? status.distanceAllowed : status.waterAllowed);
}
