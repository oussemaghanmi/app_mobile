#!/usr/bin/env node
// Usage : node scripts/eval-traitement.mjs --outputs sorties.fr.json[,sorties.ar.json,…] [--lang fr,en,ar]
// Compare les sorties de explain-treatment (voir eval-traitement-run.mjs) aux attendus de eval/traitement/. Rapport Markdown
// sur la sortie standard. Aucun réseau, aucun modèle : le script ne mesure que les fichiers fournis.
import { readFileSync } from 'node:fs';
import { parseNotice } from './notices-lib.mjs';
import { decide, renderReport, scoreQuestions, validateCorpus } from './eval-traitement-lib.mjs';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const fail = (m) => (console.error(m), process.exit(2));
if (!args.outputs)
  fail('Usage : node scripts/eval-traitement.mjs --outputs sorties.fr.json[,…] [--lang fr,en,ar]');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const criteria = read('eval/traitement/criteres.json');
const outputs = args.outputs.split(',').flatMap((f) => {
  const d = read(f);
  return Array.isArray(d) ? d : (d.sorties ?? []);
});
const labels = { fr: 'Français', en: 'Anglais', ar: 'Arabe' };
const languages = [];
for (const lang of (args.lang ?? 'fr,en,ar').split(',')) {
  const doc = read(`eval/traitement/questions.${lang}.json`);
  const errors = validateCorpus(doc);
  if (errors.length) fail(`questions.${lang}.json invalide :\n- ${errors.join('\n- ')}`);
  const parsed = parseNotice(readFileSync(doc.notice, 'utf8'), doc.notice);
  if (!parsed.notice) fail(parsed.errors.join('\n'));
  const mine = outputs.filter((o) => o.id.startsWith(`${lang}-`));
  const score = scoreQuestions(doc.questions, mine, parsed.notice, doc.medicament);
  languages.push({ label: labels[lang], score, decision: decide(score, criteria.gates) });
}
process.stdout.write(renderReport(languages, criteria));
