# ADR-0018 — Alerte des proches par notification dans l'application seulement ; pas de SMS ni de n8n pour l'instant (décision provisoire)

Statut : Accepté (provisoire) · Date : 2026-11-29 · Décision #142

## Contexte
Une notification push n'atteint que les proches qui ont l'application, un compte et une invitation acceptée. Un SMS
ou un appel envoyé par le serveur atteindrait les autres, mais demande un fournisseur, un coût, des numéros de
téléphone (données personnelles) et une livraison vérifiée en Tunisie ; rien de cela n'est évalué. Options de #142 :
(A) notification seulement, (B) SMS serveur, (C) SMS et appel.

## Décision
**Option A, à titre provisoire.**
- Les alertes passent par les **notifications push** de l'application (#116) ; un proche est invité à installer
  l'application et à rejoindre le cercle (ADR-0015).
- Aucun numéro de téléphone de proche n'est collecté.
- **n8n** : pas dans le chemin critique d'une alerte (point de panne et transfert de données). S'il est utilisé un
  jour, il est **auto-hébergé** et réservé aux tâches non critiques ; aucune tâche n'est créée maintenant.
- Le chemin critique reste dans Supabase (Edge Function et tâche planifiée).

## Conséquences
- Un proche sans l'application n'est pas prévenu : limite affichée lors de l'invitation.
- À rouvrir vers B quand ADR-0014 est mise en service et qu'un fournisseur a été testé en Tunisie (question ouverte).
