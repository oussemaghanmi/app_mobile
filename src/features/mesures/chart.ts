// Séries de mesures pour les graphiques (#123) : fonctions pures, sans interprétation (aucun seuil, aucune zone « normale »,
// règle 7 de CLAUDE.md). Chaque point est une VRAIE mesure reçue ; seule agrégation : la moyenne par jour quand les mesures
// sont trop nombreuses pour être lisibles, et elle est signalée à la personne (`aggregated`).
import { dayKey } from '@/features/medicaments/status';
import type { Measurement } from './types';

export const WINDOW_DAYS = 30;
/** Au-delà, une marque par mesure n'est plus lisible : moyenne par jour. */
export const MAX_POINTS = 60;
const DAY_MS = 86400_000;

export interface SeriesPoint {
  id: string;
  /** Instant de la mesure (ms) ; milieu du jour pour une moyenne par jour. */
  t: number;
  v1: number;
  v2: number | null;
  /** Source de la mesure ; « several » = moyenne de mesures de sources différentes. */
  source: string;
  /** Nombre de mesures moyennées (absent pour une mesure seule). */
  count?: number;
}

export interface Series {
  points: SeriesPoint[];
  aggregated: boolean;
  /** Fenêtre affichée (ms) : le même axe du temps pour toutes les courbes. */
  start: number;
  end: number;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Moyenne par jour calendaire (fuseau de l'appareil), du plus ancien au plus récent. */
export function aggregateDaily(points: SeriesPoint[]): SeriesPoint[] {
  const byDay = new Map<string, SeriesPoint[]>();
  for (const p of points) {
    const k = dayKey(new Date(p.t));
    byDay.set(k, [...(byDay.get(k) ?? []), p]);
  }
  return [...byDay.values()].map((group) => {
    const noon = new Date(group[0].t);
    noon.setHours(12, 0, 0, 0);
    const sources = new Set(group.map((g) => g.source));
    const second = group.filter((g) => g.v2 !== null);
    return {
      id: `day-${dayKey(noon)}`,
      t: noon.getTime(),
      v1: round1(group.reduce((a, g) => a + g.v1, 0) / group.length),
      v2: second.length ? round1(second.reduce((a, g) => a + (g.v2 as number), 0) / second.length) : null,
      source: sources.size === 1 ? group[0].source : 'several',
      count: group.length,
    };
  });
}

/** Mesures d'un type (et, pour la glycémie, d'une unité) des 30 derniers jours. Le futur est ignoré. */
export function buildSeries(
  rows: Measurement[],
  kind: string,
  now: Date,
  options: { unit?: string } = {},
): Series {
  const end = now.getTime();
  const start = end - WINDOW_DAYS * DAY_MS;
  const points = rows
    .filter((r) => r.kind === kind && (options.unit === undefined || r.unit === options.unit))
    .map((r) => ({
      id: r.id,
      t: new Date(r.measuredAt).getTime(),
      v1: r.value1,
      v2: r.value2,
      source: r.source,
    }))
    .filter((p) => p.t >= start && p.t <= end)
    .sort((a, b) => a.t - b.t);
  const aggregated = points.length > MAX_POINTS;
  return { points: aggregated ? aggregateDaily(points) : points, aggregated, start, end };
}

/** Unités présentes pour la glycémie (mg/dL et mmol/L ne se mélangent jamais sur un même axe). */
export const glucoseUnits = (rows: Measurement[]): string[] =>
  [...new Set(rows.filter((r) => r.kind === 'blood_glucose').map((r) => r.unit))].sort();

/** Bornes de l'axe vertical : valeurs extrêmes avec une marge de 10 %, jamais sous zéro ; aucun seuil médical. */
export function scaleOf(values: number[]): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 1 };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = hi === lo ? Math.max(1, Math.abs(hi) * 0.1) : (hi - lo) * 0.1;
  return { min: Math.max(0, lo - pad), max: hi + pad };
}
