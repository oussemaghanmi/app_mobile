// Assistant « Ajouter un appareil » (#135, ADR-0017) : quels moyens proposer, et lesquels existent VRAIMENT aujourd'hui.
// Un moyen dont l'adaptateur n'existe pas est affiché « bientôt disponible » : on ne simule jamais une connexion.

export type Way = 'bluetooth' | 'screen' | 'file' | 'qr' | 'manual';

export interface WayInfo {
  way: Way;
  /** L'adaptateur existe dans l'application aujourd'hui. À passer à true quand la tâche correspondante est livrée. */
  available: boolean;
  /** Ne s'exécute que dans l'application installée (jamais dans la version web). */
  needsNative: boolean;
}

/**
 * Ordre du parcours. État vérifié dans le code : le code QR (écran de scan, #137) et la saisie à la main existent ;
 * le Bluetooth (tâches natives), la lecture de l'écran par la caméra (#136) et l'import de fichier (#138) n'existent pas encore.
 */
export const WAYS: readonly WayInfo[] = [
  { way: 'bluetooth', available: false, needsNative: true },
  { way: 'screen', available: false, needsNative: true },
  { way: 'file', available: false, needsNative: false },
  { way: 'qr', available: true, needsNative: false },
  { way: 'manual', available: true, needsNative: false },
];

/** Version web : seuls les moyens qui n'exigent pas l'application sont proposés. */
export const waysFor = (native: boolean): WayInfo[] => WAYS.filter((w) => native || !w.needsNative);

export type DeviceNameError = 'name_required' | 'name_too_long';
export type CustomTypeError = 'type_name_required' | 'type_name_too_long' | 'unit_required' | 'unit_too_long';

/** Limites alignées sur la base (migration 0016) : 80 caractères pour un nom d'appareil ou de type. */
export const MAX_NAME = 80;
export const MAX_UNIT = 20;

export function validateDeviceName(raw: string): { value: string } | { error: DeviceNameError } {
  const value = raw.trim();
  if (!value) return { error: 'name_required' };
  return value.length > MAX_NAME ? { error: 'name_too_long' } : { value };
}

export function validateCustomType(
  rawLabel: string,
  rawUnit: string,
): { value: { label: string; unit: string } } | { error: CustomTypeError } {
  const label = rawLabel.trim();
  const unit = rawUnit.trim();
  if (!label) return { error: 'type_name_required' };
  if (label.length > MAX_NAME) return { error: 'type_name_too_long' };
  if (!unit) return { error: 'unit_required' };
  if (unit.length > MAX_UNIT) return { error: 'unit_too_long' };
  return { value: { label, unit } };
}
