// Adaptateur Health Connect (Android, #124) : extension native « HealthConnect » (MainActivity), écrite sur l'API
// Health Connect intégrée à Android 14 et plus (android.health.connect), sans dépendance ni plugin tiers (ADR-0026).
// Lecture seule, au premier plan, pour les types accordés. Aucun accès réseau dans l'extension.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { HealthStoreAdapter, HealthStoreRecord, StoreAvailability } from './health-store';

interface HealthConnectPlugin {
  availability(): Promise<{ availability: StoreAvailability }>;
  requestAccess(options: { types: string[] }): Promise<{ granted: string[] }>;
  grantedTypes(options: { types: string[] }): Promise<{ granted: string[] }>;
  read(options: { types: string[]; since: string; until: string }): Promise<{ records: HealthStoreRecord[] }>;
  revoke(): Promise<void>;
  openSettings(): Promise<void>;
}

const HealthConnect = registerPlugin<HealthConnectPlugin>('HealthConnect');

export const healthConnectAdapter: HealthStoreAdapter = {
  source: 'health_connect',
  denialVisible: true,
  async availability() {
    if (Capacitor.getPlatform() !== 'android') return 'unsupported';
    try {
      return (await HealthConnect.availability()).availability;
    } catch {
      return 'unsupported';
    }
  },
  async requestAccess(types) {
    return (await HealthConnect.requestAccess({ types: [...types] })).granted;
  },
  async grantedTypes(types) {
    return (await HealthConnect.grantedTypes({ types: [...types] })).granted;
  },
  async readSince(types, since, until) {
    const res = await HealthConnect.read({
      types: [...types],
      since: since.toISOString(),
      until: until.toISOString(),
    });
    return res.records;
  },
  revoke: () => HealthConnect.revoke(),
  openSettings: () => HealthConnect.openSettings(),
};
