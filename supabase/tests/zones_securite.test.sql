-- Zones de sécurité, événements et position en direct (#115, migration 0019 ; ADR-0014, ADR-0015, ADR-0020).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create schema if not exists tests;
create or replace function tests.create_user(p_id uuid, p_role public.app_role, p_name text)
returns void language plpgsql as $$
begin
  insert into auth.users (id, email, aud, role) values (p_id, p_name || '@test.local', 'authenticated', 'authenticated');
  update public.profiles set role = p_role, first_name = p_name, last_name = 'Test' where id = p_id;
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
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- P : patiente ; R : proche « reçoit les alertes » ; Q : proche sans alertes ; T : tiers ;
-- D : médecin affecté ; X : médecin non affecté
select tests.create_user('00000000-0000-0000-0000-0000000115a1', 'patient', 'zoneP');
select tests.create_user('00000000-0000-0000-0000-0000000115b1', 'patient', 'zoneR');
select tests.create_user('00000000-0000-0000-0000-0000000115b2', 'patient', 'zoneQ');
select tests.create_user('00000000-0000-0000-0000-0000000115c1', 'patient', 'zoneT');
select tests.create_user('00000000-0000-0000-0000-0000000115d1', 'doctor', 'zoneD');
select tests.create_user('00000000-0000-0000-0000-0000000115e1', 'doctor', 'zoneX');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000115a1', '00000000-0000-0000-0000-0000000115d1');
insert into public.care_circle (patient_id, member_id, receives_alerts) values
  ('00000000-0000-0000-0000-0000000115a1', '00000000-0000-0000-0000-0000000115b1', true),
  ('00000000-0000-0000-0000-0000000115a1', '00000000-0000-0000-0000-0000000115b2', false);

select has_table('public', 'safe_zones', 'table safe_zones');
select has_table('public', 'safety_events', 'table safety_events');
select has_table('public', 'live_locations', 'table live_locations');
select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.safe_zones'::regclass, 'public.safety_events'::regclass, 'public.safety_event_acks'::regclass,
   'public.live_locations'::regclass, 'public.safety_settings'::regclass)), 'RLS sur les 5 tables');

-- ---------- Réglages : partage désactivé par défaut, consentement horodaté ----------
select tests.login_as('00000000-0000-0000-0000-0000000115a1');
select lives_ok($$ insert into public.safety_settings default values $$, 'P crée ses réglages');
select ok((select not location_sharing_enabled and not alert_caregivers from public.safety_settings),
  'partage de position et alertes aux soignants désactivés par défaut');

-- ---------- Zones ----------
select lives_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m, status)
                   values ('00000000-0000-0000-0000-0000000115a1', 'Maison', 36.8065, 10.1815, 200, 'active') $$,
  'P crée une zone active');
select ok((select accepted_at is not null from public.safe_zones where name = 'Maison'), 'zone active : date d''activation');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                    values ('00000000-0000-0000-0000-0000000115a1', 'x', 91, 10, 200) $$, '23514', null, 'latitude hors plage refusée');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                    values ('00000000-0000-0000-0000-0000000115a1', 'x', 36, 181, 200) $$, '23514', null, 'longitude hors plage refusée');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                    values ('00000000-0000-0000-0000-0000000115a1', 'x', 36, 10, 50) $$, '23514', null, 'rayon < 100 m refusé');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                    values ('00000000-0000-0000-0000-0000000115a1', 'x', 36, 10, 20000) $$, '23514', null, 'rayon > 10 km refusé');
select tests.logout();

-- Un proche propose, ne peut pas activer
select tests.login_as('00000000-0000-0000-0000-0000000115b1');
select is((select count(*)::int from public.safe_zones), 1, 'R voit les zones de P');
select lives_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                   values ('00000000-0000-0000-0000-0000000115a1', 'École', 36.81, 10.17, 300) $$, 'R propose une zone');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m, status)
                    values ('00000000-0000-0000-0000-0000000115a1', 'Active', 36.81, 10.17, 300, 'active') $$,
  '42501', null, 'R ne crée pas de zone active');
update public.safe_zones set status = 'active' where name = 'École';
select tests.logout();
select is((select status from public.safe_zones where name = 'École'), 'proposed', 'R ne peut pas activer une zone');

-- Le soignant affecté propose ; le non affecté et le tiers ne voient rien
select tests.login_as('00000000-0000-0000-0000-0000000115d1');
select lives_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                   values ('00000000-0000-0000-0000-0000000115a1', 'Hôpital', 36.80, 10.16, 500) $$, 'D propose une zone');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115e1');
select is((select count(*)::int from public.safe_zones), 0, 'médecin non affecté : aucune zone');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m)
                    values ('00000000-0000-0000-0000-0000000115a1', 'x', 36, 10, 200) $$, '42501', null, 'médecin non affecté : aucune proposition');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115c1');
select is((select count(*)::int from public.safe_zones), 0, 'tiers : aucune zone');
select tests.logout();

-- P accepte la proposition de R
select tests.login_as('00000000-0000-0000-0000-0000000115a1');
select lives_ok($$ update public.safe_zones set status = 'active' where name = 'École' $$, 'P active la zone proposée');
select throws_ok($$ update public.safe_zones set center_lat = 0 where name = 'École' $$, '42501', null,
  'le centre d''une zone ne se modifie pas (nouvelle zone à créer)');
-- Limite de 20 zones actives
select lives_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m, status)
                   select '00000000-0000-0000-0000-0000000115a1', 'z' || g, 36, 10, 200, 'active' from generate_series(1, 18) g $$,
  '20 zones actives');
select throws_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m, status)
                    values ('00000000-0000-0000-0000-0000000115a1', 'z21', 36, 10, 200, 'active') $$, 'P0001', null,
  'la 21e zone active est refusée');
select lives_ok($$ insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m, status)
                   values ('00000000-0000-0000-0000-0000000115a1', 'z21', 36, 10, 200, 'disabled') $$,
  'une 21e zone désactivée est acceptée');
select throws_ok($$ update public.safe_zones set status = 'active' where name = 'z21' $$, 'P0001', null,
  'elle ne peut pas être activée au-delà de 20');

-- ---------- Événement et position ----------
select lives_ok($$ insert into public.safety_events (kind, zone_id)
                   values ('zone_exit', (select id from public.safe_zones where name = 'Maison')) $$, 'P ouvre un événement de sortie de zone');
insert into ids select 'e1', id from public.safety_events where kind = 'zone_exit';
select throws_ok($$ insert into public.live_locations (event_id, lat, lng)
                    values ((select id from ids where name = 'e1'), 36.82, 10.19) $$, '42501', null,
  'sans consentement au partage, aucune position n''est enregistrée');
select lives_ok($$ update public.safety_settings set location_sharing_enabled = true $$, 'P active le partage de position');
select ok((select location_sharing_changed_at is not null from public.safety_settings), 'consentement horodaté');
select lives_ok($$ insert into public.live_locations (event_id, lat, lng, accuracy_m)
                   values ((select id from ids where name = 'e1'), 36.82, 10.19, 15) $$, 'P enregistre sa position pendant l''événement');
select tests.logout();

-- Qui voit l'événement et la position ?
select tests.login_as('00000000-0000-0000-0000-0000000115b1');
select is((select count(*)::int from public.safety_events), 1, 'R (reçoit les alertes) voit l''événement');
select is((select count(*)::int from public.live_locations), 1, 'R voit la position pendant l''événement');
select lives_ok($$ insert into public.safety_event_acks (event_id) values ((select id from ids where name = 'e1')) $$, 'R marque « pris en compte »');
select throws_ok($$ insert into public.live_locations (event_id, patient_id, lat, lng)
                    values ((select id from ids where name = 'e1'), '00000000-0000-0000-0000-0000000115a1', 0, 0) $$,
  '42501', null, 'R n''écrit pas de position pour P');
update public.safety_events set status = 'closed';
select tests.logout();
select is((select status from public.safety_events where id = (select id from ids where name = 'e1')), 'open', 'R ne ferme pas l''événement de P');

select tests.login_as('00000000-0000-0000-0000-0000000115b2');
select is((select count(*)::int from public.safety_events), 0, 'Q (sans alertes) ne voit pas l''événement');
select is((select count(*)::int from public.live_locations), 0, 'Q ne voit pas la position');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000115d1');
select is((select count(*)::int from public.live_locations), 0, 'D (affecté) ne voit pas la position tant que P ne l''a pas activé');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115a1');
select lives_ok($$ update public.safety_settings set alert_caregivers = true $$, 'P active les alertes aux soignants');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115d1');
select is((select count(*)::int from public.live_locations), 1, 'D voit la position une fois les alertes aux soignants activées');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115e1');
select is((select count(*)::int from public.safety_events), 0, 'médecin non affecté : aucun événement');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115c1');
select is((select count(*)::int from public.live_locations), 0, 'tiers : aucune position');
select throws_ok($$ insert into public.safety_event_acks (event_id) values ((select id from ids where name = 'e1')) $$,
  '42501', null, 'tiers : aucun « pris en compte »');
select tests.logout();

-- Fermeture : positions effacées, plus rien de visible, pas de réouverture
select tests.login_as('00000000-0000-0000-0000-0000000115a1');
select lives_ok($$ update public.safety_events set status = 'closed' where id = (select id from ids where name = 'e1') $$, 'P ferme l''événement');
select ok((select closed_at is not null from public.safety_events where id = (select id from ids where name = 'e1')), 'fermeture horodatée');
select throws_ok($$ insert into public.live_locations (event_id, lat, lng) values ((select id from ids where name = 'e1'), 36.8, 10.1) $$,
  '42501', null, 'aucune position sur un événement fermé');
select throws_ok($$ update public.safety_events set status = 'open' where id = (select id from ids where name = 'e1') $$,
  'P0001', null, 'un événement fermé ne se rouvre pas');
select tests.logout();
select is((select count(*)::int from public.live_locations where event_id = (select id from ids where name = 'e1')), 0,
  'les positions sont effacées à la fermeture (vérifié en superutilisateur)');
select is((select count(*)::int from public.safety_events where id = (select id from ids where name = 'e1')), 1,
  'l''événement reste, sans coordonnées');

-- Retrait du consentement pendant un événement ouvert : positions effacées aussitôt
select tests.login_as('00000000-0000-0000-0000-0000000115a1');
select lives_ok($$ insert into public.safety_events (kind) values ('sos') $$, 'P déclenche un SOS');
insert into ids select 'e2', id from public.safety_events where kind = 'sos';
select lives_ok($$ insert into public.live_locations (event_id, lat, lng) values ((select id from ids where name = 'e2'), 36.83, 10.2) $$, 'position du SOS');
select lives_ok($$ update public.safety_settings set location_sharing_enabled = false $$, 'P retire son consentement');
select tests.logout();
select is((select count(*)::int from public.live_locations where patient_id = '00000000-0000-0000-0000-0000000115a1'), 0,
  'retirer le consentement efface les positions en cours');

-- Proche révoqué : ne voit plus rien
select tests.login_as('00000000-0000-0000-0000-0000000115a1');
select lives_ok($$ update public.safety_settings set location_sharing_enabled = true $$, 'P réactive le partage');
select lives_ok($$ insert into public.live_locations (event_id, lat, lng) values ((select id from ids where name = 'e2'), 36.84, 10.21) $$, 'nouvelle position');
select lives_ok($$ update public.care_circle set status = 'revoked' where member_id = '00000000-0000-0000-0000-0000000115b1' $$, 'P révoque R');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000115b1');
select is((select count(*)::int from public.live_locations), 0, 'R révoqué ne voit plus la position');
select is((select count(*)::int from public.safety_events), 0, 'R révoqué ne voit plus les événements');
select is((select count(*)::int from public.safe_zones), 0, 'R révoqué ne voit plus les zones');
-- Les proches ne lisent toujours aucune donnée médicale
select is((select count(*)::int from public.symptom_logs), 0, 'aucun symptôme');
select tests.logout();

-- ---------- anon ----------
set local role anon;
select throws_ok($$ select count(*) from public.live_locations $$, '42501', null, 'anon : aucune position');
select throws_ok($$ select count(*) from public.safe_zones $$, '42501', null, 'anon : aucune zone');
reset role;

select * from finish();
rollback;
