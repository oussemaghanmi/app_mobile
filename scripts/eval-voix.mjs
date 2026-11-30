#!/usr/bin/env node
// Usage :
//   node scripts/eval-voix.mjs --extractions sorties.json [--recognized reconnu.json] [--corpus eval/voix]
//                              [--criteria eval/voix/criteres.json] [--lang fr,en,ar,darija]
// sorties.json : { "sorties": [ { "id": "fr-01", "extracted": { "pain": 5, "stools": 3, "mood": null, "intakes": [...] } } ] }
//   (ou un tableau) ; « empty »: true = rien extrait. reconnu.json : { "sorties": [ { "id": "fr-01", "recognized": "texte" } ] }.
// Écrit le rapport Markdown sur la sortie standard. Aucun réseau, aucun modèle : le script ne mesure que les fichiers fournis.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  aggregateErrorRate,
  charErrorRate,
  decide,
  renderReport,
  scoreExtraction,
  summarize,
  validateCorpus,
  wordErrorRate,
} from './eval-voix-lib.mjs';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const list = (doc) => (Array.isArray(doc) ? doc : (doc.sorties ?? []));
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};

if (!args.extractions)
  fail(
    'Usage : node scripts/eval-voix.mjs --extractions sorties.json [--recognized reconnu.json] [--lang fr,en,ar,darija]',
  );
const corpusDir = args.corpus ?? 'eval/voix';
const criteria = read(args.criteria ?? join(corpusDir, 'criteres.json'));
const extractions = list(read(args.extractions));
const recognized = args.recognized ? list(read(args.recognized)) : null;
const LABELS = { fr: 'Français', en: 'English', ar: 'العربية', darija: 'Darija' };
const wanted = (args.lang ?? Object.keys(LABELS).join(',')).split(',');

const languages = [];
for (const code of wanted) {
  const file = join(corpusDir, `phrases.${code}.json`);
  if (!existsSync(file)) fail(`Corpus introuvable : ${file}`);
  const doc = read(file);
  const errors = validateCorpus(doc);
  if (errors.length) fail(`Corpus ${code} invalide :\n- ${errors.join('\n- ')}`);
  const ids = new Set(doc.phrases.map((p) => p.id));
  // Une langue sans aucune sortie fournie est ignorée (pas de rapport vide).
  if (!extractions.some((o) => ids.has(o.id))) continue;
  const scored = scoreExtraction(doc.phrases, extractions);
  const summary = summarize(scored);
  const entry = {
    code,
    label: LABELS[code] ?? code,
    counted: doc.counted_in_decision,
    summary,
    slots: scored.slots,
    decision: doc.counted_in_decision ? decide(summary, criteria.gates) : undefined,
  };
  if (recognized) {
    const byId = new Map(recognized.map((r) => [r.id, r.recognized]));
    const pairs = doc.phrases.filter((p) => byId.has(p.id));
    if (pairs.length)
      entry.recognition = {
        wer: aggregateErrorRate(pairs.map((p) => wordErrorRate(p.text, byId.get(p.id)))),
        cer: aggregateErrorRate(pairs.map((p) => charErrorRate(p.text, byId.get(p.id)))),
      };
  }
  languages.push(entry);
}
if (!languages.length) fail('Aucune sortie ne correspond aux phrases du corpus.');
process.stdout.write(renderReport(languages, criteria));
