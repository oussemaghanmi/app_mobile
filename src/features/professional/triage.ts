// Tri des patients d'un soignant (tableau de bord) : logique pure, sans accès à la base, testée à part.
// Les seuils servent à ORDONNER la liste et à attirer l'attention ; ce ne sont ni un diagnostic ni une consigne.
// TODO(validation-médicale) : seuils (douleur, selles, observance, humeur, silence) à valider par l'équipe médicale.
import { adherenceOf } from '@/features/medicaments/status';

export const THRESHOLDS = {
  /** Douleur (0–10) à partir de laquelle un relevé récent rend le patient « urgent ». */
  painUrgent: 8,
  /** Douleur à partir de laquelle le patient est « à surveiller ». */
  painWatch: 6,
  /** Selles par jour à partir desquelles le patient est « à surveiller ». */
  stoolsWatch: 6,
  /** Observance sur 7 jours (en %) en dessous de laquelle elle est jugée faible. */
  adherenceLow: 80,
  /** Humeur moyenne (1–5) à partir de laquelle (et en dessous) elle est jugée basse. */
  moodLow: 2,
  /** Nombre de jours sans aucune saisie au-delà duquel le patient est « sans nouvelles ». */
  silentDays: 7,
  /** Un relevé de douleur forte compte comme urgent s'il date de moins de ce nombre de jours. */
  recentDays: 3,
} as const;

export type Level = 'urgent' | 'watch' | 'stable';

/** Raisons affichées (clés i18n `pro.triage.reason.<clé>`). */
export type Reason =
  | 'sos'
  | 'zone_exit'
  | 'checkin_missed'
  | 'pain_high'
  | 'pain'
  | 'stools'
  | 'adherence_low'
  | 'mood_low'
  | 'silent';

export type AlertKind = 'sos' | 'zone_exit' | 'zone_return' | 'checkin_missed';

export interface PanelData {
  symptoms: {
    patient_id: string;
    logged_at: string;
    pain_level: number | null;
    stools_per_day: number | null;
  }[];
  moods: { patient_id: string; day: string; mood: number }[];
  intakes: { patient_id: string; scheduled_at: string; status: 'pending' | 'taken' | 'skipped' }[];
  /** Événements ouverts lisibles (seulement si le patient a autorisé les alertes aux soignants). */
  events: { id: string; patient_id: string; kind: AlertKind; created_at: string }[];
  /** Zones sans coordonnées : seulement le nom et le statut. */
  zones: { patient_id: string; status: 'proposed' | 'active' | 'disabled' }[];
  appointments: { patient_id: string; starts_at: string }[];
  notes: { patient_id: string; created_at: string }[];
}

export interface PatientSummary {
  id: string;
  firstName: string;
  lastName: string;
  level: Level;
  /** Plus le score est élevé, plus le patient remonte dans la liste. */
  score: number;
  reasons: Reason[];
  lastPain: number | null;
  lastStools: number | null;
  /** Observance sur 7 jours (%), null sans prise due. */
  adherence7: number | null;
  /** Humeur moyenne sur 7 jours (1–5), arrondie à 0,1. */
  mood7: number | null;
  /** Dernière saisie du patient (symptôme, humeur ou prise cochée). */
  lastActivity: string | null;
  openAlerts: PanelData['events'];
  activeZones: number;
  proposedZones: number;
  nextAppointment: string | null;
  lastNote: string | null;
}

const DAY = 24 * 3600_000;
const ALERT_SCORE: Record<AlertKind, number> = {
  sos: 1000,
  zone_exit: 800,
  checkin_missed: 600,
  zone_return: 0,
};
const REASON_SCORE: Record<Exclude<Reason, AlertKind>, number> = {
  pain_high: 400,
  pain: 60,
  stools: 50,
  adherence_low: 40,
  mood_low: 30,
  silent: 20,
};
const URGENT_REASONS = new Set<Reason>(['sos', 'zone_exit', 'checkin_missed', 'pain_high']);

const maxDate = (dates: (string | null | undefined)[]) =>
  dates.reduce<string | null>((acc, d) => (d && (!acc || d > acc) ? d : acc), null);

export function summarize(
  patients: { id: string; first_name: string; last_name: string }[],
  data: PanelData,
  now = new Date(),
): PatientSummary[] {
  const t = now.getTime();
  return patients.map((p) => {
    const own = <T extends { patient_id: string }>(rows: T[]) => rows.filter((r) => r.patient_id === p.id);
    const symptoms = own(data.symptoms).sort((a, b) => b.logged_at.localeCompare(a.logged_at));
    const moods = own(data.moods);
    const intakes7 = own(data.intakes).filter((i) => t - new Date(i.scheduled_at).getTime() <= 7 * DAY);
    const openAlerts = own(data.events)
      .filter((e) => e.kind !== 'zone_return')
      .sort((a, b) => ALERT_SCORE[b.kind] - ALERT_SCORE[a.kind] || b.created_at.localeCompare(a.created_at));
    const zones = own(data.zones);
    const upcoming = own(data.appointments)
      .map((a) => a.starts_at)
      .filter((s) => new Date(s).getTime() >= t)
      .sort();

    const reasons: Reason[] = [];
    for (const kind of new Set(openAlerts.map((e) => e.kind))) reasons.push(kind as Reason);

    const recent = symptoms.filter((s) => t - new Date(s.logged_at).getTime() <= THRESHOLDS.recentDays * DAY);
    const recentMaxPain = Math.max(-1, ...recent.map((s) => s.pain_level ?? -1));
    const recentMaxStools = Math.max(-1, ...recent.map((s) => s.stools_per_day ?? -1));
    if (recentMaxPain >= THRESHOLDS.painUrgent) reasons.push('pain_high');
    else if (recentMaxPain >= THRESHOLDS.painWatch) reasons.push('pain');
    if (recentMaxStools >= THRESHOLDS.stoolsWatch) reasons.push('stools');

    const adherence7 = adherenceOf(intakes7, now);
    if (adherence7 !== null && adherence7 < THRESHOLDS.adherenceLow) reasons.push('adherence_low');

    const moods7 = moods.filter((m) => t - new Date(`${m.day}T12:00:00`).getTime() <= 7 * DAY);
    const mood7 = moods7.length
      ? Math.round((10 * moods7.reduce((s, m) => s + m.mood, 0)) / moods7.length) / 10
      : null;
    if (mood7 !== null && mood7 <= THRESHOLDS.moodLow) reasons.push('mood_low');

    const lastActivity = maxDate([
      symptoms[0]?.logged_at,
      ...moods.map((m) => `${m.day}T12:00:00`),
      ...own(data.intakes)
        .filter((i) => i.status === 'taken')
        .map((i) => i.scheduled_at),
    ]);
    if (!lastActivity || t - new Date(lastActivity).getTime() > THRESHOLDS.silentDays * DAY)
      reasons.push('silent');

    const score = reasons.reduce(
      (s, r) =>
        s + (r in ALERT_SCORE ? ALERT_SCORE[r as AlertKind] : REASON_SCORE[r as keyof typeof REASON_SCORE]),
      0,
    );
    const level: Level = reasons.some((r) => URGENT_REASONS.has(r))
      ? 'urgent'
      : reasons.length
        ? 'watch'
        : 'stable';

    return {
      id: p.id,
      firstName: p.first_name,
      lastName: p.last_name,
      level,
      score,
      reasons,
      lastPain: symptoms[0]?.pain_level ?? null,
      lastStools: symptoms[0]?.stools_per_day ?? null,
      adherence7,
      mood7,
      lastActivity,
      openAlerts,
      activeZones: zones.filter((z) => z.status === 'active').length,
      proposedZones: zones.filter((z) => z.status === 'proposed').length,
      nextAppointment: upcoming[0] ?? null,
      lastNote: maxDate(own(data.notes).map((n) => n.created_at)),
    };
  });
}

export type Filter =
  'all' | 'urgent' | 'watch' | 'alerts' | 'adherence' | 'silent' | 'appointments' | 'no_zone';
export type Sort = 'urgency' | 'name' | 'activity' | 'adherence';

export const FILTERS: Filter[] = [
  'all',
  'urgent',
  'watch',
  'alerts',
  'adherence',
  'silent',
  'appointments',
  'no_zone',
];
export const SORTS: Sort[] = ['urgency', 'name', 'activity', 'adherence'];

export function matchesFilter(s: PatientSummary, filter: Filter, now = new Date()): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'urgent':
      return s.level === 'urgent';
    case 'watch':
      return s.level === 'watch';
    case 'alerts':
      return s.openAlerts.length > 0;
    case 'adherence':
      return s.reasons.includes('adherence_low');
    case 'silent':
      return s.reasons.includes('silent');
    case 'appointments':
      return !!s.nextAppointment && new Date(s.nextAppointment).getTime() - now.getTime() <= 7 * DAY;
    case 'no_zone':
      return s.activeZones === 0;
  }
}

/** Recherche sans tenir compte des accents ni de la casse (« amina », « Amîna »…). */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

export function matchesQuery(s: PatientSummary, query: string): boolean {
  const q = fold(query.trim());
  return (
    !q || fold(`${s.firstName} ${s.lastName}`).includes(q) || fold(`${s.lastName} ${s.firstName}`).includes(q)
  );
}

export function sortSummaries(list: PatientSummary[], sort: Sort, locale = 'fr'): PatientSummary[] {
  const byName = (a: PatientSummary, b: PatientSummary) =>
    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, locale);
  const copy = [...list];
  switch (sort) {
    case 'urgency':
      return copy.sort((a, b) => b.score - a.score || byName(a, b));
    case 'name':
      return copy.sort(byName);
    case 'activity':
      // Les plus anciens silences d'abord : ce sont eux qu'il faut relancer.
      return copy.sort((a, b) => (a.lastActivity ?? '').localeCompare(b.lastActivity ?? '') || byName(a, b));
    case 'adherence':
      return copy.sort((a, b) => (a.adherence7 ?? 101) - (b.adherence7 ?? 101) || byName(a, b));
  }
}

export interface PanelStats {
  patients: number;
  urgent: number;
  watch: number;
  openAlerts: number;
  /** Moyenne des observances sur 7 jours connues (%), null si aucune. */
  adherence: number | null;
  appointmentsWeek: number;
  withoutZone: number;
}

export function panelStats(list: PatientSummary[], now = new Date()): PanelStats {
  const known = list.map((s) => s.adherence7).filter((a): a is number => a !== null);
  return {
    patients: list.length,
    urgent: list.filter((s) => s.level === 'urgent').length,
    watch: list.filter((s) => s.level === 'watch').length,
    openAlerts: list.reduce((n, s) => n + s.openAlerts.length, 0),
    adherence: known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : null,
    appointmentsWeek: list.filter((s) => matchesFilter(s, 'appointments', now)).length,
    withoutZone: list.filter((s) => s.activeZones === 0).length,
  };
}

/** Couleur de la bande latérale d'une carte patient selon son niveau. */
export const levelStripe = (level: Level) =>
  level === 'urgent' ? 'border-terracotta-dark' : level === 'watch' ? 'border-terracotta' : 'border-sage';
