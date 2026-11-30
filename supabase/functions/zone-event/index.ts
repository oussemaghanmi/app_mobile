// Edge Function zone-event (#119, ADR-0021) : le téléphone signale une SORTIE ou un RETOUR de zone, souvent
// application fermée, donc sans session. Il présente sa CLÉ DE SURVEILLANCE (0026), qui ne permet que cela :
//   1. la passerelle exige un JWT (la clé anon de l'application suffit) ; la fonction valide la requête ;
//   2. zone_transition (service_role) vérifie la clé (empreinte), que la zone est une zone ACTIVE du patient, le
//      plafond (20 événements de zone par heure), puis ouvre la sortie ou ferme la sortie et ouvre le retour ;
//   3. un événement nouveau est diffusé au cercle (même logique que send-alert) ; un retour est fermé après diffusion.
// Aucune position n'est reçue ici ; la réponse ne contient aucune donnée du patient.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { dispatchAlert, fcmEndpoints, readServiceAccount } from '../_shared/dispatch.ts';

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[0-9a-f]{64}$/;

export interface ZoneRequest {
  key: string;
  zoneId: string;
  transition: 'exit' | 'return';
}

export function parseBody(body: unknown): ZoneRequest | null {
  if (!body || typeof body !== 'object') return null;
  const { key, zone_id, transition } = body as Record<string, unknown>;
  if (typeof key !== 'string' || !KEY.test(key)) return null;
  if (typeof zone_id !== 'string' || !UUID.test(zone_id)) return null;
  if (transition !== 'exit' && transition !== 'return') return null;
  return { key, zoneId: zone_id, transition };
}

const REFUSALS: Record<string, [number, string]> = {
  invalid_key: [401, 'invalid_key'],
  zone_not_active: [409, 'zone_not_active'],
  rate_limited: [429, 'rate_limited'],
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  let payload: ZoneRequest | null;
  try {
    payload = parseBody(await req.json());
  } catch {
    payload = null;
  }
  if (!payload) return json(400, { error: 'invalid_request' });

  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const { data, error } = await service.rpc('zone_transition', {
    p_key: payload.key,
    p_zone: payload.zoneId,
    p_kind: payload.transition,
  });
  if (error) {
    const refusal = Object.entries(REFUSALS).find(([code]) => error.message?.includes(code));
    return refusal ? json(refusal[1][0], { error: refusal[1][1] }) : json(500, { error: 'unavailable' });
  }
  const row = ((data ?? []) as { event_id: string; is_new: boolean }[])[0];
  if (!row) return json(200, { event: false, notified: 0 });
  if (!row.is_new) return json(200, { event: true, notified: 0, already_open: true });

  let notified = 0;
  let notConfigured = false;
  const sa = readServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT'));
  if (sa) {
    const result = await dispatchAlert(service, row.event_id, sa, fcmEndpoints());
    if (result.status === 'ok') notified = result.sent;
  } else {
    notConfigured = true;
  }
  // Un retour n'est qu'une information : fermé aussitôt diffusé (la sortie, elle, reste ouverte jusqu'au retour).
  if (payload.transition === 'return') {
    await service.from('safety_events').update({ status: 'closed' }).eq('id', row.event_id);
  }
  return json(200, { event: true, notified, ...(notConfigured ? { not_configured: true } : {}) });
});
