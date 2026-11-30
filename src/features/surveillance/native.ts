// Extension native « ZoneMonitor » (Android, #119) : zones du système, transitions application fermée, envoi à
// zone-event avec la clé de surveillance. iOS (#147) : native/croncare-zones, même interface.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { MonitorStatus, NativeZone } from './logic';

export interface StartOptions {
  url: string;
  anonKey: string;
  key: string;
  zones: NativeZone[];
  exitTitle: string;
  exitBody: string;
  channelName: string;
}

export interface ZoneMonitorPlugin {
  status(): Promise<MonitorStatus>;
  requestForeground(): Promise<MonitorStatus>;
  requestBackground(): Promise<MonitorStatus>;
  start(options: StartOptions): Promise<MonitorStatus>;
  updateZones(options: { zones: NativeZone[] }): Promise<MonitorStatus>;
  stop(): Promise<MonitorStatus>;
}

export const ZoneMonitor = registerPlugin<ZoneMonitorPlugin>('ZoneMonitor');

/** Android (#119) et iOS (#147) : même extension « ZoneMonitor », même interface. */
export const zoneMonitoringSupported = () => ['android', 'ios'].includes(Capacitor.getPlatform());

/** Adresse du projet et clé anon PUBLIQUE (déjà dans l'application) : la passerelle exige un JWT. */
export const projectConfig = () => ({
  url: (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '',
  anonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '',
});
