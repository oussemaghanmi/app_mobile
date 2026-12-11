// Tests de l'Edge Function process-checkins (#120), avec de faux serveurs Supabase, OAuth et FCM.
// Lancer : deno test --allow-net --allow-env supabase/functions/process-checkins/
import assert from 'node:assert/strict';

type Handler = (req: Request) => Response | Promise<Response>;
const SERVICE_KEY = 'service-role-de-test';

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

const state = {
  rejectRpc: false,
  opened: 0,
  missed: [] as { checkin_id: string; patient_id: string; event_id: string }[],
  rpc: [] as { name: string; body: unknown; auth: string | null }[],
  sends: [] as Record<string, unknown>[],
};
const fakeSupabase = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  const name = new URL(req.url).pathname.split('/').pop()!;
  const body = await req.text();
  state.rpc.push({ name, body: body ? JSON.parse(body) : null, auth: req.headers.get('authorization') });
  if (state.rejectRpc) return Response.json({ message: 'permission denied' }, { status: 401 });
  if (name === 'open_scheduled_checkins') return Response.json(state.opened);
  if (name === 'process_missed_checkins') return Response.json(state.missed);
  if (name === 'claim_alert_dispatch') return Response.json('ok');
  if (name === 'alert_targets')
    return Response.json([
      {
        token: 'tok-R',
        platform: 'android',
        recipient_language: 'fr',
        patient_first_name: 'Amina',
        kind: 'checkin_missed',
      },
    ]);
  return new Response(null, { status: 204 });
});
const fakeGoogle = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  const url = new URL(req.url);
  if (url.pathname === '/token') return Response.json({ access_token: 'acces-fcm' });
  state.sends.push((await req.json()).message);
  return Response.json({ name: 'ok' });
});

Deno.env.set('SUPABASE_URL', `http://127.0.0.1:${fakeSupabase.addr.port}`);
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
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
const { sameSecret, jwtRole } = await import('./index.ts');
(Deno as unknown as { serve: unknown }).serve = realServe;

const call = (auth: string | null = SERVICE_KEY, method = 'POST') =>
  handler(
    new Request('http://localhost/process-checkins', {
      method,
      headers: auth ? { Authorization: `Bearer ${auth}` } : {},
    }),
  );
const t = (name: string, fn: () => Promise<void> | void) =>
  Deno.test({
    name,
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
      state.rejectRpc = false;
      state.opened = 0;
      state.missed = [];
      state.rpc = [];
      state.sends = [];
      Deno.env.set('FCM_SERVICE_ACCOUNT', SA);
      await fn();
    },
  });

t('sameSecret : comparaison exacte, chaîne vide refusée', () => {
  assert.equal(sameSecret('abc', 'abc'), true);
  assert.equal(sameSecret('abc', 'abd'), false);
  assert.equal(sameSecret('abc', 'abcd'), false);
  assert.equal(sameSecret('', ''), false);
});
t("seule la clé service_role est admise (401 sinon), rien n'est lu", async () => {
  assert.equal((await call(null)).status, 401);
  assert.equal((await call('jwt-d-un-patient')).status, 401);
  assert.equal(state.rpc.length, 0);
  assert.equal((await call(SERVICE_KEY, 'GET')).status, 405);
});
t("aucune échéance dépassée : rien n'est diffusé", async () => {
  const res = await call();
  assert.deepEqual(await res.json(), { opened: 0, escalated: 0, notified: 0 });
  assert.deepEqual(
    state.rpc.map((r) => r.name),
    ['open_scheduled_checkins', 'process_missed_checkins'],
  );
});
t('vérification sans réponse : événement ouvert puis alerte diffusée', async () => {
  state.missed = [{ checkin_id: 'c1', patient_id: 'p1', event_id: '12000000-0000-0000-0000-0000000000e1' }];
  const res = await call();
  assert.deepEqual(await res.json(), { opened: 0, escalated: 1, notified: 1 });
  assert.deepEqual(
    state.rpc.map((r) => r.name),
    [
      'open_scheduled_checkins',
      'process_missed_checkins',
      'claim_alert_dispatch',
      'alert_targets',
      'record_alert_dispatch',
    ],
  );
  assert.ok(state.rpc.every((r) => r.auth === `Bearer ${SERVICE_KEY}`));
  const msg = state.sends[0] as { notification: { body: string } };
  assert.equal(msg.notification.body, 'Pas de réponse à la vérification : Amina.');
});
t('sans compte Firebase : les événements sont ouverts, aucune notification', async () => {
  Deno.env.delete('FCM_SERVICE_ACCOUNT');
  state.missed = [{ checkin_id: 'c1', patient_id: 'p1', event_id: '12000000-0000-0000-0000-0000000000e1' }];
  const res = await call();
  assert.deepEqual(await res.json(), { opened: 0, escalated: 1, notified: 0, not_configured: true });
  assert.equal(state.sends.length, 0);
});
t("les vérifications du jour sont ouvertes avant l'escalade", async () => {
  state.opened = 3;
  const res = await call();
  assert.deepEqual(await res.json(), { opened: 3, escalated: 0, notified: 0 });
  assert.equal(state.rpc[0].name, 'open_scheduled_checkins');
});

// JWT non signé de test : seul le rôle compte ici (la signature est vérifiée par la passerelle et par la base).
const fakeJwt = (payload: Record<string, unknown>) => {
  const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc(payload)}.signature`;
};

t('jwtRole : lit le rôle, refuse ce qui n\'est pas un JWT', () => {
  assert.equal(jwtRole(fakeJwt({ role: 'service_role' })), 'service_role');
  assert.equal(jwtRole(fakeJwt({ role: 'anon' })), 'anon');
  assert.equal(jwtRole(fakeJwt({ sub: 'x' })), null);
  assert.equal(jwtRole('pas-un-jwt'), null);
  assert.equal(jwtRole('a.%%%.c'), null);
});
t('clé service_role legacy (JWT) différente de la clé fournie : admise et transmise à la base', async () => {
  const legacy = fakeJwt({ role: 'service_role', iss: 'supabase' });
  const res = await call(legacy);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { opened: 0, escalated: 0, notified: 0 });
  assert.ok(state.rpc.every((r) => r.auth === `Bearer ${legacy}`));
});
t("JWT d'un autre rôle : 401, rien n'est lu", async () => {
  assert.equal((await call(fakeJwt({ role: 'anon' }))).status, 401);
  assert.equal((await call(fakeJwt({ role: 'authenticated', sub: 'p1' }))).status, 401);
  assert.equal(state.rpc.length, 0);
});
t('JWT service_role refusé par la base (signature fausse) : 401, aucune escalade', async () => {
  state.rejectRpc = true;
  const res = await call(fakeJwt({ role: 'service_role' }));
  assert.equal(res.status, 401);
  assert.deepEqual(
    state.rpc.map((r) => r.name),
    ['open_scheduled_checkins'],
  );
});
