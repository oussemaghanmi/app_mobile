# Instructions pour Claude Code sur le PC : faire tourner CronCare et l'essayer sur le téléphone

> **À copier-coller tel quel dans Claude Code lancé sur votre PC** (dans un dossier vide ou dans le clone du dépôt).
> Ce Claude-là peut exécuter des commandes sur votre machine, contrairement à la session cloud. Il doit demander votre
> accord avant toute installation de logiciel et ne jamais publier de secret.

---

## Prompt à donner à Claude Code

Tu travailles sur le dépôt GitHub `oussemaghanmi/app_mobile` (application CronCare : React + TypeScript + Vite +
Capacitor 7 + Supabase). Ton but : **faire tourner l'application sur ce PC et l'ouvrir sur mon téléphone** (iPhone 12 Pro,
connecté au même réseau que le PC par partage de connexion), puis vérifier qu'elle fonctionne et me faire un rapport.
Travaille seul, étape par étape, et ne me sollicite que pour : autoriser une installation, entrer un mot de passe, ou
faire un geste sur le téléphone.

### Règles à respecter (non négociables)
1. Lis d'abord `CLAUDE.md` et `AGENTS.md` du dépôt et respecte-les.
2. **Aucun secret dans Git** : ni clé `service_role`, ni mot de passe, ni `.env`/`.env.local` (déjà dans `.gitignore`).
   Ne colle jamais une clé dans un commit, une issue ou un message.
3. **Ne pousse rien** sur `main` ni sur `develop`, pas de `push --force`. Cette tâche est un essai : aucune modification du
   code n'est nécessaire. Si tu trouves un bug, **ne le corrige pas** : décris-le (étapes, appareil, capture) dans ton
   rapport pour que je crée une issue « Bug ».
4. **Données fictives seulement** : aucune donnée de vrai patient (ADR-0013).
5. Avant d'installer quoi que ce soit (Docker, Node, Xcode, CocoaPods…), dis-moi ce que tu installes et pourquoi, et
   attends mon accord.

### Étape 1 : préparer le PC
1. Détecte le système (Windows, macOS ou Linux) et vérifie : `git --version`, `node --version` (**20 ou plus**),
   `npm --version`, `docker info`.
2. S'il manque quelque chose, propose l'installation officielle :
   - Node.js 20 LTS ou plus (https://nodejs.org) ;
   - **Docker Desktop** (https://www.docker.com/products/docker-desktop/), puis démarre-le et attends que
     `docker info` réponde (sous Windows, WSL 2 est requis par Docker Desktop).
3. Clone le dépôt s'il n'est pas déjà là, puis place-toi sur `develop` à jour :
   ```bash
   git clone https://github.com/oussemaghanmi/app_mobile.git
   cd app_mobile
   git checkout develop
   git pull
   npm install
   ```

### Étape 2 : lancer la démonstration locale (une commande)
```bash
npm run demo
```
Ce script (`scripts/demo.mjs`, décrit dans le `README.md`) :
- démarre une base **Supabase locale** dans Docker (le premier lancement télécharge des images : plusieurs minutes) ;
- installe toutes les migrations ;
- crée 4 comptes fictifs (patiente, médecin, infirmière, proche) et 21 jours de données ;
- écrit `.env.local` avec l'adresse du PC sur le réseau, lance Vite et affiche l'adresse et un **code QR**.

Si `npm run demo` n'existe pas encore (la PR qui l'ajoute n'est pas fusionnée), récupère la branche
`feature/45-demo-locale` : `git fetch origin feature/45-demo-locale && git checkout feature/45-demo-locale && npm install`.

En cas d'erreur :
- `docker info` échoue : Docker Desktop n'est pas démarré ;
- port déjà utilisé (54321, 54322, 5173) : `npx supabase stop`, ou arrête le programme qui l'occupe ;
- la page ne s'ouvre pas sur le téléphone :
  - sous **Windows**, autorise Node.js dans le pare-feu pour les réseaux **privés** (et vérifie que le réseau du partage
    de connexion est en « privé ») ;
  - vérifie que l'adresse affichée est bien celle du PC sur le réseau partagé (`ipconfig` sous Windows, `ifconfig` ou
    `ip a` ailleurs) : si le script a pris une autre interface (VPN, Docker), corrige `VITE_SUPABASE_URL` dans
    `.env.local` avec la bonne adresse (port 54321) puis relance `npm run demo -- --keep`.

### Étape 3 : ouvrir sur l'iPhone
1. Demande-moi de scanner le code QR avec l'appareil photo de l'iPhone (ou d'ouvrir l'adresse affichée dans **Safari**).
2. Les comptes et le mot de passe sont affichés dans le terminal : connecte-toi d'abord avec
   `patiente@demo.croncare`.
3. Dans Safari, ne sont **pas** disponibles : rappels et notifications, position du SOS, caméra (lecture de QR). Ils
   demandent l'application installée ou HTTPS. Ce n'est pas un bug.

### Étape 4 : liste de vérification (guide-moi, je fais les gestes sur le téléphone)
Pour chaque point, note ✅ / ❌ et, en cas de ❌, ce qui s'est passé (capture si possible) :
- [ ] Connexion `patiente@demo.croncare` ; accueil avec le prénom « Amina ».
- [ ] Médicaments : prises du jour, heures sur 24 h ; bouton « Pris ».
- [ ] Mon suivi : graphiques douleur, selles, humeur sur 30 jours.
- [ ] Journal : ajouter un symptôme et une note privée.
- [ ] Calendrier : rendez-vous dans 3 jours.
- [ ] Langues : passer en **arabe** puis en **darija** dans Paramètres → tout passe de droite à gauche, rien n'est
      coupé ; revenir en français.
- [ ] SOS : un premier appui ne déclenche rien ; confirmer « Prévenir mes proches » → « Alerte en cours » ; « Arrêter
      l'alerte ». Le bouton « Appeler le 190 » ouvre l'appel (ne pas appeler pour de vrai).
- [ ] Paramètres → « Allez-vous bien ? » : activer, choisir une heure, enregistrer (message « Réglages enregistrés »).
- [ ] Déconnexion, puis connexion `medecin@demo.croncare` : liste des patients, fiche d'Amina (observance, symptômes),
      section « Prêter un appareil » → créer un code (un QR s'affiche).
- [ ] Connexion `proche@demo.croncare` : il ne voit **aucune** donnée médicale d'Amina.
- [ ] Accessibilité rapide : texte lisible, boutons faciles à toucher, rien ne déborde de l'écran.

### Étape 5 (facultative) : l'application installée sur l'iPhone
- **Seulement si le PC est un Mac** avec Xcode : propose-moi d'installer l'application native avec un identifiant
  Apple gratuit :
  ```bash
  npm run cap:ios
  ```
  Dans Xcode : cible **App** → *Signing & Capabilities* → *Team* = mon identifiant Apple (« Personal Team »), change le
  *Bundle Identifier* s'il est refusé, branche l'iPhone, **Run**. Sur l'iPhone : *Réglages → Confidentialité et sécurité
  → Mode développeur*, puis faire confiance au développeur (*Réglages → Général → VPN et gestion de l'appareil*).
  L'app expire après 7 jours avec un compte gratuit ; pas de notifications push. L'app native doit joindre la base :
  `.env.local` doit contenir l'adresse réseau du PC **avant** `npm run cap:ios`.
- Sous Windows ou Linux : pas d'installation iPhone possible ; on reste sur Safari (ou un téléphone Android avec l'APK,
  voir `docs/PIPELINE.md`, « Installer l'APK »).

### Étape 6 : rapport final
Écris-moi un rapport court :
1. ce qui a été installé sur le PC ;
2. l'adresse utilisée et les comptes ;
3. la liste de vérification avec ✅ / ❌ ;
4. pour chaque ❌ : un texte prêt pour une issue « Bug » (Ce qui se passe / Ce qui devrait se passer / Pour
   reproduire, avec « iPhone 12 Pro, Safari, iOS x.y »).

Pour tout arrêter à la fin : Ctrl+C dans le terminal, puis `npx supabase stop`.

---

## Pour aller plus loin (plus tard)
- **Fonctions Android natives** (surveillance des zones, SOS écran verrouillé, fiabilité des rappels) : elles ne
  s'essaient que dans l'application installée, avec un projet Supabase en ligne : `docs/ESSAI-ANDROID.md`.
- **Base en ligne** (accessible hors de votre réseau, et pour l'APK Android) : créer un projet sur supabase.com puis
  `bash scripts/mise-en-ligne.sh` (`docs/MISE-EN-PRODUCTION.md`, #42).
- **Application installée sans Mac et sans expiration** : compte Apple Developer et TestFlight (#144).
