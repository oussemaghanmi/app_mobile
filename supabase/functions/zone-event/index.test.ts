// Tests de l'Edge Function zone-event (#119), avec de faux serveurs Supabase, OAuth et FCM.
// Lancer : deno test --allow-net --allow-env supabase/functions/zone-event/
import assert from 'node:assert/strict';

type Handler = (req: Request) => Response | Promise<Response>;

const keys = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
);
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey));
const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...pkcs8))}\n-----END PRIVATE KEY-----\n`;

const KEY = 'a'.repeat(64);
const ZONE = '11900000-0000-0000-0000-0000000000a1';
const EVENT = '11900000-0000-0000-0000-0000000000e1';

const state = {
  transition: [] as unknown[] | { message: string },
  calls: [] as { name: string; method: string; body: unknown; url: string }[],
  sends: [] as Record<string, unknown>[],
};
const fakeSupabase = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  const url = new URL(req.url);
  const name = url.pathname.split('/').pop()!;
  const text = await req.text();
  state.calls.push({ name, method: req.method, body: text ? JSON.parse(text) : null, url: url.search });
  if (name === 'zone_transition') {
    if (!Array.isArray(state.transition))
      return Response.json({ code: 'P0001', message: state.transition.message }, { status: 400 });
    return Response.json(state.transition);
  }
  if (name === 'claim_alert_dispatch') return Response.json('ok');
  if (name === 'alert_targets')
    return Response.json([
      {
        token: 'tok-R',
        platform: 'android',
        recipient_language: 'fr',
        patient_first_name: 'Amina',
        kind: 'zone_exit',
      },
    ]);
  return new Response(null, { status: 204 });
});
const fakeGoogle = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  if (new URL(req.url).pathname === '/token') return Response.json({ access_token: 'acces-fcm' });
  state.sends.push((await req.json()).message);
  return Response.json({ name: 'ok' });
});

Deno.env.set('SUPABASE_URL', `http://127.0.0.1:${fakeSupabase.addr.port}`);
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service-role-de-test');
Deno.env.set('FCM_OAUTH_URL', `http://127.0.0.1:${fakeGoogle.addr.port}/token`);
Deno.env.set('FCM_BASE_URL', `http://127.0.0.1:${fakeGoogle.addr.port}`);
const SA = JSON.stringify({
  client_email: 'fcm@demo.iam.gserviceaccount.com',
  private_key: pem,
  project_id: 'demo',
});

let handler!: Handler;
const realServe = Deno.serve;
(Deno as unknown as { serve: unknown }).serve = (h: Handler) => {
  handler = h;
  return {
    finished: Promise.resolve(),
    shutdown: () => Promise.resolve(),
    ref() {},
    unref() {},
    addr: { port: 0 },
  };
};
const { parseBody } = await import('./index.ts');
(Deno as unknown as { serve: unknown }).serve = realServe;

const call = (body: unknown, method = 'POST') =>
  handler(
    new Request('http://localhost/zone-event', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
  );
const ok = (transition: 'exit' | 'return' = 'exit') => ({ key: KEY, zone_id: ZONE, transition });
const t = (name: string, fn: () => Promise<void> | void) =>
  Deno.test({
    name,
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
      state.transition = [{ event_id: EVENT, is_new: true }];
      state.calls = [];
      state.sends = [];
      Deno.env.set('FCM_SERVICE_ACCOUNT', SA);
      await fn();
    },
  });

t('parseBody : clé de 64 hexadécimaux, zone UUID, sortie ou retour seulement', () => {
  assert.deepEqual(parseBody(ok()), { key: KEY, zoneId: ZONE, transition: 'exit' });
  assert.equal(parseBody({ ...ok(), key: 'court' }), null);
  assert.equal(parseBody({ ...ok(), zone_id: 'x' }), null);
  assert.equal(parseBody({ ...ok(), transition: 'sos' }), null);
  assert.equal(parseBody(null), null);
});
t("requête invalide : 400, rien n'est appelé", async () => {
  assert.equal((await call({ key: 'x' })).status, 400);
  assert.equal((await call(null, 'GET')).status, 405);
  assert.equal(state.calls.length, 0);
});
t('sortie : événement ouvert puis alerte diffusée au cercle', async () => {
  const res = await call(ok());
  assert.deepEqual(await res.json(), { event: true, notified: 1 });
  assert.deepEqual(
    state.calls.map((c) => c.name),
    ['zone_transition', 'claim_alert_dispatch', 'alert_targets', 'record_alert_dispatch'],
  );
  assert.deepEqual(state.calls[0].body, { p_key: KEY, p_zone: ZONE, p_kind: 'exit' });
  assert.equal(
    (state.sends[0] as { notification: { body: string } }).notification.body,
    'Alerte de sortie de zone pour Amina.',
  );
});
t('seconde sortie (événement déjà ouvert) : aucune seconde diffusion', async () => {
  state.transition = [{ event_id: EVENT, is_new: false }];
  assert.deepEqual(await (await call(ok())).json(), { event: true, notified: 0, already_open: true });
  assert.equal(state.sends.length, 0);
});
t('retour : diffusé puis fermé', async () => {
  await call(ok('return'));
  const last = state.calls.at(-1)!;
  assert.equal(last.name, 'safety_events');
  assert.equal(last.method, 'PATCH');
  assert.deepEqual(last.body, { status: 'closed' });
  assert.match(last.url, new RegExp(`id=eq.${EVENT}`));
});
t('retour sans sortie connue : rien à annoncer', async () => {
  state.transition = [];
  assert.deepEqual(await (await call(ok('return'))).json(), { event: false, notified: 0 });
  assert.equal(state.calls.length, 1);
});
t('refus de la base traduits : clé inconnue 401, zone non active 409, plafond 429', async () => {
  for (const [message, status] of [
    ['invalid_key', 401],
    ['zone_not_active', 409],
    ['rate_limited', 429],
    ['autre', 500],
  ] as const) {
    state.transition = { message };
    assert.equal((await call(ok())).status, status, message);
  }
  assert.equal(state.sends.length, 0);
});
t('sans compte Firebase : événement ouvert, aucune notification', async () => {
  Deno.env.delete('FCM_SERVICE_ACCOUNT');
  assert.deepEqual(await (await call(ok())).json(), { event: true, notified: 0, not_configured: true });
});
