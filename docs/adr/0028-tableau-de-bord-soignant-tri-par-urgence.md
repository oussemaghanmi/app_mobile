# ADR-0028 — Tableau de bord soignant : tri par urgence, filtres, sécurité et agenda

Statut : Accepté · Date : 2026-12-08 · Demande d'Oussema (interfaces médecin et infirmier trop simples)

## Contexte
L'espace soignant n'affichait qu'une liste de noms et une fiche patient en une seule longue page. Rien n'indiquait
quel patient voir en premier, ni ses alertes de sécurité ou ses zones.

## Décision
1. **Navigation basse** pour médecin et infirmier (Patients · Agenda · Paramètres), comme l'espace patient.
2. **Tableau de bord** : statistiques cliquables (patients, urgents, à surveiller, observance moyenne sur 7 jours,
   rendez-vous de la semaine, patients sans zone active), recherche sans accents, **8 filtres** et **4 tris**
   (urgence par défaut, nom, sans nouvelles depuis longtemps, observance la plus faible). Pour l'infirmier, la
   section **Sécurité et zones** (alertes en cours, couverture des zones, propositions en attente) passe avant la liste.
3. **Tri par urgence** calculé dans le navigateur (`professional/triage.ts`, logique pure testée) à partir des
   données que la base laisse déjà lire au soignant affecté : alertes ouvertes, symptômes et humeur (14 jours),
   prises (7 jours), zones (nom et statut), rendez-vous, observations. Niveaux : Urgent, À surveiller, Stable, avec
   les raisons affichées en texte. Les seuils sont marqués `TODO(validation-médicale)` : c'est une aide pour organiser
   la journée, pas un diagnostic, et l'écran le dit.
4. **Fiche patient en onglets** (Synthèse, Traitement, Suivi, Sécurité). L'onglet Sécurité montre les alertes
   ouvertes, un bouton « Je prends en compte » (`safety_event_acks`) et, **sur demande**, la dernière position
   partagée sur une carte OpenStreetMap.
5. **Agenda** : rendez-vous des patients affectés sur 14 jours, groupés par jour.

## Vie privée et sécurité
- Aucune migration : tout passe par les règles d'accès existantes (affectation `care_assignments`,
  `can_receive_alerts`). Un soignant ne voit les alertes et la position que si le patient l'a autorisé, et la position
  seulement pendant une alerte ouverte (ADR-0014) ; la base l'efface à la fermeture.
- Le centre des zones n'est jamais demandé (ADR-0026) : un test vérifie la liste des colonnes lues.
- Le journal privé n'est jamais lu.

## Conséquences
- Les lectures sont groupées (une requête par table pour tous les patients affectés) : adapté à quelques dizaines
  de patients. Au-delà, une fonction SQL d'agrégation sera à envisager (nouvel ADR).
- Les seuils du tri doivent être relus par l'équipe médicale avant un usage réel.
