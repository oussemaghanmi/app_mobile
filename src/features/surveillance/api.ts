// Accès à Supabase pour la surveillance des zones (#119, ADR-0021) : seul fichier de la fonctionnalité qui appelle
// la base. La clé de surveillance est obtenue une fois et confiée au téléphone ; la base n'en garde que l'empreinte.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';

export interface ZoneRow {
  id: string;
  /** numeric(9, 6) : nombre ou chaîne selon le client ; converti par toNativeZones */
  center_lat: number | string;
  center_lng: number | string;
  radius_m: number;
}

/** Nouvelle clé de surveillance (remplace l'ancienne) : renvoyée une seule fois. */
export async function createMonitoringKey(): Promise<string> {
  const key = unwrap(await supabase.rpc('create_monitoring_key'));
  if (!key) throw new Error('monitoring_key_missing');
  return key;
}

/** Supprime la clé : plus aucune transition de ce téléphone n'est acceptée. */
export async function deleteMonitoringKey(patientId: string): Promise<void> {
  unwrap(await supabase.from('monitoring_keys').delete().eq('patient_id', patientId));
}

/** Zones ACTIVES du patient connecté (les zones seulement proposées ne sont jamais surveillées). */
export async function activeZones(patientId: string): Promise<ZoneRow[]> {
  return (
    unwrap(
      await supabase
        .from('safe_zones')
        .select('id, center_lat, center_lng, radius_m')
        .eq('patient_id', patientId)
        .eq('status', 'active')
        .order('created_at'),
    ) ?? []
  );
}
