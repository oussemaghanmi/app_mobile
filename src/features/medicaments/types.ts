import type { Database } from '@/lib/database.types';

export type Prescription = Database['public']['Tables']['prescriptions']['Row'];
/** Ancienne valeur d'une prescription, archivée par la base avant chaque modification (0029, #208). */
export type PrescriptionVersion = Database['public']['Tables']['prescription_versions']['Row'];

/** Une prescription (en cours ou arrêtée) et ses anciennes versions, la plus récente d'abord. */
export interface PrescriptionHistoryItem {
  current: Prescription;
  versions: PrescriptionVersion[];
}

export type IntakeStatus = Database['public']['Enums']['intake_status'];

export interface Intake {
  id: string;
  scheduled_at: string;
  taken_at: string | null;
  status: IntakeStatus;
  prescription_id: string;
  prescriptions: { medication: string; dosage: string; missed_dose_note?: string | null } | null;
}

/** Statut affiché : une prise « pending » dont l'heure est passée depuis plus de 2 h est « oubliée ». */
export type DisplayStatus = 'taken' | 'skipped' | 'missed' | 'late' | 'upcoming';
