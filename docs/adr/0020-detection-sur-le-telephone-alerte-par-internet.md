# ADR-0020 — Sécurité du patient : détection sur le téléphone, alerte par Internet, position effacée à la fin de l'incident

Statut : Accepté · Date : 2026-11-29 · Tâche #115 (décisions ADR-0014 et ADR-0015)

## Contexte
Le lot 7 (#105) ajoute des zones de sécurité, des événements d'alerte (sortie de zone, SOS, vérification manquée) et
le partage de position pendant un incident. Il faut décider où se fait la détection, ce que la base stocke et combien
de temps elle garde une position.

## Décision
- **La détection se fait sur le téléphone** (zones natives Android et iOS, bouton SOS, vérification programmée) ; la base
  ne fait aucun calcul géographique. Le téléphone **ouvre un événement** (`safety_events`) par Internet (données mobiles
  ou Wi-Fi) ; l'envoi des notifications aux destinataires viendra d'une Edge Function (#116). Sans connexion, le
  téléphone garde l'événement en file et déclenche une alarme locale (tâches natives).
- **Destinataires** (`can_receive_alerts`) : membres acceptés du cercle avec « reçoit les alertes » (ADR-0015) et
  soignants affectés **si le patient l'a activé** (`safety_settings.alert_caregivers`, désactivé par défaut).
- **Position** (`live_locations`) : écrite seulement par le patient, seulement pendant un **événement ouvert** et
  seulement si le patient a **consenti** (`safety_settings.location_sharing_enabled`, horodaté) ; lisible par les
  destinataires tant que l'événement est ouvert ; **effacée à la fermeture** de l'événement et **dès le retrait du
  consentement**. L'événement reste, sans coordonnées. Aucun historique de position.
- **Zones** : rayon de 100 m à 10 km, **20 actives au plus** (limite iOS) ; créées par le patient, ou proposées par un
  proche accepté ou un soignant affecté puis activées par le patient. Le centre d'une zone (souvent le domicile) n'est
  lisible que par le patient, son cercle accepté et ses soignants affectés ; il ne se modifie pas (nouvelle zone).
- Un destinataire peut marquer un événement « pris en compte » (`safety_event_acks`) ; seul le patient le ferme.

## Conséquences
- Une sortie de zone n'est pas instantanée (la réaction des zones natives peut prendre quelques minutes en arrière-plan) :
  à dire dans l'interface.
- Supabase Realtime n'est pas utilisé tant que l'application de ses règles RLS aux abonnés n'est pas vérifiée : les
  destinataires relisent la position régulièrement pendant l'incident.
- Un événement laissé ouvert garde ses positions : l'interface du patient (#118, #139) doit proposer de le fermer, et une
  fermeture automatique après une durée à fixer reste à décider (`docs/QUESTIONS.md`).
