// Rappels de suivi de prise (#204, ADR-0022, premier temps : règle fixe, PAS de l'IA). Logique pure.
// Pour chaque prise en attente : le rappel à l'heure prescrite (inchangé) et, si la personne l'a activé, un suivi
// « Avez-vous pris … ? » à heure prescrite + délai choisi, annulé dès que la prise est cochée.
import { inQuietWindow } from '@/features/verification/schedule';

/** Délais proposés (minutes) : réglage de confort, pas une consigne médicale. 60 par défaut (proposition d'Amal). */
export const FOLLOWUP_DELAYS = [30, 60, 90, 120] as const;
export type FollowUpDelay = (typeof FOLLOWUP_DELAYS)[number];
export const DEFAULT_FOLLOWUP_DELAY: FollowUpDelay = 60;
/** « Pas encore » : au plus un nouveau suivi par prise, puis plus rien. */
export const MAX_FOLLOWUP_ATTEMPTS = 2;

// ---------- Identifiants de notification (int32 positifs, sans collision) ----------
// 1 … 1 000 000 000              rappels à l'heure prescrite
// 1 000 000 001 … 2 000 000 000  suivis
// > 2 000 000 000                réservés : « Allez-vous bien ? » (2 000 000 001), SOS (2 000 000 101, 102),
//                                sortie de zone (2 000 000 103)
const RANGE = 1_000_000_000;
export const RESERVED_ABOVE = 2 * RANGE;

function hash(uuid: string): number {
  let h = 0;
  for (let i = 0; i < uuid.length; i++) h = (Math.imul(31, h) + uuid.charCodeAt(i)) | 0;
  return Math.abs(h) % RANGE;
}
export const reminderId = (uuid: string) => hash(uuid) + 1;
export const followUpId = (uuid: string) => hash(uuid) + 1 + RANGE;
export const isFollowUpId = (id: number) => id > RANGE && id <= RESERVED_ABOVE;
export const isReservedId = (id: number) => id > RESERVED_ABOVE;

export interface PendingIntake {
  intakeId: string;
  at: Date;
  medication: string;
  dosage: string;
}

export interface FollowUpSettings {
  enabled: boolean;
  delayMinutes: FollowUpDelay;
  /** « Adapter à ma routine » (#205), désactivé par défaut */
  adaptive?: boolean;
}

export interface QuietWindow {
  /** minutes depuis minuit, heure du téléphone */
  start: number | null;
  end: number | null;
}

export interface PlannedNotification {
  id: number;
  kind: 'reminder' | 'followup';
  intakeId: string;
  at: Date;
  medication: string;
  dosage: string;
  attempt?: number;
}

const minuteOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * Notifications à programmer, dans l'ordre chronologique.
 * - Un suivi qui tomberait dans la plage de silence est SUPPRIMÉ (pas reporté : redemander le matin une prise du soir
 *   prête à confusion). Choix à confirmer par Amal (#204). Le rappel principal n'est jamais modifié.
 * - `budget` (iOS : 64 notifications programmées au plus) : on garde les plus proches dans le temps ; à heure égale,
 *   le rappel principal passe avant le suivi. Un suivi ne peut donc jamais chasser un rappel plus proche.
 */
export function planNotifications(
  intakes: PendingIntake[],
  settings: FollowUpSettings,
  options: {
    now: Date;
    quiet?: QuietWindow;
    budget?: number | null;
    /** délai adapté par prise (#205) ; à défaut, le délai fixe de la personne */
    delayFor?: (intakeId: string) => number;
  },
): PlannedNotification[] {
  const { now, quiet, budget, delayFor } = options;
  const out: PlannedNotification[] = [];
  for (const i of intakes) {
    if (i.at > now) {
      out.push({
        id: reminderId(i.intakeId),
        kind: 'reminder',
        intakeId: i.intakeId,
        at: i.at,
        medication: i.medication,
        dosage: i.dosage,
      });
    }
    if (!settings.enabled) continue;
    const at = new Date(i.at.getTime() + (delayFor?.(i.intakeId) ?? settings.delayMinutes) * 60_000);
    if (at <= now) continue;
    if (quiet && inQuietWindow(minuteOfDay(at), quiet.start, quiet.end)) continue;
    out.push({
      id: followUpId(i.intakeId),
      kind: 'followup',
      intakeId: i.intakeId,
      at,
      medication: i.medication,
      dosage: i.dosage,
      attempt: 1,
    });
  }
  out.sort(
    (a, b) => a.at.getTime() - b.at.getTime() || (a.kind === b.kind ? 0 : a.kind === 'reminder' ? -1 : 1),
  );
  return budget != null && budget >= 0 ? out.slice(0, budget) : out;
}

/**
 * « Pas encore » sur un suivi : un seul nouveau suivi, après le même délai, hors plage de silence ; sinon rien.
 */
export function nextFollowUp(
  current: { intakeId: string; attempt: number; medication: string; dosage: string },
  settings: FollowUpSettings,
  options: { now: Date; quiet?: QuietWindow },
): PlannedNotification | null {
  if (!settings.enabled || current.attempt >= MAX_FOLLOWUP_ATTEMPTS) return null;
  const at = new Date(options.now.getTime() + settings.delayMinutes * 60_000);
  if (options.quiet && inQuietWindow(minuteOfDay(at), options.quiet.start, options.quiet.end)) return null;
  return {
    id: followUpId(current.intakeId),
    kind: 'followup',
    intakeId: current.intakeId,
    at,
    medication: current.medication,
    dosage: current.dosage,
    attempt: current.attempt + 1,
  };
}

// ---------- Réglage, gardé sur le téléphone (les notifications sont locales) ----------
const KEY = 'croncare.followUps';

export function readFollowUpSettings(): FollowUpSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<FollowUpSettings> | null;
    const delay = FOLLOWUP_DELAYS.find((d) => d === raw?.delayMinutes) ?? DEFAULT_FOLLOWUP_DELAY;
    return { enabled: raw?.enabled === true, delayMinutes: delay, adaptive: raw?.adaptive === true };
  } catch {
    return { enabled: false, delayMinutes: DEFAULT_FOLLOWUP_DELAY, adaptive: false };
  }
}

export function saveFollowUpSettings(s: FollowUpSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // stockage indisponible : le réglage ne survivra pas au redémarrage
  }
}
