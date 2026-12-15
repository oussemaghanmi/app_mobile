// Modèles d'appareils RECONNUS par leur QR d'emballage (#137, ADR-0017). Seuls des modèles que l'équipe a
// réellement testés avec CrohnCare y figurent : aucun pour l'instant (liste à fournir, docs/QUESTIONS.md n° 14).
// Un modèle absent n'est pas « interdit » : l'application propose alors la saisie manuelle ou la lecture de l'écran.
import type { QrContent } from './qr';

export type DeviceConnection =
  | 'health_connect'
  | 'health_kit'
  | 'ble_standard'
  | 'ble_vendor'
  | 'cloud_vendor'
  | 'screen_scan'
  | 'file_import'
  | 'manual';

export interface DeviceModel {
  /** GTIN sur 14 chiffres, tel que lu dans l'identifiant (01). */
  gtin: string;
  name: string;
  connection: DeviceConnection;
}

export const SUPPORTED_MODELS: readonly DeviceModel[] = [];

export type Identification =
  | { status: 'supported'; model: DeviceModel; serial?: string }
  | { status: 'unsupported'; gtin: string }
  | { status: 'not_a_device' };

/** Compare un QR d'emballage à la liste des modèles testés. Repli : saisie manuelle ou lecture de l'écran. */
export function identifyDevice(
  content: QrContent,
  catalog: readonly DeviceModel[] = SUPPORTED_MODELS,
): Identification {
  if (content.kind !== 'device') return { status: 'not_a_device' };
  const model = catalog.find((m) => m.gtin === content.gtin);
  return model
    ? { status: 'supported', model, serial: content.serial }
    : { status: 'unsupported', gtin: content.gtin };
}

/** Moyens proposés quand le modèle n'est pas reconnu (aucun matériel nécessaire). */
export const FALLBACK_CONNECTIONS: readonly DeviceConnection[] = ['screen_scan', 'manual'];
