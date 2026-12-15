# Pipeline CI/CD

```mermaid
flowchart LR
  Dev["feature/&lt;sujet&gt;"] -- "PR" --> CI
  subgraph CI["ci.yml (chaque PR + push develop/main)"]
    Q["quality<br/>lint · typecheck · check:i18n · test · build"]
    D["database<br/>supabase start · db reset · test db (pgTAP)"]
    S["secrets-scan<br/>gitleaks"]
    F["edge-functions<br/>deno check + tests"]
  end
  CI -- "vert → merge" --> Develop["develop"]
  Develop -- "push" --> APK["android.yml<br/>APK debug → artefact croncare-debug-apk"]
  Develop -- "PR Release v0.X.0" --> Main["main"]
  Main -- "push" --> APK2["android.yml"]
  Main -- "push (environment: production)" --> Deploy["deploy-supabase.yml<br/>link · db push · functions deploy (crohnbot, send-alert, process-checkins, zone-event, extract-day, explain-treatment)"]
  Main -- "tag v0.X.0" --> Release["GitHub Release + APK"]
```

| Workflow | Déclencheur | Jobs | Bloquant pour la PR |
|---|---|---|---|
| `ci.yml` | `pull_request`, push sur `develop` / `main` | `quality`, `database`, `edge-functions`, `secrets-scan` | **Oui** (avec la protection de branche) |
| `android.yml` | push sur `develop` / `main`, PR qui touchent `android/`, tag `v*`, manuel | `apk` → artefact `croncare-debug-apk` ; sur `develop`, `apk-develop` met l'APK à une adresse fixe ; sur tag, `release` joint l'APK à la GitHub Release | Non |
| `pages.yml` | push sur `develop`, manuel | `build` puis `deploy` : version web sur GitHub Pages (ADR-0027) | Non |
| `ios.yml` | push sur `develop` / `main`, PR touchant `ios/`, `src/`, `package.json`, manuel | `simulateur` (macOS) : compilation iOS sans signature + captures fr/ar → artefact `captures-ios` | Non (à rendre obligatoire une fois stable) |
| `deploy-supabase.yml` | push sur `main`, manuel | `deploy` (environment `production`) | Non |
| `dependabot.yml` | hebdomadaire | PR npm + GitHub Actions vers `develop` | — |

## Secrets GitHub à créer

**Settings → Secrets and variables → Actions → New repository secret**. Les trois premiers
peuvent aussi être placés dans l'environment `production` (**Settings → Environments → production**),
ce qui permet d'exiger une approbation manuelle avant chaque déploiement.

| Secret | Utilisé par | Où le trouver |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | deploy-supabase | supabase.com → avatar → **Account → Access Tokens** → *Generate new token* |
| `SUPABASE_PROJECT_REF` | deploy-supabase | Dashboard du projet → **Project Settings → General → Reference ID** (ou l'URL `https://<ref>.supabase.co`) |
| `SUPABASE_DB_PASSWORD` | deploy-supabase | Mot de passe choisi à la création du projet (**Project Settings → Database → Reset database password** si perdu) |
| `VITE_SUPABASE_URL` | android | **Project Settings → API → Project URL** |
| `VITE_SUPABASE_ANON_KEY` | android | **Project Settings → API → Project API keys → anon / public** |

Sans `VITE_SUPABASE_*`, l'APK est construit mais l'application ne peut pas se connecter.
Sans les secrets `SUPABASE_*`, le job de déploiement échoue avec un message qui liste ceux qui manquent.

Secrets **Supabase**, pas GitHub, pour CrohnBot :
```bash
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... --project-ref <ref>
npx supabase secrets set CROHNBOT_MODEL=claude-haiku-5-5 --project-ref <ref>   # optionnel
npx supabase secrets set DAY_EXTRACTION_MODEL=claude-haiku-5-5 --project-ref <ref>   # optionnel : « Dites votre journée » (#196)
npx supabase secrets set EXPLAIN_TREATMENT_MODEL=claude-haiku-5-5 --project-ref <ref>   # optionnel : « Mon traitement expliqué » (#200)
```
Sans rien acheter (démonstration seulement, ADR-0030) : une clé **Groq** à la place, saisie dans votre terminal :
```bash
LLM_PROVIDER=groq bash scripts/mise-en-ligne.sh crohnbot   # enregistre GROQ_API_KEY et LLM_PROVIDER=groq
```
Offre gratuite : environ 100 requêtes par jour pour tous (mesuré le 2026-12-15, voir `docs/IA.md`).

Secret **Supabase** pour les alertes push (`send-alert`, #116), une fois le projet Firebase créé (#110) : le fichier JSON
du compte de service Firebase (*Paramètres du projet → Comptes de service → Générer une nouvelle clé privée*), passé
**depuis un fichier**, jamais collé dans un chat ni commité :
```bash
npx supabase secrets set FCM_SERVICE_ACCOUNT="$(cat chemin/vers/compte-de-service.json)" --project-ref <ref>
```
Sans lui, `send-alert` répond `503 not_configured` et ne consomme pas la diffusion de l'événement.
`SUPABASE_SERVICE_ROLE_KEY` est fournie automatiquement aux Edge Functions par Supabase.

**Tâche planifiée « Allez-vous bien ? »** (#120, ADR-0016) : l'escalade sans réponse est faite par le serveur, même si
le téléphone s'est éteint. Une fois `process-checkins` déployée, créer **une fois** une tâche qui l'appelle chaque
minute : **Supabase → Integrations → Cron → Create job** (intitulés de l'interface à vérifier au moment de le faire), type *Supabase Edge Function*, fonction `process-checkins`,
méthode `POST`, planification `* * * * *`, en-tête `Authorization: Bearer <service_role>` (la clé reste dans Supabase,
jamais dans Git). Sans cette tâche, les vérifications sans réponse ne déclenchent aucune alerte.

## Protection des branches

À faire une fois par le propriétaire du dépôt : la session Claude Code n'a pas les droits
d'administration du dépôt.

**Par l'interface** : Settings → Branches → *Add branch ruleset* (ou *Add classic protection rule*)
pour `main` puis pour `develop` :
- Require a pull request before merging
- Require status checks to pass : `quality`, `database`, `edge-functions`, `secrets-scan`
- Require branches to be up to date before merging
- Block force pushes, restrict deletions

**Par la ligne de commande** (`gh` authentifié en administrateur) :
```bash
for b in develop main; do
  gh api -X PUT repos/oussemaghanmi/app_mobile/branches/$b/protection --input - <<'JSON'
{
  "required_status_checks": { "strict": true, "contexts": ["quality", "database", "edge-functions", "secrets-scan"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
done

# Branche par défaut
gh repo edit oussemaghanmi/app_mobile --default-branch develop
```

Le script `scripts/mise-en-ligne.sh` fait la même chose (`bash scripts/mise-en-ligne.sh protection`), ainsi que la
création des secrets ci-dessus en saisie masquée (`bash scripts/mise-en-ligne.sh secrets`).

## Installer l'APK

**Le plus simple, depuis le téléphone Android** : ouvrir
`https://github.com/oussemaghanmi/app_mobile/releases/download/apk-develop/croncare-develop-debug.apk`. C'est le dernier
APK construit depuis `develop` (pré-version `apk-develop`, ADR-0027), téléchargeable sans compte GitHub.

Sinon :

1. GitHub → onglet **Actions** → workflow **Android (APK debug)** → dernière exécution verte.
2. En bas, section **Artifacts** → télécharger `croncare-debug-apk` (un zip contenant `app-debug.apk`).
   Pour les versions taguées, l'APK est aussi joint à la **Release**.
3. Copier `app-debug.apk` sur le téléphone Android, l'ouvrir et autoriser l'installation depuis cette
   source (*Paramètres → Sécurité → Sources inconnues*).

## Site vitrine et version web (Render, GitHub Pages)

`npm run build:site` construit `dist-site/` : le site vitrine (FR/AR/EN, bouton APK, QR codes) à la racine et la
version web de l'application sous `app/` (ADR-0029). Données de démonstration uniquement.

**Render (adresse principale, branche `main`)** — une seule fois :
1. Créer un compte sur render.com (connexion avec GitHub) → **New → Blueprint** → choisir le dépôt `app_mobile`.
2. Render lit `render.yaml` et demande deux valeurs : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (les mêmes que
   dans `.env`, clé publique « anon » seulement). Les saisir dans Render, puis **Apply**.
3. Le site est publié à `https://<nom>.onrender.com/` et republié à chaque push sur `main`.
4. Supabase → Authentication → URL Configuration : **Site URL** = `https://<nom>.onrender.com/app/` (jamais
   `localhost`, sinon les liens reçus par e-mail ne s'ouvrent pas sur un téléphone) ; **Redirect URLs** :
   `https://<nom>.onrender.com/app/**`, `tn.croncare.app://reset-password` et `tn.croncare.app://login`
   (`bash scripts/mise-en-ligne.sh redirect` les ajoute).

**Inscription depuis le téléphone.** Le service d'e-mail intégré de Supabase n'envoie qu'aux membres de
l'organisation et quelques e-mails par heure : un compte créé depuis l'application ne reçoit souvent jamais son
e-mail de confirmation. Pour la démonstration, désactiver **Authentication → Sign In / Providers → Email → Confirm
email** : l'inscription connecte alors directement. Avec la confirmation activée, il faut un SMTP personnalisé
(Authentication → Emails → SMTP Settings) ; le lien de confirmation rouvre l'application (`tn.croncare.app://login`)
ou la version web (`…/app/login`).

**GitHub Pages (secours, branche `develop`)** : `pages.yml` publie le même contenu à
`https://oussemaghanmi.github.io/app_mobile/` (application sous `…/app_mobile/app/`). Une fois par dépôt :
**Settings → Pages → Source : GitHub Actions** ; Redirect URL : `https://oussemaghanmi.github.io/app_mobile/app/reset-password`.

Sur iPhone : ouvrir la version web dans **Safari** → bouton Partager → **« Sur l'écran d'accueil »**. La version web ne
surveille pas les zones, n'envoie pas de rappels application fermée et ne reçoit pas de notifications push : il faut
l'application native pour cela.

## Lancer la CI en local

```bash
npm run lint && npm run typecheck && npm run check:i18n && npm run check:site && npm test && npm run build
npm run db:start && npm run db:reset && npm run db:test
```
