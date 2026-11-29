// Edge Function process-checkins (#120, ADR-0016, ADR-0020) : escalade SERVEUR de la vérification « Allez-vous bien ? ».
// Appelée chaque minute par une tâche planifiée (Supabase Cron, voir docs/PIPELINE.md) avec la clé service_role.
// Elle ouvre les vérifications du jour à l'heure choisie (open_scheduled_checkins), puis un événement checkin_missed
// pour chaque vérification restée sans réponse après son échéance
// (process_missed_checkins, même si le téléphone s'est éteint) puis diffuse l'alerte aux destinataires.
// Sans FCM_SERVICE_ACCOUNT, les événements sont quand même ouverts (visibles du cercle dans l'application) ; seule la
// notification push manque.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { dispatchAlert, fcmEndpoints, readServiceAccount } from '../_shared/dispatch.ts';

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Comparaison en temps constant : la clé service_role est le seul appelant admis. */
export function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && x.length > 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  if (!sameSecret(bearer, serviceKey)) return json(401, { error: 'unauthorized' });

  const service = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, {
    auth: { persistSession: false },
  });
  // 1. Ouvre les vérifications du jour dont l'heure est arrivée (le téléphone n'a rien à enregistrer, 0025).
  const { data: opened, error: openError } = await service.rpc('open_scheduled_checkins');
  if (openError) return json(500, { error: 'checkins_unavailable' });
  // 2. Escalade des vérifications restées sans réponse.
  const { data: missed, error } = await service.rpc('process_missed_checkins');
  if (error) return json(500, { error: 'checkins_unavailable' });
  const events = ((missed ?? []) as { event_id: string }[]).map((m) => m.event_id);

  const sa = readServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT'));
  if (!sa)
    return json(200, { opened: opened ?? 0, escalated: events.length, notified: 0, not_configured: true });

  let notified = 0;
  for (const eventId of events) {
    const result = await dispatchAlert(service, eventId, sa, fcmEndpoints());
    if (result.status === 'ok') notified += result.sent;
  }
  return json(200, { opened: opened ?? 0, escalated: events.length, notified });
});
