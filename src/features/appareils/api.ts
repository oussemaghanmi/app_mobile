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
