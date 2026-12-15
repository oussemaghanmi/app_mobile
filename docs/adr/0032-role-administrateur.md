# ADR-0032 — Rôle administrateur : donner les rôles depuis l'application

- Statut : accepté
- Date : 2026-12-15

## Contexte
Le rôle d'un compte (patient, infirmier, médecin) ne doit jamais être choisi par la personne elle-même (règle n° 1).
Jusqu'ici, le premier médecin et toute correction de rôle passaient par l'éditeur SQL de Supabase (`admin_set_role`),
et les codes d'invitation (ADR-0031) supposent qu'un médecin existe déjà. L'équipe veut gérer les rôles sans Supabase.

## Décision
- Nouvelle table `admins` (RLS : chacun voit seulement sa propre ligne, aucune écriture directe). Être administrateur est
  un **droit en plus** du rôle : un médecin, un infirmier ou un patient peut l'être.
- Le premier administrateur est désigné **une seule fois** dans l'éditeur SQL :
  `insert into public.admins (user_id) select id from auth.users where lower(email) = lower('…');`
- Fonctions `security definer` qui vérifient `is_admin()` à chaque appel : `manage_list_users` (nom, e-mail, rôle ;
  aucune donnée de santé), `manage_change_role` (retire les affectations devenues incohérentes et les codes non utilisés
  du compte), `manage_set_admin` (on ne peut pas se retirer soi-même, il reste donc toujours un administrateur).
  Préfixe `manage_` : `admin_*` reste réservé à `service_role` (garde-fou testé).
- Écran « Administration » (`/admin`), ouvert depuis les Paramètres ; chaque changement est confirmé.
- Les codes d'invitation restent disponibles : un médecin peut toujours inviter sans passer par l'administrateur.

## Conséquences
- Plus besoin de Supabase après l'amorçage. Un administrateur compromis peut donner des rôles soignants : on nomme peu
  d'administrateurs, de confiance. Il ne lit aucune donnée de santé et jamais le journal privé.
- Tests pgTAP : `supabase/tests/administrateurs.test.sql`.
