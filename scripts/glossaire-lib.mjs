// Import du glossaire des noms de médicaments (#210, ADR-0023) : validation d'un fichier JSON préparé et validé par
// une personne de l'équipe, puis génération du SQL à lancer par l'administration (SQL Editor). Aucune clé, aucun accès
// réseau : ce script ne se connecte à rien. Les règles reprennent les contraintes de 0030_glossaire_medicaments.sql.

const FIELDS = [
  'latin_name',
  'active_ingredient',
  'french_name',
  'arabic_name',
  'arabic_kind',
  'source',
  'source_url',
  'validated_by',
];
const ARABIC_KINDS = ['transliteration', 'recognized_use'];

const FROM = 'ÀÂÄÉÈÊËÎÏÔÖÙÛÜÇÑàâäéèêëîïôöùûüçñ';
const TO = 'AAAEEEEIIOOUUUCNaaaeeeeiioouuucn';

/** Même clé que `public.drug_name_key()` : minuscules, sans accents (liste fixe), espaces réduits. */
export function nameKey(name) {
  let out = '';
  for (const ch of String(name).trim()) {
    const i = FROM.indexOf(ch);
    out += i >= 0 ? TO[i] : ch;
  }
  return out.replace(/\s+/g, ' ').toLowerCase();
}

const len = (v) => String(v).trim().length;
const blank = (v) => v === undefined || v === null || len(v) === 0;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Erreurs d'une entrée (liste de textes, vide si l'entrée est valide). */
export function validateEntry(e) {
  const errors = [];
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['entrée : objet attendu'];
  for (const k of Object.keys(e)) if (!FIELDS.includes(k)) errors.push(`champ inconnu « ${k} »`);
  for (const k of FIELDS) {
    const v = e[k];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') errors.push(`${k} : texte attendu`);
    else if (CONTROL.test(v)) errors.push(`${k} : caractère de contrôle interdit`);
  }
  if (blank(e.latin_name)) errors.push('latin_name obligatoire');
  else if (len(e.latin_name) > 120) errors.push('latin_name : 120 caractères au plus');
  for (const k of ['active_ingredient', 'french_name', 'arabic_name'])
    if (!blank(e[k]) && len(e[k]) > 120) errors.push(`${k} : 120 caractères au plus`);
  if (blank(e.source)) errors.push('source obligatoire (d’où vient le nom)');
  else if (len(e.source) > 300) errors.push('source : 300 caractères au plus');
  if (blank(e.validated_by)) errors.push('validated_by obligatoire (qui a validé)');
  else if (len(e.validated_by) > 120) errors.push('validated_by : 120 caractères au plus');
  if (!blank(e.source_url) && !(/^https?:\/\//.test(e.source_url) && e.source_url.length <= 500))
    errors.push('source_url : lien http(s) de 500 caractères au plus');
  if (blank(e.arabic_name) !== blank(e.arabic_kind))
    errors.push('arabic_name et arabic_kind vont ensemble (le type n’est renseigné que si la source le dit)');
  if (!blank(e.arabic_kind) && !ARABIC_KINDS.includes(e.arabic_kind))
    errors.push(`arabic_kind : ${ARABIC_KINDS.join(' ou ')}`);
  return errors;
}

/** Valide tout le fichier ; renvoie { errors: [{ index, name, messages }] } (doublons de clé compris). */
export function validateAll(entries) {
  if (!Array.isArray(entries))
    return { errors: [{ index: -1, name: '', messages: ['le fichier doit contenir un tableau'] }] };
  const errors = [];
  const seen = new Map();
  entries.forEach((e, index) => {
    const messages = validateEntry(e);
    if (!blank(e?.latin_name)) {
      const key = nameKey(e.latin_name);
      if (seen.has(key)) messages.push(`doublon de « ${e.latin_name} » avec l'entrée ${seen.get(key) + 1}`);
      else seen.set(key, index);
    }
    if (messages.length) errors.push({ index, name: e?.latin_name ?? '', messages });
  });
  return { errors };
}

/** Texte SQL entre apostrophes (apostrophes doublées) ; null pour une valeur absente ou vide. */
export const sqlText = (v) => (blank(v) ? 'null' : `'${String(v).trim().replace(/'/g, "''")}'`);

/** SQL d'import (une transaction) ; une ligne dont le nom est déjà validé est ignorée, jamais écrasée. */
export function toSql(entries) {
  const rows = entries.map(
    (e) =>
      `  (${[
        sqlText(e.latin_name),
        sqlText(e.active_ingredient),
        sqlText(e.french_name),
        sqlText(e.arabic_name),
        sqlText(e.arabic_kind),
        sqlText(e.source),
        sqlText(e.source_url),
        "'validated'",
        sqlText(e.validated_by),
        'now()',
      ].join(', ')})`,
  );
  return [
    'begin;',
    'insert into public.drug_glossary',
    '  (latin_name, active_ingredient, french_name, arabic_name, arabic_kind, source, source_url, status, validated_by, validated_at)',
    'values',
    rows.join(',\n'),
    "on conflict (name_key) where status = 'validated' do nothing;",
    'commit;',
    '',
  ].join('\n');
}
