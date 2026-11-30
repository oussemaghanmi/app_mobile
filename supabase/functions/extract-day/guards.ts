// Garde-fous déterministes de « Dites votre journée » (#196, ADR-0022) : fonctions pures, sans réseau ni modèle.
// Le modèle ne fait que PROPOSER ; tout ce qui sort passe ici. La personne confirme ensuite chaque valeur.

export const LANGS = ['fr', 'en', 'ar', 'tn'] as const;
export type Lang = (typeof LANGS)[number];

export const MAX_TEXT = 2000;
export const MAX_INTAKES = 12;
const MAX_EVIDENCE = 300;

export interface IntakeContext {
  id: string;
  medication: string;
  time: string;
}
export interface Body {
  lang: Lang;
  text: string;
  intakes: IntakeContext[];
}

/** Valide et normalise le corps de la requête ; null s'il est invalide. */
export function parseBody(body: unknown): Body | null {
  if (!body || typeof body !== 'object') return null;
  const { lang, text, intakes } = body as { lang?: unknown; text?: unknown; intakes?: unknown };
  if (!LANGS.includes(lang as Lang) || typeof text !== 'string') return null;
  const clean = text.trim();
  if (!clean || clean.length > MAX_TEXT) return null;
  const list: IntakeContext[] = [];
  if (intakes !== undefined) {
    if (!Array.isArray(intakes) || intakes.length > MAX_INTAKES) return null;
    const seen = new Set<string>();
    for (const i of intakes) {
      if (!i || typeof i !== 'object') return null;
      const { id, medication, time } = i as Record<string, unknown>;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || seen.has(id)) return null;
      if (typeof medication !== 'string' || medication.length < 1 || medication.length > 120) return null;
      if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
      seen.add(id);
      list.push({ id, medication, time });
    }
  }
  return { lang: lang as Lang, text: clean, intakes: list };
}

// ---------- Texte comparable ----------
const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
/** NFKC, minuscules, chiffres arabes orientaux → occidentaux, voyelles courtes et tatwil retirés, alef unifié, espaces réduits. */
export function normalize(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[٠-٩]/g, (c) => String(ARABIC_INDIC.indexOf(c)))
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- Identifiants retirés avant l'envoi au modèle ----------
const DIGIT = '[0-9٠-٩]';
// 7 chiffres ou plus, séparés au plus par un espace, un point ou un tiret : numéro de téléphone.
const PHONE = new RegExp(`(?<![0-9٠-٩])\\+?(?:${DIGIT}[\\s.\\-]?){6,}${DIGIT}(?![0-9٠-٩])`, 'gu');
const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/gu;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Retire numéros de téléphone, e-mails et le prénom et le nom du compte (mots entiers, sans tenir compte de la casse),
 * et neutralise les chevrons (le texte est une donnée entre balises, il ne peut pas les refermer). Les noms d'autres
 * personnes ne peuvent pas être détectés : limite documentée dans docs/IA.md.
 */
export function prepareText(text: string, ownNames: string[]): { text: string; redactions: number } {
  let out = text.replace(/[<>]/g, ' ');
  let redactions = 0;
  const sub = (re: RegExp, by: string) => {
    out = out.replace(re, () => {
      redactions++;
      return by;
    });
  };
  sub(EMAIL, '[email]');
  sub(PHONE, '[tel]');
  const parts = ownNames
    .flatMap((n) => [n, ...n.split(/\s+/)])
    .map((n) => n.trim())
    .filter((n) => n.length >= 2);
  for (const part of [...new Set(parts)].sort((a, b) => b.length - a.length))
    sub(new RegExp(`(?<![\\p{L}\\p{N}])${escape(part)}(?![\\p{L}\\p{N}])`, 'giu'), '[nom]');
  return { text: out.replace(/\s+/g, ' ').trim(), redactions };
}

// ---------- Validation de la sortie du modèle ----------
export type Reason =
  | 'no_evidence'
  | 'evidence_not_in_text'
  | 'not_integer'
  | 'out_of_range'
  | 'value_not_in_evidence'
  | 'unknown_intake'
  | 'bad_status'
  | 'duplicate_conflict';
export interface Rejection {
  field: string;
  reason: Reason;
}
export interface Proposed {
  value: number;
  evidence: string;
}
export interface ProposedIntake {
  intake_id: string;
  status: 'taken' | 'skipped';
  evidence: string;
}
export interface Fields {
  pain?: Proposed;
  stools?: Proposed;
  mood?: Proposed;
  intakes?: ProposedIntake[];
}

/** Bornes de la base (symptom_logs, mood_logs). */
const RANGES = { pain: [0, 10], stools: [0, 50], mood: [1, 5] } as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** La preuve doit exister dans la phrase envoyée ; renvoie la raison du refus, ou null. */
function evidenceProblem(evidence: unknown, text: string): { reason: Reason } | { ok: string } {
  if (typeof evidence !== 'string' || !evidence.trim() || evidence.length > MAX_EVIDENCE)
    return { reason: 'no_evidence' };
  if (!normalize(text).includes(normalize(evidence))) return { reason: 'evidence_not_in_text' };
  return { ok: evidence.trim() };
}

/**
 * Garde uniquement ce qui est PROUVÉ par la phrase : preuve présente dans le texte, valeur entière dans la plage de la
 * base, et — si la preuve contient des chiffres — valeur égale à l'un d'eux. Prises : seulement celles de la liste reçue.
 * Aucun champ libre ne sort : tout ce que le modèle ajoute est ignoré.
 */
export function validateOutput(
  raw: unknown,
  text: string,
  intakeIds: Set<string>,
): { fields: Fields; rejected: Rejection[] } {
  const fields: Fields = {};
  const rejected: Rejection[] = [];
  if (!isRecord(raw)) return { fields, rejected };

  for (const name of ['pain', 'stools', 'mood'] as const) {
    const f = raw[name];
    if (f === null || f === undefined) continue;
    if (!isRecord(f) || f.value === null || f.value === undefined) continue;
    const ev = evidenceProblem(f.evidence, text);
    if ('reason' in ev) {
      rejected.push({ field: name, reason: ev.reason });
      continue;
    }
    const value = f.value;
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      rejected.push({ field: name, reason: 'not_integer' });
      continue;
    }
    const [lo, hi] = RANGES[name];
    if (value < lo || value > hi) {
      rejected.push({ field: name, reason: 'out_of_range' });
      continue;
    }
    const numbers = (normalize(ev.ok).match(/\d+/g) ?? []).map(Number);
    if (numbers.length > 0 && !numbers.includes(value)) {
      rejected.push({ field: name, reason: 'value_not_in_evidence' });
      continue;
    }
    fields[name] = { value, evidence: ev.ok };
  }

  if (Array.isArray(raw.intakes)) {
    const byId = new Map<string, ProposedIntake>();
    const conflicted = new Set<string>();
    for (const i of raw.intakes) {
      if (!isRecord(i)) continue;
      const id = i.intake_id;
      if (typeof id !== 'string' || !intakeIds.has(id)) {
        rejected.push({ field: 'intakes', reason: 'unknown_intake' });
        continue;
      }
      if (i.status !== 'taken' && i.status !== 'skipped') {
        rejected.push({ field: 'intakes', reason: 'bad_status' });
        continue;
      }
      const ev = evidenceProblem(i.evidence, text);
      if ('reason' in ev) {
        rejected.push({ field: 'intakes', reason: ev.reason });
        continue;
      }
      const prev = byId.get(id);
      if (prev && prev.status !== i.status) conflicted.add(id);
      else if (!prev) byId.set(id, { intake_id: id, status: i.status, evidence: ev.ok });
    }
    for (const id of conflicted) {
      byId.delete(id);
      rejected.push({ field: 'intakes', reason: 'duplicate_conflict' });
    }
    if (byId.size > 0) fields.intakes = [...byId.values()];
  }
  return { fields, rejected };
}
