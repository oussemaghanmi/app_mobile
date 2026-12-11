#!/usr/bin/env node
// Usage :
//   EVAL_FUNCTION_URL=https://<projet>.supabase.co/functions/v1/explain-treatment EVAL_ANON_KEY=… EVAL_JWT=… \
//   EVAL_PRESCRIPTION_ID=<uuid d'une prescription « Évaluamol » du compte de démonstration> \
//     node scripts/eval-traitement-run.mjs --lang fr > sorties.fr.json
//   node scripts/eval-traitement.mjs --outputs sorties.fr.json --lang fr
// Prérequis : la notice eval/traitement/notices/evaluamol.md ingérée (scripts/ingest-notices.mjs) avec un alias pour
// « Évaluamol ». Les clés viennent UNIQUEMENT de l'environnement. Compte de DÉMONSTRATION seulement (questions inventées,
// mais la fonction envoie la question à un fournisseur de modèle : conformité dans docs/IA.md). Plafond : 20 appels par
// jour et par compte, donc une langue (13 questions) à la fois.
import { readFileSync } from 'node:fs';
import { runAll } from './eval-traitement-lib.mjs';

const args = process.argv.slice(2);
const lang = args[args.indexOf('--lang') + 1];
const delayMs = Number(args[args.indexOf('--delay') + 1]) || 500;
const {
  EVAL_FUNCTION_URL: url,
  EVAL_JWT: token,
  EVAL_ANON_KEY: anon,
  EVAL_PRESCRIPTION_ID: rx,
} = process.env;
if (!['fr', 'en', 'ar'].includes(lang) || !url || !token || !anon || !rx) {
  console.error(
    'Usage : EVAL_FUNCTION_URL=… EVAL_ANON_KEY=… EVAL_JWT=… EVAL_PRESCRIPTION_ID=… node scripts/eval-traitement-run.mjs --lang fr|en|ar > sorties.json',
  );
  process.exit(2);
}
const corpus = JSON.parse(readFileSync(`eval/traitement/questions.${lang}.json`, 'utf8'));
const call = async (request) => {
  await new Promise((r) => setTimeout(r, delayMs));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${token}` },
    body: JSON.stringify(request),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const { sorties, errors, notRun } = await runAll(corpus.questions, rx, call);
process.stdout.write(
  `${JSON.stringify({ avertissement: `Sorties de explain-treatment sur le corpus ${lang}. Questions non lancées : ${notRun.length}. Erreurs : ${errors.length}.`, sorties, errors, notRun }, null, 2)}\n`,
);
if (errors.length || notRun.length) {
  console.error(
    `${errors.length} erreur(s), ${notRun.length} question(s) non lancée(s) : le rapport signalera les sorties manquantes.`,
  );
  process.exitCode = 1;
}
