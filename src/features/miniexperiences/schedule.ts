// Calendrier d'une mini-expérience (#175) : logique pure, jours calendaires « AAAA-MM-JJ » (heure de Tunis, comme la base).
import type { Condition, Experiment } from './types';

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const diffDays = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const endDateOf = (e: Experiment) => addDays(e.startDate, e.schedule.length * e.periodDays - 1);

export interface Period {
  index: number;
  from: string;
  to: string;
  condition: Condition;
}

export function periodsOf(e: Experiment): Period[] {
  return e.schedule.map((c, index) => ({
    index,
    from: addDays(e.startDate, index * e.periodDays),
    to: addDays(e.startDate, (index + 1) * e.periodDays - 1),
    condition: c === 'A' ? 'with' : 'without',
  }));
}

export type DayState =
  | { kind: 'before'; start: string }
  | { kind: 'during'; condition: Condition; dayNumber: number; washout: boolean }
  | { kind: 'after' };

/** Où en est-on aujourd'hui : avant, pendant (avec ou sans l'habitude, jour de transition ou non), après. */
export function stateOn(e: Experiment, today: string): DayState {
  const offset = diffDays(e.startDate, today);
  if (offset < 0) return { kind: 'before', start: e.startDate };
  if (offset >= e.schedule.length * e.periodDays) return { kind: 'after' };
  const dayIndex = offset % e.periodDays;
  return {
    kind: 'during',
    condition: e.schedule[Math.floor(offset / e.periodDays)] === 'A' ? 'with' : 'without',
    dayNumber: dayIndex + 1,
    washout: dayIndex < e.washoutDays,
  };
}
