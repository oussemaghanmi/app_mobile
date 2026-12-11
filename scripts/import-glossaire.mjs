#!/usr/bin/env node
// Usage : node scripts/import-glossaire.mjs glossaire.json > import.sql
// Valide un fichier de noms de médicaments déjà validés par une personne de l'équipe (docs/glossaire-medicaments.md)
// puis écrit le SQL d'import sur la sortie standard. Rien n'est envoyé nulle part : l'administration relit le SQL et
// le lance elle-même dans le SQL Editor de Supabase. En cas d'erreur, aucun SQL n'est écrit (code de sortie 1).
import { readFileSync } from 'node:fs';
import { toSql, validateAll } from './glossaire-lib.mjs';

const file = process.argv[2];
if (!file) {
  console.error('Usage : node scripts/import-glossaire.mjs glossaire.json > import.sql');
  process.exit(2);
}
let entries;
try {
  entries = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`Fichier illisible ou JSON invalide : ${e.message}`);
  process.exit(2);
}
const { errors } = validateAll(entries);
if (errors.length) {
  for (const { index, name, messages } of errors)
    console.error(`Entrée ${index + 1}${name ? ` (${name})` : ''} :\n  - ${messages.join('\n  - ')}`);
  console.error(`\n${errors.length} entrée(s) refusée(s) : aucun SQL écrit.`);
  process.exit(1);
}
process.stdout.write(toSql(entries));
console.error(`${entries.length} entrée(s) valide(s). Relire le SQL avant de le lancer.`);
