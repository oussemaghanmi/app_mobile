# Notices de DÉMONSTRATION (#199)

Documents **inventés** pour tester l'ingestion et la recherche : aucun n'est un vrai médicament. Aucun vrai texte de
notice n'est ajouté avant la décision #198 (source des notices et validation du corpus).

Format : un fichier `.md` par notice, avec l'en-tête `medicament`, `titre`, `langue` (`fr`, `ar` ou `en`), `source`,
`lien` (facultatif), `date` (AAAA-MM-JJ, date du document) et `valide_par` (personne soignante qui a validé), puis une
rubrique par titre `## …`.

```bash
node scripts/ingest-notices.mjs supabase/demo-notices --dry-run
```
