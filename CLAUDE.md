# CLAUDE.md — Contexte permanent du projet CrohnCare

> Ce fichier est lu automatiquement par Claude Code à chaque session. Le processus de travail commun à tous
> les agents (tâches, branches, zones, définition de fini) est dans [`AGENTS.md`](AGENTS.md). Il décrit le projet,
> les règles non négociables et la manière de travailler.

## Le projet
CrohnCare (anciennement écrit CronCare dans les premiers documents) est une application mobile d'accompagnement des patients atteints
de la **maladie de Crohn** en Tunisie, issue d'un projet de fin d'études en soins infirmiers.
Un prototype a été esquissé dans **Figma Make** ; son export n'est pas utilisé (ADR-0008) : l'interface est
conçue directement dans le code, en gardant son thème et sa navigation.

## Stack (déjà en place — ne pas changer sans demander)
- React 18 + TypeScript + Vite 5 + Tailwind CSS v4 (`@tailwindcss/vite`)
- Capacitor 7 (cibles : **Android et iOS** ; le projet iOS est ajouté par la tâche #145 : toute tâche qui touche du code natif traite les deux plateformes)
- Supabase : Auth, PostgreSQL, Row Level Security, Edge Functions
- i18next : `fr` (défaut), `en`, `ar`, `tn` (darija tunisienne) — `ar` et `tn` sont en RTL
- Thème : sauge `#7A9E7E`, terracotta `#C8775A`, crème `#FAF6EF`, polices Lora (titres) + DM Sans

## Arborescence
```
src/App.tsx           routes + gardes de rôle
src/features/<nom>/   components/, api.ts (SEUL accès à supabase), hooks.ts, types.ts, tests
                      auth (AuthProvider, RequireRole, permissions.ts), home, settings, professional
src/components/       composants partagés (PatientLayout, AsyncView, ui/)
src/lib/              supabase.ts (client typé), database.types.ts (GÉNÉRÉ), errors.ts, useAsync.ts
src/i18n/             index.ts (applyLanguage gère dir=rtl) + locales/{fr,en,ar,tn}.json
src/styles/index.css  jetons du thème (@theme) = SOURCE DE VÉRITÉ du design, avec src/components/ui/ (docs/DESIGN.md)
supabase/migrations/  0001_init_rbac.sql (schéma + RLS) ; nouvelles migrations = 0002_…, 0003_…
supabase/tests/       tests pgTAP des policies RLS (`supabase test db`)
supabase/functions/   Edge Functions (CrohnBot)
docs/                 ARCHITECTURE.md, adr/, PIPELINE.md, QUESTIONS.md
site/                 site vitrine statique (FR/AR/EN, ADR-0029) ; render.yaml = hébergement Render
```
Conventions détaillées : `docs/ARCHITECTURE.md` §5.

## Rôles (RBAC)
| Rôle | Autorisé | Interdit |
|---|---|---|
| patient | ses médicaments/rappels, humeur, symptômes, journal privé, contenu éducatif, communauté, export/suppression de ses données | modifier une prescription, voir d'autres patients |
| doctor | dossiers des patients **affectés** (`care_assignments`), créer/modifier des prescriptions | journal privé, patients non affectés |
| nurse | infos utiles des patients affectés, rédiger des observations infirmières | prescrire, journal privé |

## Règles NON négociables
1. **La sécurité est dans la base.** Toute nouvelle table : `enable row level security` + policies
   dans une **nouvelle** migration. Ne jamais modifier une migration déjà commitée.
   Le front (`permissions.ts`, `RequireRole`) ne sert qu'à adapter l'interface.
2. **`private_journal` n'est lisible que par le patient.** Aucune policy, vue, fonction ou
   Edge Function ne doit l'exposer à un soignant ni l'envoyer à un LLM.
3. **Aucun secret dans le front ni dans Git** : seules `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`
   côté client. La clé API du LLM et la `service_role` restent dans les secrets Supabase.
4. **Aucun texte en dur** : tout texte visible passe par `t('…')` et la clé est ajoutée
   dans les **4** fichiers de langue (traduction réelle, pas de copie du français).
5. **RTL** : utiliser les propriétés logiques Tailwind (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`,
   `border-s`, `text-start`) au lieu de `ml/mr/pl/pr/left/right`.
6. **Accessibilité** : cibles tactiles ≥ 44 px, `aria-label` sur les boutons icônes, contrastes suffisants,
   titres hiérarchisés. Le public peut être âgé ou fatigué.
7. **Contenu médical** : ne jamais inventer de posologie ni de conseil clinique précis. Le contenu
   éducatif reste général et renvoie au médecin. Les textes médicaux à valider par l'équipe sont
   marqués `// TODO(validation-médicale)`.
8. Actions définitives (suppressions) : toujours une confirmation explicite.

## Workflow Git (repo distant : `origin` sur GitHub)
- **Une issue = un assigné.** Avant de commencer : s'assigner l'issue si elle n'a personne ; si elle est assignée à
  quelqu'un d'autre, ne pas y travailler (on peut seulement relire et fusionner son travail terminé). Voir `AGENTS.md`.
- Une branche par fonctionnalité/écran depuis `develop` : `feature/<sujet>` (ex. `feature/ecran-medicaments`).
- Commits petits, en **Conventional Commits en français** : `feat(medicaments): …`, `fix: …`, `style: …`, `ci: …`.
- Avant chaque commit : `npm run lint && npm run typecheck && npm run check:i18n && npm test && npm run build`
  (+ `npm run db:test` si le schéma change).
- Fin d'une fonctionnalité : `git push -u origin feature/<sujet>` → Pull Request vers `develop` (`gh pr create`)
  → attendre la CI verte (`gh pr checks --watch`) → `gh pr merge --merge --delete-branch`.
- `main` ne reçoit que des PR `develop → main` en fin de lot, suivies d'un tag `v0.x.0`.
- Jamais de push direct sur `main`, jamais de `push --force`, jamais de secret dans un commit.

## Pipeline CI/CD (`.github/workflows/`)
- `ci.yml` : sur chaque PR → lint, typecheck, check i18n, tests, build, tests RLS (Supabase local).
- `android.yml` : sur `develop`/`main` et les PR qui touchent `android/` → APK debug en artefact téléchargeable.
- `ios.yml` : sur `develop`/`main` et les PR qui touchent `ios/`, `src/` ou `package.json` → compilation pour le
  simulateur iOS, sans signature, et captures fr/ar (artefact `captures-ios`).
- `deploy-supabase.yml` : sur `main` → migrations + Edge Functions vers le projet Supabase.
- Secrets GitHub attendus : `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`,
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

## Architecture
La référence est `docs/ARCHITECTURE.md` (+ décisions dans `docs/adr/`, design dans `docs/DESIGN.md`). Toute décision structurante
nouvelle donne lieu à un ADR court.

## Commandes
```bash
npm run dev          # serveur de dev
npm run lint         # ESLint (RTL, accès supabase, a11y)
npm run typecheck
npm run check:i18n   # mêmes clés dans fr/en/ar/tn
npm test             # Vitest
npm run build        # typecheck + build (doit passer avant tout commit)
npm run build:site   # site vitrine + version web sous app/ → dist-site/ (Render, Pages)
npm run check:site   # traductions ar/en du site vitrine
npm run db:start     # Supabase local (Docker)
npm run db:reset     # rejoue migrations + seed.sql
npm run db:test      # tests pgTAP RLS
npm run db:types     # régénère src/lib/database.types.ts après une migration
npm run cap:android  # build + sync + Android Studio
npm run cap:ios      # build + sync + Xcode (macOS ; voir docs/IOS.md)
```
