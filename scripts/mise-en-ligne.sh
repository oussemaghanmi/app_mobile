#!/usr/bin/env bash
# Mise en ligne (#42) : à lancer par la propriétaire du dépôt, DANS SON TERMINAL, une fois le projet Supabase créé
# (région européenne la plus proche de Tunis, données de démonstration uniquement : ADR-0013).
#
#   bash scripts/mise-en-ligne.sh            # toutes les étapes, chacune demande confirmation
#   bash scripts/mise-en-ligne.sh --dry-run  # affiche ce qui serait fait, sans rien envoyer
#   bash scripts/mise-en-ligne.sh secrets protection   # seulement certaines étapes
#   LLM_PROVIDER=groq bash scripts/mise-en-ligne.sh crohnbot   # clé Groq au lieu d'Anthropic (#270, démonstration)
#
# Étapes : secrets (5 secrets GitHub), crohnbot (clé du LLM dans les secrets Supabase ; fournisseur : anthropic par défaut,
# ou groq avec LLM_PROVIDER=groq), redirect (lien
# « Mot de passe oublié » de l'APK, ADR-0009), protection (main et develop, 4 checks obligatoires), deploy
# (migrations + Edge Function, sinon fait par deploy-supabase.yml au premier push sur main).
#
# Les secrets sont saisis masqués et transmis par l'entrée standard ou un fichier temporaire (droits 600, effacé
# à la sortie) : ils n'apparaissent ni à l'écran, ni dans l'historique du terminal, ni dans Git.
# Prérequis : gh authentifié en administrateur du dépôt (gh auth login), Node/npx, curl.
set -euo pipefail

REPO="oussemaghanmi/app_mobile"
CHECKS='["quality", "database", "edge-functions", "secrets-scan"]'
# Adresses où Supabase Auth peut renvoyer après un lien reçu par e-mail : APK (mot de passe oublié,
# confirmation de l'inscription) et version web (Render, GitHub Pages ; ADR-0009, ADR-0029).
REDIRECT_URLS="tn.croncare.app://reset-password,tn.croncare.app://login,https://crohncare.onrender.com/app/**,https://oussemaghanmi.github.io/app_mobile/app/**"
ALL_STEPS=(secrets crohnbot redirect protection deploy)

DRY_RUN=0
# Edge Functions déployées (même liste que .github/workflows/deploy-supabase.yml).
EDGE_FUNCTIONS="crohnbot send-alert process-checkins zone-event extract-day explain-treatment"
STEPS=()
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h | --help) sed -n '2,17p' "$0"; exit 0 ;;
    secrets | crohnbot | redirect | protection | deploy) STEPS+=("$arg") ;;
    *) echo "Argument inconnu : $arg (voir --help)" >&2; exit 2 ;;
  esac
done
[ ${#STEPS[@]} -eq 0 ] && STEPS=("${ALL_STEPS[@]}")
# Fournisseur du modèle (#270) : anthropic (défaut) ou groq. Toute autre valeur est refusée ici, avant toute saisie.
PROVIDER="${LLM_PROVIDER:-anthropic}"
case "$PROVIDER" in anthropic | groq) ;; *) echo "LLM_PROVIDER doit valoir anthropic ou groq (reçu : $PROVIDER)" >&2; exit 2 ;; esac

TMP_DIR="$(mktemp -d)"
chmod 700 "$TMP_DIR"
trap 'rm -rf "$TMP_DIR"' EXIT

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
run() {
  if [ "$DRY_RUN" -eq 1 ]; then printf '  [dry-run] %s\n' "$*"; else "$@"; fi
}
confirm() {
  [ "$DRY_RUN" -eq 1 ] && return 0
  local reply
  read -r -p "$1 [o/N] " reply
  [[ "$reply" =~ ^[oOyY]$ ]]
}
# Saisie masquée ; la valeur va dans la variable dont le nom est $1.
ask_secret() {
  local __var="$1" __prompt="$2" __value=""
  if [ "$DRY_RUN" -eq 1 ]; then __value="dry-run-$__var"; else
    while [ -z "$__value" ]; do read -r -s -p "$__prompt : " __value; echo; done
  fi
  printf -v "$__var" '%s' "$__value"
}
ask() {
  local __var="$1" __prompt="$2" __value=""
  if [ "$DRY_RUN" -eq 1 ]; then __value="dryrunref"; else
    while [ -z "$__value" ]; do read -r -p "$__prompt : " __value; done
  fi
  printf -v "$__var" '%s' "$__value"
}
gh_secret() { # nom, valeur (passée par stdin)
  if [ "$DRY_RUN" -eq 1 ]; then printf '  [dry-run] gh secret set %s --repo %s (valeur par stdin)\n' "$1" "$REPO"
  else printf '%s' "$2" | gh secret set "$1" --repo "$REPO"; fi
}
need() { command -v "$1" > /dev/null || { echo "Commande manquante : $1" >&2; exit 1; }; }

need gh
need npx
need curl
need node
if [ "$DRY_RUN" -eq 0 ]; then
  gh auth status > /dev/null 2>&1 || { echo "gh n'est pas authentifié : lancez « gh auth login »." >&2; exit 1; }
fi

say "CrohnCare : mise en ligne de $REPO (étapes : ${STEPS[*]})"
[ "$DRY_RUN" -eq 1 ] && echo "Mode --dry-run : rien n'est envoyé."
ask PROJECT_REF "Reference ID du projet Supabase (Project Settings → General)"
[[ "$PROJECT_REF" =~ ^[a-z0-9]{6,40}$ ]] || { echo "Reference ID invalide : $PROJECT_REF" >&2; exit 1; }
SUPABASE_URL="https://$PROJECT_REF.supabase.co"
ACCESS_TOKEN=""

step_secrets() {
  say "1. Secrets GitHub (docs/PIPELINE.md, « Secrets GitHub à créer »)"
  confirm "Créer ou remplacer les 5 secrets GitHub ?" || { echo "  ignoré"; return; }
  [ -z "$ACCESS_TOKEN" ] && ask_secret ACCESS_TOKEN "SUPABASE_ACCESS_TOKEN (Account → Access Tokens)"
  local db_password anon_key
  ask_secret db_password "SUPABASE_DB_PASSWORD (mot de passe de la base)"
  ask_secret anon_key "VITE_SUPABASE_ANON_KEY (Project Settings → API → anon / public)"
  gh_secret SUPABASE_ACCESS_TOKEN "$ACCESS_TOKEN"
  gh_secret SUPABASE_PROJECT_REF "$PROJECT_REF"
  gh_secret SUPABASE_DB_PASSWORD "$db_password"
  gh_secret VITE_SUPABASE_URL "$SUPABASE_URL"
  gh_secret VITE_SUPABASE_ANON_KEY "$anon_key"
  echo "  OK : 5 secrets (VITE_SUPABASE_URL = $SUPABASE_URL)"
}

step_crohnbot() {
  say "2. Clé de CrohnBot (secret Supabase, jamais dans GitHub ni dans le front)"
  local key_name="ANTHROPIC_API_KEY"
  [ "$PROVIDER" = "groq" ] && key_name="GROQ_API_KEY"
  confirm "Enregistrer $key_name et LLM_PROVIDER=$PROVIDER dans les secrets du projet Supabase ?" || { echo "  ignoré"; return; }
  [ -z "$ACCESS_TOKEN" ] && ask_secret ACCESS_TOKEN "SUPABASE_ACCESS_TOKEN (Account → Access Tokens)"
  local api_key env_file="$TMP_DIR/crohnbot.env"
  ask_secret api_key "$key_name"
  ( umask 077; printf '%s=%s\nLLM_PROVIDER=%s\n' "$key_name" "$api_key" "$PROVIDER" > "$env_file" )
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "  [dry-run] npx supabase secrets set --env-file <fichier temporaire> --project-ref $PROJECT_REF"
  else
    SUPABASE_ACCESS_TOKEN="$ACCESS_TOKEN" npx --yes supabase secrets set --env-file "$env_file" --project-ref "$PROJECT_REF"
  fi
  rm -f "$env_file"
  echo "  OK : fournisseur $PROVIDER. Les fonctions d'IA répondront après le déploiement des Edge Functions (étape deploy)."
  [ "$PROVIDER" = "groq" ] && echo "  Rappel : Groq (offre gratuite) = DÉMONSTRATION seulement, aucune vraie donnée de santé (#252)."
}

step_redirect() {
  say "3. Liens reçus par e-mail (mot de passe oublié, confirmation d'inscription) : Redirect URLs"
  echo "  $REDIRECT_URLS" | tr ',' '\n' | sed 's/^ */  - /'
  confirm "Ajouter ces URL à la configuration Auth du projet ?" || { echo "  ignoré"; return; }
  [ -z "$ACCESS_TOKEN" ] && ask_secret ACCESS_TOKEN "SUPABASE_ACCESS_TOKEN (Account → Access Tokens)"
  local api="https://api.supabase.com/v1/projects/$PROJECT_REF/config/auth"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "  [dry-run] GET $api, puis PATCH uri_allow_list en ajoutant les URL manquantes (liste existante conservée)"
    return
  fi
  local hdr="$TMP_DIR/auth.hdr" current new_list
  ( umask 077; printf 'Authorization: Bearer %s\n' "$ACCESS_TOKEN" > "$hdr" )
  if ! current="$(curl -fsS -H @"$hdr" "$api")"; then
    echo "  Échec de lecture de la configuration Auth : ajoutez les URL à la main (Authentication → URL Configuration)."
    return
  fi
  new_list="$(printf '%s' "$current" | REDIRECT_URLS="$REDIRECT_URLS" node -e '
    let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => {
      const urls = String(JSON.parse(s).uri_allow_list || "").split(",").map((u) => u.trim()).filter(Boolean);
      const missing = process.env.REDIRECT_URLS.split(",").filter((u) => !urls.includes(u));
      if (!missing.length) { process.stdout.write(""); return; }
      process.stdout.write(JSON.stringify({ uri_allow_list: [...urls, ...missing].join(",") }));
    });')"
  if [ -z "$new_list" ]; then echo "  Déjà présentes : rien à faire."; return; fi
  if curl -fsS -X PATCH -H @"$hdr" -H 'Content-Type: application/json' -d "$new_list" "$api" > /dev/null; then
    echo "  OK : URL ajoutées (les URL existantes sont conservées)."
  else
    echo "  Échec de la mise à jour : ajoutez les URL à la main (Authentication → URL Configuration → Redirect URLs)."
  fi
}

step_protection() {
  say "4. Protection de main et develop (checks obligatoires : $CHECKS)"
  confirm "Appliquer la protection des branches ?" || { echo "  ignoré"; return; }
  local b body="$TMP_DIR/protection.json"
  cat > "$body" << JSON
{
  "required_status_checks": { "strict": true, "contexts": $CHECKS },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
  for b in develop main; do
    run gh api -X PUT "repos/$REPO/branches/$b/protection" --input "$body" --silent
    echo "  OK : $b"
  done
  run gh repo edit "$REPO" --default-branch develop
}

step_deploy() {
  say "5. Déploiement de la base et des Edge Functions (sinon automatique au premier push sur main)"
  confirm "Appliquer les migrations et déployer les Edge Functions maintenant ?" || { echo "  ignoré"; return; }
  [ -z "$ACCESS_TOKEN" ] && ask_secret ACCESS_TOKEN "SUPABASE_ACCESS_TOKEN (Account → Access Tokens)"
  local db_password
  ask_secret db_password "SUPABASE_DB_PASSWORD (mot de passe de la base)"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "  [dry-run] npx supabase link / db push / functions deploy $EDGE_FUNCTIONS --project-ref $PROJECT_REF"
    return
  fi
  export SUPABASE_ACCESS_TOKEN="$ACCESS_TOKEN" SUPABASE_DB_PASSWORD="$db_password"
  npx --yes supabase link --project-ref "$PROJECT_REF"
  npx --yes supabase db push
  local fn
  for fn in $EDGE_FUNCTIONS; do
    npx --yes supabase functions deploy "$fn" --project-ref "$PROJECT_REF"
  done
  unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD
  echo "  OK : base à jour et Edge Functions déployées ($EDGE_FUNCTIONS)."
}

for step in "${STEPS[@]}"; do "step_$step"; done

say "Terminé. Reste à faire à la main (docs/MISE-EN-PRODUCTION.md) :"
echo "  - noter la région du projet dans docs/QUESTIONS.md (question 3) ;"
echo "  - créer les premiers comptes et affectations (docs/ADMIN.md) ;"
echo "  - aucune donnée de vrai patient tant que les questions juridiques de #69 sont ouvertes (ADR-0013)."
