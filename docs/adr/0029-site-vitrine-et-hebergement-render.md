# ADR-0029 — Site vitrine et hébergement sur Render

Statut : Accepté (démonstration) · Date : 2026-12-11 · Demande d'Oussema

## Contexte
Pour la soutenance et pour faire essayer l'application, il faut une adresse simple à partager : une page qui présente
CronCare, propose l'APK Android en un geste et ouvre la version web sur iPhone (ADR-0027). GitHub Pages demande une
activation manuelle du dépôt et son adresse (`…github.io/app_mobile/`) est peu parlante. Oussema a choisi **Render**
(offre gratuite pour les sites statiques).

## Décision
1. **Site statique sans framework** dans `site/` (HTML, CSS, JavaScript sans dépendance) : présentation, fonctions du
   patient, fiche tabac (priorité des médecins), espaces médecin et infirmier, confidentialité, captures,
   installation Android et iPhone avec QR codes, questions fréquentes. Thème et polices de l'application.
2. **Langues** : français (texte de la page), arabe (RTL, propriétés CSS logiques) et anglais dans `site/i18n.js`.
   `npm run check:site` (en CI) vérifie que chaque texte de la page a sa traduction arabe et anglaise.
3. **Build** : `npm run build:site` produit `dist-site/` : le site à la racine et la version web de l'application sous
   `app/` (`VITE_BASE_PATH=<base>app/`). Le lien de l'APK est choisi au build par l'API GitHub : dernière version
   publiée `v*` si elle existe, sinon la pré-version `apk-develop` ; la taille du fichier est affichée.
   Sans `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`, le site est construit sans la version web (liens masqués).
4. **Render** : `render.yaml` (Blueprint) publie la branche `main` (site statique, réécriture `/app/*` →
   `/app/index.html`, en-têtes de sécurité). Les deux variables publiques sont saisies dans Render, jamais dans Git.
   `pages.yml` construit le **même** contenu pour GitHub Pages (secours, branche `develop`).
5. Les captures (`site/assets/screens/`) viennent de l'application réelle, avec des **données fictives**.

## Conséquences
- Le lien « mot de passe oublié » de la version web devient `<adresse du site>/app/reset-password` : à ajouter aux
  Redirect URLs de Supabase (Render et Pages).
- L'adresse est faite pour être partagée, alors qu'ADR-0027 conseillait de ne pas la diffuser : le site affiche
  partout « version de démonstration, données fictives » et il reste recommandé de **désactiver les inscriptions**
  dans Supabase et de créer les comptes de démonstration à la main (`docs/ADMIN.md`).
- Textes généraux sur le tabac et la maladie : `TODO(validation-médicale)` dans `site/i18n.js`, comme dans l'application.
- L'offre gratuite de Render met le site en veille après inactivité : la première visite peut prendre quelques secondes.
