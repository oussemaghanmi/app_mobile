// Adaptateur Apple Santé (HealthKit, iOS, #148) : extension locale « HealthKit » (native/croncare-health).
// HealthKit ne dit jamais si la lecture a été refusée : `granted` = types demandés ; un résultat vide n'est pas un refus.
import { registerPlugin } from '@capacitor/core';
import type { HealthStoreAdapter, ImportableType, StoreRecord, StoreStatus } from './healthImport';

interface HealthKitPlugin {
  status(): Promise<StoreStatus>;
  requestAccess(options: { types: ImportableType[] }): Promise<StoreStatus>;
  readSince(options: { since: string; types: ImportableType[] }): Promise<{ records: StoreRecord[] }>;
  openSettings(): Promise<void>;
}

const HealthKit = registerPlugin<HealthKitPlugin>('HealthKit');

export const healthKitAdapter: HealthStoreAdapter = {
  source: 'health_kit',
  status: () => HealthKit.status(),
  requestAccess: (types) => HealthKit.requestAccess({ types }),
  readSince: async (since, types) =>
    (await HealthKit.readSince({ since: since.toISOString(), types })).records,
  openSettings: () => HealthKit.openSettings(),
};
