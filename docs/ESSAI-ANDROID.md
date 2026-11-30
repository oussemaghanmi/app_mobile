# Essai des fonctions Android natives (émulateur ou téléphone Android)

> Pour les fonctions qui n'existent que dans l'application **installée** sur Android : surveillance des zones (#119),
> partage de position écran verrouillé pendant un SOS (#139), diagnostic « Fiabilité des rappels » (#141).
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

## D. Import depuis Health Connect (#124)
Prérequis : **Android 14 ou plus** (Health Connect intégré au système ; plus ancien : l'application dit « indisponible »).
Dans l'émulateur, Health Connect accepte des données saisies à la main : *Paramètres → Sécurité et confidentialité →
Confidentialité → Health Connect → Données* (chemin variable selon la version : à noter dans le rapport).
1. Ajouter dans Health Connect une fréquence cardiaque, une tension et une glycémie (ou les laisser écrire par une
   application de montre ou de tensiomètre).
2. Paramètres de CronCare → « Importer depuis Health Connect » → **Configurer l'import** : l'écran d'information
   apparaît **avant** toute autorisation ; décocher un type.
3. **J'ai compris, autoriser la lecture** : seuls les types cochés sont demandés. Attendu : « n mesure(s) importée(s) ».
4. « Mes mesures de santé » : les mesures apparaissent avec leur unité ; la tension avec ses deux valeurs.
5. **Synchroniser maintenant** une seconde fois : aucune mesure en double.
6. **Arrêter l'import** (confirmation) : Health Connect s'ouvre pour retirer les autorisations ; plus rien n'est importé
   ensuite, les mesures déjà importées restent.
7. Refuser toutes les autorisations : message clair, rien n'est activé.

## Rapport
Pour chaque étape : ✅ / ❌, le délai observé quand il y en a un, l'appareil (modèle ou image d'émulateur, version
d'Android). Pour chaque ❌ : texte prêt pour une issue « Bug » (Ce qui se passe / Ce qui devrait se passer / Pour
reproduire). Les délais mesurés en A.5 et A.8 sont à reporter dans #119.
