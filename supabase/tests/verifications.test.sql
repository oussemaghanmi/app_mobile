-- Vérification « Allez-vous bien ? » (#120, migration 0023, ADR-0016) : réglages, réponses, escalade serveur.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create schema if not exists tests;
create or replace function tests.create_user(p_id uuid, p_role public.app_role, p_name text)
returns void language plpgsql as $$
begin
  insert into auth.users (id, email, aud, role) values (p_id, p_name || '@test.local', 'authenticated', 'authenticated');
  update public.profiles set role = p_role, first_name = p_name where id = p_id;
end $$;
create or replace function tests.login_as(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function tests.logout() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', null, true);
end $$;
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- P et Q patientes ; R proche « alertes » de P
select tests.create_user('00000000-0000-0000-0000-0000000120a1', 'patient', 'verifP');
select tests.create_user('00000000-0000-0000-0000-0000000120b1', 'patient', 'verifQ');
select tests.create_user('00000000-0000-0000-0000-0000000120c1', 'patient', 'verifR');
insert into public.care_circle (patient_id, member_id) values
  ('00000000-0000-0000-0000-0000000120a1', '00000000-0000-0000-0000-0000000120c1');

select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.checkin_settings'::regclass, 'public.pending_checkins'::regclass)), 'RLS sur les deux tables');

-- ---------- Réglages ----------
select tests.login_as('00000000-0000-0000-0000-0000000120a1');
select lives_ok($$ insert into public.checkin_settings default values $$, 'P crée ses réglages');
select ok((select not enabled and check_time is null and response_minutes = 30 from public.checkin_settings),
  'désactivée par défaut, aucune heure imposée, délai de 30 minutes par défaut');
select throws_ok($$ update public.checkin_settings set enabled = true $$, '23514', null, 'activer sans heure choisie est refusé');
select throws_ok($$ update public.checkin_settings set response_minutes = 45 $$, '23514', null, 'délai hors de 15, 30 ou 60 refusé');
select throws_ok($$ update public.checkin_settings set quiet_start = '22:00' $$, '23514', null, 'plage de silence incomplète refusée');
select throws_ok($$ select public.start_checkin() $$, 'P0001', 'checkin_disabled', 'pas de vérification tant que la fonction est désactivée');
select lives_ok($$ update public.checkin_settings set enabled = true, check_time = '09:30', response_minutes = 15,
                     quiet_start = '22:00', quiet_end = '07:00' $$, 'P active la vérification à 09:30, délai 15 minutes');

-- ---------- Envoi et « Oui » ----------
insert into ids select 'c1', (public.start_checkin()).id;
select ok((select due_at - sent_at = interval '15 minutes' from public.pending_checkins), 'échéance = envoi + délai choisi');
select is((select (public.start_checkin()).id), (select id from ids where name = 'c1'),
  'une seule vérification en attente : un second envoi ne repousse pas l''échéance');
select throws_ok($$ insert into public.pending_checkins (patient_id, due_at) values (auth.uid(), now() + interval '1 hour') $$,
  '42501', null, 'insertion directe refusée');
select is(public.answer_checkin((select id from ids where name = 'c1'), true), null::uuid, '« Oui » : aucune alerte');
select is((select status from public.pending_checkins where id = (select id from ids where name = 'c1')), 'ok', 'vérification acquittée');
select throws_ok($$ select public.answer_checkin((select id from ids where name = 'c1'), false) $$, 'P0001', 'checkin_not_pending',
  'une vérification déjà acquittée ne se rouvre pas');
select tests.logout();

-- Une vérification acquittée n'alerte jamais, même après son échéance
update public.pending_checkins set sent_at = now() - interval '2 hours', due_at = now() - interval '1 hour';
set local role service_role;
select is((select count(*)::int from public.process_missed_checkins()), 0, 'acquittée : aucune escalade après l''échéance');
reset role;

-- ---------- « Non » ----------
select tests.login_as('00000000-0000-0000-0000-0000000120a1');
insert into ids select 'c2', (public.start_checkin()).id;
insert into ids select 'e2', public.answer_checkin((select id from ids where name = 'c2'), false);
select is((select kind || '/' || status from public.safety_events where id = (select id from ids where name = 'e2')), 'sos/open',
  '« Non » : un événement sos ouvert, à diffuser par send-alert');
select is((select status from public.pending_checkins where id = (select id from ids where name = 'c2')), 'help', 'vérification marquée « besoin d''aide »');
select tests.logout();

-- ---------- Sans réponse : escalade serveur ----------
select tests.login_as('00000000-0000-0000-0000-0000000120a1');
insert into ids select 'c3', (public.start_checkin()).id;
select tests.logout();
set local role service_role;
select is((select count(*)::int from public.process_missed_checkins()), 0, 'avant l''échéance : rien');
reset role;
-- Le téléphone s'est éteint ; l'échéance passe
update public.pending_checkins set sent_at = now() - interval '20 minutes', due_at = now() - interval '5 minutes'
 where id = (select id from ids where name = 'c3');
set local role service_role;
create temp table missed as select * from public.process_missed_checkins();
reset role;
select is((select count(*)::int from missed), 1, 'échéance dépassée sans réponse : une escalade');
select is((select kind || '/' || status from public.safety_events where id = (select event_id from missed)), 'checkin_missed/open',
  'un événement checkin_missed ouvert est créé');
select is((select status from public.pending_checkins where id = (select id from ids where name = 'c3')), 'missed', 'vérification marquée manquée');
set local role service_role;
select is((select count(*)::int from public.process_missed_checkins()), 0, 'une seule escalade par vérification');
select is((select array_agg(token) from public.alert_targets((select event_id from missed))), null::text[],
  'les destinataires sont calculés comme pour toute alerte (ici aucun jeton enregistré)');
reset role;
select tests.login_as('00000000-0000-0000-0000-0000000120c1');
select is((select count(*)::int from public.safety_events where kind = 'checkin_missed'), 1, 'R (cercle, alertes) voit l''événement');
select is((select count(*)::int from public.pending_checkins), 0, 'R ne voit pas les vérifications de P');
select is((select count(*)::int from public.checkin_settings), 0, 'R ne voit pas les réglages de P');
select tests.logout();

-- ---------- Droits ----------
select tests.login_as('00000000-0000-0000-0000-0000000120b1');
select throws_ok($$ select * from public.process_missed_checkins() $$, '42501', null, 'escalade réservée à service_role');
select throws_ok($$ select public.answer_checkin((select id from ids where name = 'c3'), true) $$, 'P0001', 'checkin_not_pending',
  'Q ne répond pas à la vérification de P');
select tests.logout();
set local role anon;
select throws_ok($$ select public.start_checkin() $$, '42501', null, 'anon refusé');
reset role;

select * from finish();
rollback;
