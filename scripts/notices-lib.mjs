// Lecture des notices à ingérer (#199) : Markdown avec un en-tête de métadonnées, découpé par rubrique (« ## »).
// Logique pure, testée dans notices-lib.test.mjs. Un document sans source, sans date ou sans validateur est refusé.

const FIELDS = {
  medicament: 'medication',
  titre: 'title',
  langue: 'language',
  source: 'source',
  lien: 'sourceUrl',
  date: 'documentDate',
  valide_par: 'validatedBy',
};
const LANGUAGES = ['fr', 'ar', 'en'];

/** Même règle que public.medication_key() (0028) : minuscules, espaces réduits, aucune approximation. */
export function medicationKey(name) {
  const k = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return k || null;
}

/** @returns {{ notice?: object, errors: string[] }} */
export function parseNotice(text, file = 'document') {
  const errors = [];
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(String(text ?? ''));
  if (!m) return { errors: [`${file} : en-tête « --- … --- » absent`] };
  const meta = { language: 'fr', sourceUrl: null };
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^\s*([a-z_]+)\s*:\s*(.*?)\s*$/.exec(line);
    if (!kv || !line.trim()) continue;
    const field = FIELDS[kv[1]];
    if (field) meta[field] = kv[2] || null;
  }
  const passages = [];
  let current = null;
  for (const line of m[2].split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) {
      current = { section: h[1], body: '' };
      passages.push(current);
    } else if (current) {
      current.body += (current.body ? '\n' : '') + line;
    }
  }
  for (const p of passages) p.body = p.body.trim();

  if (!medicationKey(meta.medication)) errors.push(`${file} : « medicament » manquant`);
  if (!meta.title) errors.push(`${file} : « titre » manquant`);
  if (!meta.source) errors.push(`${file} : « source » manquante`);
  if (
    !meta.documentDate ||
    !/^\d{4}-\d{2}-\d{2}$/.test(meta.documentDate) ||
    Number.isNaN(Date.parse(meta.documentDate))
  )
    errors.push(`${file} : « date » manquante ou invalide (AAAA-MM-JJ)`);
  if (!meta.validatedBy)
    errors.push(`${file} : « valide_par » manquant (validation par une personne soignante)`);
  if (!LANGUAGES.includes(meta.language)) errors.push(`${file} : « langue » doit être fr, ar ou en`);
  if (passages.length === 0) errors.push(`${file} : aucune rubrique « ## »`);
  for (const p of passages) if (!p.body) errors.push(`${file} : rubrique « ${p.section} » vide`);

  return errors.length ? { errors } : { notice: { ...meta, passages }, errors };
}

/** Le document est-il identique (mêmes rubriques, mêmes textes) à la version publiée ? Alors rien à ingérer. */
export function samePassages(a, b) {
  return (
    a.length === b.length &&
    a.every((p, i) => p.section === b[i].section && p.body.trim() === b[i].body.trim())
  );
}
