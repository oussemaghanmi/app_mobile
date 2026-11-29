// Démarrage, mise à jour et arrêt de la surveillance des zones (#119). Toujours APRÈS le consentement explicite de la
// personne (écran d'information) ; jamais de contournement si une autorisation est refusée.
import * as api from './api';
import { nextStep, toNativeZones, type MonitorStatus } from './logic';
import { projectConfig, ZoneMonitor, zoneMonitoringSupported, type ZoneMonitorPlugin } from './native';

export type StartResult = 'started' | 'foreground_denied' | 'background_denied' | 'no_zones' | 'unavailable';

export interface ExitTexts {
  exitTitle: string;
  exitBody: string;
  channelName: string;
}

export async function startMonitoring(
  patientId: string,
  texts: ExitTexts,
  plugin: ZoneMonitorPlugin = ZoneMonitor,
  deps: Pick<typeof api, 'activeZones' | 'createMonitoringKey'> = api,
): Promise<StartResult> {
  let status: MonitorStatus = await plugin.status();
  if (nextStep(status) === 'foreground') status = await plugin.requestForeground();
  if (!status.foreground) return 'foreground_denied';
  if (nextStep(status) === 'background') status = await plugin.requestBackground();
  if (!status.background) return 'background_denied';

  const zones = toNativeZones(await deps.activeZones(patientId));
  if (zones.length === 0) return 'no_zones';
  const key = await deps.createMonitoringKey();
  try {
    await plugin.start({ ...projectConfig(), key, zones, ...texts });
  } catch {
    return 'unavailable';
  }
  return 'started';
}

/** Arrêt (bouton, ou déconnexion) : le téléphone oublie zones et clé, puis la clé est supprimée de la base. */
export async function stopMonitoring(
  patientId: string,
  plugin: ZoneMonitorPlugin = ZoneMonitor,
  deps: Pick<typeof api, 'deleteMonitoringKey'> = api,
  supported = zoneMonitoringSupported(),
): Promise<void> {
  if (!supported) return;
  await plugin.stop();
  await deps.deleteMonitoringKey(patientId);
}

/** À l'ouverture de l'application : zones actives à jour dans le système (ajout ou retrait depuis un autre écran). */
export async function refreshMonitoredZones(
  patientId: string,
  plugin: ZoneMonitorPlugin = ZoneMonitor,
  deps: Pick<typeof api, 'activeZones'> = api,
  supported = zoneMonitoringSupported(),
): Promise<void> {
  if (!supported) return;
  const status = await plugin.status();
  if (!status.configured) return;
  await plugin.updateZones({ zones: toNativeZones(await deps.activeZones(patientId)) });
}
