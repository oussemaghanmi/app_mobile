import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { toTunisDate } from '@/lib/dates';
import type { Intake, Prescription, PrescriptionHistoryItem } from './types';

/** Nombre de jours de prises générés à l'avance (et couverts par les rappels). */
export const INTAKE_HORIZON_DAYS = 7;

/** Crée les prises à venir du patient connecté (idempotent, côté base). Renvoie le nombre créé. */
export async function generateIntakes(days = INTAKE_HORIZON_DAYS): Promise<number> {
  return unwrap(await supabase.rpc('generate_intakes', { p_days: days })) ?? 0;
}

/** Coche une prise comme prise maintenant (RLS : seulement les prises du patient connecté). */
export async function markIntakeTaken(intakeId: string): Promise<void> {
  unwrap(
    await supabase
      .from('medication_intakes')
      .update({ status: 'taken', taken_at: new Date().toISOString() })
      .eq('id', intakeId),
  );
}

const INTAKE_COLUMNS =
  'id, scheduled_at, taken_at, status, prescription_id, prescriptions(medication, dosage, missed_dose_note)';

/** Prescriptions actives du patient connecté (lecture seule pour le patient : RLS). */
export async function fetchActivePrescriptions(): Promise<Prescription[]> {
  return (
    unwrap(
      await supabase
        .from('prescriptions')
        .select('*')
        .eq('active', true)
        .order('created_at', { ascending: false }),
    ) ?? []
  );
}

/**
 * Toutes les prescriptions du patient, **arrêtées comprises**, avec leurs anciennes versions (0027, #208) :
 * le patient peut relire ses ordonnances passées. Les écrans du jour restent limités aux prescriptions actives.
 */
export async function fetchPrescriptionHistory(patientId: string): Promise<PrescriptionHistoryItem[]> {
  const rows =
    unwrap(
      await supabase
        .from('prescriptions')
        .select('*, prescription_versions(*)')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false }),
    ) ?? [];
  return rows.map(({ prescription_versions, ...current }) => ({
    current,
    versions: [...prescription_versions].sort((a, b) => b.version - a.version),
  }));
}

/** Prises du patient connecté entre deux instants (bornes ISO, fin exclue). */
export async function fetchIntakesBetween(from: Date, to: Date): Promise<Intake[]> {
  return (
    unwrap(
      await supabase
        .from('medication_intakes')
        .select(INTAKE_COLUMNS)
        .gte('scheduled_at', from.toISOString())
        .lt('scheduled_at', to.toISOString())
        .order('scheduled_at'),
    ) ?? []
  );
}

/** Observance (%) du mois donné pour le patient connecté. */
export async function fetchAdherence(month = new Date()): Promise<number> {
  return unwrap(await supabase.rpc('monthly_adherence', { p_month: toTunisDate(month) })) ?? 0;
}
