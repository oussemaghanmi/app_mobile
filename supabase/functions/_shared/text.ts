// Utilitaires de texte partagés par les Edge Functions d'IA (« Dites votre journée », « Mon traitement expliqué ») :
// normalisation pour comparer, et retrait des identifiants avant tout envoi à un modèle. Fonctions pures.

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
