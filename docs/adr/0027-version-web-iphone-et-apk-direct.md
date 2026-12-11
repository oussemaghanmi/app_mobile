# ADR-0027 — Version web pour iPhone (GitHub Pages) et APK à une adresse fixe

Statut : Accepté (provisoire, démonstration) · Date : 2026-12-05 · Demande d'Oussema (essai sur iPhone 12 Pro)

## Contexte
L'équipe veut essayer l'application sur un iPhone, mais un APK ne s'installe que sur Android. L'application iOS native
(#145) demande un compte Apple Developer payant et une signature (#144), puis TestFlight : pas avant quelques semaines.
L'APK de démonstration se télécharge seulement depuis les artefacts des Actions : il faut être connecté à GitHub, puis
décompresser un zip, ce qui est difficile depuis un téléphone.

## Décision
1. **Version web sur GitHub Pages** (dépôt public, gratuit) : `https://oussemaghanmi.github.io/app_mobile/`.
   - Workflow `pages.yml`, déclenché à chaque push sur `develop`.
   - Build avec `VITE_BASE_PATH=/app_mobile/` (base de Vite et `basename` du routeur), copie de `404.html` pour les
     routes de l'application.
   - Branchée sur le **projet Supabase de démonstration** (mêmes secrets que l'APK).
   - Manifeste web et balises iOS : sur iPhone, Safari → Partager → **« Sur l'écran d'accueil »** l'installe en plein
     écran.
2. **APK à une adresse fixe** : à chaque push sur `develop`, `android.yml` remplace l'APK de la pré-version
   `apk-develop` :
   `https://github.com/oussemaghanmi/app_mobile/releases/download/apk-develop/croncare-develop-debug.apk`
   (téléchargeable sans compte GitHub). Les releases `v*` ne changent pas.
3. Le lien « mot de passe oublié » sur le web garde le chemin de base (`…/app_mobile/reset-password`). Il faut ajouter
   cette adresse aux Redirect URLs de Supabase.

## Limites de la version web (iPhone compris)
- **Pas de surveillance des zones en arrière-plan** : elle est native (Android #119, iOS #147). On peut créer et
  proposer des zones (carte, ADR-0026), mais aucune sortie de zone n'est détectée.
- Pas de rappels de médicaments quand l'application est fermée, ni de notification push ; pas de capteurs (Health,
  Bluetooth).
- La position actuelle fonctionne, puisque la page est servie en HTTPS.

## Risques
- L'adresse est **publique** et l'inscription est ouverte : quelqu'un pourrait y saisir de vraies données de santé.
  C'est contraire à ADR-0013 tant que les questions juridiques (#69, #252) sont ouvertes. Mesures :
  - données de démonstration seulement ;
  - ne pas diffuser l'adresse ;
  - de préférence, **désactiver les inscriptions** dans Supabase (Authentication → Sign In / Providers) et créer
    les comptes de démonstration à la main (`docs/ADMIN.md`).
- La clé anon publique est dans le JavaScript, comme dans l'APK. C'est normal : la sécurité est dans la base (RLS).
