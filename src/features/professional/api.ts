import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import type {
  Appointment,
  AppointmentInput,
  AssignedPatient,
  MoodLog,
  NursingNote,
  PatientIntake,
  PrescriptionInput,
  PrescriptionWithAuthor,
  SymptomLog,
} from './types';
import type { AlertKind, PanelData } from './triage';

// Toutes ces lectures sont filtrées par RLS : un soignant n'obtient que ses patients affectés.
// Le journal privé (private_journal) n'est JAMAIS interrogé ici.

/** Patients affectés au soignant connecté (RLS : `care_assignments` + `profiles`). */
export async function fetchAssignedPatients(professionalId: string): Promise<AssignedPatient[]> {
  const rows = unwrap(
    await supabase
      .from('care_assignments')
      .select('patient:profiles!care_assignments_patient_id_fkey(id, first_name, last_name)')
      .eq('professional_id', professionalId),
  );
  return (rows ?? []).map((r) => r.patient).filter((p): p is AssignedPatient => p !== null);
}

const isoDaysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600_000).toISOString();

/**
 * Données du tableau de bord pour tous les patients affectés, en quelques requêtes groupées (RLS : seuls les patients
 * affectés). Les zones sont lues SANS leurs coordonnées ; les alertes ne remontent que si le patient a autorisé les
 * alertes aux soignants (can_receive_alerts). Jamais le journal privé.
 */
export async function fetchPanel(patientIds: string[]): Promise<PanelData> {
  if (!patientIds.length)
    return { symptoms: [], moods: [], intakes: [], events: [], zones: [], appointments: [], notes: [] };
  const since14 = isoDaysAgo(14);
  const [symptoms, moods, intakes, events, zones, appointments, notes] = await Promise.all([
    supabase
      .from('symptom_logs')
      .select('patient_id, logged_at, pain_level, stools_per_day')
      .in('patient_id', patientIds)
      .gte('logged_at', since14),
    supabase
      .from('mood_logs')
      .select('patient_id, day, mood')
      .in('patient_id', patientIds)
      .gte('day', since14.slice(0, 10)),
    supabase
      .from('medication_intakes')
      .select('patient_id, scheduled_at, status')
      .in('patient_id', patientIds)
      .gte('scheduled_at', isoDaysAgo(7))
      .lte('scheduled_at', new Date().toISOString()),
    supabase
      .from('safety_events')
      .select('id, patient_id, kind, created_at')
      .in('patient_id', patientIds)
      .eq('status', 'open'),
    supabase.from('safe_zones').select('patient_id, status').in('patient_id', patientIds),
    supabase
      .from('appointments')
      .select('patient_id, starts_at')
      .in('patient_id', patientIds)
      .gte('starts_at', new Date().toISOString()),
    supabase
      .from('nursing_notes')
      .select('patient_id, created_at')
      .in('patient_id', patientIds)
      .gte('created_at', isoDaysAgo(90)),
  ]);
  return {
    symptoms: unwrap(symptoms) ?? [],
    moods: unwrap(moods) ?? [],
    intakes: unwrap(intakes) ?? [],
    events: (unwrap(events) ?? []).map((e) => ({ ...e, kind: e.kind as AlertKind })),
    zones: (unwrap(zones) ?? []).map((z) => ({
      ...z,
      status: z.status as PanelData['zones'][number]['status'],
    })),
    appointments: unwrap(appointments) ?? [],
    notes: unwrap(notes) ?? [],
  };
}

/** Rendez-vous des patients affectés sur les `days` prochains jours (agenda du soignant). */
export async function fetchAgenda(patientIds: string[], days = 14): Promise<Appointment[]> {
  if (!patientIds.length) return [];
  return (
    unwrap(
      await supabase
        .from('appointments')
        .select('*')
        .in('patient_id', patientIds)
        .gte('starts_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString())
        .lt('starts_at', new Date(Date.now() + days * 24 * 3600_000).toISOString())
        .order('starts_at'),
    ) ?? []
  );
}

export interface OpenAlert {
  id: string;
  kind: AlertKind;
  createdAt: string;
  zoneName: string | null;
  /** Pris en compte par le soignant connecté. */
  ackedByMe: boolean;
  /** Dernière position partagée (seulement si le patient y a consenti, effacée à la fermeture de l'alerte). */
  lastPosition: { lat: number; lng: number; accuracyM: number | null; recordedAt: string } | null;
}

/** Alertes ouvertes d'un patient (RLS : seulement si le patient a autorisé les alertes aux soignants). */
export async function fetchOpenAlerts(patientId: string, me: string): Promise<OpenAlert[]> {
  const events =
    unwrap(
      await supabase
        .from('safety_events')
        .select('id, kind, created_at, zone:safe_zones(name)')
        .eq('patient_id', patientId)
        .eq('status', 'open')
        .neq('kind', 'zone_return')
        .order('created_at', { ascending: false }),
    ) ?? [];
  if (!events.length) return [];
  const ids = events.map((e) => e.id);
  const [acks, positions] = await Promise.all([
    supabase.from('safety_event_acks').select('event_id').in('event_id', ids).eq('member_id', me),
    supabase
      .from('live_locations')
      .select('event_id, lat, lng, accuracy_m, recorded_at')
      .in('event_id', ids)
      .order('recorded_at', { ascending: false })
      .limit(50),
  ]);
  const acked = new Set((unwrap(acks) ?? []).map((a) => a.event_id));
  const pos = unwrap(positions) ?? [];
  return events.map((e) => {
    const p = pos.find((l) => l.event_id === e.id);
    return {
      id: e.id,
      kind: e.kind as AlertKind,
      createdAt: e.created_at,
      zoneName: e.zone?.name ?? null,
      ackedByMe: acked.has(e.id),
      lastPosition: p
        ? { lat: Number(p.lat), lng: Number(p.lng), accuracyM: p.accuracy_m, recordedAt: p.recorded_at }
        : null,
    };
  });
}

/** « Pris en compte » : prévient les autres destinataires sans rien modifier de l'alerte (RLS sea_insert). */
export async function ackAlert(eventId: string): Promise<void> {
  const { error } = await supabase.from('safety_event_acks').insert({ event_id: eventId });
  // Déjà pris en compte (clé primaire) : rien à faire.
  if (error && error.code !== '23505') throw new ApiError(error.message, error.code);
}

export async function fetchPatient(id: string): Promise<AssignedPatient | null> {
  return unwrap(
    await supabase.from('profiles').select('id, first_name, last_name').eq('id', id).maybeSingle(),
  );
}

export async function fetchMoods(patientId: string, since: string): Promise<MoodLog[]> {
  return (
    unwrap(
      await supabase
        .from('mood_logs')
        .select('day, mood')
        .eq('patient_id', patientId)
        .gte('day', since)
        .order('day'),
    ) ?? []
  );
}

export async function fetchSymptoms(patientId: string, limit = 20): Promise<SymptomLog[]> {
  return (
    unwrap(
      await supabase
        .from('symptom_logs')
        .select('*')
        .eq('patient_id', patientId)
        .order('logged_at', { ascending: false })
        .limit(limit),
    ) ?? []
  );
}

export async function fetchIntakes(patientId: string, from: Date, to: Date): Promise<PatientIntake[]> {
  return (
    unwrap(
      await supabase
        .from('medication_intakes')
        .select('id, scheduled_at, taken_at, status, prescription_id, prescriptions(medication, dosage)')
        .eq('patient_id', patientId)
        .gte('scheduled_at', from.toISOString())
        .lt('scheduled_at', to.toISOString())
        .order('scheduled_at'),
    ) ?? []
  );
}

export async function fetchPrescriptions(patientId: string): Promise<PrescriptionWithAuthor[]> {
  return (
    unwrap(
      await supabase
        .from('prescriptions')
        .select('*, author:profiles!prescriptions_prescribed_by_fkey(first_name, last_name)')
        .eq('patient_id', patientId)
        .order('active', { ascending: false })
        .order('created_at', { ascending: false }),
    ) ?? []
  );
}

export async function fetchNursingNotes(patientId: string): Promise<NursingNote[]> {
  return (
    unwrap(
      await supabase
        .from('nursing_notes')
        .select('*, author:profiles!nursing_notes_nurse_id_fkey(first_name, last_name)')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false }),
    ) ?? []
  );
}

export async function fetchAppointments(patientId: string, from: Date): Promise<Appointment[]> {
  return (
    unwrap(
      await supabase
        .from('appointments')
        .select('*')
        .eq('patient_id', patientId)
        .gte('starts_at', from.toISOString())
        .order('starts_at'),
    ) ?? []
  );
}

export async function createAppointment(patientId: string, input: AppointmentInput): Promise<void> {
  unwrap(
    await supabase.from('appointments').insert({
      patient_id: patientId,
      starts_at: new Date(input.starts_at).toISOString(),
      duration_minutes: input.duration_minutes,
      location: input.location.trim() || null,
      notes: input.notes.trim() || null,
    }),
  );
}

export async function deleteAppointment(id: string): Promise<void> {
  unwrap(await supabase.from('appointments').delete().eq('id', id));
}

const toRow = (input: PrescriptionInput) => ({
  medication: input.medication.trim(),
  dosage: input.dosage.trim(),
  times_of_day: [...new Set(input.times_of_day.filter(Boolean))].sort(),
  start_date: input.start_date,
  end_date: input.end_date || null,
  // La base refuse une note vide : pas de consigne = null. Le texte est envoyé tel quel (jamais reformulé).
  missed_dose_note: input.missed_dose_note.trim() || null,
  // Lien du glossaire : seulement s'il est fourni ; la base aligne le nom et retire le lien si le nom change (0032).
  ...(input.glossary_id !== undefined ? { glossary_id: input.glossary_id } : {}),
});

/** RLS : seul un médecin affecté peut prescrire, en son nom (`prescribed_by = auth.uid()`). */
export async function createPrescription(patientId: string, doctorId: string, input: PrescriptionInput) {
  unwrap(
    await supabase
      .from('prescriptions')
      .insert({ ...toRow(input), patient_id: patientId, prescribed_by: doctorId }),
  );
}

export async function updatePrescription(id: string, input: PrescriptionInput) {
  unwrap(await supabase.from('prescriptions').update(toRow(input)).eq('id', id));
}

/** Arrêt (ou reprise) : on ne supprime jamais une prescription, pour garder l'historique. */
export async function setPrescriptionActive(id: string, active: boolean) {
  unwrap(await supabase.from('prescriptions').update({ active }).eq('id', id));
}

/** RLS : seul un infirmier affecté peut écrire, en son nom. Les observations ne sont pas modifiables. */
export async function createNursingNote(patientId: string, nurseId: string, content: string) {
  unwrap(
    await supabase
      .from('nursing_notes')
      .insert({ patient_id: patientId, nurse_id: nurseId, content: content.trim() }),
  );
}

/** Une suggestion de nom de médicament (#211) : jamais de posologie ni de conseil, seulement des noms. */
export interface MedicationSuggestion {
  id: string;
  latinName: string;
  activeIngredient: string | null;
  validated: boolean;
}

/**
 * Noms qui commencent par `prefix`, les plus utilisés d'abord (le tri est fait par la base : d'abord ceux que ce médecin
 * a le plus prescrits, puis l'usage global). Réservé aux médecins (la base refuse les autres).
 */
export async function suggestMedications(prefix: string, max = 8): Promise<MedicationSuggestion[]> {
  const rows = unwrap(await supabase.rpc('suggest_medications', { p_prefix: prefix, p_max: max })) ?? [];
  return rows.map((r) => ({
    id: r.id,
    latinName: r.latin_name,
    activeIngredient: r.active_ingredient,
    validated: r.validated,
  }));
}

/**
 * Enregistre un nom absent de la liste comme CANDIDAT visible de ce seul médecin, à valider ensuite par l'équipe ; renvoie
 * l'identifiant de la ligne (un nom déjà validé ou déjà proposé par lui renvoie sa ligne). Refuse un nom invalide.
 */
export async function proposeMedication(name: string): Promise<string> {
  const id = unwrap(await supabase.rpc('propose_medication', { p_name: name }));
  if (!id) throw new Error('propose_medication : aucun identifiant renvoyé');
  return id;
}
