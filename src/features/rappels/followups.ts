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

// Rappel du soir : une notification par jour, identifiants RÉSERVÉS (au-dessus de RESERVED_ABOVE, à côté de
// « Allez-vous bien ? » 2 000 000 001, SOS 101-102, zones 103) : 2 000 000 201 … 2 000 000 214, un par jour à venir.
const EVENING_BASE = 2_000_000_200;
export const EVENING_DAYS = 14;
export const eveningId = (dayOffset: number) => EVENING_BASE + 1 + dayOffset;
export const isEveningId = (id: number) => id > EVENING_BASE && id <= EVENING_BASE + EVENING_DAYS;
/** 21 h : l'exemple d'Amal (« s'il est 21 h et que rien n'est coché »). Réglable ; désactivé par défaut. */
export const DEFAULT_EVENING_MINUTE = 21 * 60;

/** Événement émis quand un réglage ou l'état des prises change : les notifications sont reprogrammées. */
export const FOLLOWUPS_CHANGED = 'croncare:followups-changed';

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
  /** Rappel du soir (désactivé par défaut) : une notification à `eveningMinute` s'il reste des prises à cocher ce jour-là. */
  evening?: boolean;
  /** minutes depuis minuit, heure du téléphone */
  eveningMinute?: number;
}

export interface QuietWindow {
  /** minutes depuis minuit, heure du téléphone */
  start: number | null;
  end: number | null;
}

export interface PlannedNotification {
  id: number;
  kind: 'reminder' | 'followup' | 'evening';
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
  if (settings.evening)
    out.push(...planEvening(intakes, settings.eveningMinute ?? DEFAULT_EVENING_MINUTE, now));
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
  // À heure égale : rappel principal, puis rappel du soir, puis suivi (un suivi ne chasse jamais un rappel plus proche).
  const rank = { reminder: 0, evening: 1, followup: 2 } as const;
  out.sort((a, b) => a.at.getTime() - b.at.getTime() || rank[a.kind] - rank[b.kind]);
  return budget != null && budget >= 0 ? out.slice(0, budget) : out;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * Rappel du soir : pour chaque jour (14 au plus) qui compte au moins une prise EN ATTENTE prévue au plus tard à l'heure du
 * soir, une notification à cette heure, si elle est à venir. Elle ne dit ni quoi prendre ni quoi faire (texte générique,
 * sans nom de médicament sur l'écran verrouillé). Elle est annulée dès que tout est coché (reprogrammation à chaque
 * changement). La plage de silence ne la supprime pas : l'heure est choisie par la personne.
 */
function planEvening(intakes: PendingIntake[], minute: number, now: Date): PlannedNotification[] {
  const today = startOfDay(now).getTime();
  const days = new Map<number, Date>();
  for (const i of intakes) {
    const day = startOfDay(i.at);
    const offset = Math.round((day.getTime() - today) / 86_400_000);
    if (offset < 0 || offset >= EVENING_DAYS) continue;
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute, 0, 0);
    if (i.at <= at && at > now) days.set(offset, at);
  }
  return [...days.entries()].map(([offset, at]) => ({
    id: eveningId(offset),
    kind: 'evening' as const,
    intakeId: '',
    at,
    medication: '',
    dosage: '',
  }));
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
    const minute =
      typeof raw?.eveningMinute === 'number' &&
      Number.isInteger(raw.eveningMinute) &&
      raw.eveningMinute >= 0 &&
      raw.eveningMinute < 1440
        ? raw.eveningMinute
        : DEFAULT_EVENING_MINUTE;
    return {
      enabled: raw?.enabled === true,
      delayMinutes: delay,
      adaptive: raw?.adaptive === true,
      evening: raw?.evening === true,
      eveningMinute: minute,
    };
  } catch {
    return {
      enabled: false,
      delayMinutes: DEFAULT_FOLLOWUP_DELAY,
      adaptive: false,
      evening: false,
      eveningMinute: DEFAULT_EVENING_MINUTE,
    };
  }
}

export function saveFollowUpSettings(s: FollowUpSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // stockage indisponible : le réglage ne survivra pas au redémarrage
  }
}
