# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) ; versions `v0.x.0` taguées sur `main`.

## [0.1.0] — à publier

Première version utilisable (procédure de publication : `docs/MISE-EN-PRODUCTION.md`).

### Patient
- Écrans **Ma maladie** (cycle féminin, arrêt du tabac), **Conseils** (carte tabac prioritaire),
  **Alimentation** (recettes, repères, carte des magasins), **Communauté**, **Journal privé**, **Calendrier**.
- **Mon suivi** : douleur, selles, humeur et observance des 30 derniers jours, en graphiques accessibles (#111).
- **Médicaments** : génération des prises, suivi de l'observance, **rappels** par notifications locales Android ;
  nom du médicament jamais tronqué (#100) ; heures sur 24 h dans les quatre langues, pour ne pas confondre 8 h et
  20 h en arabe et en darija (#154).
- **CrohnBot** : assistant d'information générale (Edge Function, quota de 30 messages par jour,
  le journal privé n'est jamais envoyé au modèle).
- Quatre langues : français, anglais, arabe et darija tunisienne (arabe et darija de droite à gauche) ; langue du
  téléphone à la première ouverture et choix de la langue avant la connexion (#112, #101, #102).
- **Comptes** : inscription, mot de passe oublié et réinitialisation, avec messages d'erreur traduits ; le lien de
  l'e-mail rouvre l'application (`tn.croncare.app://reset-password`, ADR-0009, #88).
- **Données personnelles** : export complet en un fichier JSON (17 clés, erreur visible si l'export échoue),
  suppression du journal et du compte avec boîte de confirmation accessible ; jours calendaires à l'heure de Tunis.
- **Accessibilité et design** : contrastes WCAG AA, icônes, logo et icône Android, cibles tactiles de 44 px,
  audit automatisé axe des écrans principaux.

### Soignants
- **Fiche patient** pour le médecin et l'infirmier, limitée aux patients affectés.
- **Prescriptions** créées et modifiées par le médecin ; **observations infirmières**.
- Administration des rôles et des affectations, et modération de la communauté (contenus signalés :
  lister, remettre en ligne, supprimer), par fonctions réservées à `service_role` (`docs/ADMIN.md`).
- Départ d'un soignant qui a écrit dans des dossiers : l'administration lui retire ses accès, le dossier des
  patients est conservé (décision provisoire, ADR-0012, #66).

### Plateformes et base de données
- **Android et iOS** (ADR-0010, #145) : projet `ios/` versionné, langues fr/en/ar, lien de réinitialisation ;
  compilation pour le simulateur iOS et captures fr/ar en CI.
- **Mesures de santé** prêtes côté base, sans écran pour l'instant : fréquence cardiaque, tension, glycémie,
  types personnalisés et registre d'appareils, sans aucun seuil médical (migrations 0015 et 0016, #113, #134).

### Sécurité et qualité
- Contrôle d'accès dans la base : RLS sur toutes les tables, aucun droit pour `anon`, tests pgTAP
  (dont l'export et la suppression de compte patient).
- CI : lint, typecheck, i18n, tests unitaires, build, tests de la base, tests de CrohnBot,
  scan des secrets, parcours de bout en bout Playwright ; APK debug à chaque push ; limite de travail en cours.
- Mise en ligne : `scripts/mise-en-ligne.sh` (secrets saisis masqués, protection des branches, déploiement).

### Limites connues
- Textes médicaux en attente de validation par l'équipe soignante (#44).
- Recettes illustrées par un emoji (aucune image libre de droits fournie).
- Magasins de démonstration seulement (liste réelle à fournir).
- Rappels pas encore testés sur un vrai téléphone (#45) ; iOS : rappels et lien de réinitialisation non testés sur
  un iPhone, pas de signature ni de TestFlight sans compte Apple Developer (#144).
- Traductions en arabe et en darija non relues par des locuteurs (#64).
- **Données de démonstration uniquement** : les questions juridiques sur l'hébergement des données de santé
  (INPDP) sont ouvertes (ADR-0013, #69).
- Suppression du compte d'un soignant qui a écrit dans des dossiers : refusée avec un message clair (décision
  provisoire, ADR-0012, #65) ;
  un message CrohnBot consommé par une erreur du modèle n'est pas rendu (#67).
