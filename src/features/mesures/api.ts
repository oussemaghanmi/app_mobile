// Accès à Supabase pour les mesures de santé (#122) : seul fichier de la fonctionnalité qui appelle la base.
// La validation réelle est faite par la base (unité du type, nombre de valeurs, date non future : migrations 0015, 0016) ;
// le patient et la source « manual » sont posés par la base et le RLS.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import type { Measurement, MeasurementType, NewMeasurement } from './types';
import type { HealthSource, ImportRow } from './healthImport';

export async function listTypes(): Promise<MeasurementType[]> {
  const rows = unwrap(
    await supabase
      .from('measurement_types')
      .select('code, value_count, units, label, patient_id')
      .order('created_at'),
  );
  return (rows ?? []).map((r) => ({
    code: r.code,
    valueCount: r.value_count === 2 ? 2 : 1,
    units: r.units,
    label: r.label,
    custom: r.patient_id !== null,
  }));
}

type Row = {
  id: string;
  kind: string;
  value_1: number | string;
  value_2: number | string | null;
  unit: string;
  measured_at: string;
  source: string;
};
const toMeasurement = (r: Row): Measurement => ({
  id: r.id,
  kind: r.kind,
  value1: Number(r.value_1),
  value2: r.value_2 === null ? null : Number(r.value_2),
  unit: r.unit,
  measuredAt: r.measured_at,
  source: r.source,
});
const COLUMNS = 'id, kind, value_1, value_2, unit, measured_at, source';

export async function listMeasurements(limit = 50): Promise<Measurement[]> {
  const rows = unwrap(
    await supabase
      .from('health_measurements')
      .select(COLUMNS)
      .order('measured_at', { ascending: false })
      .limit(limit),
  );
  return (rows ?? []).map(toMeasurement);
}

/** Taille maximale d'une réponse : au-delà, les plus anciennes mesures de la période sont laissées de côté. */
export const SERIES_LIMIT = 1000;

/**
 * Mesures des `days` derniers jours pour les graphiques (#123). Sans `patientId` : celles de la personne connectée (le
 * RLS limite déjà aux siennes). Avec `patientId` : celles d'un patient AFFECTÉ, lecture seule (policy hm_select) ; le
 * filtre explicite évite de mélanger d'autres patients si le RLS change.
 */
export async function listMeasurementsSince(days: number, patientId?: string): Promise<Measurement[]> {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  let query = supabase.from('health_measurements').select(COLUMNS).gte('measured_at', since);
  if (patientId) query = query.eq('patient_id', patientId);
  const rows = unwrap(await query.order('measured_at', { ascending: false }).limit(SERIES_LIMIT));
  return (rows ?? []).map(toMeasurement);
}

export async function addMeasurement(m: NewMeasurement): Promise<void> {
  unwrap(
    await supabase.from('health_measurements').insert({
      kind: m.kind,
      value_1: m.value1,
      value_2: m.value2,
      unit: m.unit,
      measured_at: m.measuredAt,
      source: 'manual',
    }),
  );
}

export async function deleteMeasurement(id: string): Promise<void> {
  unwrap(await supabase.from('health_measurements').delete().eq('id', id));
}

/** Références déjà enregistrées pour une source depuis une date (dédoublonnage de l'import, #124). */
export async function existingRefs(source: HealthSource, since: Date): Promise<Set<string>> {
  const rows = unwrap(
    await supabase
      .from('health_measurements')
      .select('source_ref')
      .eq('source', source)
      .gte('measured_at', since.toISOString())
      .not('source_ref', 'is', null),
  );
  return new Set((rows ?? []).map((r) => r.source_ref as string));
}

/** Enregistre les mesures importées (déjà converties et dédoublonnées) ; le patient est posé par la base. */
export async function importRows(rows: ImportRow[]): Promise<number> {
  for (let i = 0; i < rows.length; i += 200) {
    unwrap(await supabase.from('health_measurements').insert(rows.slice(i, i + 200)));
  }
  return rows.length;
}

/** Sources d'import (jamais « manual ») : les mesures saisies à la main ne se suppriment pas par ces fonctions. */
export const IMPORTED_SOURCES = [
  'health_connect',
  'health_kit',
  'ble',
  'screen_scan',
  'file_import',
  'cloud_vendor',
];

/** Nombre de mesures importées par source (celles de la personne : RLS), sources à zéro comprises. */
export async function countImported(): Promise<Record<string, number>> {
  const counts = await Promise.all(
    IMPORTED_SOURCES.map(async (source): Promise<[string, number]> => {
      const res = await supabase
        .from('health_measurements')
        .select('id', { count: 'exact', head: true })
        .eq('source', source);
      if (res.error) throw new Error(res.error.message);
      return [source, res.count ?? 0];
    }),
  );
  return Object.fromEntries(counts);
}

/** Supprime DÉFINITIVEMENT les mesures importées d'une source. Refuse « manual » : une saisie à la main n'est jamais supprimée ici. */
export async function deleteImported(source: string): Promise<void> {
  if (!IMPORTED_SOURCES.includes(source)) throw new Error(`source non importée : ${source}`);
  unwrap(await supabase.from('health_measurements').delete().eq('source', source));
}
