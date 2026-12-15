# ADR-0031 — Codes d'invitation : comptes soignants et affectations depuis l'application

Statut : Accepté · Date : 2026-12-15 · Demande d'Oussema

## Contexte
Toute inscription crée un compte **patient** (règle de sécurité : personne ne choisit son rôle). Jusqu'ici, faire
d'un compte un médecin ou un infirmier, et relier un patient à un soignant, demandait le SQL Editor de Supabase
(`admin_set_role`, `admin_assign`, ADR de 0012). C'est sûr mais inutilisable au quotidien : l'équipe ne doit pas
ouvrir Supabase à chaque nouvel infirmier ou patient.

## Décision
Des **codes d'invitation** créés dans l'application (migration `0036_invitations.sql`) :
- un **médecin** crée un code « patient », « infirmier » ou « médecin » ; un **infirmier** crée un code « patient » ;
- la personne s'inscrit normalement (compte patient), puis **Paramètres → « J'ai un code d'invitation »** :
  - code patient : son compte est affecté au soignant qui a créé le code ;
  - code infirmier ou médecin : son compte prend ce rôle ; option « lui confier aussi mes patients » (équipe) ;
- code de 8 caractères sans caractère ambigu, **usage unique, 7 jours**, seule l'empreinte SHA-256 est stockée,
  au plus 20 codes actifs par soignant, retrait possible tant qu'il n'a pas servi ;
- refus : son propre code, code d'un créateur qui n'a plus ce rôle, compte non patient, ou compte déjà suivi par des
  soignants qui voudrait devenir soignant (il faudrait d'abord retirer ses affectations).

Le **premier médecin** reste nommé par l'administration (`admin_set_role`, `docs/ADMIN.md`) : il est la racine de
confiance. Ensuite, chaque soignant est invité par un médecin déjà de confiance.

## Conséquences
- Plus besoin de Supabase pour ajouter un infirmier, un médecin ou relier un patient.
- La confiance repose sur les médecins : un médecin peut inviter un autre médecin. Chaque code est tracé
  (`created_by`, `used_by`, `used_at`), et l'administration garde `admin_set_role` / `admin_unassign` pour corriger.
- Un patient relié par code donne accès à son dossier à ce soignant : le code vient de son soignant, en personne ou
  par message. Une gestion fine du consentement (retirer un soignant depuis l'application) reste à faire.
- Tests pgTAP `supabase/tests/invitations.test.sql`.
