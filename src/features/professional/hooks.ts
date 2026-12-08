import { useAsync } from '@/lib/useAsync';
import { dayKey } from '@/features/medicaments/status';
import * as api from './api';

export function useAssignedPatients(professionalId: string | undefined) {
  return useAsync(
    () => (professionalId ? api.fetchAssignedPatients(professionalId) : Promise.resolve([])),
    [professionalId],
  );
}

const daysAgo = (n: number) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
};

/** Toutes les données de la fiche patient (30 derniers jours pour l'humeur et l'observance). */
export function usePatientRecord(patientId: string) {
  const since = daysAgo(29);
  const tomorrow = daysAgo(-1);
  return {
    patient: useAsync(() => api.fetchPatient(patientId), [patientId]),
    moods: useAsync(() => api.fetchMoods(patientId, dayKey(since)), [patientId]),
    symptoms: useAsync(() => api.fetchSymptoms(patientId), [patientId]),
    intakes: useAsync(() => api.fetchIntakes(patientId, since, tomorrow), [patientId]),
    prescriptions: useAsync(() => api.fetchPrescriptions(patientId), [patientId]),
    notes: useAsync(() => api.fetchNursingNotes(patientId), [patientId]),
    appointments: useAsync(() => api.fetchAppointments(patientId, daysAgo(0)), [patientId]),
  };
}

/** Tableau de bord : patients affectés + données agrégées pour le tri (une requête par table). */
export function usePanel(professionalId: string | undefined) {
  return useAsync(async () => {
    if (!professionalId) return { patients: [], data: await api.fetchPanel([]) };
    const patients = await api.fetchAssignedPatients(professionalId);
    return { patients, data: await api.fetchPanel(patients.map((p) => p.id)) };
  }, [professionalId]);
}

/** Agenda : rendez-vous des patients affectés sur 14 jours, avec le nom du patient. */
export function useAgenda(professionalId: string | undefined) {
  return useAsync(async () => {
    if (!professionalId) return [];
    const patients = await api.fetchAssignedPatients(professionalId);
    const byId = new Map(patients.map((p) => [p.id, p]));
    const list = await api.fetchAgenda(patients.map((p) => p.id));
    return list.map((a) => ({ ...a, patient: byId.get(a.patient_id) ?? null }));
  }, [professionalId]);
}

export function useOpenAlerts(patientId: string, me: string | undefined) {
  return useAsync(() => (me ? api.fetchOpenAlerts(patientId, me) : Promise.resolve([])), [patientId, me]);
}
