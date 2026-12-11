import type { PrescriptionHistoryItem } from '@/features/medicaments/types';
import type { Treatment, TreatmentLists } from './types';

/**
 * Liste « Mes traitements » (#201) : en cours d'abord, puis les anciens (arrêtés, et versions antérieures d'une
 * prescription modifiée). Valeurs **telles qu'enregistrées par le médecin à l'époque** : rien n'est recalculé ni complété.
 * Les écrans du jour (prises, rappels) ne changent pas : ils lisent seulement les prescriptions actives.
 */
export function buildTreatments(history: PrescriptionHistoryItem[]): TreatmentLists {
  const current: Treatment[] = [];
  const past: Treatment[] = [];
  for (const { current: p, versions } of history) {
    const now: Treatment = {
      key: p.id,
      prescriptionId: p.id,
      version: null,
      medication: p.medication,
      dosage: p.dosage,
      timesOfDay: p.times_of_day,
      startDate: p.start_date,
      endDate: p.end_date,
      kind: p.active ? 'current' : 'stopped',
      validFrom: null,
    };
    (p.active ? current : past).push(now);
    for (const v of versions)
      past.push({
        key: `${p.id}.v${v.version}`,
        prescriptionId: p.id,
        version: v.version,
        medication: v.medication,
        dosage: v.dosage,
        timesOfDay: v.times_of_day,
        startDate: v.start_date,
        endDate: v.end_date,
        kind: 'older',
        validFrom: v.valid_from,
      });
  }
  return { current, past };
}

/** Retrouve un traitement par son identifiant d'écran. */
export function findTreatment(lists: TreatmentLists, key: string): Treatment | undefined {
  return [...lists.current, ...lists.past].find((t) => t.key === key);
}

/** Identifiant d'écran → éléments de l'adresse (`<prescription>` ou `<prescription>.v<n>`). */
export const treatmentPath = (key: string) => `/patient/treatments/${key}`;
