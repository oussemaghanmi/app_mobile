# Fiabilité en arrière-plan sur Android (#141)

Une alerte qui ne part pas parce que le téléphone a arrêté l'application est pire qu'une alerte absente. Ce document
recense ce que l'application vérifie et ce que l'équipe a **mesuré** sur de vrais téléphones.

## Ce que l'application vérifie (Paramètres → « Fiabilité des rappels »)
| Réglage | Lecture (Android) | Bouton | Gravité |
|---|---|---|---|
| Notifications de CronCare | `NotificationManagerCompat.areNotificationsEnabled()` | réglages de notification de l'app | bloquant |
| Alarmes à l'heure exacte (Android 12+) | `AlarmManager.canScheduleExactAlarms()` | `ACTION_REQUEST_SCHEDULE_EXACT_ALARM` | bloquant |
| Optimisation de batterie | `PowerManager.isIgnoringBatteryOptimizations()` | liste système `ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS` | conseillé |

L'état est relu à chaque retour dans l'application. Code : `android/.../fiabilite/ReliabilityPlugin.java`,
`src/features/fiabilite/`.

**Pas de `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`** : Google Play limite cette permission ; sans lecture de la politique
dans la Play Console, on ouvre seulement l'écran système où la personne choisit elle-même.

## Ce qui n'est pas fait (et pourquoi)
- **Battement de vie et détection d'une surveillance arrêtée** : la seule surveillance existante aujourd'hui est la
  vérification « Allez-vous bien ? », dont l'escalade est **faite par le serveur** (migration 0025) : un téléphone
  éteint ou une application tuée n'empêchent pas l'alerte des proches. Le battement deviendra utile avec les zones de
  sécurité (#119) ; sa fréquence et le délai d'alerte doivent être fixés par l'équipe (#107, #108), pas inventés.
- **Guide par marque** : aucune marque n'a encore été testée ; aucun guide générique non vérifié n'est copié ici.

## Observations par marque (à remplir après essai réel)
Protocole : activer « Allez-vous bien ? » et un rappel de médicament, puis vérifier qu'ils arrivent à l'heure
(1) après une nuit écran éteint, (2) après un redémarrage, (3) avec l'économiseur de batterie du constructeur activé.

| Marque, modèle | Android | Nuit | Redémarrage | Économiseur activé | Remarques |
|---|---|---|---|---|---|
| *(aucun essai pour l'instant)* | | | | | |
