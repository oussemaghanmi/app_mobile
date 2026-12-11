// Accès à Supabase pour les appareils (#137) : seul fichier de la fonctionnalité qui appelle la base.
import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';
import type { DeviceConnection } from './catalog';

/** Soignant affecté : crée une inscription et renvoie le jeton à afficher en QR (valable 24 h, usage unique). */
export async function createDeviceEnrollment(
  patientId: string,
  displayName: string,
  connection: DeviceConnection = 'manual',
): Promise<string> {
  const token = unwrap(
    await supabase.rpc('create_device_enrollment', {
      p_patient: patientId,
      p_display_name: displayName,
      p_connection: connection,
    }),
  );
  if (!token) throw new ApiError('create_device_enrollment : réponse vide');
  return token;
}

/** Erreur unique pour un jeton inconnu, expiré, déjà utilisé ou destiné à un autre patient. */
export const INVALID_ENROLLMENT = 'invalid_enrollment';

/** Patient : rattache l'appareil du jeton scanné ; renvoie l'identifiant de l'appareil créé. */
export async function redeemDeviceEnrollment(token: string): Promise<string> {
  const { data, error } = await supabase.rpc('redeem_device_enrollment', { p_token: token });
  if (error)
    throw new ApiError(
      error.message.includes(INVALID_ENROLLMENT) ? INVALID_ENROLLMENT : error.message,
      error.code,
    );
  if (!data) throw new ApiError('redeem_device_enrollment : réponse vide');
  return data;
}

/** Patient : enregistre un appareil dont il saisit lui-même les mesures ; renvoie son identifiant. Patient posé par la base. */
export async function registerDevice(displayName: string): Promise<string> {
  const row = unwrap(
    await supabase
      .from('health_devices')
      .insert({ display_name: displayName, connection: 'manual' })
      .select('id')
      .single(),
  );
  if (!row) throw new ApiError('health_devices : réponse vide');
  return row.id;
}

/** Patient : crée un type de mesure PERSONNALISÉ (un nom, une unité, une seule valeur) ; code et patient posés par la base. */
export async function createCustomType(t: { label: string; unit: string }): Promise<void> {
  unwrap(
    await supabase.from('measurement_types').insert({ label: t.label, units: [t.unit], value_count: 1 }),
  );
}

export interface RegisteredDevice {
  id: string;
  displayName: string;
  connection: DeviceConnection;
  lastSyncAt: string | null;
}

/** Appareils de la personne connectée (RLS), le plus récent d'abord. */
export async function listDevices(): Promise<RegisteredDevice[]> {
  const rows = unwrap(
    await supabase
      .from('health_devices')
      .select('id, display_name, connection, last_sync_at')
      .order('created_at', { ascending: false }),
  );
  return (rows ?? []).map((r) => ({
    id: r.id,
    displayName: r.display_name,
    connection: r.connection as DeviceConnection,
    lastSyncAt: r.last_sync_at,
  }));
}

/** Retire un appareil de la liste. Les mesures déjà enregistrées sont conservées (la base détache simplement le lien). */
export async function deleteDevice(id: string): Promise<void> {
  unwrap(await supabase.from('health_devices').delete().eq('id', id));
}
