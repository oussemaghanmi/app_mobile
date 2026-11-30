# ADR-0026 — Import Health Connect : extension native sur l'API intégrée à Android 14, consentement en base

Statut : Accepté · Date : 2026-11-30 · Tâche #124, suite d'ADR-0014 et d'ADR-0017

## Contexte
#124 importe dans `health_measurements` les mesures que montres et appareils écrivent dans **Health Connect**, avec un
consentement explicite (ADR-0014) et sans doublon, derrière une interface commune à Apple Santé (#148). Plugins
relevés dans l'issue, évalués le 2026-11-30 :
- `@capgo/capacitor-health` : la branche compatible Capacitor 7 (7.2.15, décembre 2025, figée) ne lit ni la
  **tension** ni la **glycémie**, et ne renvoie **aucun identifiant d'enregistrement** (impossible d'écarter les
  doublons) ; les versions 8.x exigent Capacitor 8. Licence MPL-2.0.
- `@capawesome-team/capacitor-health` : réservé aux abonnés payants ; `@flomentumsolutions/capacitor-health-extended` :
  Capacitor 8. Non retenus.
- Bibliothèque Jetpack `androidx.health.connect:connect-client` : API Kotlin à coroutines (le projet natif est en Java,
  sans Kotlin) ; elle seule couvre Android 9 à 13 (application Health Connect séparée).

## Décision
1. **Extension native Java** `HealthConnect` (`android/…/mesures/HealthConnectPlugin.java`), écrite sur l'**API Health
   Connect intégrée à Android 14 et plus** (`android.health.connect`) : aucune dépendance ni plugin tiers, même
   langage que les autres extensions. **Avant Android 14, l'import est indisponible** (la saisie manuelle reste) ;
   l'étendre demanderait Kotlin et la bibliothèque Jetpack : à rouvrir si l'équipe le demande.
2. **Types** : les six types standard du registre (fréquence cardiaque, tension, glycémie, saturation, température,
   poids), une permission de lecture par type, **demandée seulement pour les types que la personne coche** après
   l'écran d'information. Unités telles que Health Connect les fournit (mmol/L, °C, kg…) : aucune conversion. Un type
   inconnu du registre est ignoré et compté, jamais une erreur.
3. **Consentement en base** : la ligne `health_devices` de connexion `health_connect` (une seule par patient, index
   unique de 0033) **est** le consentement, horodatée par `created_at` ; la supprimer le retire. La fonction
   `import_health_measurements()` (0033, `security invoker`) refuse tout import sans elle ; rien n'est lu sur le
   téléphone sans elle non plus.
4. **Doublons** : identifiant Health Connect de l'enregistrement en `source_ref` (et instant de l'échantillon pour une
   série de pouls) ; la base ignore une ligne déjà importée (`on conflict … do nothing`).
5. **Quand** : à l'ouverture de l'écran des mesures et sur demande ; **jamais en arrière-plan**, et pas plus de
   **30 jours** en arrière (aucune permission d'historique ni d'arrière-plan demandée). Limites techniques : 5 000
   enregistrements par type et par synchronisation, 500 lignes par appel à la base.
6. **Interface commune** (`src/features/mesures/health-store.ts`) : `availability`, `requestAccess(types)`,
   `grantedTypes`, `readSince`, `revoke`, `openSettings`, et `denialVisible` (faux sur iOS, où un refus ne se distingue
   pas d'une absence de données) ; `source` distincte (`health_connect`, `health_kit`) pour #148.

## Conséquences
- Pas de nouvelle table : export et suppression de compte inchangés (mesures et appareils déjà couverts).
- Retrait : la connexion est supprimée tout de suite ; Android ne retire les permissions de santé accordées qu'à
  l'arrêt de l'application (`revokeSelfPermissionsOnKill`) ; un bouton ouvre la gestion des autorisations Health
  Connect. Les mesures déjà importées restent (la personne les supprime si elle le veut).
- Publication : déclaration des six types lus dans la Play Console et page expliquant l'usage (#140). L'entrée
  `VIEW_PERMISSION_USAGE` du manifeste ouvre l'application ; y afficher la politique de confidentialité reste à faire.
- Pas d'essai sur un vrai téléphone dans cette tâche : à faire avec un Android 14+ et une application qui écrit dans
  Health Connect (`docs/ESSAI-ANDROID.md`).
