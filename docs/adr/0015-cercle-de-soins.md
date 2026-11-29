# ADR-0015 — Cercle de soins : les proches sont une relation choisie par le patient, pas un rôle (décision provisoire)

Statut : Accepté (provisoire) · Date : 2026-11-29 · Décision #107

## Contexte
Les rôles sont `patient`, `doctor`, `nurse` ; un soignant est lié par `care_assignments` (administration). Le lot 7
veut que des **proches** reçoivent les alertes et voient la position pendant un incident. Une même personne peut être
patiente **et** proche d'une autre (#114). Options de #107 : (A) compte, invitation par le patient, zones acceptées par
le patient ; (B) lien sans compte ; (C) soignants seulement.

## Décision
**Option A**, avec le proche modélisé comme une **relation** (table `care_circle`) et **non comme un rôle** : aucun
changement de l'énumération `app_role`, un proche garde son propre compte (souvent `patient`).
1. **Compte obligatoire** pour un proche (authentification et RLS existants, notifications push possibles).
2. **Invitation par le patient** au moyen d'un **code d'invitation à usage unique** et de durée limitée, que le patient
   transmet lui-même ; le proche l'accepte depuis son compte. Aucune recherche d'utilisateurs, aucun e-mail exposé.
3. **Zones de sécurité** : proposées par le patient, un proche accepté ou un soignant affecté ; **actives seulement
   après acceptation du patient** ; 20 actives au plus (limite iOS).
4. **Alertes et position en direct** : pour les membres que le patient désigne « reçoit les alertes ». Les soignants
   affectés ne les reçoivent que si le patient l'active.
5. **Un proche ne voit rien d'autre** : ni médicaments, ni symptômes, ni mesures, ni rendez-vous, et **jamais** le
   journal privé (règle 2).
6. **Révocation** par le patient à tout instant, effet immédiat (fin de l'accès, y compris pendant un incident) ; le
   proche peut aussi quitter un cercle.

## Conséquences
- #114 (base du cercle) est débloquée : `care_circle`, `in_my_circle(p_patient)`, codes d'invitation.
- Pas de rôle `relative` : pas d'espace d'interface dédié ; l'interface (#117) affiche les cercles dont la personne
  est membre depuis son espace habituel.
- L'option B (lien sans compte) est écartée : authentification faible et révocation difficile.
