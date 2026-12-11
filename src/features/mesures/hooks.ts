import { useAsync } from '@/lib/useAsync';
import * as api from './api';
import { WINDOW_DAYS } from './chart';

export const useTypes = () => useAsync(() => api.listTypes(), []);
export const useMeasurements = () => useAsync(() => api.listMeasurements(), []);

/** Mesures des 30 derniers jours pour les graphiques : les siennes, ou celles d'un patient affecté (soignant). */
export const useMeasurementSeries = (patientId?: string) =>
  useAsync(() => api.listMeasurementsSince(WINDOW_DAYS, patientId), [patientId]);
