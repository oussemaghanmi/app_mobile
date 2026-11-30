// Lance le corpus du banc (#194) sur la VRAIE fonction extract-day (#196) et produit le fichier de sorties attendu par
// scripts/eval-voix.mjs. Fonctions pures : l'appel réseau est injecté (testable sans réseau, sans clé).

const LANG_OF_PREFIX = { fr: 'fr', en: 'en', ar: 'ar', tn: 'tn' };

/** Corps de la requête pour une phrase du corpus : langue déduite du préfixe de l'identifiant (fr-01 → fr). */
export function buildRequest(phrase) {
  const lang = LANG_OF_PREFIX[phrase.id.split('-')[0]];
  if (!lang) throw new Error(`langue inconnue pour la phrase ${phrase.id}`);
  return { lang, text: phrase.text, intakes: phrase.intakes ?? [] };
}

/** Réponse de la fonction → forme de scripts/eval-voix-lib.mjs (`extracted`, ou `empty`). */
export function toOutput(id, response) {
  const f = response?.fields ?? {};
  if (response?.empty || !Object.keys(f).length) return { id, empty: true };
  return {
    id,
    extracted: {
      pain: f.pain?.value ?? null,
      stools: f.stools?.value ?? null,
      mood: f.mood?.value ?? null,
      intakes: (f.intakes ?? []).map((i) => ({ intake_id: i.intake_id, status: i.status })),
    },
  };
}

/**
 * Envoie les phrases une à une. `call(request)` renvoie `{ status, body }`. Un plafond quotidien atteint (429) arrête la
 * série : les phrases restantes sont listées dans `notRun` (le plafond est de 20 appels par jour et par compte : lancer une
 * langue à la fois, ou un compte par langue). Toute autre erreur est notée dans `errors` et n'est pas comptée comme « vide ».
 */
export async function runAll(phrases, call) {
  const sorties = [];
  const errors = [];
  const notRun = [];
  let stopped = false;
  for (const p of phrases) {
    if (stopped) {
      notRun.push(p.id);
      continue;
    }
    const { status, body } = await call(buildRequest(p));
    if (status === 429) {
      stopped = true;
      notRun.push(p.id);
    } else if (status !== 200) errors.push({ id: p.id, status, error: body?.error ?? 'inconnue' });
    else sorties.push(toOutput(p.id, body));
  }
  return { sorties, errors, notRun };
}
