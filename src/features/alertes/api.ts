// Accès à Supabase pour les alertes (#116) : seul fichier de la fonctionnalité qui appelle la base.
// L'enregistrement du jeton push et l'appel de send-alert ; l'obtention du jeton (plugin de notifications push) et le
// rejeu hors connexion relèvent des tâches natives (#119, #139, #146).
import { supabase } from '@/lib/supabase';
import { ApiError, unwrap } from '@/lib/errors';

export type PushPlatform = 'android' | 'ios';

/** Enregistre le jeton push de ce téléphone pour la personne connectée (retiré des autres comptes du téléphone). */
export async function registerDeviceToken(token: string, platform: PushPlatform): Promise<void> {
  unwrap(await supabase.rpc('register_device_token', { p_token: token, p_platform: platform }));
}

/** Supprime le jeton de ce téléphone (déconnexion) : plus aucune alerte n'y arrive pour ce compte. */
export async function forgetDeviceToken(token: string): Promise<void> {
  unwrap(await supabase.from('device_tokens').delete().eq('token', token));
}

export interface SendAlertResult {
  sent: number;
  failed: number;
  removed: number;
}

/** Codes d'erreur de send-alert que l'interface traduit (les autres sont des erreurs techniques). */
export type SendAlertError = 'not_configured' | 'already_sent' | 'rate_limited' | 'not_open' | 'forbidden';

/** Diffuse l'alerte d'un événement que la personne connectée vient d'ouvrir. */
export async function sendAlert(eventId: string): Promise<SendAlertResult> {
  const { data, error } = await supabase.functions.invoke<SendAlertResult>('send-alert', {
    body: { event_id: eventId },
  });
  if (error) {
    const context = (error as { context?: Response }).context;
    const body = context ? await context.json().catch(() => null) : null;
    throw new ApiError((body as { error?: string } | null)?.error ?? error.message);
  }
  if (!data) throw new ApiError('send-alert : réponse vide');
  return data;
}
