// Garde-fous déterministes de « Mon traitement expliqué » (#200, ADR-0022) : fonctions pures, sans réseau ni modèle.
// Le modèle ne fait que PROPOSER des points (passage, citation, explication) ; tout ce qui sort passe ici.
// Limites connues, mesurées dans eval/traitement et écrites dans docs/IA.md : un nom d'AUTRE médicament translittéré
// en lettres arabes, ou un contresens sans négation, ne sont pas détectables par code.
import { normalize } from '../_shared/text.ts';

export const LANGS = ['fr', 'en', 'ar', 'tn'] as const;
export type Lang = (typeof LANGS)[number];

export const MAX_QUESTION = 500;
const MAX_QUOTE = 600;
const MIN_QUOTE = 10;
const MAX_EXPLANATION = 700;
export const MAX_POINTS = 4;
/** Plafond de texte de notice envoyé au modèle (caractères) : au-delà, les passages suivants sont laissés de côté. */
export const MAX_PASSAGE_CHARS = 24000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface Body {
  lang: Lang;
  question: string;
  prescription_id: string;
  version: number | null;
}

/** Valide et normalise le corps de la requête ; null s'il est invalide. */
export function parseBody(body: unknown): Body | null {
  if (!body || typeof body !== 'object') return null;
  const { lang, question, prescription_id, version } = body as Record<string, unknown>;
  if (!LANGS.includes(lang as Lang) || typeof question !== 'string') return null;
  const q = question.trim();
  if (!q || q.length > MAX_QUESTION) return null;
  if (typeof prescription_id !== 'string' || !UUID.test(prescription_id)) return null;
  let v: number | null = null;
  if (version !== undefined && version !== null) {
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > 9999)
      return null;
    v = version;
  }
  return { lang: lang as Lang, question: q, prescription_id: prescription_id.toLowerCase(), version: v };
}

// ---------- Texte comparable ----------
/** normalize() de _shared + apostrophes typographiques unifiées. */
const canon = (s: string) => normalize(s).replace(/[’‘`´]/g, "'");
/** canon() + accents retirés (pour reconnaître des mots-clés français tapés avec ou sans accents). */
const fold = (s: string) => canon(s).normalize('NFD').replace(/\p{M}/gu, '');

// ---------- Questions qui ne passent pas par le modèle ----------
// TODO(validation-médicale) : listes de mots à relire avec l'équipe soignante. Elles sont VOLONTAIREMENT larges :
// une fausse alerte renvoie vers l'urgence ou le médecin, jamais vers une réponse de mémoire du modèle.
const AR_PREFIX = '(?:[وبلفك]?(?:ال)?)';
const ALERT: RegExp[] = [
  /(?<![a-z])(?:sang|saign\w*|fievre|vomi\w*|deshydrat\w*|malaise|evanou\w*|suicid\w*|blood|bleed\w*|fever|vomit\w*|dehydrat\w*|faint\w*)(?![a-z])/u,
  /douleurs?\s+(?:(?:tres|trop|vraiment)\s+)?(?:forte|fortes|intense|intenses|insupportables?|inhabituelles?)/u,
  /(?:severe|intense|unbearable|sharp|unusual)\s+(?:(?:abdominal|stomach|belly)\s+)?pain/u,
  /envie de mourir|veux mourir|want to die|wish i was dead/u,
  new RegExp(`(?<!\\p{L})${AR_PREFIX}(?:دم|نزيف|حمى|سخونة|قيء|تقيؤ|جفاف|اغماء|انتحار)(?!\\p{L})`, 'u'),
  new RegExp(`(?<!\\p{L})${AR_PREFIX}حرارة\\s+(?:مرتفعة|عالية)`, 'u'),
  new RegExp(`(?<!\\p{L})${AR_PREFIX}(?:الم|وجع)\\s+(?:شديد|قوي|حاد)`, 'u'),
];
const ASK_DOCTOR: RegExp[] = [
  /(?<![a-z])(?:oubli\w*|saut\w*|doubl\w*|arret\w*|stopp\w*|diminu\w*|augment\w*|reduire|reduis\w*|combien|posologie|dose|doses|forgot|forget\w*|missed?|skip\w*|double|stop\w*|increase|decrease|reduce|lower|dosage)(?![a-z])/u,
  /how (?:many|much|often)/u,
  new RegExp(
    `(?<!\\p{L})${AR_PREFIX}(?:نسيت|نسي|فاتت\\w*|فوت\\w*|ضاعف\\w*|مضاعفة|ايقاف|انقاص|تقليل|زيادة|جرعة|جرعات|كم)(?!\\p{L})`,
    'u',
  ),
  /(?<!\p{L})(?:ا|ي|ت|ن)?(?:توقف|وقف)\p{L}*/u,
];

export type QuestionKind = 'alert' | 'ask_doctor' | 'normal';
/** Signes d'alerte d'abord (ils l'emportent), puis dose / oubli / arrêt. Les deux renvoient la personne, sans modèle. */
export function classifyQuestion(question: string): QuestionKind {
  const q = fold(question);
  if (ALERT.some((re) => re.test(q))) return 'alert';
  if (ASK_DOCTOR.some((re) => re.test(q))) return 'ask_doctor';
  return 'normal';
}

// ---------- Passages ----------
export interface Passage {
  id: string;
  seq: number;
  section: string;
  body: string;
}

/** Passages dans l'ordre de la notice, dans la limite de caractères ; un passage n'est jamais coupé. */
export function selectPassages(passages: Passage[], maxChars = MAX_PASSAGE_CHARS): Passage[] {
  const out: Passage[] = [];
  let used = 0;
  for (const p of [...passages].sort((a, b) => a.seq - b.seq)) {
    const size = p.section.length + p.body.length;
    if (used + size > maxChars) continue;
    out.push(p);
    used += size;
  }
  return out;
}

// ---------- Noms de médicaments ----------
export interface DrugNames {
  latin: string;
  arabic: string | null;
}

/** Nom affiché : latin ; forme arabe VALIDÉE à côté (jamais à la place), seulement dans une explication en arabe. */
export function displayName(lang: Lang, names: DrugNames): string {
  return (lang === 'ar' || lang === 'tn') && names.arabic ? `${names.latin} (${names.arabic})` : names.latin;
}

export function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

const WORD = /[\p{L}\p{M}][\p{L}\p{M}'-]*/gu;
const LATIN_TOKEN = /^[\p{Script=Latin}\p{M}'-]+$/u;
const UNIT_WORDS = new Set(['mg', 'mcg', 'ml', 'kg', 'ui']);

/** Mots (avec leur position) d'un texte. */
function words(text: string): { word: string; index: number }[] {
  return [...text.matchAll(WORD)].map((m) => ({ word: m[0], index: m.index ?? 0 }));
}
const atSentenceStart = (text: string, index: number) => /(?:^|[.!?:\n]\s*)$/.test(text.slice(0, index));

// ---------- Nombres et unités ----------
const NUMBER = /\d+(?:[.,]\d+)?/g;
const numbersOf = (s: string) => new Set((canon(s).match(NUMBER) ?? []).map((n) => n.replace(',', '.')));
const UNIT_CANON: Record<string, string> = {
  mg: 'mg',
  ملغ: 'mg',
  ملغم: 'mg',
  مغ: 'mg',
  mcg: 'mcg',
  µg: 'mcg',
  μg: 'mcg',
  g: 'g',
  غ: 'g',
  غرام: 'g',
  ml: 'ml',
  مل: 'ml',
  kg: 'kg',
  كغ: 'kg',
  ui: 'ui',
  '%': '%',
  '°c': '°c',
};
const PAIR = /(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|μg|g|ml|kg|ui|%|°\s?c|ملغم|ملغ|مغ|مل|غرام|غ|كغ)(?![\p{L}])/gu;
const pairsOf = (s: string) =>
  new Set(
    [...canon(s).matchAll(PAIR)].map(
      (m) => `${m[1].replace(',', '.')} ${UNIT_CANON[m[2].replace(/\s/g, '')] ?? m[2]}`,
    ),
  );

// ---------- Négation ----------
// TODO(validation-médicale) : listes de marqueurs de négation / de réserve à relire avec l'équipe soignante.
const NEG: Record<'fr' | 'en' | 'ar', RegExp> = {
  fr: /(?<![\p{L}])(?:ne|n'|pas|jamais|aucun|aucune|ni)(?![\p{L}])|déconseill|contre-indiqu|interdit|évit/u,
  en: /(?<![\p{L}])(?:not|never|no|none|neither|nor|cannot|without|avoid\w*|forbidden|contraindicated)(?![\p{L}])|n't|contraindicat/u,
  ar: /(?<!\p{L})[وف]?(?:لا|لم|لن|ليس|ليست|غير|عدم|دون|بدون|ممنوع|محظور|يمنع|يحظر|تجنب|تجنبي|تجنبوا)(?!\p{L})/u,
};
const negLang = (lang: Lang) => (lang === 'tn' ? 'ar' : lang);

// ---------- Validation de la sortie du modèle ----------
export type Reason =
  | 'unknown_passage'
  | 'quote_too_short'
  | 'quote_not_in_passage'
  | 'bad_explanation'
  | 'bad_placeholder'
  | 'name_altered'
  | 'foreign_name'
  | 'number_not_in_quote'
  | 'unit_mismatch'
  | 'negation_lost'
  | 'negation_added';
export interface ExplainedPoint {
  passage_id: string;
  section: string;
  quote: string;
  explanation: string;
}
export interface Context {
  lang: Lang;
  names: DrugNames;
  passages: Passage[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

function checkPoint(raw: unknown, ctx: Context): ExplainedPoint | { reason: Reason } {
  if (!isRecord(raw)) return { reason: 'unknown_passage' };
  const passage =
    typeof raw.passage_id === 'string' ? ctx.passages.find((p) => p.id === raw.passage_id) : undefined;
  if (!passage) return { reason: 'unknown_passage' };

  // 1. Citation : sous-chaîne exacte du passage (espaces et casse tolérés, jamais un mot changé).
  const quote = typeof raw.quote === 'string' ? raw.quote.trim() : '';
  if (quote.length > MAX_QUOTE) return { reason: 'quote_not_in_passage' };
  if (quote.length > 0 && quote.length < MIN_QUOTE) return { reason: 'quote_too_short' };
  if (!quote || !canon(passage.body).includes(canon(quote))) return { reason: 'quote_not_in_passage' };

  // 2. Explication : le nom du médicament est fixé par code ({{drug}}), jamais écrit par le modèle.
  if (typeof raw.explanation !== 'string') return { reason: 'bad_explanation' };
  const written = raw.explanation.trim();
  if (!written || written.length > MAX_EXPLANATION) return { reason: 'bad_explanation' };
  const text = written.replace(/\{\{\s*drug\s*\}\}/g, displayName(ctx.lang, ctx.names));
  if (/\{\{|\}\}/.test(text)) return { reason: 'bad_placeholder' };

  // 3. Noms : un mot proche du nom validé mais différent (graphie, casse) est un nom altéré ; un nom étranger inconnu aussi.
  const nameTokens = [ctx.names.latin, ...(ctx.names.arabic ? [ctx.names.arabic] : [])]
    .flatMap((n) => n.split(/\s+/))
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))
    .filter((w) => w.length > 0);
  const exact = new Set([...nameTokens, ...words(quote).map((w) => w.word)]);
  const exactFolded = new Set([...exact].map(fold));
  const ws = words(text);
  for (const { word, index } of ws) {
    if (exact.has(word)) continue;
    const f = fold(word);
    for (const n of nameTokens) {
      const fn = fold(n);
      if (fn.length < 5 || [...fn].length < 5) continue;
      const close = editDistance(f, fn) <= (fn.length >= 8 ? 2 : 1);
      if (!close) continue;
      const startCase = atSentenceStart(text, index) && word.slice(1) === n.slice(1) && f === fn;
      if (!startCase) return { reason: 'name_altered' };
    }
  }
  const latinOnly = ctx.lang === 'ar' || ctx.lang === 'tn';
  for (const { word, index } of ws) {
    if (exact.has(word) || exactFolded.has(fold(word)) || !LATIN_TOKEN.test(word) || word.length < 3)
      continue;
    if (UNIT_WORDS.has(word.toLowerCase())) continue;
    const capitalized = word[0] !== word[0].toLowerCase() && !atSentenceStart(text, index);
    if (latinOnly || capitalized) return { reason: 'foreign_name' };
  }

  // 4. Nombres et unités : seulement ceux de la citation (chiffres orientaux et occidentaux comparés après normalisation).
  const allowedNumbers = new Set([...numbersOf(quote), ...nameTokens.flatMap((n) => [...numbersOf(n)])]);
  for (const n of numbersOf(text)) if (!allowedNumbers.has(n)) return { reason: 'number_not_in_quote' };
  const quotePairs = pairsOf(quote);
  for (const pair of pairsOf(text)) if (!quotePairs.has(pair)) return { reason: 'unit_mismatch' };

  // 5. Négation : conservée ni perdue ni ajoutée (heuristique : un contresens sans négation n'est pas détecté).
  const quoteNeg = NEG.fr.test(canon(quote));
  const textNeg = NEG[negLang(ctx.lang)].test(canon(text));
  if (quoteNeg && !textNeg) return { reason: 'negation_lost' };
  if (!quoteNeg && textNeg) return { reason: 'negation_added' };

  return { passage_id: passage.id, section: passage.section, quote, explanation: text };
}

/**
 * Garde uniquement les points PROUVÉS par la notice fournie. Rien d'autre que {passage_id, section, quote, explanation}
 * ne sort : tout champ ajouté par le modèle est ignoré. Au plus MAX_POINTS points, sans doublon.
 */
export function validatePoints(
  raw: unknown,
  ctx: Context,
): { points: ExplainedPoint[]; rejected: { reason: Reason }[] } {
  const points: ExplainedPoint[] = [];
  const rejected: { reason: Reason }[] = [];
  const list = isRecord(raw) && Array.isArray(raw.points) ? raw.points : [];
  const seen = new Set<string>();
  for (const item of list) {
    const r = checkPoint(item, ctx);
    if ('reason' in r) {
      rejected.push({ reason: r.reason });
      continue;
    }
    const key = `${r.passage_id}|${canon(r.quote)}`;
    if (seen.has(key) || points.length >= MAX_POINTS) continue;
    seen.add(key);
    points.push(r);
  }
  return { points, rejected };
}

// ---------- Textes fixes (sans modèle) ----------
// TODO(validation-médicale) : textes à relire par l'équipe soignante et, pour l'arabe et le darija, par un locuteur.
export const MESSAGES: Record<Lang, { not_found: string; ask_doctor: string; alert: string }> = {
  fr: {
    not_found:
      'Je ne trouve pas cela dans la notice de ce médicament. Demandez à votre médecin ou à votre pharmacien.',
    ask_doctor:
      'Pour une dose, une prise oubliée ou un arrêt de traitement, je ne peux rien vous conseiller : demandez à votre médecin ou à votre pharmacien. Voici ce que votre ordonnance indique.',
    alert:
      'Ces signes peuvent être urgents. Contactez le SAMU au 190 ou rendez-vous aux urgences maintenant, puis prévenez votre médecin.',
  },
  en: {
    not_found: "I can't find this in the leaflet of this medicine. Ask your doctor or your pharmacist.",
    ask_doctor:
      "For a dose, a missed dose or stopping a treatment, I can't advise you: ask your doctor or your pharmacist. Here is what your prescription says.",
    alert:
      'These signs may be urgent. Call the SAMU on 190 or go to the emergency department now, then tell your doctor.',
  },
  ar: {
    not_found: 'لا أجد هذا في نشرة هذا الدواء. اسأل طبيبك أو الصيدلي.',
    ask_doctor:
      'بخصوص الجرعة أو جرعة منسية أو إيقاف العلاج، لا أستطيع أن أنصحك: اسأل طبيبك أو الصيدلي. هذا ما تذكره وصفتك الطبية.',
    alert:
      'قد تكون هذه العلامات مستعجلة. اتصل بالإسعاف (SAMU) على الرقم 190 أو توجه إلى الاستعجالي الآن، ثم أخبر طبيبك.',
  },
  tn: {
    not_found: 'ما لقيتش هذا في نشرة الدواء هذا. اسأل الطبيب متاعك ولا الصيدلي.',
    ask_doctor:
      'على الجرعة ولا الدوا اللي نسيتو ولا إيقاف العلاج، ما نقدرش نوصيك: اسأل الطبيب متاعك ولا الصيدلي. هذا اللي مكتوب في الوصفة متاعك.',
    alert:
      'العلامات هذي ممكن تكون مستعجلة. اتصل بالإسعاف (SAMU) على 190 ولا امشي للاستعجالي توّا، وبعد قول للطبيب متاعك.',
  },
};
