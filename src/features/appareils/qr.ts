// Lecture des codes QR d'appareils (#137, ADR-0017). Fonctions pures : aucune lecture caméra ici.
// Deux usages, sans supposer de norme d'appairage médicale :
//   1. QR d'inscription CrohnCare « CRONCARE-ENROLL:1:<jeton> » créé par un soignant (migration 0020) ;
//   2. QR de l'emballage : seul l'identifiant d'appareil GS1 (UDI : GTIN en (01), numéro de série en (21)) est lu,
//      pour reconnaître un modèle de la liste testée par l'équipe. Tout autre contenu est « inconnu ».
// Une adresse lue dans un QR n'est JAMAIS ouverte ni chargée : elle est seulement renvoyée pour être affichée.

export const ENROLL_PREFIX = 'CRONCARE-ENROLL:1:';
const TOKEN = /^[A-HJKMNP-Z2-9]{32}$/;
const GS = '\u001d'; // séparateur FNC1 des codes GS1

export type QrContent =
  | { kind: 'enrollment'; token: string }
  | { kind: 'device'; gtin: string; serial?: string }
  | { kind: 'url'; url: string }
  | { kind: 'unknown'; text: string };

/** Texte à mettre dans le QR d'inscription affiché par le soignant. */
export function enrollmentPayload(token: string): string {
  return ENROLL_PREFIX + token;
}

/** Clé de contrôle GS1 (modulo 10) d'un GTIN de 8, 12, 13 ou 14 chiffres. */
export function isValidGtin(gtin: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(gtin)) return false;
  const digits = gtin.split('').map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** GTIN normalisé sur 14 chiffres (zéros à gauche), comme dans l'identifiant (01). */
const gtin14 = (gtin: string) => gtin.padStart(14, '0');

function device(gtin: string, serial?: string): QrContent | null {
  if (!isValidGtin(gtin)) return null;
  const s = serial?.trim();
  return s ? { kind: 'device', gtin: gtin14(gtin), serial: s } : { kind: 'device', gtin: gtin14(gtin) };
}

/** « (01)…(21)… » : chaîne GS1 lisible par un humain. */
function parseParenthesized(text: string): QrContent | null {
  const fields = new Map<string, string>();
  for (const m of text.matchAll(/\((\d{2,4})\)([^(]*)/g)) fields.set(m[1], m[2]);
  const gtin = fields.get('01');
  return gtin ? device(gtin, fields.get('21')) : null;
}

/** « 01<14 chiffres>[…]21<série> » avec séparateurs FNC1, éventuellement précédé de l'identifiant de symbologie. */
function parseElementString(text: string): QrContent | null {
  const raw = text.replace(/^\][A-Za-z]\d/, '');
  if (!raw.startsWith('01')) return null;
  const gtin = raw.slice(2, 16);
  let serial: string | undefined;
  let rest = raw.slice(16);
  // Champs de longueur fixe possibles avant le numéro de série : (11), (17) dates sur 6 chiffres
  while (rest.length > 0) {
    if (rest.startsWith(GS)) rest = rest.slice(1);
    const ai = rest.slice(0, 2);
    if (ai === '11' || ai === '17') rest = rest.slice(8);
    else if (ai === '21' || ai === '10') {
      const end = rest.indexOf(GS);
      const value = end === -1 ? rest.slice(2) : rest.slice(2, end);
      if (ai === '21') serial = value;
      rest = end === -1 ? '' : rest.slice(end);
    } else break;
  }
  return device(gtin, serial);
}

/** Lien numérique GS1 : https://…/01/<gtin>[/21/<série>] (l'adresse n'est pas ouverte). */
function parseDigitalLink(url: URL): QrContent | null {
  const m = url.pathname.match(/\/01\/(\d{8,14})(?:\/21\/([^/]+))?/);
  return m ? device(m[1], m[2] ? decodeURIComponent(m[2]) : undefined) : null;
}

export function parseQr(input: string): QrContent {
  const text = input.trim();
  if (text.toUpperCase().startsWith(ENROLL_PREFIX)) {
    const token = text.slice(ENROLL_PREFIX.length).trim().toUpperCase();
    return TOKEN.test(token) ? { kind: 'enrollment', token } : { kind: 'unknown', text };
  }
  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      return parseDigitalLink(url) ?? { kind: 'url', url: url.href };
    } catch {
      return { kind: 'unknown', text };
    }
  }
  return parseParenthesized(text) ?? parseElementString(text) ?? { kind: 'unknown', text };
}
