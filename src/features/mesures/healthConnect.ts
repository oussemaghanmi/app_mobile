// Adaptateur Health Connect (Android 14 et plus, #124) : extension native « HealthConnect » (MainActivity).
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { HealthStoreAdapter, ImportableType, StoreRecord, StoreStatus } from './healthImport';

interface HealthConnectPlugin {
  status(): Promise<StoreStatus>;
  requestAccess(options: { types: ImportableType[] }): Promise<StoreStatus>;
  readSince(options: { since: string; types: ImportableType[] }): Promise<{ records: StoreRecord[] }>;
  openSettings(): Promise<void>;
}

const HealthConnect = registerPlugin<HealthConnectPlugin>('HealthConnect');

export const healthConnectSupported = () => Capacitor.getPlatform() === 'android';

export const healthConnectAdapter: HealthStoreAdapter = {
  source: 'health_connect',
  status: () => HealthConnect.status(),
  requestAccess: (types) => HealthConnect.requestAccess({ types }),
  readSince: async (since, types) =>
    (await HealthConnect.readSince({ since: since.toISOString(), types })).records,
  openSettings: () => HealthConnect.openSettings(),
};
