# Essai des fonctions Android natives (émulateur ou téléphone Android)

> Pour les fonctions qui n'existent que dans l'application **installée** sur Android : surveillance des zones (#119),
> partage de position écran verrouillé pendant un SOS (#139), diagnostic « Fiabilité des rappels » (#141), import
> Health Connect (#124).
> L'essai dans Safari ou Chrome (`npm run demo`, `docs/ESSAI-TELEPHONE-CLAUDE-LOCAL.md`) ne les montre pas.
> Données fictives seulement (ADR-0013).

## Prérequis
1. **Un projet Supabase en ligne** (#42, `bash scripts/mise-en-ligne.sh`) avec les migrations et les Edge Functions
   déployées (`zone-event` comprise). La base locale de `npm run demo` ne convient pas à l'application installée :
   ses pages sont servies en `https://localhost`, et Android bloque par défaut les appels vers une adresse en
   `http://` (base locale) depuis une page HTTPS. Aucun réglage de sécurité n'est assoupli pour contourner cela.
2. Un APK construit avec l'adresse et la clé anon **du projet en ligne** : artefact `croncare-debug-apk` de la CI
   (`android.yml`, secrets `VITE_SUPABASE_*`), ou `npm run cap:android` avec un `.env.local` pointant vers ce projet.
3. **Android Studio** avec un émulateur **« Google Play »** (image système avec les services Google : les zones du
   système en ont besoin), Android 13 ou 14 de préférence. Ou un téléphone Android en mode développeur.
4. Des comptes fictifs dans le projet en ligne : une patiente avec **une zone active** (rayon ≥ 100 m) et un proche
   accepté dans son cercle avec « reçoit les alertes ». Tant que les écrans des zones (#118) et du cercle (#117,
   PR #185) ne sont pas fusionnés, créer ces lignes dans le tableau de bord Supabase (`safe_zones` avec
   `status = 'active'`, `care_circle` avec `status = 'accepted'`).
5. **Où voir les alertes** : aucun écran du proche n'affiche encore les événements (écrans du cercle et des zones :
   #117, #118). On vérifie dans le tableau de bord Supabase → *Table Editor* → `safety_events` (et `live_locations`
   pendant un SOS). Avec un projet Firebase (#110) et le proche connecté sur un autre appareil Android, une
   notification push arrive aussi ; sans Firebase, seule la ligne en base apparaît : ce n'est pas un échec.

## A. Surveillance des zones (#119)
Position simulée dans l'émulateur : **⋯ (Extended controls) → Location**, saisir une latitude et une longitude, puis
**Set location** (ou charger un trajet GPX/KML et **Play route**).

1. Placer la position **dans** la zone (au centre). Se connecter avec la patiente.
2. Paramètres → « Surveillance de mes zones » → **Activer la surveillance** : l'écran d'information s'affiche
   **avant** toute autorisation. Vérifier qu'il dit : envoi sans position, qui est prévenu, pourquoi « Toujours »,
   délais et Internet, comment arrêter.
3. **J'ai compris, activer** → autoriser la position (précise) → page de réglage : choisir **« Toujours autoriser »**,
   revenir. Attendu : « Surveillance active : 1 zone(s) surveillée(s). »
4. **Fermer l'application** (balayer depuis les applications récentes).
5. Déplacer la position **hors** de la zone (à plus de 2 × le rayon). Attendu :
   - notification locale « Sortie de zone détectée » (peut prendre **plusieurs minutes** en arrière-plan : noter le
     délai réel) ;
   - dans `safety_events` : une ligne `zone_exit`, `open`, avec la bonne zone.
6. Revenir **dans** la zone. Attendu : la ligne `zone_exit` passe à `closed` et une ligne `zone_return` (`closed`)
   apparaît.
7. **Réseau coupé** (mode avion, position toujours simulée) : sortir de la zone → la notification locale apparaît
   quand même ; rétablir le réseau → la ligne `zone_exit` apparaît (une seule fois).
8. **Redémarrage** de l'émulateur (Cold boot) sans rouvrir l'application, puis sortie de zone : l'alerte doit
   partir (zones réenregistrées au démarrage).
9. Refus : réinstaller, refuser la position, puis refuser « Toujours » : un message clair à chaque fois, la
   surveillance reste **désactivée**.
10. **Arrêter la surveillance** (confirmation demandée), puis sortir de la zone : **aucune** alerte. Même essai après
    une **déconnexion**.

## B. SOS écran verrouillé (#139)
1. SOS → cocher « Partager ma position pendant l'alerte » → « Prévenir mes proches » ; autoriser la position.
2. Attendu : notification permanente « Alerte SOS en cours ». **Verrouiller l'écran** 2 minutes en changeant la
   position simulée : de nouvelles lignes `live_locations` doivent continuer d'arriver (une toutes les 20 s environ).
3. « Arrêter l'alerte » : la notification disparaît, l'événement passe à `closed` et ses lignes `live_locations`
   sont effacées.
4. Mode avion puis SOS : notification « Alerte SOS en attente » ; rétablir le réseau, l'écran SOS ouvert : « Alerte
   SOS envoyée ».

## C. Fiabilité des rappels (#141)
1. Paramètres → « Fiabilité des rappels » : trois lignes (notifications, alarmes exactes, batterie).
2. Bloquer les notifications de CronCare dans les réglages Android, revenir : la ligne passe en « à corriger », le
   bouton ouvre le bon écran.
3. Sur un **vrai** téléphone de chaque marque disponible : remplir le tableau de `docs/FIABILITE-ANDROID.md` (nuit,
   redémarrage, économiseur de batterie).

## D. Import Health Connect (#124, ADR-0026)
Android **14 ou plus** (Health Connect est intégré au système ; avant, la section ne s'affiche pas). Sur l'émulateur :
ouvrir **Réglages → Sécurité et confidentialité → Confidentialité → Health Connect** ; des données fictives peuvent y
être écrites par une application de test (par exemple « Health Connect Toolbox » de Google, si l'équipe l'installe)
ou par une vraie montre sur un téléphone.
1. Mes mesures → « Connecter Health Connect » : l'écran d'information s'affiche **avant** toute fenêtre du système ;
   aucun type n'est coché ; « J'accepte et je continue » reste grisé tant qu'aucun type n'est coché.
2. Cocher « Fréquence cardiaque » et « Tension artérielle » → la fenêtre Health Connect ne propose **que** ces deux
   types. Tout refuser : message « L'accès a été refusé », aucune ligne `health_devices` de connexion
   `health_connect` dans le tableau de bord.
3. Recommencer et accepter : une ligne `health_devices` (`health_connect`) apparaît ; les mesures des 30 derniers jours
   arrivent avec la source « Health Connect » ; la tension a ses deux valeurs.
4. Quitter puis rouvrir l'écran : synchronisation automatique, **aucun doublon**. Ajouter une mesure dans Health
   Connect, « Synchroniser maintenant » : « Nouvelles mesures ajoutées : 1. ».
5. « Arrêter l'import » → confirmation → la ligne `health_devices` disparaît ; les mesures restent ; une nouvelle
   synchronisation n'est plus proposée. Dans Health Connect, les autorisations de CronCare sont retirées après la
   fermeture de l'application.
6. Depuis Health Connect → CronCare → lien de confidentialité : l'application s'ouvre (entrée
   `VIEW_PERMISSION_USAGE`).

## Rapport
Pour chaque étape : ✅ / ❌, le délai observé quand il y en a un, l'appareil (modèle ou image d'émulateur, version
d'Android). Pour chaque ❌ : texte prêt pour une issue « Bug » (Ce qui se passe / Ce qui devrait se passer / Pour
reproduire). Les délais mesurés en A.5 et A.8 sont à reporter dans #119.
