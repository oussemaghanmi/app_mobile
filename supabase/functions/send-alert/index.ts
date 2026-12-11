// Edge Function send-alert (#116, ADR-0020) : diffuse une notification push aux destinataires d'un événement
// d'alerte que le PATIENT vient d'ouvrir. Étapes :
//   1. vérifie le JWT de l'appelant ;
//   2. lit l'événement AVEC le jeton de l'appelant (RLS) et exige qu'il soit le sien et ouvert ;
//   3. service configuré ? (sinon 503, sans consommer la diffusion) ;
//   4. avec service_role (secret de la fonction, jamais dans le front) : une seule diffusion par événement et 10 par
//      heure au plus (claim_alert_dispatch), destinataires et jetons (alert_targets) ;
//   5. envoie par FCM HTTP v1 (Android, et iOS par FCM vers APNs), supprime les jetons invalides, enregistre le nombre
//      de destinataires.
// La logique d'envoi est partagée avec process-checkins (../_shared/dispatch.ts) ; la notification ne contient que le
// prénom du patient et le type d'événement (../_shared/messages.ts).
// Secrets : FCM_SERVICE_ACCOUNT (JSON du compte de service Firebase). Optionnels pour les tests : FCM_OAUTH_URL,
// FCM_BASE_URL. Fournis par Supabase : SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { dispatchAlert, fcmEndpoints, readServiceAccount } from '../_shared/dispatch.ts';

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

export { buildMessage, googleAccessToken, isInvalidToken, type Target } from '../_shared/dispatch.ts';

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

  // 3. Service de notification configuré ? (vérifié avant la diffusion, qui n'est donc pas consommée)
  const sa = readServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT'));
  if (!sa) return json(503, { error: 'not_configured' });

  // 4 et 5. Diffusion avec service_role, seulement après les vérifications ci-dessus.
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const result = await dispatchAlert(service, event.id, sa, fcmEndpoints());
  if (result.status === 'already_sent' || result.status === 'not_open')
    return json(409, { error: result.status });
  if (result.status === 'rate_limited') return json(429, { error: 'rate_limited' });
  if (result.status === 'upstream') return json(502, { error: 'upstream' });
  if (result.status === 'error') return json(500, { error: 'dispatch_unavailable' });
  return json(200, { sent: result.sent, failed: result.failed, removed: result.removed });
});
