-- « Allez-vous bien ? » ouverte par le serveur à l'heure choisie (#120, migration 0025).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create schema if not exists tests;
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
grant usage on schema tests to authenticated, service_role;
grant execute on all functions in schema tests to authenticated, service_role;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000125a1', 'planA@t.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000125b1', 'planB@t.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000125c1', 'planC@t.local', 'authenticated', 'authenticated');

-- Moment de la vérification : heure choisie, reportée à la fin de la plage de silence
select is(public.checkin_moment(row(null, true, '09:30', 30, null, null, now())::public.checkin_settings, '2026-11-29'),
  '2026-11-29 09:30:00 Africa/Tunis'::timestamptz, 'sans plage de silence : l''heure choisie');
select is(public.checkin_moment(row(null, true, '23:00', 30, '22:00', '07:00', now())::public.checkin_settings, '2026-11-29'),
  '2026-11-29 07:00:00 Africa/Tunis'::timestamptz, 'dans une plage qui passe minuit : reportée à sa fin');
select is(public.checkin_moment(row(null, true, '13:30', 30, '13:00', '15:00', now())::public.checkin_settings, '2026-11-29'),
  '2026-11-29 15:00:00 Africa/Tunis'::timestamptz, 'dans une sieste : reportée à sa fin');
select is(public.checkin_moment(row(null, true, '09:30', 30, '22:00', '07:00', now())::public.checkin_settings, '2026-11-29'),
  '2026-11-29 09:30:00 Africa/Tunis'::timestamptz, 'hors de la plage : inchangée');

-- A : heure passée il y a 5 minutes (dans le délai) ; B : heure dans 2 heures ; C : désactivée
insert into public.checkin_settings (patient_id, enabled, check_time, response_minutes) values
  ('00000000-0000-0000-0000-0000000125a1', true, ((now() - interval '5 minutes') at time zone 'Africa/Tunis')::time, 30),
  ('00000000-0000-0000-0000-0000000125b1', true, ((now() + interval '2 hours') at time zone 'Africa/Tunis')::time, 30),
  ('00000000-0000-0000-0000-0000000125c1', false, ((now() - interval '5 minutes') at time zone 'Africa/Tunis')::time, 30);

set local role authenticated;
select throws_ok($$ select public.open_scheduled_checkins() $$, '42501', null, 'un compte connecté ne peut pas ouvrir de vérification pour autrui');
reset role;

set local role service_role;
select is(public.open_scheduled_checkins(), 1, 'une vérification ouverte : celle de A, dont l''heure est arrivée');
select is(public.open_scheduled_checkins(), 0, 'rejouée chaque minute : jamais deux fois le même jour');
reset role;
-- Le cas « près de minuit » n'est pas testé : l'heure de A est relative à maintenant.
select ok((select due_at - sent_at = interval '30 minutes' and status = 'pending'
             from public.pending_checkins where patient_id = '00000000-0000-0000-0000-0000000125a1'),
  'échéance = heure de la vérification + délai choisi');
select is((select count(*)::int from public.pending_checkins where patient_id <> '00000000-0000-0000-0000-0000000125a1'), 0,
  'ni B (pas encore l''heure), ni C (désactivée)');

-- Le téléphone répond sans avoir rien enregistré lui-même
select tests.login_as('00000000-0000-0000-0000-0000000125a1');
select is((select count(*)::int from public.current_checkin()), 1, 'A retrouve sa vérification en attente');
select lives_ok($$ select public.answer_checkin((select id from public.current_checkin()), true) $$, 'A répond « Oui »');
select is((select count(*)::int from public.current_checkin()), 0, 'plus rien en attente');
select tests.logout();
set local role service_role;
select is(public.open_scheduled_checkins(), 0, 'acquittée : pas de nouvelle vérification le même jour');
reset role;

-- Sans réponse, l'escalade de 0023 s'applique à une vérification ouverte par le serveur
update public.checkin_settings set check_time = ((now() - interval '10 minutes') at time zone 'Africa/Tunis')::time,
       response_minutes = 15 where patient_id = '00000000-0000-0000-0000-0000000125b1';
set local role service_role;
select is(public.open_scheduled_checkins(), 1, 'B : ouverte à son heure');
reset role;
update public.pending_checkins set due_at = now() - interval '1 minute' where patient_id = '00000000-0000-0000-0000-0000000125b1';
set local role service_role;
select is((select count(*)::int from public.process_missed_checkins()), 1, 'B ne répond pas : escalade');
reset role;

-- Serveur arrêté plus longtemps que le délai : pas de vérification tardive
update public.checkin_settings set enabled = true, check_time = ((now() - interval '2 hours') at time zone 'Africa/Tunis')::time
 where patient_id = '00000000-0000-0000-0000-0000000125c1';
set local role service_role;
select is(public.open_scheduled_checkins(), 0, 'heure dépassée de plus que le délai : aucune vérification tardive');
reset role;

select tests.login_as('00000000-0000-0000-0000-0000000125c1');
select is((select count(*)::int from public.current_checkin()), 0, 'C ne voit les vérifications de personne');
select tests.logout();

select * from finish();
rollback;
