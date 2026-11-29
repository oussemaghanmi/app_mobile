// Edge Function send-alert (#116, ADR-0020) : diffuse une notification push aux destinataires d'un événement
// d'alerte que le PATIENT vient d'ouvrir. Étapes :
//   1. vérifie le JWT de l'appelant ;
//   2. lit l'événement AVEC le jeton de l'appelant (RLS) et exige qu'il soit le sien et ouvert ;
//   3. service configuré ? (sinon 503, sans consommer la diffusion) ;
//   4. avec service_role (secret de la fonction, jamais dans le front) : une seule diffusion par événement et 10 par
//      heure au plus (claim_alert_dispatch), destinataires et jetons (alert_targets) ;
//   5. envoie par FCM HTTP v1 (Android, et iOS par FCM vers APNs), supprime les jetons invalides, enregistre le nombre
//      de destinataires.
// La notification ne contient que le prénom du patient et le type d'événement (messages.ts).
// Secrets : FCM_SERVICE_ACCOUNT (JSON du compte de service Firebase). Optionnels pour les tests : FCM_OAUTH_URL,
// FCM_BASE_URL. Fournis par Supabase : SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { alertText } from './messages.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseBody(body: unknown): { eventId: string } | null {
  if (!body || typeof body !== 'object') return null;
  const { event_id } = body as { event_id?: unknown };
  return typeof event_id === 'string' && UUID.test(event_id) ? { eventId: event_id } : null;
}

export interface Target {
  token: string;
  platform: 'android' | 'ios';
  recipient_language: string;
  patient_first_name: string | null;
  kind: string;
}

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
  // iOS : priorité immédiate. Le niveau d'interruption (« sensible au temps », critique) relève de #146.
  if (target.platform === 'ios')
    message.apns = { headers: { 'apns-priority': '10', 'apns-push-type': 'alert' } };
  return message;
}

/** Jeton à supprimer : FCM le déclare inconnu (404, UNREGISTERED) ou invalide (INVALID_ARGUMENT sur le jeton). */
export function isInvalidToken(status: number, body: unknown): boolean {
  if (status === 404) return true;
  const details = (body as { error?: { details?: { errorCode?: string }[] } })?.error?.details ?? [];
  return details.some((d) => d.errorCode === 'UNREGISTERED' || d.errorCode === 'INVALID_ARGUMENT');
}

interface ServiceAccount {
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  // 1. Authentification de l'appelant.
  const authHeader = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: authError } = await asCaller.auth.getUser(
    authHeader.replace(/^Bearer /, ''),
  );
  if (authError || !userData.user) return json(401, { error: 'unauthorized' });

  let payload: ReturnType<typeof parseBody>;
  try {
    payload = parseBody(await req.json());
  } catch {
    payload = null;
  }
  if (!payload) return json(400, { error: 'invalid_request' });

  // 2. L'événement, lu avec le jeton de l'appelant : il doit être le sien et ouvert.
  const { data: event, error: eventError } = await asCaller
    .from('safety_events')
    .select('id, patient_id, status')
    .eq('id', payload.eventId)
    .maybeSingle();
  if (eventError) return json(500, { error: 'event_unavailable' });
  if (!event || event.patient_id !== userData.user.id) return json(403, { error: 'forbidden' });
  if (event.status !== 'open') return json(409, { error: 'not_open' });

  // 3. Service de notification configuré ?
  let sa: ServiceAccount;
  try {
    sa = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '');
    if (!sa.client_email || !sa.private_key || !sa.project_id) throw new Error('incomplete');
  } catch {
    return json(503, { error: 'not_configured' });
  }

  // 4. Diffusion unique et destinataires (service_role, après les vérifications ci-dessus).
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data: claim, error: claimError } = await service.rpc('claim_alert_dispatch', { p_event: event.id });
  if (claimError) return json(500, { error: 'dispatch_unavailable' });
  if (claim === 'already_sent') return json(409, { error: 'already_sent' });
  if (claim === 'rate_limited') return json(429, { error: 'rate_limited' });
  if (claim !== 'ok') return json(409, { error: 'not_open' });

  const { data: targets, error: targetsError } = await service.rpc('alert_targets', { p_event: event.id });
  if (targetsError) return json(500, { error: 'targets_unavailable' });
  const list = (targets ?? []) as Target[];

  // 5. Envoi.
  let sent = 0;
  const invalid: string[] = [];
  if (list.length > 0) {
    let accessToken: string;
    try {
      accessToken = await googleAccessToken(
        sa,
        Deno.env.get('FCM_OAUTH_URL') || 'https://oauth2.googleapis.com/token',
      );
    } catch {
      return json(502, { error: 'upstream' });
    }
    const base = Deno.env.get('FCM_BASE_URL') || 'https://fcm.googleapis.com';
    for (const target of list) {
      const res = await fetch(`${base}/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: buildMessage(target, event.id) }),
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
  await service.rpc('record_alert_dispatch', { p_event: event.id, p_recipients: sent });
  return json(200, { sent, failed: list.length - sent, removed: invalid.length });
});
