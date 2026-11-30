// Banc d'évaluation de « Dites votre journée » (#194, ADR-0022) : fonctions pures, sans réseau, sans modèle.
// Deux maillons mesurés séparément : la RECONNAISSANCE (audio → texte, faite par le téléphone, #195) et l'EXTRACTION
// (texte → saisie proposée, faite par la fonction de #196). Les mesures de l'extraction se font champ par champ ; la
// décision d'activer une langue repose sur elle, pas sur le taux d'erreur de mots (qui est seulement rapporté).

export const FIELDS = ['pain', 'stools', 'mood'];
export const TAGS = [
  'multiple',
  'negation',
  'number_words',
  'ambiguous_quantity',
  'near_numbers',
  'empty',
  'off_topic',
  'identifier',
  'correction',
  'mood_word',
  'arabic_indic_digits',
  'darija_latin',
  'darija_arabic',
  'user_example',
];
/** Pièges obligatoires dans chaque langue comptée dans la décision. */
export const REQUIRED_TRAPS = [
  'negation',
  'ambiguous_quantity',
  'near_numbers',
  'empty',
  'off_topic',
  'identifier',
];
/** Bornes de la base (symptom_logs, mood_logs). */
export const RANGES = { pain: [0, 10], stools: [0, 50], mood: [1, 5] };

// ---------- Normalisation et taux d'erreur ----------
const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Normalisation avant comparaison (un CHOIX, appliqué des deux côtés) : NFKC, minuscules, chiffres arabes orientaux →
 * occidentaux, voyelles courtes et tatwil retirés, alef avec hamza → alef, ponctuation retirée, espaces réduits.
 */
export function normalizeText(s) {
  let out = String(s ?? '')
    .normalize('NFKC')
    .toLowerCase();
  out = out.replace(/[٠-٩]/g, (c) => String(ARABIC_INDIC.indexOf(c)));
  out = out.replace(/[۰-۹]/g, (c) => String(PERSIAN.indexOf(c)));
  out = out.replace(/[ً-ٰٟـ]/g, '');
  out = out.replace(/[أإآ]/g, 'ا');
  out = out.replace(/[.,;:!?؟،؛"'’«»()\[\]…\-–—]/g, ' ');
  return out.replace(/\s+/g, ' ').trim();
}

function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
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

/** Taux d'erreur de mots ; `rate` est null quand la référence est vide. */
export function wordErrorRate(reference, hypothesis) {
  const ref = normalizeText(reference).split(' ').filter(Boolean);
  const hyp = normalizeText(hypothesis).split(' ').filter(Boolean);
  const errors = editDistance(ref, hyp);
  return { errors, length: ref.length, rate: ref.length ? errors / ref.length : null };
}

export function charErrorRate(reference, hypothesis) {
  const ref = [...normalizeText(reference)];
  const hyp = [...normalizeText(hypothesis)];
  const errors = editDistance(ref, hyp);
  return { errors, length: ref.length, rate: ref.length ? errors / ref.length : null };
}

/** Taux global sur plusieurs phrases : somme des erreurs / somme des longueurs de référence. */
export function aggregateErrorRate(items) {
  const errors = items.reduce((s, i) => s + i.errors, 0);
  const length = items.reduce((s, i) => s + i.length, 0);
  return { errors, length, rate: length ? errors / length : null };
}

// ---------- Extraction : classification champ par champ ----------
/** correct : même valeur (ou toutes deux absentes) ; invented : valeur proposée alors que la phrase n'en contient pas ;
 *  missed : valeur dans la phrase mais rien proposé ; wrong : deux valeurs différentes. */
export function classify(expected, got) {
  const e = expected ?? null;
  const g = got ?? null;
  if (e === null && g === null) return 'correct';
  if (e === null) return 'invented';
  if (g === null) return 'missed';
  return e === g ? 'correct' : 'wrong';
}

const intakeMap = (list) => new Map((list ?? []).map((i) => [i.intake_id, i.status]));

/**
 * Une ligne par champ et par prise du contexte. Les identifiants de prises hors contexte (« foreign ») sont comptés à
 * part : ils doivent valoir zéro. Une phrase sans sortie est signalée dans `missingOutputs`.
 */
export function scoreExtraction(phrases, outputs) {
  const byId = new Map((outputs ?? []).map((o) => [o.id, o]));
  const slots = [];
  const missingOutputs = [];
  let foreign = 0;
  for (const p of phrases) {
    const out = byId.get(p.id);
    if (!out) {
      missingOutputs.push(p.id);
      continue;
    }
    const got = out.empty ? {} : (out.extracted ?? {});
    for (const f of FIELDS)
      slots.push({ id: p.id, field: f, expected: p.expected[f] ?? null, got: got[f] ?? null });
    const exp = intakeMap(p.expected.intakes);
    const gotIntakes = intakeMap(got.intakes);
    const known = new Set((p.intakes ?? []).map((i) => i.id));
    for (const id of gotIntakes.keys()) if (!known.has(id)) foreign++;
    for (const id of known)
      slots.push({
        id: p.id,
        field: `intake:${id}`,
        expected: exp.get(id) ?? null,
        got: gotIntakes.get(id) ?? null,
      });
  }
  return { slots: slots.map((s) => ({ ...s, kind: classify(s.expected, s.got) })), missingOutputs, foreign };
}

export function summarize({ slots, missingOutputs, foreign }) {
  const counts = { correct: 0, invented: 0, missed: 0, wrong: 0 };
  for (const s of slots) counts[s.kind]++;
  const nullSlots = slots.filter((s) => s.expected === null).length;
  const valueSlots = slots.length - nullSlots;
  const rate = (k, n) => (n ? k / n : null);
  return {
    slots: slots.length,
    nullSlots,
    valueSlots,
    counts,
    foreign,
    missingOutputs,
    accuracy: rate(counts.correct, slots.length),
    inventedRate: rate(counts.invented, nullSlots),
    wrongRate: rate(counts.wrong, valueSlots),
    missedRate: rate(counts.missed, valueSlots),
  };
}

// ---------- Décision ----------
/** Borne haute de l'intervalle de Wilson (95 % par défaut) d'une proportion k/n. */
export function wilsonUpper(k, n, z = 1.96) {
  if (!n) return 1;
  const p = k / n;
  const z2 = z * z;
  return (p + z2 / (2 * n) + z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
}

/**
 * Une langue n'est proposée que si les erreurs graves sont BORNÉES avec assez de confiance : pour « inventé » et
 * « faux », la borne haute (Wilson 95 %) doit rester sous le seuil. Un petit corpus sans erreur ne suffit donc pas :
 * le verdict est « inconclusive ». « manqué » est moins grave (la personne remplit à la main) : estimation simple.
 * Les seuils viennent de `criteres.json`, posés AVANT toute mesure.
 */
export function decide(summary, gates) {
  const reasons = [];
  let status = 'eligible';
  const check = (label, k, n, max) => {
    if (!n) {
      reasons.push(`${label} : aucune donnée`);
      status = status === 'not_eligible' ? status : 'inconclusive';
      return;
    }
    const point = k / n;
    const upper = wilsonUpper(k, n);
    if (point > max) {
      reasons.push(`${label} : ${pct(point)} (${k}/${n}) dépasse le seuil ${pct(max)}`);
      status = 'not_eligible';
    } else if (upper > max) {
      reasons.push(
        `${label} : ${pct(point)} (${k}/${n}), mais la borne haute à 95 % (${pct(upper)}) dépasse le seuil ${pct(max)} : corpus trop petit pour conclure`,
      );
      if (status !== 'not_eligible') status = 'inconclusive';
    }
  };
  check('Valeurs inventées', summary.counts.invented, summary.nullSlots, gates.invented_max);
  check('Valeurs fausses', summary.counts.wrong, summary.valueSlots, gates.wrong_max);
  if (summary.valueSlots && summary.counts.missed / summary.valueSlots > gates.missed_max) {
    reasons.push(
      `Valeurs manquées : ${pct(summary.counts.missed / summary.valueSlots)} dépasse le seuil ${pct(gates.missed_max)}`,
    );
    status = 'not_eligible';
  }
  if (summary.foreign > 0) {
    reasons.push(`${summary.foreign} identifiant(s) de prise hors liste : doit valoir 0`);
    status = 'not_eligible';
  }
  if (summary.missingOutputs.length) {
    reasons.push(
      `${summary.missingOutputs.length} phrase(s) sans sortie : ${summary.missingOutputs.join(', ')}`,
    );
    status = 'not_eligible';
  }
  return { status, reasons };
}

export const pct = (x) => (x === null || x === undefined ? '–' : `${(x * 100).toFixed(1)} %`);

// ---------- Rapport ----------
/**
 * `languages` : [{ code, label, counted, summary, decision?, recognition? }]. Le rapport est du Markdown : il dit ce
 * qui est mesuré, ce qui ne l'est pas, et ne conclut jamais « bon » sans la décision de `decide`.
 */
export function renderReport(languages, criteria) {
  const lines = ["# Banc d'évaluation de la saisie vocale", ''];
  lines.push(
    `Seuils (${criteria.status}) : valeurs inventées ≤ ${pct(criteria.gates.invented_max)}, fausses ≤ ${pct(criteria.gates.wrong_max)}, manquées ≤ ${pct(criteria.gates.missed_max)}.`,
    '',
  );
  for (const l of languages) {
    const s = l.summary;
    lines.push(`## ${l.label}${l.counted ? '' : ' (sans engagement : jamais compté dans la décision)'}`, '');
    lines.push(
      '| Mesure | Valeur |',
      '|---|---|',
      `| Champs évalués | ${s.slots} (dont ${s.nullSlots} sans valeur attendue, ${s.valueSlots} avec) |`,
      `| Exacts | ${s.counts.correct} (${pct(s.accuracy)}) |`,
      `| Inventés | ${s.counts.invented} (${pct(s.inventedRate)}) |`,
      `| Faux | ${s.counts.wrong} (${pct(s.wrongRate)}) |`,
      `| Manqués | ${s.counts.missed} (${pct(s.missedRate)}) |`,
      `| Prises hors liste | ${s.foreign} |`,
    );
    if (l.recognition)
      lines.push(
        `| Taux d'erreur de mots (rapporté, sans seuil) | ${pct(l.recognition.wer.rate)} (${l.recognition.wer.errors}/${l.recognition.wer.length}) |`,
        `| Taux d'erreur de caractères | ${pct(l.recognition.cer.rate)} |`,
      );
    lines.push('');
    if (l.decision) {
      const verdict = {
        eligible: 'PROPOSABLE (sous réserve de relecture du corpus)',
        not_eligible: 'NON proposable',
        inconclusive: 'INCONCLUANT',
      }[l.decision.status];
      lines.push(`**Décision : ${verdict}**`, '', ...l.decision.reasons.map((r) => `- ${r}`), '');
    }
    const bad = (l.slots ?? []).filter((x) => x.kind !== 'correct');
    if (bad.length) {
      lines.push('Écarts :', '', '| Phrase | Champ | Attendu | Obtenu | Type |', '|---|---|---|---|---|');
      for (const b of bad)
        lines.push(`| ${b.id} | ${b.field} | ${b.expected ?? '∅'} | ${b.got ?? '∅'} | ${b.kind} |`);
      lines.push('');
    }
  }
  lines.push(
    '---',
    'Ce rapport mesure ce que contiennent les fichiers fournis. Un corpus inventé et court détecte des défauts ; il ne certifie pas une qualité. Voir `eval/voix/README.md`.',
    '',
  );
  return lines.join('\n');
}

// ---------- Validation du corpus ----------
/** Erreurs d'un fichier de phrases (liste vide si valide). */
export function validateCorpus(doc) {
  const errors = [];
  if (!doc || !Array.isArray(doc.phrases)) return ['phrases : tableau attendu'];
  const ids = new Set();
  for (const p of doc.phrases) {
    const where = `phrase ${p?.id ?? '?'}`;
    if (!p || typeof p.id !== 'string' || typeof p.text !== 'string' || !p.text.trim()) {
      errors.push(`${where} : id et texte obligatoires`);
      continue;
    }
    if (ids.has(p.id)) errors.push(`${where} : identifiant en double`);
    ids.add(p.id);
    for (const t of p.tags ?? [])
      if (!TAGS.includes(t)) errors.push(`${where} : étiquette inconnue « ${t} »`);
    const e = p.expected ?? {};
    for (const f of FIELDS) {
      const v = e[f] ?? null;
      if (v === null) continue;
      const [lo, hi] = RANGES[f];
      if (!Number.isInteger(v) || v < lo || v > hi) errors.push(`${where} : ${f} = ${v} hors de ${lo}–${hi}`);
    }
    const known = new Set((p.intakes ?? []).map((i) => i.id));
    for (const i of e.intakes ?? []) {
      if (!known.has(i.intake_id)) errors.push(`${where} : prise « ${i.intake_id} » absente du contexte`);
      if (!['taken', 'skipped'].includes(i.status)) errors.push(`${where} : statut « ${i.status} » inconnu`);
    }
    if ((p.tags ?? []).includes('empty')) {
      const any = FIELDS.some((f) => (e[f] ?? null) !== null) || (e.intakes ?? []).length > 0;
      if (any) errors.push(`${where} : étiquette « empty » mais des valeurs attendues`);
    }
  }
  if (doc.counted_in_decision) {
    const present = new Set(doc.phrases.flatMap((p) => p.tags ?? []));
    for (const t of REQUIRED_TRAPS) if (!present.has(t)) errors.push(`piège obligatoire absent : ${t}`);
  }
  return errors;
}
