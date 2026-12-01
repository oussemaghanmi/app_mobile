# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) ; versions `v0.x.0` taguées sur `main`.

## [0.1.0] — à publier

Première version utilisable (procédure de publication : `docs/MISE-EN-PRODUCTION.md`).

### Patient
- Écrans **Ma maladie** (cycle féminin, arrêt du tabac), **Conseils** (carte tabac prioritaire),
  **Alimentation** (recettes, repères, carte des magasins), **Communauté**, **Journal privé**, **Calendrier**.
- **Surveillance des zones sur iPhone** : régions de Core Location (20 au plus, les plus proches), sortie et retour
  signalés application fermée avec la clé de surveillance, file d'envoi hors réseau, alarme locale ; même écran et
  même parcours qu'Android (#147).
- **Import depuis Apple Santé** (iOS, HealthKit) : mêmes types, même parcours que Health Connect ; quand rien n'est lu,
  aide pour vérifier l'accès (Apple ne signale pas un refus) (#148).
- **Import depuis Health Connect** (Android 14 et plus) : fréquence cardiaque, tension, glycémie, saturation, température,
  poids, seulement les types choisis, après un écran d'information ; à l'ouverture et sur demande, jamais en
  arrière-plan ; sans doublon ; arrêt et retrait des autorisations à tout moment (#124).
- **« Adapter à ma routine »** (essai, désactivé par défaut) : le délai du second rappel suit l'heure habituelle de
  cochage, calculée sur le téléphone, bornée ; « Pourquoi ce délai ? » et compteurs locaux (#205).
- **Rappel de suivi « Avez-vous pris… ? »** si une prise n'est pas cochée après le délai choisi (30 à 120 minutes),
  boutons « Pris » et « Pas encore » (un seul nouveau suivi), rien dans la plage de silence ; l'heure prescrite ne
  change pas ; désactivé par défaut (#204).
- **Base documentaire des notices** (« Mon traitement expliqué », base seulement) : versions conservées, passages
  immuables, correspondance médicament explicite, recherche plein texte ; documents de démonstration inventés (#199).
- **« Mes traitements »** (`/patient/treatments`) : traitements en cours et anciens (arrêtés, versions antérieures d'une
  prescription), valeurs telles qu'enregistrées ; **« Mon traitement expliqué »** : réponses qui ne reprennent que des
  passages cités de la notice (citation française toujours affichée, source, validateur), refus quand la notice ne
  répond pas, renvoi au médecin pour une dose, un oubli ou un arrêt, message d'urgence pour un signe d'alerte (#200, #201).
  Notices de démonstration inventées seulement.
- **« Dites votre journée »** (`/patient/voice`) : la personne écrit sa journée, une fonction propose douleur, selles,
  humeur et prises avec les mots qui les justifient, la personne vérifie puis confirme ; rien n'est enregistré avant ;
  le journal privé n'est jamais envoyé. **Sans micro** pour l'instant (essai #195). Une saisie confirmée hors connexion
  est gardée sur le téléphone puis enregistrée au retour du réseau (#196, #197).
- **Consentement par fonction d'IA** (« Dites votre journée », « Mon traitement expliqué ») : désactivé par défaut,
  enregistré et daté en base, **vérifié par le serveur** (sans lui, aucun appel au modèle) ; retirable à tout moment.
- **Rappel du soir** (désactivé par défaut) : une notification à l'heure choisie (21:00 proposée) s'il reste des prises à
  cocher ; texte générique, aucun nom de médicament, aucune consigne.
- **Mesures de santé** : saisie, **graphiques** de fréquence cardiaque, tension et glycémie sur 30 jours (source de chaque
  mesure visible, unités jamais mélangées, aucun seuil), vus par le patient et par le soignant affecté (#122, #123) ;
  **« Mes appareils »** : sources, mesures importées avec suppression confirmée, appareils enregistrés (#126) ;
  assistant d'ajout d'appareil (#135).
- **Note du médecin « si une prise est oubliée »** par prescription (base) : écrite par le médecin affecté seulement,
  lue par le patient et ses soignants, jamais par le cercle ; exportée (#202).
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
- **Données personnelles** : export complet en un fichier JSON (29 clés, erreur visible si l'export échoue),
  suppression du journal et du compte avec boîte de confirmation accessible ; jours calendaires à l'heure de Tunis.
- **Accessibilité et design** : contrastes WCAG AA, icônes, logo et icône Android, cibles tactiles de 44 px,
  audit automatisé axe des écrans principaux.

### Soignants
- **Fiche patient** pour le médecin et l'infirmier, limitée aux patients affectés.
- **Prescriptions** créées et modifiées par le médecin ; **observations infirmières**.
- **Suggestions de médicaments** pour le médecin (base seulement, écran #212) : noms du glossaire validé qui commencent
  par les lettres tapées, les plus prescrits par ce médecin puis par tous d'abord ; un nom nouveau devient un candidat
  visible de son seul auteur jusqu'à validation ; lien explicite prescription → glossaire (#211, ADR-0024).
- Administration des rôles et des affectations, et modération de la communauté (contenus signalés :
  lister, remettre en ligne, supprimer), par fonctions réservées à `service_role` (`docs/ADMIN.md`).
- Départ d'un soignant qui a écrit dans des dossiers : l'administration lui retire ses accès, le dossier des
  patients est conservé (décision provisoire, ADR-0012, #66).

### Sécurité du patient (lot 7, décisions provisoires ADR-0014 à ADR-0020)
- **Cercle de soins** : le patient invite ses proches par un code à usage unique ; un proche ne voit aucune donnée
  médicale ni le journal privé ; révocation immédiate (#114).
- **Zones de sécurité, événements d'alerte et position en direct** côté base : position partagée seulement pendant
  un incident, avec consentement, effacée à sa fermeture ; 20 zones actives au plus (#115).
- **SOS** : déclenchement en deux étapes, appel du 190, alerte du cercle, partage de position à la demande pendant que
  l'application est ouverte, envoi différé hors connexion (#139). Sur Android, un service d'avant-plan garde le partage
  actif écran verrouillé, avec une notification permanente, sans position en arrière-plan (#139). Hors connexion, une
  notification locale signale l'alerte en attente, puis son envoi (#139).
- **Notifications push** des alertes (fonction `send-alert`, Android) : prénom et type d'alerte seulement, jamais de
  position ni de donnée de santé ; jeton retiré à la déconnexion (#116). Envoi réel après le projet Firebase (#110).
- **Surveillance des zones sur Android** : zones actives confiées au système, sortie et retour signalés application
  fermée (WorkManager attend le réseau et réessaie), alarme locale à la sortie, zones réenregistrées après un
  redémarrage ; écran d'information avant la position « Toujours autoriser » ; arrêt confirmé et à la déconnexion (#119).
- **Clé de surveillance des zones** (base et Edge Function `zone-event`) : le téléphone pourra signaler une sortie ou
  un retour de zone application fermée, sans session, avec une clé qui ne permet rien d'autre (ADR-0021, #119).
- **Fiabilité des rappels** (Android) : diagnostic dans les paramètres (notifications, alarmes exactes, économie de
  batterie) avec un bouton vers le bon réglage du téléphone, sans permission restreinte (#141).
- **« Allez-vous bien ? »** : vérification quotidienne à l'heure choisie, ouverte par le serveur, escalade vers le
  cercle sans réponse même téléphone éteint, notification à deux boutons, réglages (#120).
- **Appareils** : prêt d'un appareil de la clinique par code QR à usage unique, lecture des QR d'emballage (identifiant
  GS1, adresses jamais ouvertes), lecture du texte de l'écran d'un appareil avec confirmation obligatoire (#137, #136).

### Intelligence artificielle sans envoi de données (ADR-0019)
- **« Changement par rapport à votre habitude »** : écart robuste des 5 derniers jours, sans interprétation médicale ;
  0 fausse alerte sur le banc simulé (#165).
- **« Mes mini-expériences »** : essais N-de-1 d'habitudes de vie (jamais de médicament), probabilité avec son
  incertitude ; seuils choisis pour environ 5 % de fausses conclusions sur le banc simulé (#174).
- Fiches des fonctions dans `docs/IA.md`. Écrans : #166, #175 (Antigravity).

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
- **Démonstration locale** : `npm run demo` démarre une base Supabase locale, des comptes et données fictifs, et ouvre
  l'application sur le téléphone du même réseau (`docs/ESSAI-TELEPHONE-CLAUDE-LOCAL.md`).

### Limites connues
- **Fonctions d'IA** (« Dites votre journée », « Mon traitement expliqué ») : **jamais essayées avec un vrai modèle** (aucune
  clé), notices de **démonstration** seulement ; seuils des bancs d'essai (`eval/`) à valider par l'équipe soignante ;
  réponses en arabe et en darija non relues par un locuteur ; mise en service après les réponses juridiques (#69).
- Alertes sur iPhone : niveau « sensible au temps » ajouté côté serveur (#146) ; niveau « critique », notifications push
  iOS et essai sur iPhone attendent le compte Apple et l'approbation d'Apple.
- Textes médicaux en attente de validation par l'équipe soignante (#44).
- Recettes illustrées par un emoji (aucune image libre de droits fournie).
- Magasins de démonstration seulement (liste réelle à fournir).
- Sécurité du patient et appareils **non essayés sur téléphone** ; mise en service des vraies données de position et
  de mesures après l'avis juridique (ADR-0014) ; la tâche planifiée « Allez-vous bien ? » est à créer dans Supabase
  (`docs/PIPELINE.md`).
- Rappels pas encore testés sur un vrai téléphone (#45) ; iOS : rappels et lien de réinitialisation non testés sur
  un iPhone, pas de signature ni de TestFlight sans compte Apple Developer (#144).
- Traductions en arabe et en darija non relues par des locuteurs (#64).
- **Données de démonstration uniquement** : les questions juridiques sur l'hébergement des données de santé
  (INPDP) sont ouvertes (ADR-0013, #69).
- Suppression du compte d'un soignant qui a écrit dans des dossiers : refusée avec un message clair (décision
  provisoire, ADR-0012, #65) ;
  un message CrohnBot consommé par une erreur du modèle n'est pas rendu (#67).
