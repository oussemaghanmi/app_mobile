// Edge Function « Dites votre journée » (#196, ADR-0022) : vérifie le JWT, applique le quota quotidien PROPRE à la
// fonction, retire les identifiants, demande au modèle une PROPOSITION de saisie, puis ne garde que ce que le texte prouve.
// N'enregistre RIEN (l'application enregistre après confirmation de la personne). N'envoie au modèle que le texte
// nettoyé et la liste des prises du jour (identifiant opaque, médicament, heure) : jamais l'audio, jamais le journal privé.
// Rien n'est journalisé de la phrase, des valeurs ni des erreurs du fournisseur.
// Secrets : ANTHROPIC_API_KEY (obligatoire), DAY_EXTRACTION_MODEL (optionnel).
import Anthropic from 'npm:@anthropic-ai/sdk@1.8.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { consentStatus } from '../_shared/consent.ts';
import { parseBody, prepareText, validateOutput } from './guards.ts';
import { RECORD_DAY_TOOL, SYSTEM_PROMPT } from './prompt.ts';

const MODEL = () => Deno.env.get('DAY_EXTRACTION_MODEL') || 'claude-haiku-5-5';
/** Plafond d'appels par jour : réglage de coût, pas une valeur médicale (docs/IA.md). La base accepte de 1 à 50. */
const DAILY_LIMIT = 20;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const hasContent = (text: string) => /[\p{L}\p{N}]/u.test(text.replace(/\[(?:tel|email|nom)\]/g, ''));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  // 1. Authentification : le client Supabase agit avec le JWT de l'utilisateur (RLS appliqué).
  const authHeader = req.headers.get('Authorization') ?? '';
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: authError } = await supabase.auth.getUser(
    authHeader.replace(/^Bearer /, ''),
  );
  if (authError || !userData.user) return json(401, { error: 'unauthorized' });

  // 2. Validation de la requête.
  let payload: ReturnType<typeof parseBody>;
  try {
    payload = parseBody(await req.json());
  } catch {
    payload = null;
  }
  if (!payload) return json(400, { error: 'invalid_request' });

  // Consentement de la personne, vérifié ici : sans lui, ni quota, ni modèle, ni lecture de profil.
  const consent = await consentStatus(supabase, userData.user.id, 'day_extraction');
  if (consent === 'unavailable') return json(500, { error: 'consent_unavailable' });
  if (consent === 'refused') return json(403, { error: 'consent_required' });

  // 3. Service configuré ? Vérifié AVANT le quota : un service indisponible ne coûte aucun appel du jour.
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json(503, { error: 'not_configured' });

  // 4. Identifiants retirés du texte (téléphone, e-mail, prénom et nom du compte). Profil illisible : on continue sans.
  let ownNames: string[] = [];
  try {
    const { data } = await supabase
      .from('profiles')
      .select('first_name, last_name')
      .eq('id', userData.user.id)
      .limit(1);
    const p = data?.[0];
    ownNames = [p?.first_name, p?.last_name].filter(
      (n): n is string => typeof n === 'string' && n.length > 0,
    );
  } catch {
    ownNames = [];
  }
  const { text } = prepareText(payload.text, ownNames);
  // Une phrase réduite à des identifiants ne contient rien à extraire : ni modèle, ni quota.
  if (!hasContent(text)) return json(200, { empty: true, fields: {} });

  // 5. Quota quotidien (incrément atomique en base, avec le JWT de l'utilisateur).
  const { data: remaining, error: quotaError } = await supabase.rpc('consume_day_extraction_quota', {
    p_limit: DAILY_LIMIT,
  });
  if (quotaError) return json(500, { error: 'quota_unavailable' });
  if (remaining === -1) return json(429, { error: 'daily_limit', remaining: 0 });

  // 6. Appel du modèle : appel d'outil forcé ; uniquement le texte nettoyé et la liste des prises.
  const anthropic = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  const intakes = JSON.stringify(
    payload.intakes.map((i) => ({ id: i.id, medication: i.medication, time: i.time })),
  );
  try {
    const response = await anthropic.messages.create({
      model: MODEL(),
      max_tokens: 600,
      system: SYSTEM_PROMPT,
      tools: [RECORD_DAY_TOOL],
      tool_choice: { type: 'tool', name: RECORD_DAY_TOOL.name },
      messages: [
        {
          role: 'user',
          content: `<language>${payload.lang}</language>\n<intakes>${intakes}</intakes>\n<sentence>${text}</sentence>`,
        },
      ],
    });
    const call = response.content.find((b) => b.type === 'tool_use' && b.name === RECORD_DAY_TOOL.name);
    const raw = call && call.type === 'tool_use' ? call.input : null;
    // 7. On ne croit pas le modèle : seules les valeurs PROUVÉES par la phrase sortent, sans aucun texte libre.
    const { fields } = validateOutput(raw, text, new Set(payload.intakes.map((i) => i.id)));
    return json(200, { empty: Object.keys(fields).length === 0, fields, remaining });
  } catch (error) {
    // Aucun message du fournisseur n'est journalisé ni renvoyé : il pourrait contenir la phrase.
    if (error instanceof Anthropic.RateLimitError) return json(503, { error: 'busy', remaining });
    if (error instanceof Anthropic.AuthenticationError)
      return json(503, { error: 'not_configured', remaining });
    return json(502, { error: 'upstream', remaining });
  }
});
