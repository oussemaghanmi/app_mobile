// Tests de l'Edge Function send-alert (#116), sans réseau externe ni compte Firebase réel : la fonction parle à de
// FAUX serveurs locaux (Supabase Auth/REST/RPC, OAuth Google, FCM). La signature RS256 du jeton OAuth est vérifiée
// avec la clé publique d'une paire générée pour le test.
// Lancer : deno test --allow-net --allow-env supabase/functions/send-alert/
import assert from 'node:assert/strict';
import { alertText } from '../_shared/messages.ts';

type Handler = (req: Request) => Response | Promise<Response>;

const P = '00000000-0000-0000-0000-0000000116a1';
const R = '00000000-0000-0000-0000-0000000116b1';
const E_OPEN = '11600000-0000-0000-0000-0000000000e1';
const E_CLOSED = '11600000-0000-0000-0000-0000000000e2';
const JWT_P = 'jwt-patiente';
const JWT_R = 'jwt-proche';
const SERVICE_KEY = 'service-role-de-test';

// ---------- Paire de clés RSA du faux compte de service ----------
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

// ---------- Faux Supabase ----------
const state = {
  claim: 'ok' as string,
  targets: [] as Record<string, unknown>[],
  rpcCalls: [] as { name: string; body: unknown; auth: string | null }[],
  eventReads: 0,
};
const events: Record<string, Record<string, { id: string; patient_id: string; status: string }>> = {
  [JWT_P]: {
    [E_OPEN]: { id: E_OPEN, patient_id: P, status: 'open' },
    [E_CLOSED]: { id: E_CLOSED, patient_id: P, status: 'closed' },
  },
  // Un destinataire voit l'événement (RLS) mais n'en est pas le patient
  [JWT_R]: { [E_OPEN]: { id: E_OPEN, patient_id: P, status: 'open' } },
};
const fakeSupabase = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  const url = new URL(req.url);
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (url.pathname === '/auth/v1/user') {
    if (bearer === JWT_P) return Response.json({ id: P, aud: 'authenticated', role: 'authenticated' });
    if (bearer === JWT_R) return Response.json({ id: R, aud: 'authenticated', role: 'authenticated' });
    return Response.json({ msg: 'invalid JWT' }, { status: 401 });
  }
  if (url.pathname === '/rest/v1/safety_events') {
    state.eventReads += 1;
    const id = (url.searchParams.get('id') ?? '').replace(/^eq\./, '');
    const row = events[bearer]?.[id];
    const wantsObject = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
    if (wantsObject) {
      return row
        ? Response.json(row)
        : Response.json({ code: 'PGRST116', message: 'no rows', details: '', hint: '' }, { status: 406 });
    }
    return Response.json(row ? [row] : []);
  }
  if (url.pathname.startsWith('/rest/v1/rpc/')) {
    const name = url.pathname.split('/').pop()!;
    state.rpcCalls.push({ name, body: await req.json(), auth: req.headers.get('authorization') });
    if (name === 'claim_alert_dispatch') return Response.json(state.claim);
    if (name === 'alert_targets') return Response.json(state.targets);
    if (name === 'forget_device_tokens') return Response.json(1);
    if (name === 'record_alert_dispatch') return new Response(null, { status: 204 });
  }
  return new Response('not found', { status: 404 });
});

// ---------- Faux Google (OAuth + FCM) ----------
const google = {
  oauthCalls: 0,
  sends: [] as Record<string, unknown>[],
  lastJwtValid: false,
  oauthFails: false,
};
const b64urlDecode = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const fakeGoogle = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  const url = new URL(req.url);
  if (url.pathname === '/token') {
    google.oauthCalls += 1;
    if (google.oauthFails) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    const form = new URLSearchParams(await req.text());
    const [h, c, s] = (form.get('assertion') ?? '').split('.');
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(c)));
    google.lastJwtValid =
      form.get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' &&
      claims.iss === 'fcm@demo.iam.gserviceaccount.com' &&
      claims.scope === 'https://www.googleapis.com/auth/firebase.messaging' &&
      (await crypto.subtle.verify(
        'RSASSA-PKCS1-v1_5',
        keys.publicKey,
        b64urlDecode(s),
        new TextEncoder().encode(`${h}.${c}`),
      ));
    return Response.json({ access_token: 'acces-fcm', expires_in: 3600, token_type: 'Bearer' });
  }
  if (url.pathname === '/v1/projects/demo-project/messages:send') {
    assert.equal(req.headers.get('authorization'), 'Bearer acces-fcm');
    const { message } = await req.json();
    google.sends.push(message);
    if (message.token === 'tok-dead')
      return Response.json(
        { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } },
        { status: 404 },
      );
    if (message.token === 'tok-bad')
      return Response.json(
        { error: { status: 'INVALID_ARGUMENT', details: [{ errorCode: 'INVALID_ARGUMENT' }] } },
        { status: 400 },
      );
    if (message.token === 'tok-500') return Response.json({ error: { status: 'INTERNAL' } }, { status: 500 });
    return Response.json({ name: 'projects/demo-project/messages/1' });
  }
  return new Response('not found', { status: 404 });
});

// ---------- Charger la fonction en capturant son handler ----------
const SERVICE_ACCOUNT = JSON.stringify({
  client_email: 'fcm@demo.iam.gserviceaccount.com',
  private_key: pem,
  project_id: 'demo-project',
});
Deno.env.set('SUPABASE_URL', `http://127.0.0.1:${fakeSupabase.addr.port}`);
Deno.env.set('SUPABASE_ANON_KEY', 'anon-key-de-test');
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
Deno.env.set('FCM_OAUTH_URL', `http://127.0.0.1:${fakeGoogle.addr.port}/token`);
Deno.env.set('FCM_BASE_URL', `http://127.0.0.1:${fakeGoogle.addr.port}`);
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
const { buildMessage, isInvalidToken, parseBody } = await import('./index.ts');
(Deno as unknown as { serve: unknown }).serve = realServe;

// ---------- Aides ----------
const target = (token: string, platform: 'android' | 'ios' = 'android', lang = 'fr') => ({
  token,
  platform,
  recipient_language: lang,
  patient_first_name: 'Amina',
  kind: 'sos',
});
const call = (opts: { method?: string; jwt?: string | null; body?: unknown } = {}) => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.jwt !== null) headers.Authorization = `Bearer ${opts.jwt ?? JWT_P}`;
  return handler(
    new Request('http://localhost/send-alert', {
      method: opts.method ?? 'POST',
      headers,
      body:
        opts.method === 'GET' || opts.method === 'OPTIONS'
          ? undefined
          : JSON.stringify('body' in opts ? opts.body : { event_id: E_OPEN }),
    }),
  );
};
const reset = () => {
  state.claim = 'ok';
  state.targets = [target('tok-R'), target('tok-D', 'ios', 'ar')];
  state.rpcCalls = [];
  state.eventReads = 0;
  google.oauthCalls = 0;
  google.sends = [];
  google.lastJwtValid = false;
  google.oauthFails = false;
  Deno.env.set('FCM_SERVICE_ACCOUNT', SERVICE_ACCOUNT);
};
const t = (name: string, fn: () => Promise<void> | void) =>
  Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn: async () => (reset(), await fn()) });
const rpcNames = () => state.rpcCalls.map((c) => c.name);

// ---------- Fonctions pures ----------
t("parseBody : identifiant d'événement UUID obligatoire", () => {
  assert.deepEqual(parseBody({ event_id: E_OPEN }), { eventId: E_OPEN });
  assert.equal(parseBody({ event_id: '1; drop table' }), null);
  assert.equal(parseBody(null), null);
});
t('buildMessage : bloc propre à chaque plateforme, contenu minimal', () => {
  const android = buildMessage(target('a'), E_OPEN);
  const ios = buildMessage(target('i', 'ios'), E_OPEN);
  assert.deepEqual(android.android, { priority: 'HIGH', notification: { channel_id: 'alerts' } });
  assert.equal(android.apns, undefined);
  assert.equal((ios.apns as { headers: Record<string, string> }).headers['apns-priority'], '10');
  assert.equal(ios.android, undefined);
  assert.deepEqual(android.data, { type: 'safety_event', event_id: E_OPEN, kind: 'sos' });
});
t(
  'buildMessage iOS (#146) : « sensible au temps » pour les alertes urgentes, jamais pour un retour en zone ; rien pour Android',
  () => {
    const level = (kind: string, platform: 'android' | 'ios') => {
      const m = buildMessage({ ...target('t', platform), kind }, E_OPEN) as {
        apns?: { payload?: { aps?: Record<string, unknown> } };
      };
      return m.apns?.payload?.aps?.['interruption-level'];
    };
    for (const kind of ['sos', 'zone_exit', 'checkin_missed'])
      assert.equal(level(kind, 'ios'), 'time-sensitive', kind);
    assert.equal(level('zone_return', 'ios'), undefined);
    assert.equal(level('inconnu', 'ios'), undefined);
    for (const kind of ['sos', 'zone_exit']) assert.equal(level(kind, 'android'), undefined);
    // jamais le niveau « critique » : il exige une autorisation d'Apple (non accordée à ce jour)
    assert.ok(!JSON.stringify(buildMessage(target('i', 'ios'), E_OPEN)).includes('critical'));
  },
);
t('buildMessage iOS (#146) : priorité immédiate conservée, aucun contenu ajouté dans le bloc iOS', () => {
  const ios = buildMessage(target('i', 'ios'), E_OPEN) as {
    apns: { headers: Record<string, string>; payload: { aps: Record<string, unknown> } };
  };
  assert.equal(ios.apns.headers['apns-priority'], '10');
  assert.equal(ios.apns.headers['apns-push-type'], 'alert');
  assert.deepEqual(Object.keys(ios.apns.payload.aps), ['interruption-level']);
});
t('textes : 4 langues, prénom seulement, repli neutre', () => {
  assert.equal(alertText('fr', 'sos', 'Amina').body, 'Alerte SOS de Amina.');
  assert.equal(alertText('en', 'zone_exit', 'Amina').body, 'Zone exit alert for Amina.');
  assert.ok(alertText('ar', 'checkin_missed', 'Amina').body.includes('Amina'));
  assert.ok(alertText('tn', 'zone_return', 'Amina').body.includes('Amina'));
  assert.equal(alertText('xx', 'inconnu', null).body, 'Alerte SOS de votre proche.');
});
t('isInvalidToken : 404 et erreurs de jeton seulement', () => {
  assert.equal(isInvalidToken(404, {}), true);
  assert.equal(isInvalidToken(400, { error: { details: [{ errorCode: 'INVALID_ARGUMENT' }] } }), true);
  assert.equal(isInvalidToken(500, { error: { status: 'INTERNAL' } }), false);
});

// ---------- Authentification et autorisation ----------
t('OPTIONS et méthode non autorisée', async () => {
  assert.equal((await call({ method: 'OPTIONS' })).status, 200);
  assert.equal((await call({ method: 'GET' })).status, 405);
});
t("sans jeton ou jeton invalide : 401, rien n'est lu", async () => {
  assert.equal((await call({ jwt: null })).status, 401);
  assert.equal((await call({ jwt: 'faux' })).status, 401);
  assert.equal(state.eventReads, 0);
  assert.deepEqual(rpcNames(), []);
});
t('corps invalide : 400', async () => {
  assert.equal((await call({ body: { event_id: 'x' } })).status, 400);
});
t("événement d'un autre patient (même visible) : 403, aucun appel service_role", async () => {
  const res = await call({ jwt: JWT_R });
  assert.equal(res.status, 403);
  assert.deepEqual(rpcNames(), []);
});
t('événement inconnu : 403', async () => {
  assert.equal((await call({ body: { event_id: '11600000-0000-0000-0000-0000000000ff' } })).status, 403);
});
t('événement fermé : 409', async () => {
  assert.equal((await call({ body: { event_id: E_CLOSED } })).status, 409);
  assert.deepEqual(rpcNames(), []);
});
t("service non configuré : 503, la diffusion n'est pas consommée", async () => {
  Deno.env.delete('FCM_SERVICE_ACCOUNT');
  const res = await call();
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'not_configured' });
  assert.deepEqual(rpcNames(), []);
});

// ---------- Diffusion ----------
t('envoi aux destinataires, OAuth signé, service_role pour les RPC', async () => {
  const res = await call();
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { sent: 2, failed: 0, removed: 0 });
  assert.equal(google.lastJwtValid, true, 'jeton OAuth signé avec la clé du compte de service');
  assert.deepEqual(
    google.sends.map((m) => m.token),
    ['tok-R', 'tok-D'],
  );
  assert.deepEqual(rpcNames(), ['claim_alert_dispatch', 'alert_targets', 'record_alert_dispatch']);
  assert.ok(state.rpcCalls.every((c) => c.auth === `Bearer ${SERVICE_KEY}`));
  assert.deepEqual(state.rpcCalls.at(-1)!.body, { p_event: E_OPEN, p_recipients: 2 });
});
t('aucun contenu sensible : prénom et type seulement, dans la langue du destinataire', async () => {
  await call();
  const [fr, ar] = google.sends as {
    notification: { title: string; body: string };
    data: Record<string, string>;
  }[];
  assert.equal(fr.notification.body, 'Alerte SOS de Amina.');
  assert.equal(ar.notification.title, 'تنبيه كرون كير');
  const all = JSON.stringify(google.sends);
  for (const forbidden of ['lat', 'lng', 'pain', 'symptom', 'journal', P])
    assert.ok(!all.includes(forbidden), forbidden);
});
t('jetons invalides supprimés, erreur passagère conservée', async () => {
  state.targets = [target('tok-R'), target('tok-dead'), target('tok-bad'), target('tok-500')];
  const res = await call();
  assert.deepEqual(await res.json(), { sent: 1, failed: 3, removed: 2 });
  const forget = state.rpcCalls.find((c) => c.name === 'forget_device_tokens');
  assert.deepEqual(forget?.body, { p_tokens: ['tok-dead', 'tok-bad'] });
});
t("déjà diffusé : 409 ; limite de débit : 429 ; rien n'est envoyé", async () => {
  state.claim = 'already_sent';
  assert.equal((await call()).status, 409);
  state.claim = 'rate_limited';
  assert.equal((await call()).status, 429);
  assert.equal(google.sends.length, 0);
  assert.ok(!rpcNames().includes('alert_targets'));
});
t("aucun destinataire : pas d'appel OAuth, 0 envoi enregistré", async () => {
  state.targets = [];
  const res = await call();
  assert.deepEqual(await res.json(), { sent: 0, failed: 0, removed: 0 });
  assert.equal(google.oauthCalls, 0);
  assert.deepEqual(state.rpcCalls.at(-1)!.body, { p_event: E_OPEN, p_recipients: 0 });
});
t('OAuth refusé : 502', async () => {
  google.oauthFails = true;
  assert.equal((await call()).status, 502);
  assert.equal(google.sends.length, 0);
});
