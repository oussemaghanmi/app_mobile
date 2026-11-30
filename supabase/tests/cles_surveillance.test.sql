-- Clé de surveillance des zones (#119, migration 0026, ADR-0021) : ouverture et fermeture d'événements de zone par
-- le téléphone, application fermée, sans session ; la clé ne permet rien d'autre.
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
create temp table k (name text primary key, v text);
grant all on k to authenticated, service_role;

-- P patiente avec une zone active et une zone proposée ; Q autre patiente avec sa zone ; R proche de P ; D médecin
select tests.create_user('00000000-0000-0000-0000-0000000119a1', 'patient', 'zoneP');
select tests.create_user('00000000-0000-0000-0000-0000000119b1', 'patient', 'zoneQ');
select tests.create_user('00000000-0000-0000-0000-0000000119c1', 'patient', 'zoneR');
select tests.create_user('00000000-0000-0000-0000-0000000119d1', 'doctor', 'zoneD');
insert into public.care_circle (patient_id, member_id) values
  ('00000000-0000-0000-0000-0000000119a1', '00000000-0000-0000-0000-0000000119c1');
insert into public.safety_settings (patient_id, location_sharing_enabled) values ('00000000-0000-0000-0000-0000000119a1', true);
insert into public.safe_zones (id, patient_id, name, center_lat, center_lng, radius_m, status, created_by) values
  ('11900000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000119a1', 'maison', 36.8, 10.18, 200, 'active', '00000000-0000-0000-0000-0000000119a1'),
  ('11900000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000119a1', 'proposée', 36.8, 10.19, 200, 'proposed', '00000000-0000-0000-0000-0000000119c1'),
  ('11900000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000119b1', 'maison Q', 36.7, 10.1, 200, 'active', '00000000-0000-0000-0000-0000000119b1');

select is((select relrowsecurity from pg_class where oid = 'public.monitoring_keys'::regclass), true, 'RLS activé');

-- ---------- Création de la clé ----------
select tests.login_as('00000000-0000-0000-0000-0000000119a1');
insert into k select 'p1', public.create_monitoring_key();
select ok((select v ~ '^[0-9a-f]{64}$' from k where name = 'p1'), 'clé de 64 caractères hexadécimaux, renvoyée une seule fois');
select is((select count(*)::int from public.monitoring_keys), 1, 'P voit sa clé...');
select ok((select key_hash <> (select v from k where name = 'p1') from public.monitoring_keys), '... dont seule l''empreinte est gardée');
select throws_ok($$ insert into public.monitoring_keys (patient_id, key_hash) values (auth.uid(), repeat('0', 64)) $$,
  '42501', null, 'insertion directe refusée');
select throws_ok($$ update public.monitoring_keys set key_hash = repeat('0', 64) $$, '42501', null, 'modification directe refusée');
select throws_ok($$ select * from public.zone_transition('x', '11900000-0000-0000-0000-0000000000a1', 'exit') $$,
  '42501', null, 'le patient lui-même n''appelle pas zone_transition (Edge Function seulement)');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000119b1');
insert into k select 'q', public.create_monitoring_key();
select is((select count(*)::int from public.monitoring_keys), 1, 'Q ne voit que sa propre clé');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000119d1');
select throws_ok($$ select public.create_monitoring_key() $$, '42501', null, 'un médecin n''obtient pas de clé');
select tests.logout();

-- ---------- Sortie et retour, par la clé (service_role = Edge Function zone-event) ----------
set local role service_role;
create temp table t1 as select * from public.zone_transition((select v from k where name = 'p1'), '11900000-0000-0000-0000-0000000000a1', 'exit');
select ok((select is_new from t1), 'sortie : nouvel événement');
select is((select kind || '/' || status || '/' || patient_id from public.safety_events where id = (select event_id from t1)),
  'zone_exit/open/00000000-0000-0000-0000-0000000119a1', 'événement zone_exit ouvert pour P, sur la bonne zone');
select is((select event_id from public.zone_transition((select v from k where name = 'p1'), '11900000-0000-0000-0000-0000000000a1', 'exit')),
  (select event_id from t1), 'seconde sortie : même événement...');
select is((select is_new from public.zone_transition((select v from k where name = 'p1'), '11900000-0000-0000-0000-0000000000a1', 'exit')),
  false, '... non nouveau (aucune seconde diffusion)');
select ok((select last_used_at is not null from public.monitoring_keys where patient_id = '00000000-0000-0000-0000-0000000119a1'),
  'dernière utilisation horodatée');
reset role;

-- Une position partagée pendant la sortie est effacée au retour
insert into public.live_locations (event_id, patient_id, lat, lng)
select event_id, '00000000-0000-0000-0000-0000000119a1', 36.81, 10.2 from t1;

set local role service_role;
create temp table t2 as select * from public.zone_transition((select v from k where name = 'p1'), '11900000-0000-0000-0000-0000000000a1', 'return');
select is((select status from public.safety_events where id = (select event_id from t1)), 'closed', 'retour : la sortie est fermée');
select is((select count(*)::int from public.live_locations where event_id = (select event_id from t1)), 0, 'positions effacées');
select is((select kind || '/' || status from public.safety_events where id = (select event_id from t2)), 'zone_return/open',
  'un événement zone_return est ouvert, à diffuser puis fermer');
select is((select count(*)::int from public.zone_transition((select v from k where name = 'p1'), '11900000-0000-0000-0000-0000000000a1', 'return')),
  0, 'retour sans sortie ouverte : rien à annoncer');

-- ---------- Ce que la clé ne permet pas ----------
select throws_ok($$ select * from public.zone_transition('0000', '11900000-0000-0000-0000-0000000000a1', 'exit') $$,
  'P0001', 'invalid_key', 'clé inconnue refusée');
select throws_ok($$ select * from public.zone_transition(null, '11900000-0000-0000-0000-0000000000a1', 'exit') $$,
  'P0001', 'invalid_key', 'clé absente refusée');
select throws_ok(format($$ select * from public.zone_transition(%L, '11900000-0000-0000-0000-0000000000b1', 'exit') $$, (select v from k where name = 'p1')),
  'P0001', 'zone_not_active', 'la clé de P ne touche pas la zone de Q');
select throws_ok(format($$ select * from public.zone_transition(%L, '11900000-0000-0000-0000-0000000000a2', 'exit') $$, (select v from k where name = 'p1')),
  'P0001', 'zone_not_active', 'zone seulement proposée (non acceptée par P) : refusée');
select throws_ok(format($$ select * from public.zone_transition(%L, '11900000-0000-0000-0000-0000000000a1', 'sos') $$, (select v from k where name = 'p1')),
  'P0001', 'invalid_transition', 'seulement sortie ou retour');
reset role;

-- ---------- Plafond : 20 événements de zone par heure ----------
insert into public.safety_events (patient_id, kind, zone_id, status, closed_at)
select '00000000-0000-0000-0000-0000000119a1', 'zone_return', '11900000-0000-0000-0000-0000000000a1', 'closed', now()
  from generate_series(1, 18);
set local role service_role;
select throws_ok(format($$ select * from public.zone_transition(%L, '11900000-0000-0000-0000-0000000000a1', 'exit') $$, (select v from k where name = 'p1')),
  'P0001', 'rate_limited', 'au-delà de 20 événements de zone dans l''heure : refusé');
reset role;

-- ---------- Nouvelle clé : l'ancienne ne sert plus ; suppression ----------
select tests.login_as('00000000-0000-0000-0000-0000000119a1');
insert into k select 'p2', public.create_monitoring_key();
select tests.logout();
set local role service_role;
select throws_ok(format($$ select * from public.zone_transition(%L, '11900000-0000-0000-0000-0000000000a1', 'exit') $$, (select v from k where name = 'p1')),
  'P0001', 'invalid_key', 'une nouvelle clé remplace l''ancienne');
reset role;
select tests.login_as('00000000-0000-0000-0000-0000000119a1');
select lives_ok($$ delete from public.monitoring_keys $$, 'P supprime sa clé (déconnexion, surveillance arrêtée)');
select tests.logout();
set local role service_role;
select throws_ok(format($$ select * from public.zone_transition(%L, '11900000-0000-0000-0000-0000000000a1', 'exit') $$, (select v from k where name = 'p2')),
  'P0001', 'invalid_key', 'clé supprimée : plus aucun effet');
reset role;

select tests.login_as('00000000-0000-0000-0000-0000000119c1');
select is((select count(*)::int from public.monitoring_keys), 0, 'le proche ne voit aucune clé');
select tests.logout();
set local role anon;
select throws_ok($$ select public.create_monitoring_key() $$, '42501', null, 'anon refusé');
reset role;

select * from finish();
rollback;
