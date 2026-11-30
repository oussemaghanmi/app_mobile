import { useMemo } from 'react';
import { useAsync } from '@/lib/useAsync';
import { fetchPrescriptionHistory } from '@/features/medicaments/api';
import { noticeAvailability } from './api';
import { buildTreatments } from './list';
import type { TreatmentLists } from './types';

/** Traitements de la personne (en cours et anciens) : viennent de la base, pas du modèle. */
export function useTreatments(patientId: string | undefined) {
  const state = useAsync(
    async () => buildTreatments(patientId ? await fetchPrescriptionHistory(patientId) : []),
    [patientId],
  );
  return state;
}

/** Notice disponible ou non, par traitement (lecture de la base documentaire, sans modèle). */
export function useNoticeAvailability(lists: TreatmentLists | undefined) {
  const all = useMemo(() => (lists ? [...lists.current, ...lists.past] : []), [lists]);
  return useAsync(() => noticeAvailability(all), [all]);
}
