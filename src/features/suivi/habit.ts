// « Changement par rapport à votre habitude » (#166, ADR-0019 n° 1) : le calcul est fait dans la base
// (`my_habit_changes`, #165) ; ici, seulement le choix de ce qu'on affiche. Aucune interprétation médicale.
import type { Database } from '@/lib/database.types';

export type HabitRow = Database['public']['Functions']['my_habit_changes']['Returns'][number];

export type HabitVariable = 'pain' | 'stools' | 'mood' | 'adherence';
export type HabitDirection = 'higher' | 'lower';

export interface HabitChange {
  variable: HabitVariable;
  direction: HabitDirection;
  score: number;
  recentMedian: number;
  referenceMedian: number;
  recentDays: number;
  referenceDays: number;
}

/** Ordre d'affichage. */
export const HABIT_VARIABLES: readonly HabitVariable[] = ['pain', 'stools', 'mood', 'adherence'];
/** Un signal n'est montré qu'une fois par semaine : 7 jours calendaires entre deux affichages. */
export const MIN_DAYS_BETWEEN_SIGNALS = 7;

const isVariable = (v: string): v is HabitVariable => (HABIT_VARIABLES as readonly string[]).includes(v);
const isDirection = (d: string): d is HabitDirection => d === 'higher' || d === 'lower';

export function toHabitChange(r: HabitRow): HabitChange | null {
  if (!isVariable(r.variable) || !isDirection(r.direction)) return null;
  return {
    variable: r.variable,
    direction: r.direction,
    score: r.score,
    recentMedian: r.recent_median,
    referenceMedian: r.reference_median,
    recentDays: r.recent_days,
    referenceDays: r.reference_days,
  };
}

/** Vrais signaux seulement, dans l'ordre d'affichage ; une variable ou un sens inconnu est ignoré. */
export function signalsOf(rows: HabitRow[]): HabitChange[] {
  return rows
    .filter((r) => r.is_signal)
    .flatMap((r) => toHabitChange(r) ?? [])
    .sort((a, b) => HABIT_VARIABLES.indexOf(a.variable) - HABIT_VARIABLES.indexOf(b.variable));
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Jours calendaires entre deux dates « AAAA-MM-JJ » (NaN si l'une est illisible). */
export function daysBetween(from: string, to: string): number {
  if (!DAY.test(from) || !DAY.test(to)) return Number.NaN;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * Au plus un signal par semaine : on le montre s'il ne l'a jamais été, le jour même (rechargement, retour sur l'écran),
 * ou 7 jours et plus après. Entre les deux, on le cache. Une date mémorisée dans le futur (horloge reculée) ou illisible
 * ne bloque pas l'affichage pour toujours.
 */
export function weeklyDecision(lastShown: string | null, today: string): 'show' | 'hide' {
  if (lastShown === null) return 'show';
  const d = daysBetween(lastShown, today);
  if (Number.isNaN(d) || d < 0) return 'show';
  return d === 0 || d >= MIN_DAYS_BETWEEN_SIGNALS ? 'show' : 'hide';
}
