// Magasin de santé du téléphone selon la plateforme : Health Connect (Android, #124), Apple Santé (iOS, #148).
import { Capacitor } from '@capacitor/core';
import { healthConnectAdapter } from './healthConnect';
import { healthKitAdapter } from './healthKit';
import type { HealthStoreAdapter } from './healthImport';

export function currentHealthStore(platform = Capacitor.getPlatform()): HealthStoreAdapter | null {
  if (platform === 'android') return healthConnectAdapter;
  if (platform === 'ios') return healthKitAdapter;
  return null;
}
