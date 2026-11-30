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

export async function listMeasurements(limit = 50): Promise<Measurement[]> {
  const rows = unwrap(
    await supabase
      .from('health_measurements')
      .select('id, kind, value_1, value_2, unit, measured_at, source')
      .order('measured_at', { ascending: false })
      .limit(limit),
  );
  return (rows ?? []).map((r) => ({
    id: r.id,
    kind: r.kind,
    value1: Number(r.value_1),
    value2: r.value_2 === null ? null : Number(r.value_2),
    unit: r.unit,
    measuredAt: r.measured_at,
    source: r.source,
  }));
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
