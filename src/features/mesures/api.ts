// Accès à Supabase pour les mesures de santé (#122) : seul fichier de la fonctionnalité qui appelle la base.
// La validation réelle est faite par la base (unité du type, nombre de valeurs, date non future : migrations 0015, 0016) ;
// le patient et la source « manual » sont posés par la base et le RLS.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import type { Json } from '@/lib/database.types';
import type { HealthStoreSource, ImportRow } from './health-store';
import type { Measurement, MeasurementType, NewMeasurement } from './types';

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

// ---------- Magasin de santé du téléphone (#124, migration 0033) ----------
// La connexion (ligne health_devices de connexion 'health_connect' ou 'health_kit') EST le consentement (ADR-0014).

export interface StoreConnection {
  id: string;
  /** Date du consentement. */
  createdAt: string;
  lastSyncAt: string | null;
}

export async function getStoreConnection(source: HealthStoreSource): Promise<StoreConnection | null> {
  const row = unwrap(
    await supabase
      .from('health_devices')
      .select('id, created_at, last_sync_at')
      .eq('connection', source)
      .maybeSingle(),
  );
  return row ? { id: row.id, createdAt: row.created_at, lastSyncAt: row.last_sync_at } : null;
}

/** Consentement explicite de la personne : crée la connexion (une seule par magasin, contrainte en base). */
export async function connectStore(source: HealthStoreSource, displayName: string): Promise<void> {
  unwrap(await supabase.from('health_devices').insert({ display_name: displayName, connection: source }));
}

/** Retrait du consentement : la base refuse tout import ensuite ; les mesures déjà importées restent. */
export async function disconnectStore(source: HealthStoreSource): Promise<void> {
  unwrap(await supabase.from('health_devices').delete().eq('connection', source));
}

/** Envoie un lot (500 lignes au plus) ; renvoie le nombre de mesures nouvelles (les doublons sont ignorés). */
export async function importMeasurements(source: HealthStoreSource, rows: ImportRow[]): Promise<number> {
  const n = unwrap(
    await supabase.rpc('import_health_measurements', { p_source: source, p_rows: rows as unknown as Json }),
  );
  return n ?? 0;
}
