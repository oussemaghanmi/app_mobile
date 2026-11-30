// Diagnostic de fiabilité Android (#141) : extension native « Reliability » (MainActivity). Aucun accès réseau.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { ReliabilityStatus, SettingTarget } from './diagnostic';

interface ReliabilityPlugin {
  status(): Promise<ReliabilityStatus>;
  openSettings(options: { target: SettingTarget }): Promise<void>;
}

const Reliability = registerPlugin<ReliabilityPlugin>('Reliability');

/** Android installé seulement : sur iPhone, ces réglages n'existent pas sous cette forme (#146). */
export const reliabilitySupported = () => Capacitor.getPlatform() === 'android';
export const readStatus = () => Reliability.status();
export const openSetting = (target: SettingTarget) => Reliability.openSettings({ target });
