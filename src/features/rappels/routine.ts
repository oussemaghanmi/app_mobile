// Délai du suivi adapté à la routine (#205, ADR-0022, second temps) : calcul pur, SUR LE TÉLÉPHONE, à partir des prises
// déjà téléchargées. Aucune donnée n'est envoyée à un serveur ni à un modèle ; aucune dépendance vers un fournisseur.
// Ce que la donnée dit : `taken_at` est l'heure où la personne a COCHÉ, pas celle où elle a pris le médicament.
// On apprend donc quand elle a l'habitude de cocher, rien de plus. Le rappel à l'heure prescrite n'est jamais déplacé.
//
// TODO(validation-médicale) : toutes les valeurs ci-dessous sont des PROPOSITIONS à valider par l'équipe soignante
// (bornes surtout) ; aucune n'est validée.

/** Fenêtre d'apprentissage : 28 jours, comme la référence de « Changement par rapport à votre habitude ». */
export const ROUTINE_WINDOW_DAYS = 28;
/** Démarrage à froid : moins de 7 cochages retenus pour un créneau (une semaine d'une prise quotidienne) → délai fixe. */
export const MIN_SAMPLES = 7;
/**
 * Cochage « très tardif », écarté : plus de 3 heures après l'heure prescrite. Choisi sur les routines simulées
 * (routine.test.ts) : il écarte la personne qui coche le soir les prises du matin, sans écarter une routine régulière
 * qui coche jusqu'à environ 1 h 30 après l'heure.
 */
export const LATE_MINUTES = 180;
/** Bornes du délai calculé (propositions, égales aux délais fixes proposés) : jamais moins de 30 ni plus de 120 min. */
export const MIN_DELAY = 30;
export const MAX_DELAY = 120;
/**
 * Délai = médiane + K × écart absolu médian normalisé (1,4826 × MAD), arrondi aux 5 minutes supérieures : avec K = 2,
 * le suivi part après environ 97 % des cochages habituels d'une routine régulière (loi normale), donc rarement juste
 * avant un cochage qui allait venir.
 */
export const K = 2;

export interface CheckSample {
  /** créneau : une prescription à une heure donnée (voir slotKey) */
  slot: string;
  scheduledAt: Date;
  takenAt: Date;
}

export const slotKey = (prescriptionId: string, scheduledAt: Date) =>
  `${prescriptionId}@${String(scheduledAt.getHours()).padStart(2, '0')}:${String(scheduledAt.getMinutes()).padStart(2, '0')}`;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface SlotRoutine {
  slot: string;
  /** cochages retenus après les exclusions */
  samples: number;
  /** médiane du délai de cochage (minutes), null au démarrage à froid */
  medianMinutes: number | null;
  /** délai du suivi utilisé (minutes) */
  delayMinutes: number;
  /** true : assez de données ; false : délai fixe de la personne */
  adapted: boolean;
  excludedLate: number;
  excludedGrouped: number;
}

/**
 * Délai du suivi par créneau. Exclusions : cochages très tardifs (> LATE_MINUTES) et cochages GROUPÉS (au moins deux
 * prises cochées dans la même minute : rattrapage, pas une routine). Un cochage avant l'heure compte pour 0 minute.
 */
export function routineDelays(
  samples: CheckSample[],
  fixedDelay: number,
  now: Date,
): Map<string, SlotRoutine> {
  const since = now.getTime() - ROUTINE_WINDOW_DAYS * 24 * 3600_000;
  const recent = samples.filter(
    (s) => s.scheduledAt.getTime() >= since && s.takenAt.getTime() <= now.getTime(),
  );
  const perMinute = new Map<number, number>();
  for (const s of recent) {
    const minute = Math.floor(s.takenAt.getTime() / 60_000);
    perMinute.set(minute, (perMinute.get(minute) ?? 0) + 1);
  }
  const bySlot = new Map<string, { delays: number[]; late: number; grouped: number }>();
  for (const s of recent) {
    const entry = bySlot.get(s.slot) ?? { delays: [], late: 0, grouped: 0 };
    bySlot.set(s.slot, entry);
    const delay = Math.max(0, (s.takenAt.getTime() - s.scheduledAt.getTime()) / 60_000);
    if ((perMinute.get(Math.floor(s.takenAt.getTime() / 60_000)) ?? 0) >= 2) entry.grouped += 1;
    else if (delay > LATE_MINUTES) entry.late += 1;
    else entry.delays.push(delay);
  }
  const out = new Map<string, SlotRoutine>();
  for (const [slot, e] of bySlot) {
    const base = { slot, samples: e.delays.length, excludedLate: e.late, excludedGrouped: e.grouped };
    if (e.delays.length < MIN_SAMPLES) {
      out.set(slot, { ...base, medianMinutes: null, delayMinutes: fixedDelay, adapted: false });
      continue;
    }
    const med = median(e.delays);
    const mad = median(e.delays.map((d) => Math.abs(d - med)));
    const raw = Math.ceil((med + K * 1.4826 * mad) / 5) * 5;
    out.set(slot, {
      ...base,
      medianMinutes: Math.round(med),
      delayMinutes: Math.min(MAX_DELAY, Math.max(MIN_DELAY, raw)),
      adapted: true,
    });
  }
  return out;
}

// ---------- Compteurs locaux (#205) : ce que l'adaptation change, sans rien envoyer ----------
// On garde sur le téléphone l'heure de chaque suivi programmé ; on compare ensuite avec l'heure de cochage.

const LOG_KEY = 'croncare.followUpLog';
const LOG_MAX = 500;

export interface FollowUpLogEntry {
  intakeId: string;
  /** heure du suivi (ms) */
  at: number;
}

export function readFollowUpLog(): FollowUpLogEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as FollowUpLogEntry[];
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

/** Ajoute ou met à jour l'heure prévue des suivis (une entrée par prise), en ne gardant que les 28 derniers jours. */
export function recordFollowUps(planned: { intakeId: string; at: Date }[], now: Date): void {
  const since = now.getTime() - ROUTINE_WINDOW_DAYS * 24 * 3600_000;
  const byIntake = new Map(
    readFollowUpLog()
      .filter((e) => e.at >= since)
      .map((e) => [e.intakeId, e]),
  );
  for (const p of planned) byIntake.set(p.intakeId, { intakeId: p.intakeId, at: p.at.getTime() });
  const entries = [...byIntake.values()].sort((a, b) => a.at - b.at).slice(-LOG_MAX);
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(entries));
  } catch {
    // stockage indisponible : pas de compteurs
  }
}

export interface FollowUpStats {
  /** suivis dont l'heure est passée alors que la prise n'était pas cochée */
  sent: number;
  /** parmi eux, prises cochées dans les 30 minutes suivantes */
  checkedWithin30: number;
}

export function followUpStats(
  log: FollowUpLogEntry[],
  takenAt: Map<string, Date | null>,
  now: Date,
): FollowUpStats {
  let sent = 0;
  let checkedWithin30 = 0;
  for (const e of log) {
    if (e.at > now.getTime() || !takenAt.has(e.intakeId)) continue;
    const t = takenAt.get(e.intakeId);
    if (t && t.getTime() <= e.at) continue; // cochée avant : suivi annulé, jamais envoyé
    sent += 1;
    if (t && t.getTime() - e.at <= 30 * 60_000) checkedWithin30 += 1;
  }
  return { sent, checkedWithin30 };
}
