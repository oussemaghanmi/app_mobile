// Diffusion d'une alerte (#116, #120) : partagée par send-alert (appel du patient) et process-checkins (escalade
// serveur). À n'appeler qu'APRÈS avoir vérifié l'appelant : le client passé ici agit avec service_role.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0';
import { alertText } from './messages.ts';

export interface Target {
  token: string;
  platform: 'android' | 'ios';
  recipient_language: string;
  patient_first_name: string | null;
  kind: string;
}

/** Alertes qui comptent sur le moment même (niveau iOS « sensible au temps »). */
const TIME_SENSITIVE_KINDS = new Set(['sos', 'zone_exit', 'checkin_missed']);

/** Message FCM v1 : un bloc par plateforme, pas de code propre à Android en dur. */
export function buildMessage(target: Target, eventId: string): Record<string, unknown> {
  const { title, body } = alertText(target.recipient_language, target.kind, target.patient_first_name);
  const message: Record<string, unknown> = {
    token: target.token,
    notification: { title, body },
    data: { type: 'safety_event', event_id: eventId, kind: target.kind },
  };
  if (target.platform === 'android')
    message.android = { priority: 'HIGH', notification: { channel_id: 'alerts' } };
  // iOS : priorité immédiate. Niveau « sensible au temps » (#146) pour les alertes urgentes : il traverse les modes
  // Concentration mais respecte le bouton silencieux (Apple). Jamais « critical » : il exige une autorisation d'Apple, à
  // demander (humain) avant de l'utiliser. Le retour dans la zone n'est pas urgent : niveau normal. Sans la capacité
  // « Time Sensitive Notifications » dans l'application signée (compte Apple, #144), iOS ignore la clé : sans danger.
  if (target.platform === 'ios') {
    const apns: Record<string, unknown> = { headers: { 'apns-priority': '10', 'apns-push-type': 'alert' } };
    if (TIME_SENSITIVE_KINDS.has(target.kind))
      apns.payload = { aps: { 'interruption-level': 'time-sensitive' } };
    message.apns = apns;
  }
  return message;
}

/** Jeton à supprimer : FCM le déclare inconnu (404, UNREGISTERED) ou invalide (INVALID_ARGUMENT sur le jeton). */
export function isInvalidToken(status: number, body: unknown): boolean {
  if (status === 404) return true;
  const details = (body as { error?: { details?: { errorCode?: string }[] } })?.error?.details ?? [];
  return details.some((d) => d.errorCode === 'UNREGISTERED' || d.errorCode === 'INVALID_ARGUMENT');
}

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

const b64url = (data: Uint8Array | string) =>
  btoa(typeof data === 'string' ? data : String.fromCharCode(...data))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

/** Jeton d'accès OAuth 2 du compte de service (JWT signé RS256), pour l'API FCM v1. */
export async function googleAccessToken(sa: ServiceAccount, tokenUrl: string): Promise<string> {
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: tokenUrl,
      iat: now,
      exp: now + 3600,
    }),
  )}`;
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned)),
  );
  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${b64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`oauth ${res.status}`);
  return (await res.json()).access_token;
}

export interface DispatchResult {
  status: 'ok' | 'already_sent' | 'rate_limited' | 'not_open' | 'error' | 'upstream';
  sent: number;
  failed: number;
  removed: number;
}

/** Compte de service Firebase lu dans FCM_SERVICE_ACCOUNT ; null s'il manque ou est incomplet. */
export function readServiceAccount(raw: string | undefined): ServiceAccount | null {
  try {
    const sa = JSON.parse(raw ?? '');
    return sa.client_email && sa.private_key && sa.project_id ? sa : null;
  } catch {
    return null;
  }
}

/** Diffusion unique (claim), destinataires, envoi FCM, jetons invalides oubliés, nombre d'envois enregistré. */
export async function dispatchAlert(
  service: SupabaseClient,
  eventId: string,
  sa: ServiceAccount,
  endpoints: { oauthUrl: string; fcmBase: string },
): Promise<DispatchResult> {
  const none = { sent: 0, failed: 0, removed: 0 };
  const { data: claim, error: claimError } = await service.rpc('claim_alert_dispatch', { p_event: eventId });
  if (claimError) return { status: 'error', ...none };
  if (claim !== 'ok')
    return { status: claim === 'already_sent' || claim === 'rate_limited' ? claim : 'not_open', ...none };

  const { data: targets, error: targetsError } = await service.rpc('alert_targets', { p_event: eventId });
  if (targetsError) return { status: 'error', ...none };
  const list = (targets ?? []) as Target[];

  let sent = 0;
  const invalid: string[] = [];
  if (list.length > 0) {
    let accessToken: string;
    try {
      accessToken = await googleAccessToken(sa, endpoints.oauthUrl);
    } catch {
      return { status: 'upstream', ...none };
    }
    for (const target of list) {
      const res = await fetch(`${endpoints.fcmBase}/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: buildMessage(target, eventId) }),
      });
      if (res.ok) {
        sent += 1;
        await res.body?.cancel();
      } else {
        const body = await res.json().catch(() => null);
        if (isInvalidToken(res.status, body)) invalid.push(target.token);
      }
    }
  }
  if (invalid.length > 0) await service.rpc('forget_device_tokens', { p_tokens: invalid });
  await service.rpc('record_alert_dispatch', { p_event: eventId, p_recipients: sent });
  return { status: 'ok', sent, failed: list.length - sent, removed: invalid.length };
}

export const fcmEndpoints = () => ({
  oauthUrl: Deno.env.get('FCM_OAUTH_URL') || 'https://oauth2.googleapis.com/token',
  fcmBase: Deno.env.get('FCM_BASE_URL') || 'https://fcm.googleapis.com',
});
