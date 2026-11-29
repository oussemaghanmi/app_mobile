# ADR-0021 — Clé de surveillance : signaler une sortie de zone application fermée

Statut : Accepté · Date : 2026-11-29 · Tâche #119 (suite d'ADR-0020)

## Contexte
Une sortie de zone est détectée par le système du téléphone (zones natives), le plus souvent quand l'application est
**fermée**. À ce moment, la vue web ne tourne pas : la session Supabase (jeton d'accès et jeton de rafraîchissement)
n'est pas utilisable par le code natif. Options :
- (A) recopier la session dans le stockage natif et la rafraîchir côté natif : le code natif détiendrait un accès
  **complet** au compte (dossier, journal privé via l'API) ; rafraîchissement à réécrire, risque élevé ;
- (B) une **clé à capacité unique**, propre au patient, qui ne permet que d'ouvrir et fermer un événement de zone ;
- (C) ne rien envoyer : notification locale seulement, alerte au prochain lancement de l'application (inutile si la
  personne est en difficulté).

## Décision
**Option B.**
- Le patient connecté obtient une clé par `create_monitoring_key()` (244 bits aléatoires, renvoyée **une seule fois**) ;
  la base ne garde que son empreinte SHA-256 (`monitoring_keys`, une clé par patient, une nouvelle remplace l'ancienne).
- Le téléphone garde la clé dans le stockage privé de l'application et l'envoie, avec la clé anon publique, à l'Edge
  Function `zone-event` lors d'une transition. `zone_transition()` (service_role seulement) vérifie la clé, que la
  zone est une zone **active** du patient, un plafond de **20 événements de zone par heure**, puis :
  - **sortie** : ouvre un événement `zone_exit` (un seul ouvert par zone ; une seconde sortie ne rediffuse pas) ;
  - **retour** : ferme la sortie (positions effacées, ADR-0020) et ouvre un `zone_return`, diffusé puis fermé.
- La clé **ne lit rien** et n'envoie **aucune position**. Elle est supprimée à la déconnexion, à l'arrêt de la
  surveillance et avec le compte. L'export la contient sans son empreinte.

## Conséquences
- Une clé volée permet seulement de déclencher de fausses alertes de zone pour ce patient, dans la limite du plafond
  (et des 10 diffusions par heure de `claim_alert_dispatch`) ; le patient la révoque en se déconnectant.
- Le partage de position **pendant** une sortie, application fermée, n'est pas couvert par la clé : il exige la position
  en arrière-plan et l'approbation Google Play (#140) ; il sera décidé avec la partie native de #119.
- La partie native (zones Android, récepteur de transitions, file hors ligne) et l'écran d'information avant la
  permission restent à faire dans #119 ; ils ne peuvent être essayés que sur un vrai téléphone.
