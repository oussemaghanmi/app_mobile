#!/usr/bin/env node
/**
 * Vérifie les traductions du site vitrine (site/) : chaque texte de la page (data-i18n, data-i18n-attr) a une
 * traduction arabe et anglaise, sans clé en trop ni valeur vide. Le français est le texte de la page.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

/** Clés utilisées par la page. */
export function pageKeys(html) {
  const keys = new Set();
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
    for (const pair of m[1].split(';')) keys.add(pair.split(':')[1]);
  }
  return keys;
}

/** Problèmes de traduction : clés manquantes, en trop ou vides, par langue. */
export function siteProblems(html, dict) {
  const expected = new Set([...pageKeys(html), ...Object.keys(dict.fr || {})]);
  const problems = [];
  for (const lang of ['ar', 'en']) {
    const d = dict[lang] || {};
    for (const k of expected) if (!(k in d)) problems.push(`${lang} : clé manquante « ${k} »`);
    for (const k of Object.keys(d)) {
      if (!expected.has(k)) problems.push(`${lang} : clé inconnue de la page « ${k} »`);
      else if (!String(d[k]).trim()) problems.push(`${lang} : valeur vide pour « ${k} »`);
    }
  }
  return problems;
}

export function loadDict(source) {
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox);
  return sandbox.window.CRONCARE_I18N;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
  const problems = siteProblems(
    readFileSync(join(site, 'index.html'), 'utf8'),
    loadDict(readFileSync(join(site, 'i18n.js'), 'utf8')),
  );
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log('site : traductions ar et en complètes.');
}
