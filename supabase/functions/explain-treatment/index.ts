// Edge Function « Mon traitement expliqué » (#200, ADR-0022) : vérifie le JWT, retrouve la prescription DE LA PERSONNE
// (et, pour une ancienne, sa version), la notice valable à cette date, puis demande au modèle des points qui ne
// reprennent que les passages fournis, avec citation exacte. Ne croit pas le modèle : tout passe par guards.ts.
// N'envoie au modèle que : la question nettoyée (téléphone, e-mail, nom du compte retirés), le nom du médicament et les
// passages de notice. Jamais de nom, d'identifiant, d'historique de santé, ni de journal privé. N'enregistre RIEN.
// Rien n'est journalisé (ni question, ni passages, ni erreurs du fournisseur).
// Questions d'alerte, de dose, d'oubli ou d'arrêt : réponse fixe, sans modèle et sans quota.
// Secrets : ANTHROPIC_API_KEY (obligatoire), EXPLAIN_TREATMENT_MODEL (optionnel).
import Anthropic from 'npm:@anthropic-ai/sdk@1.8.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { consentStatus } from '../_shared/consent.ts';
import { prepareText } from '../_shared/text.ts';
import {
  classifyQuestion,
  displayName,
  MESSAGES,
  parseBody,
  selectPassages,
  validatePoints,
  type DrugNames,
  type Passage,
} from './guards.ts';
import { EXPLAIN_TOOL, systemPrompt } from './prompt.ts';

const MODEL = () => Deno.env.get('EXPLAIN_TREATMENT_MODEL') || 'claude-haiku-5-5';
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
/** Date calendaire à Tunis (AAAA-MM-JJ). */
const tunisDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Tunis' });

interface PrescriptionRecord {
  medication: string;
  dosage: string;
  times_of_day: string[];
  start_date: string;
  end_date: string | null;
}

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
  const userId = userData.user.id;

  // 2. Validation de la requête.
  let payload: ReturnType<typeof parseBody>;
  try {
    payload = parseBody(await req.json());
  } catch {
    payload = null;
  }
  if (!payload) return json(400, { error: 'invalid_request' });
  const messages = MESSAGES[payload.lang];

  // 3. Signes d'alerte : message fixe, sans modèle, sans quota, sans lecture de données.
  const kind = classifyQuestion(payload.question);
  if (kind === 'alert') return json(200, { kind: 'alert', message: messages.alert });

  // 4. La prescription, ou sa version : celle de la personne (filtre explicite en plus du RLS).
  let record: PrescriptionRecord | null = null;
  let documentDate = tunisDate(new Date());
  try {
    if (payload.version === null) {
      const { data } = await supabase
        .from('prescriptions')
        .select('medication, dosage, times_of_day, start_date, end_date')
        .eq('id', payload.prescription_id)
        .eq('patient_id', userId)
        .limit(1);
      record = (data?.[0] as PrescriptionRecord | undefined) ?? null;
    } else {
      const { data } = await supabase
        .from('prescription_versions')
        .select('medication, dosage, times_of_day, start_date, end_date, valid_from')
        .eq('prescription_id', payload.prescription_id)
        .eq('patient_id', userId)
        .eq('version', payload.version)
        .limit(1);
      const row = data?.[0] as (PrescriptionRecord & { valid_from: string }) | undefined;
      if (row) {
        record = row;
        documentDate = tunisDate(new Date(row.valid_from));
      }
    }
  } catch {
    record = null;
  }
  if (!record) return json(404, { error: 'not_found' });
  const prescription = {
    medication: record.medication,
    dosage: record.dosage,
    times_of_day: record.times_of_day,
    start_date: record.start_date,
    end_date: record.end_date,
  };
  const oldDate = payload.version === null ? null : documentDate;

  // 5. Dose, oubli, arrêt : renvoi au médecin ; la prescription est AFFICHÉE telle qu'enregistrée, rien n'est calculé.
  if (kind === 'ask_doctor')
    return json(200, { kind: 'ask_doctor', message: messages.ask_doctor, prescription });

  // Consentement de la personne, vérifié ici : sans lui, ni quota, ni modèle, ni lecture de profil.
  const consent = await consentStatus(supabase, userData.user.id, 'treatment_explanation');
  if (consent === 'unavailable') return json(500, { error: 'consent_unavailable' });
  if (consent === 'refused') return json(403, { error: 'consent_required' });

  // 6. Service configuré ? Vérifié AVANT le quota : un service indisponible ne coûte aucun appel du jour.
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json(503, { error: 'not_configured' });

  // 7. Notice valable à la date de la prescription (correspondance explicite obligatoire) et ses passages.
  let doc: Record<string, unknown> | null = null;
  let passages: Passage[] = [];
  try {
    const { data } = await supabase.rpc('document_for', {
      p_medication: record.medication,
      p_at: documentDate,
      p_language: 'fr',
    });
    doc = (data?.[0] as Record<string, unknown> | undefined) ?? null;
    if (doc) {
      // Qui a validé ce document et quand : affiché avec la réponse (document_for ne le renvoie pas).
      const meta = await supabase
        .from('drug_documents')
        .select('validated_by, validated_at')
        .eq('id', doc.document_id as string)
        .limit(1);
      const m = meta.data?.[0] as { validated_by?: string | null; validated_at?: string | null } | undefined;
      doc = { ...doc, validated_by: m?.validated_by ?? null, validated_at: m?.validated_at ?? null };
      const res = await supabase
        .from('drug_document_passages')
        .select('id, seq, section, body')
        .eq('document_id', doc.document_id as string)
        .order('seq');
      passages = selectPassages((res.data as Passage[] | null) ?? []);
    }
  } catch {
    doc = null;
  }
  const notFound = () =>
    json(200, { kind: 'not_found', message: messages.not_found, prescription, old_date: oldDate });
  if (!doc || passages.length === 0) return notFound();

  // 8. Nom affiché : glossaire VALIDÉ, sinon le nom tel qu'écrit dans la prescription. Jamais traduit par le modèle.
  let names: DrugNames = { latin: record.medication, arabic: null };
  try {
    const { data } = await supabase.rpc('glossary_names', { p_medication: record.medication });
    const row = data?.[0] as { latin_name?: string; arabic_name?: string | null } | undefined;
    if (row?.latin_name) names = { latin: row.latin_name, arabic: row.arabic_name ?? null };
  } catch {
    // glossaire illisible : nom de la prescription, sans forme arabe
  }

  // 9. Identifiants retirés de la question (téléphone, e-mail, prénom et nom du compte). Profil illisible : on continue sans.
  let ownNames: string[] = [];
  try {
    const { data } = await supabase
      .from('profiles')
      .select('first_name, last_name')
      .eq('id', userId)
      .limit(1);
    const p = data?.[0];
    ownNames = [p?.first_name, p?.last_name].filter(
      (n): n is string => typeof n === 'string' && n.length > 0,
    );
  } catch {
    ownNames = [];
  }
  const { text: question } = prepareText(payload.question, ownNames);
  if (!hasContent(question)) return notFound();

  // 10. Quota quotidien (incrément atomique en base, avec le JWT de l'utilisateur).
  const { data: remaining, error: quotaError } = await supabase.rpc('consume_treatment_explanation_quota', {
    p_limit: DAILY_LIMIT,
  });
  if (quotaError) return json(500, { error: 'quota_unavailable' });
  if (remaining === -1) return json(429, { error: 'daily_limit', remaining: 0 });

  // 11. Appel du modèle : appel d'outil forcé ; uniquement question nettoyée, nom du médicament et passages.
  const anthropic = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  const passageData = JSON.stringify(
    passages.map((p) => ({ passage_id: p.id, section: p.section, text: p.body })),
  );
  try {
    const response = await anthropic.messages.create({
      model: MODEL(),
      max_tokens: 1200,
      system: systemPrompt(payload.lang),
      tools: [EXPLAIN_TOOL],
      tool_choice: { type: 'tool', name: EXPLAIN_TOOL.name },
      messages: [
        {
          role: 'user',
          content: `<language>${payload.lang}</language>\n<medicine>${names.latin}</medicine>\n<question>${question}</question>\n<passages>${passageData}</passages>`,
        },
      ],
    });
    const call = response.content.find((b) => b.type === 'tool_use' && b.name === EXPLAIN_TOOL.name);
    const raw = call && call.type === 'tool_use' ? call.input : null;
    // 12. On ne croit pas le modèle : seuls les points PROUVÉS par la notice sortent.
    const { points } = validatePoints(raw, { lang: payload.lang, names, passages });
    if (points.length === 0)
      return json(200, {
        kind: 'not_found',
        message: messages.not_found,
        prescription,
        old_date: oldDate,
        remaining,
      });
    return json(200, {
      kind: 'answer',
      points,
      prescription: { ...prescription, display_name: displayName(payload.lang, names) },
      old_date: oldDate,
      document: {
        title: doc.title,
        version: doc.version,
        document_date: doc.document_date,
        is_exact: doc.is_exact,
        source: doc.source,
        source_url: doc.source_url ?? null,
        validated_by: doc.validated_by ?? null,
        validated_at: doc.validated_at ?? null,
      },
      remaining,
    });
  } catch (error) {
    // Aucun message du fournisseur n'est journalisé ni renvoyé : il pourrait contenir la question.
    if (error instanceof Anthropic.RateLimitError) return json(503, { error: 'busy', remaining });
    if (error instanceof Anthropic.AuthenticationError)
      return json(503, { error: 'not_configured', remaining });
    return json(502, { error: 'upstream', remaining });
  }
});
