// Logique pure du diagnostic de fiabilité (#141) : quels réglages du téléphone empêchent les rappels et la
// vérification « Allez-vous bien ? » d'arriver à l'heure, et lequel ouvrir pour corriger.

export interface ReliabilityStatus {
  notifications: boolean;
  exactAlarms: boolean;
  batteryUnrestricted: boolean;
  manufacturer: string;
  sdk: number;
}

export type SettingTarget = 'notifications' | 'exactAlarms' | 'battery' | 'app';

export interface Check {
  id: 'notifications' | 'exactAlarms' | 'battery';
  ok: boolean;
  /** « bloquant » : sans ce réglage, rien ne s'affiche ; « conseillé » : risque de retard selon le téléphone. */
  level: 'blocking' | 'advised';
  target: SettingTarget;
}

export function checks(s: ReliabilityStatus): Check[] {
  return [
    { id: 'notifications', ok: s.notifications, level: 'blocking', target: 'notifications' },
    { id: 'exactAlarms', ok: s.exactAlarms, level: 'blocking', target: 'exactAlarms' },
    { id: 'battery', ok: s.batteryUnrestricted, level: 'advised', target: 'battery' },
  ];
}

/** Ordre d'affichage : d'abord ce qui bloque, puis les conseils, puis ce qui est déjà en ordre. */
export function sortedChecks(s: ReliabilityStatus): Check[] {
  const rank = (c: Check) => (c.ok ? 2 : c.level === 'blocking' ? 0 : 1);
  return checks(s).sort((a, b) => rank(a) - rank(b));
}

export const allBlockingOk = (s: ReliabilityStatus) => checks(s).every((c) => c.ok || c.level !== 'blocking');
