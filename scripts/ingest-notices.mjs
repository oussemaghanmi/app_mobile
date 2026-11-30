#!/usr/bin/env node
// Ingestion des notices (#199, ADR-0022) : node scripts/ingest-notices.mjs <dossier> [--dry-run]
// Lit les fichiers .md du dossier (en-tête de métadonnées + rubriques « ## »), refuse un document sans source, sans
// date ou sans validateur, et publie chaque document comme NOUVELLE version (l'ancienne est conservée, `superseded`).
// Un document identique à la version publiée est ignoré. Variables : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// (jamais écrite sur le disque ni dans Git ; à fournir dans l'environnement du terminal).
// Aucun vrai texte de notice avant la décision #198 : le dossier supabase/demo-notices contient des documents inventés.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { medicationKey, parseNotice, samePassages } from './notices-lib.mjs';

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--'));
const dryRun = args.includes('--dry-run');
if (!dir) {
  console.error('Usage : node scripts/ingest-notices.mjs <dossier> [--dry-run]');
  process.exit(2);
}

const files = readdirSync(dir)
  .filter((f) => f.endsWith('.md') && f.toLowerCase() !== 'readme.md')
  .sort();
const parsed = files.map((f) => ({ file: f, ...parseNotice(readFileSync(join(dir, f), 'utf8'), f) }));
const refused = parsed.filter((p) => p.errors.length);
for (const r of refused) for (const e of r.errors) console.error(`✗ ${e}`);
const ok = parsed.filter((p) => !p.errors.length);
console.log(`${files.length} fichier(s) : ${ok.length} valable(s), ${refused.length} refusé(s).`);
if (dryRun || ok.length === 0) process.exit(refused.length ? 1 : 0);

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont nécessaires (sauf --dry-run).');
  process.exit(2);
}
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const rest = (path, init = {}) =>
  fetch(`${url.replace(/\/+$/, '')}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });

for (const { file, notice } of ok) {
  const k = encodeURIComponent(medicationKey(notice.medication));
  const current = await rest(
    `drug_documents?select=id,version,drug_document_passages(seq,section,body)&medication_key=eq.${k}` +
      `&language=eq.${notice.language}&status=eq.validated&limit=1`,
  ).then((r) => r.json());
  const published = Array.isArray(current) && current[0];
  if (published) {
    const passages = [...published.drug_document_passages].sort((a, b) => a.seq - b.seq);
    if (samePassages(passages, notice.passages)) {
      console.log(`= ${file} : identique à la version ${published.version}, ignoré`);
      continue;
    }
  }
  const res = await rest('rpc/ingest_drug_document', {
    method: 'POST',
    body: JSON.stringify({
      p_medication: notice.medication,
      p_title: notice.title,
      p_language: notice.language,
      p_source: notice.source,
      p_source_url: notice.sourceUrl,
      p_document_date: notice.documentDate,
      p_validated_by: notice.validatedBy,
      p_passages: notice.passages,
    }),
  });
  if (!res.ok) {
    console.error(`✗ ${file} : refusé par la base (${res.status}) ${await res.text()}`);
    process.exitCode = 1;
    continue;
  }
  console.log(
    `✓ ${file} : publié${published ? ` (la version ${published.version} est conservée, remplacée)` : ''}`,
  );
}
