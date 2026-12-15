// Tests du module partagé d'accès au modèle (#270), sans réseau externe ni clé réelle : Groq est joué par un FAUX serveur
// local. Le chemin Anthropic est couvert par les tests de chaque fonction (faux serveur d'API Messages).
// Lancer : deno test --no-lock --node-modules-dir=none --allow-net --allow-env supabase/functions/_shared/
import assert from 'node:assert/strict';
import { LlmError, complete, llmApiKey, modelFor, provider, type LlmRequest } from './llm.ts';

type Reply = { status: number; body: unknown; headers?: Record<string, string> };
const groq: { replies: Reply[]; received: { headers: Headers; body: Record<string, any> }[] } = {
  replies: [],
  received: [],
};
const fakeGroq = Deno.serve({ port: 0, onListen() {} }, async (req) => {
  if (new URL(req.url).pathname !== '/openai/v1/chat/completions') return new Response('nf', { status: 404 });
  groq.received.push({ headers: req.headers, body: await req.json() });
  const next = groq.replies.length > 1 ? groq.replies.shift()! : groq.replies[0];
  return Response.json(next.body, { status: next.status, headers: next.headers });
});
Deno.env.set('GROQ_BASE_URL', `http://127.0.0.1:${fakeGroq.addr.port}/openai/v1/`);

const completion = (message: Record<string, unknown>, finish = 'stop'): Reply => ({
  status: 200,
  body: {
    id: 'x',
    choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: finish }],
  },
});
const toolCall = (args: unknown, name = 'record_day'): Reply =>
  completion(
    { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: args } }] },
    'tool_calls',
  );

const TOOL = {
  name: 'record_day',
  description: 'Propose',
  input_schema: { type: 'object', properties: { pain: { type: 'integer' } } },
};
const base: LlmRequest = {
  model: 'modele-de-test',
  maxTokens: 123,
  system: 'SYSTEME',
  messages: [{ role: 'user', content: 'bonjour' }],
};

const t = (name: string, fn: () => Promise<void> | void) =>
  Deno.test({
    name,
    sanitizeOps: false,
    sanitizeResources: false,
    fn: async () => {
      groq.replies = [completion({ content: 'ok' })];
      groq.received = [];
      Deno.env.set('LLM_PROVIDER', 'groq');
      await fn();
    },
  });

// ---------- Choix du fournisseur, de la clé et du modèle ----------
t('sans LLM_PROVIDER ou avec une autre valeur : Anthropic (comportement historique)', () => {
  Deno.env.delete('LLM_PROVIDER');
  assert.equal(provider(), 'anthropic');
  Deno.env.set('LLM_PROVIDER', 'autre');
  assert.equal(provider(), 'anthropic');
  Deno.env.set('LLM_PROVIDER', 'groq');
  assert.equal(provider(), 'groq');
});
t('la clé lue est celle du fournisseur choisi, jamais celle de l’autre', () => {
  Deno.env.set('ANTHROPIC_API_KEY', 'cle-a');
  Deno.env.set('GROQ_API_KEY', 'cle-g');
  assert.equal(llmApiKey(), 'cle-g');
  Deno.env.delete('LLM_PROVIDER');
  assert.equal(llmApiKey(), 'cle-a');
  Deno.env.delete('GROQ_API_KEY');
  Deno.env.set('LLM_PROVIDER', 'groq');
  assert.equal(
    llmApiKey(),
    undefined,
    'Groq choisi sans sa clé : non configuré, même si la clé Anthropic existe',
  );
  Deno.env.set('GROQ_API_KEY', '');
  assert.equal(llmApiKey(), undefined, 'clé vide = non configuré');
});
t('le modèle : secret de la fonction s’il existe, sinon le défaut du fournisseur', () => {
  const defaults = { anthropic: 'claude-a', groq: 'groq-g' };
  Deno.env.delete('MODELE_TEST');
  assert.equal(modelFor('MODELE_TEST', defaults), 'groq-g');
  Deno.env.delete('LLM_PROVIDER');
  assert.equal(modelFor('MODELE_TEST', defaults), 'claude-a');
  Deno.env.set('MODELE_TEST', 'perso');
  assert.equal(modelFor('MODELE_TEST', defaults), 'perso');
  Deno.env.delete('MODELE_TEST');
});

// ---------- Groq : requête envoyée ----------
t('Groq, conversation : clé en Bearer, prompt système en premier, aucun outil', async () => {
  const res = await complete('cle-secrete', base);
  assert.deepEqual(res, { text: 'ok', toolInput: null, stop: 'end' });
  const { headers, body } = groq.received[0];
  assert.equal(headers.get('authorization'), 'Bearer cle-secrete');
  assert.equal(body.model, 'modele-de-test');
  assert.equal(body.max_tokens, 123);
  assert.deepEqual(body.messages, [
    { role: 'system', content: 'SYSTEME' },
    { role: 'user', content: 'bonjour' },
  ]);
  assert.equal(body.tools, undefined);
  assert.equal(body.tool_choice, undefined);
});
t('Groq, sortie structurée : outil FORCÉ, schéma transmis, température 0', async () => {
  groq.replies = [toolCall('{"pain":{"value":5}}')];
  await complete('k', { ...base, tool: TOOL });
  const { body } = groq.received[0];
  assert.deepEqual(body.tool_choice, { type: 'function', function: { name: 'record_day' } });
  assert.equal(body.tools.length, 1);
  assert.deepEqual(body.tools[0], {
    type: 'function',
    function: { name: 'record_day', description: 'Propose', parameters: TOOL.input_schema },
  });
  assert.equal(body.temperature, 0);
});

// ---------- Groq : réponse lue ----------
t('Groq : les arguments de l’outil (JSON texte) sont décodés', async () => {
  groq.replies = [toolCall('{"pain":{"value":5,"evidence":"5 sur 10"}}')];
  const res = await complete('k', { ...base, tool: TOOL });
  assert.deepEqual(res.toolInput, { pain: { value: 5, evidence: '5 sur 10' } });
  assert.equal(res.stop, 'end');
});
for (const [name, reply] of Object.entries({
  'arguments illisibles': toolCall('{pas du json'),
  'arguments absents': toolCall(undefined),
  'autre outil appelé': toolCall('{"pain":{"value":5}}', 'autre_outil'),
  'aucun outil appelé (texte seul)': completion({ content: 'Je ne peux pas.' }),
}))
  t(`Groq, ${name} : toolInput = null (les garde-fous de la fonction concluent « rien »)`, async () => {
    groq.replies = [reply];
    const res = await complete('k', { ...base, tool: TOOL });
    assert.equal(res.toolInput, null);
  });
t('Groq : finish_reason length = coupé, content_filter = refus', async () => {
  groq.replies = [completion({ content: 'début' }, 'length')];
  assert.equal((await complete('k', base)).stop, 'max_tokens');
  groq.replies = [completion({ content: '' }, 'content_filter')];
  assert.equal((await complete('k', base)).stop, 'refusal');
});
t('Groq : le texte est nettoyé des espaces ; contenu absent = chaîne vide', async () => {
  groq.replies = [completion({ content: '  salut \n' })];
  assert.equal((await complete('k', base)).text, 'salut');
  groq.replies = [completion({ content: null })];
  assert.equal((await complete('k', base)).text, '');
});

// ---------- Groq : erreurs ----------
const kindOf = async (req: LlmRequest = base) => {
  try {
    await complete('k', req);
    return 'aucune';
  } catch (e) {
    assert.ok(e instanceof LlmError, String(e));
    return e.kind;
  }
};
t('Groq 401 et 403 : auth, sans reprise', async () => {
  for (const status of [401, 403]) {
    groq.received = [];
    groq.replies = [{ status, body: { error: { message: 'cle-secrete invalide' } } }];
    assert.equal(await kindOf(), 'auth');
    assert.equal(groq.received.length, 1);
  }
});
t('Groq 429 : reprises (2 au plus) en respectant retry-after, puis busy', async () => {
  groq.replies = [{ status: 429, body: { error: {} }, headers: { 'retry-after': '0' } }];
  assert.equal(await kindOf(), 'busy');
  assert.equal(groq.received.length, 3);
});
t('Groq 429 puis succès : la reprise réussit', async () => {
  groq.replies = [
    { status: 429, body: { error: {} }, headers: { 'retry-after': '0' } },
    completion({ content: 'revenu' }),
  ];
  assert.equal((await complete('k', base)).text, 'revenu');
  assert.equal(groq.received.length, 2);
});
t('Groq 500 : reprises, puis upstream', async () => {
  groq.replies = [{ status: 500, body: { error: {} }, headers: { 'retry-after': '0' } }];
  assert.equal(await kindOf(), 'upstream');
  assert.equal(groq.received.length, 3);
});
t('Groq 400 (mauvais appel d’outil du modèle) : upstream, sans reprise', async () => {
  groq.replies = [
    { status: 400, body: { error: { code: 'tool_use_failed', failed_generation: 'phrase du patient' } } },
  ];
  assert.equal(await kindOf({ ...base, tool: TOOL }), 'upstream');
  assert.equal(groq.received.length, 1);
});
t('Groq : corps de réponse sans choix ou non JSON : upstream', async () => {
  groq.replies = [{ status: 200, body: { choices: [] } }];
  assert.equal(await kindOf(), 'upstream');
  groq.replies = [{ status: 200, body: 'pas un objet' }];
  assert.equal(await kindOf(), 'upstream');
});
t('Groq injoignable : upstream', async () => {
  const saved = Deno.env.get('GROQ_BASE_URL')!;
  Deno.env.set('GROQ_BASE_URL', 'http://127.0.0.1:1');
  try {
    assert.equal(await kindOf(), 'upstream');
  } finally {
    Deno.env.set('GROQ_BASE_URL', saved);
  }
});
t('l’erreur ne porte ni le message du fournisseur ni la clé ni le contenu envoyé', async () => {
  groq.replies = [
    {
      status: 500,
      body: { error: { message: 'phrase du patient cle-secrete' } },
      headers: { 'retry-after': '0' },
    },
  ];
  try {
    await complete('cle-secrete', base);
    assert.fail('une erreur était attendue');
  } catch (e) {
    const shown = `${(e as Error).message} ${(e as Error).stack}`;
    assert.ok(!shown.includes('phrase du patient') && !shown.includes('cle-secrete'), shown);
  }
});
