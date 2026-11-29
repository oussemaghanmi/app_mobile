// Accès à Supabase pour « Allez-vous bien ? » (#120) : seul fichier de la fonctionnalité qui appelle la base.
import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import type { Database } from '@/lib/database.types';

export type CheckinSettings = Database['public']['Tables']['checkin_settings']['Row'];
export type CheckinSettingsUpdate = Pick<
  Database['public']['Tables']['checkin_settings']['Update'],
  'enabled' | 'check_time' | 'response_minutes' | 'quiet_start' | 'quiet_end'
>;
export type PendingCheckin = Database['public']['Tables']['pending_checkins']['Row'];

export async function getCheckinSettings(): Promise<CheckinSettings | null> {
  return unwrap(await supabase.from('checkin_settings').select('*').maybeSingle());
}

/** Crée les réglages au premier enregistrement, puis les met à jour (colonnes modifiables seulement). */
export async function saveCheckinSettings(patientId: string, fields: CheckinSettingsUpdate): Promise<void> {
  const existing = await getCheckinSettings();
  if (!existing) unwrap(await supabase.from('checkin_settings').insert({ patient_id: patientId, ...fields }));
  else unwrap(await supabase.from('checkin_settings').update(fields).eq('patient_id', patientId));
}

/** À appeler au moment où la notification s'affiche : l'échéance est alors connue du serveur. */
export async function startCheckin(): Promise<PendingCheckin> {
  const data = unwrap(await supabase.rpc('start_checkin'));
  if (!data) throw new ApiError('start_checkin : réponse vide');
  return data as PendingCheckin;
}

/**
 * « Oui » (ok = true) : acquitte. « Non » : acquitte et renvoie l'événement sos à diffuser par sendAlert() ;
 * l'interface ouvre en même temps le numéroteur avec le 190.
 */
export async function answerCheckin(checkinId: string, ok: boolean): Promise<string | null> {
  return unwrap(await supabase.rpc('answer_checkin', { p_checkin: checkinId, p_ok: ok }));
}

/** La vérification ouverte par le serveur à l'heure choisie (0025), à laquelle répondre ; null s'il n'y en a pas. */
export async function currentCheckin(): Promise<PendingCheckin | null> {
  const rows = unwrap(await supabase.rpc('current_checkin'));
  return (rows as PendingCheckin[] | null)?.[0] ?? null;
}
