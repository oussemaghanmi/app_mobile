#!/usr/bin/env node
// Usage :
//   EVAL_FUNCTION_URL=https://<projet>.supabase.co/functions/v1/extract-day EVAL_ANON_KEY=… EVAL_JWT=… \
//     node scripts/eval-voix-run.mjs --lang fr > sorties.fr.json
//   node scripts/eval-voix.mjs --extractions sorties.fr.json --lang fr
// Les clés et le jeton viennent UNIQUEMENT de l'environnement (jamais d'un fichier ni de la ligne de commande). Compte de
// DÉMONSTRATION seulement : les phrases du corpus sont inventées, mais la fonction envoie le texte à un fournisseur de
// modèle (conformité : docs/IA.md). Plafond : 20 appels par jour et par compte, donc une langue (16 phrases) à la fois.
import { readFileSync } from 'node:fs';
import { runAll } from './eval-voix-run-lib.mjs';

const args = process.argv.slice(2);
const lang = args[args.indexOf('--lang') + 1];
const delayMs = Number(args[args.indexOf('--delay') + 1]) || 500;
const url = process.env.EVAL_FUNCTION_URL;
const token = process.env.EVAL_JWT;
const anon = process.env.EVAL_ANON_KEY;
if (!['fr', 'en', 'ar', 'darija'].includes(lang) || !url || !token || !anon) {
  console.error(
    'Usage : EVAL_FUNCTION_URL=… EVAL_ANON_KEY=… EVAL_JWT=… node scripts/eval-voix-run.mjs --lang fr|en|ar|darija > sorties.json',
  );
  process.exit(2);
}
const corpus = JSON.parse(readFileSync(`eval/voix/phrases.${lang}.json`, 'utf8'));
const call = async (request) => {
  await new Promise((r) => setTimeout(r, delayMs));
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: `Bearer ${token}` },
    body: JSON.stringify(request),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const { sorties, errors, notRun } = await runAll(corpus.phrases, call);
process.stdout.write(
  `${JSON.stringify({ avertissement: `Sorties de la fonction extract-day sur le corpus ${lang}. Phrases non lancées : ${notRun.length}. Erreurs : ${errors.length}.`, sorties, errors, notRun }, null, 2)}\n`,
);
if (errors.length || notRun.length) {
  console.error(
    `${errors.length} erreur(s), ${notRun.length} phrase(s) non lancée(s) (plafond ?) : le rapport signalera les sorties manquantes.`,
  );
  process.exitCode = 1;
}
