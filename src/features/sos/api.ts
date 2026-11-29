// Accès à Supabase pour le SOS (#139) : seul fichier de la fonctionnalité qui appelle la base.
import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import type { Position } from './location';

export { sendAlert } from '@/features/alertes/api';

/** Consentement au partage de position pendant une alerte (ADR-0014), donné par la personne elle-même. */
export async function setLocationSharing(patientId: string, enabled: boolean): Promise<void> {
  const existing = unwrap(await supabase.from('safety_settings').select('patient_id').maybeSingle());
  if (!existing)
    unwrap(
      await supabase
        .from('safety_settings')
        .insert({ patient_id: patientId, location_sharing_enabled: enabled }),
    );
  else
    unwrap(
      await supabase
        .from('safety_settings')
        .update({ location_sharing_enabled: enabled })
        .eq('patient_id', patientId),
    );
}

export async function openSosEvent(): Promise<string> {
  const row = unwrap(await supabase.from('safety_events').insert({ kind: 'sos' }).select('id').single());
  if (!row) throw new ApiError('safety_events : réponse vide');
  return row.id;
}

/** Ferme l'événement : la base efface aussitôt les positions partagées (ADR-0020). */
export async function closeEvent(eventId: string): Promise<void> {
  unwrap(await supabase.from('safety_events').update({ status: 'closed' }).eq('id', eventId));
}

export async function sendPosition(eventId: string, p: Position): Promise<void> {
  unwrap(
    await supabase
      .from('live_locations')
      .insert({ event_id: eventId, lat: p.lat, lng: p.lng, accuracy_m: p.accuracy }),
  );
}
