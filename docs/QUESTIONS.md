# Questions ouvertes

Informations manquantes que Claude Code n'a pas inventées. Répondre directement dans ce fichier ou en
commentaire de PR.

| # | Date | Sujet | Question | Bloque |
|---|---|---|---|---|
| 1 | 2026-10-25 | Design | ~~Export Figma Make nécessaire~~ **Tranché le 2026-11-22** : pas d'export, design défini dans le code (ADR-0008, `docs/DESIGN.md`). | Non |
| 2 | 2026-10-25 | GitHub | Le changement de branche par défaut (`develop`) et la protection des branches n'ont pas pu être faits automatiquement (droits « settings » refusés). À faire dans Settings → General / Branches (commandes dans `docs/PIPELINE.md`). | Non |
| 3 | 2026-10-25 | Hébergement | Région du projet Supabase et conformité INPDP (données de santé) à valider par l'équipe. **Décision provisoire du 2026-11-26 (#69, ADR-0013)** : projet créé dans la région européenne proposée la plus proche de Tunis, **données de démonstration uniquement**. Région retenue : _à noter ici à la création_. **Reste ouvert** : les 4 questions juridiques de #69 (déclaration ou autorisation, hébergement hors de Tunisie, consentement, effacement), à poser à un juriste ou à l'INPDP. | Données réelles en production |
| 4 | 2026-10-25 | Contenu médical | Les textes éducatifs (Ma maladie, Conseils, cycle féminin, tabac) seront rédigés de façon générale et marqués `TODO(validation-médicale)` : qui les valide ? | Non |
| 5 | 2026-11-13 | Alimentation | **Liste réelle des magasins tunisiens** (nom, ville, adresse, coordonnées) à fournir. `seed.sql` ne contient que des magasins de démonstration génériques. | Non (production) |
| 6 | 2026-11-13 | Alimentation | Images des recettes : plus d'export Figma (ADR-0008). Chaque recette garde son emoji ; fournir des images libres de droits si l'équipe en veut. | Non |
| 7 | 2026-11-13 | CrohnBot | Créer une clé API Claude et l'enregistrer : `npx supabase secrets set ANTHROPIC_API_KEY=… --project-ref <ref>`. Sans elle, l'écran affiche « CrohnBot n'est pas encore disponible ». | CrohnBot en production |
| 8 | 2026-11-13 | GitHub | ~~Retirer « Claude » des contributeurs~~ **Fait le 2026-11-20** : auteurs, committers et trailers `Co-Authored-By` réécrits sur toutes les branches (contenu identique, `push --force-with-lease`). Conséquence : GitHub a fermé les anciennes PR #1 à #15, recréées en #16 à #31. Un backup de l'ancien historique n'est pas conservé dans le dépôt. | Non |
| 9 | 2026-11-13 | GitHub | Merges et releases `v0.x.0` à faire par la propriétaire (merge sans revue interdit depuis la session). Les PR #16 → #31 sont empilées : les merger **dans l'ordre**, #16 d'abord (elle demande la validation explicite de la propriétaire). | Livraison sur `main` |
| 10 | 2026-11-26 | Comptes | Suppression du compte d'un soignant qui a écrit dans des dossiers : **refusée à titre provisoire** (#66, ADR-0012) ; l'administration lui retire ses accès (`docs/ADMIN.md`). À revoir vers l'effacement de l'auteur (A) ou la désactivation (D) selon la réponse à la question 4 de #69. | Non |
| 11 | 2026-11-26 | CrohnBot | Un message décompté lors d'une erreur du fournisseur n'est **pas rendu** (#67, option A) : coût faible, et rendre le message exigerait la clé `service_role` ou permettrait de contourner la limite. À revoir si des erreurs du fournisseur sont observées en production. | Non |
| 12 | 2026-11-29 | Lot 7 | **Mise en service** de la position et des mesures de santé (ADR-0014) : déclaration à l'INPDP, transfert hors de Tunisie, textes d'information et de consentement à faire relire par un juriste ; personnes qui ne peuvent pas consentir (mineur, tutelle). Développement avec données de démonstration seulement. | Mise en service du lot 7 |
| 13 | 2026-11-29 | Lot 7 | « Allez-vous bien ? » (ADR-0016) : délai de réponse (30 min par défaut, 15 ou 60 au choix) et durée d'immobilité éventuelle à **valider avec l'équipe soignante**. | Non |
| 14 | 2026-11-29 | Appareils | **Liste des appareils réels** (marque, modèle) utilisés par la clinique et les patients (ADR-0017), et un **fichier d'export réel** pour l'import de fichiers (#138). | #125 (modèles propriétaires), #138 |
| 15 | 2026-11-29 | Alertes | Canal SMS pour les proches sans application (ADR-0018) : fournisseur livrant en Tunisie, coût, consentement du proche. | Non |
| 16 | 2026-11-29 | IA | Statut réglementaire des fonctions d'IA et conditions de conservation du fournisseur du modèle (ADR-0019), avant le résumé de consultation et toute fonction générative nouvelle. | Fonctions d'IA du second temps |
| 17 | 2026-11-29 | Sécurité | Fermeture automatique d'un événement d'alerte resté ouvert (et effacement de ses positions) : après quelle durée ? (ADR-0020) | Non |
