# Architecture Decision Records

Format court : **Contexte / Décision / Conséquences**. Un ADR n'est jamais réécrit : on en ajoute un
nouveau qui le remplace (statut « Remplacé par ADR-XXXX »).

| # | Décision | Statut |
|---|---|---|
| [0001](0001-capacitor-plutot-que-react-native.md) | Capacitor plutôt que React Native | Accepté ; cible remplacée par ADR-0010 |
| [0002](0002-supabase-et-rls.md) | Supabase + sécurité par Row Level Security | Accepté |
| [0003](0003-separation-journal-symptomes-journal-prive.md) | Séparer le journal des symptômes et le journal privé | Accepté |
| [0004](0004-llm-derriere-une-edge-function.md) | Le LLM de CrohnBot est appelé uniquement via une Edge Function | Accepté |
| [0005](0005-organisation-par-fonctionnalite.md) | Code front organisé par fonctionnalité avec couche `api.ts` | Accepté |
| [0006](0006-projet-android-versionne.md) | Le projet natif `android/` est versionné | Accepté |
| [0007](0007-aucun-droit-pour-anon.md) | Aucun droit pour le visiteur non connecté (`anon`) | Accepté |
| [0008](0008-design-sans-export-figma.md) | Design défini dans le code, sans export Figma Make | Accepté |
| [0009](0009-lien-reinitialisation-vers-application.md) | Le lien « Mot de passe oublié » rouvre l'application Android | Accepté |
| [0010](0010-android-et-ios.md) | L'application cible Android et iOS | Accepté |
| [0011](0011-types-de-mesure-en-table.md) | Les types de mesure sont une table, pas une contrainte | Accepté |
| [0012](0012-compte-soignant-avec-historique.md) | Un soignant qui a écrit dans des dossiers ne supprime pas son compte (provisoire) | Accepté (provisoire) |
| [0013](0013-hebergement-donnees-de-demonstration.md) | Projet Supabase créé maintenant, données de démonstration uniquement (provisoire) | Accepté (provisoire) |
| [0014](0014-consentement-position-et-mesures.md) | Position et mesures : consentement par fonction, minimum de données (provisoire) | Accepté (provisoire) |
| [0015](0015-cercle-de-soins.md) | Cercle de soins : les proches sont une relation choisie par le patient (provisoire) | Accepté (provisoire) |
| [0016](0016-verification-allez-vous-bien.md) | « Allez-vous bien ? » : vérification programmée, immobilité en option (provisoire) | Accepté (provisoire) |
| [0017](0017-appareils-connectes.md) | Appareils : saisie et caméra, puis Health Connect et HealthKit, puis Bluetooth standard (provisoire) | Accepté (provisoire) |
| [0018](0018-alerte-des-proches-sans-sms.md) | Alerte des proches par notification seulement, pas de SMS ni de n8n (provisoire) | Accepté (provisoire) |
| [0019](0019-intelligence-artificielle.md) | Intelligence artificielle : socle explicable sans envoi de données, puis génératif après avis (provisoire) | Accepté (provisoire), partiellement remplacé par 0022 |
| [0020](0020-detection-sur-le-telephone-alerte-par-internet.md) | Sécurité du patient : détection sur le téléphone, alerte par Internet, position effacée à la fin de l'incident | Accepté |
| [0021](0021-cle-de-surveillance-des-zones.md) | Clé de surveillance : signaler une sortie de zone application fermée | Accepté |
| [0022](0022-reprise-de-fonctions-ia-lot-8.md) | Lot 8 : voix, « Mon traitement expliqué », rappels de suivi (reprise partielle de 0019, provisoire) | Accepté (provisoire) |
| [0023](0023-glossaire-valide-des-noms-de-medicaments.md) | Glossaire validé des noms de médicaments : jamais de traduction ni de recherche web par l'application (provisoire) | Accepté (provisoire) |
| [0024](0024-suggestions-de-medicaments-pour-le-medecin.md) | Suggestions de médicaments pour le médecin : préfixe, tri par usage, candidats privés (provisoire) | Accepté (provisoire) |
| [0025](0025-source-des-notices.md) | « Mon traitement expliqué » : notices fournies et validées par l'équipe soignante (provisoire) | Accepté (provisoire) |
| [0026](0026-carte-pour-placer-une-zone.md) | Carte pour placer une zone de sécurité (OpenStreetMap, à la demande) | Accepté |
| [0027](0027-version-web-iphone-et-apk-direct.md) | Version web pour iPhone (GitHub Pages) et APK à une adresse fixe (démonstration) | Accepté (provisoire) |
| [0028](0028-tableau-de-bord-soignant-tri-par-urgence.md) | Tableau de bord soignant : tri par urgence, filtres, sécurité et agenda | Accepté |
| [0029](0029-site-vitrine-et-hebergement-render.md) | Site vitrine (FR/AR/EN) et hébergement sur Render, version web sous /app/ | Accepté |
| [0030](0030-fournisseur-de-modele-groq-en-option.md) | Un second fournisseur de modèle (Groq), en option, pour la démonstration | Accepté (provisoire) |
| [0031](0031-codes-invitation-soignants-et-patients.md) | Codes d'invitation : comptes soignants et affectations depuis l'application | Accepté |
| [0032](0032-role-administrateur.md) | Rôle administrateur : donner les rôles depuis l'application | Accepté |
