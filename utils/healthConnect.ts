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
export const healthConnect: HealthConnectAdapter = {
  getStatus: async () => webStatus,
  requestAccess: async () => webStatus,
  disconnect: async () => webStatus,
  openSettings: async () => {},
  installProvider: async () => {},
};
