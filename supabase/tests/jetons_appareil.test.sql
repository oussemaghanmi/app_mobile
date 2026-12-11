-- Jetons de notification push et diffusion des alertes (#116, migration 0022).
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
grant usage on schema tests to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

-- P patiente ; R proche « alertes » ; Q proche sans alertes ; V proche révoqué ; D médecin affecté ; X médecin non affecté
select tests.create_user('00000000-0000-0000-0000-0000000116a1', 'patient', 'pushP');
select tests.create_user('00000000-0000-0000-0000-0000000116b1', 'patient', 'pushR');
select tests.create_user('00000000-0000-0000-0000-0000000116b2', 'patient', 'pushQ');
select tests.create_user('00000000-0000-0000-0000-0000000116b3', 'patient', 'pushV');
select tests.create_user('00000000-0000-0000-0000-0000000116d1', 'doctor', 'pushD');
select tests.create_user('00000000-0000-0000-0000-0000000116e1', 'doctor', 'pushX');
update public.profiles set language = 'ar' where id = '00000000-0000-0000-0000-0000000116b1';
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000116a1', '00000000-0000-0000-0000-0000000116d1');
insert into public.care_circle (patient_id, member_id, receives_alerts) values
  ('00000000-0000-0000-0000-0000000116a1', '00000000-0000-0000-0000-0000000116b1', true),
  ('00000000-0000-0000-0000-0000000116a1', '00000000-0000-0000-0000-0000000116b2', false);
insert into public.care_circle (patient_id, member_id, status, receives_alerts, revoked_at) values
  ('00000000-0000-0000-0000-0000000116a1', '00000000-0000-0000-0000-0000000116b3', 'revoked', false, now());
insert into public.safety_settings (patient_id) values ('00000000-0000-0000-0000-0000000116a1');

select has_table('public', 'device_tokens', 'table device_tokens');
select is((select relrowsecurity from pg_class where oid = 'public.device_tokens'::regclass), true, 'RLS activé');

-- ---------- Enregistrement des jetons ----------
select tests.login_as('00000000-0000-0000-0000-0000000116b1');
select lives_ok($$ select public.register_device_token('tok-R', 'android') $$, 'R enregistre son jeton');
select lives_ok($$ select public.register_device_token('tok-R', 'android') $$, 'réenregistrer est sans effet');
select is((select count(*)::int from public.device_tokens), 1, 'R voit son jeton, une fois');
select throws_ok($$ insert into public.device_tokens (token, platform) values ('x', 'android') $$, '42501', null, 'insertion directe refusée');
select throws_ok($$ select public.register_device_token('tok-bad', 'windows') $$, '23514', null, 'plateforme inconnue refusée');
select throws_ok($$ select * from public.alert_targets(gen_random_uuid()) $$, '42501', null, 'alert_targets réservée à service_role');
select throws_ok($$ select public.claim_alert_dispatch(gen_random_uuid()) $$, '42501', null, 'claim_alert_dispatch réservée à service_role');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000116b2');
select lives_ok($$ select public.register_device_token('tok-Q', 'ios') $$, 'Q enregistre un jeton iOS');
select is((select count(*)::int from public.device_tokens), 1, 'Q ne voit pas le jeton de R');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000116b3');
select lives_ok($$ select public.register_device_token('tok-V', 'android') $$, 'V enregistre un jeton');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000116d1');
select lives_ok($$ select public.register_device_token('tok-D', 'android') $$, 'D enregistre un jeton');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000116e1');
select lives_ok($$ select public.register_device_token('tok-X', 'android') $$, 'X enregistre un jeton');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000116a1');
select lives_ok($$ select public.register_device_token('tok-P', 'android') $$, 'P enregistre un jeton');
select lives_ok($$ insert into public.safety_events (kind) values ('sos') $$, 'P ouvre un SOS');
select tests.logout();

-- Téléphone partagé : le même jeton passe au nouveau compte
select tests.login_as('00000000-0000-0000-0000-0000000116e1');
select lives_ok($$ select public.register_device_token('tok-shared', 'android') $$, 'X se connecte sur un téléphone');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000116b2');
select lives_ok($$ select public.register_device_token('tok-shared', 'android') $$, 'Q se connecte ensuite sur le même téléphone');
select tests.logout();
select is((select array_agg(user_id::text) from public.device_tokens where token = 'tok-shared'),
  array['00000000-0000-0000-0000-0000000116b2'], 'le jeton n''appartient plus qu''au dernier compte');

-- ---------- Diffusion (service_role) ----------
set local role service_role;
select is(public.claim_alert_dispatch((select id from public.safety_events where kind = 'sos')), 'ok', 'première diffusion autorisée');
select is(public.claim_alert_dispatch((select id from public.safety_events where kind = 'sos')), 'already_sent', 'une seule diffusion par événement');
select is((select array_agg(token order by token) from public.alert_targets((select id from public.safety_events where kind = 'sos'))),
  array['tok-R'], 'sans alertes aux soignants : seul R (ni Q sans alertes, ni V révoqué, ni la patiente, ni les médecins)');
select is((select recipient_language || '/' || patient_first_name || '/' || kind from public.alert_targets((select id from public.safety_events where kind = 'sos'))),
  'ar/pushP/sos', 'langue du destinataire, prénom de la patiente et type d''événement seulement');
reset role;
update public.safety_settings set alert_caregivers = true where patient_id = '00000000-0000-0000-0000-0000000116a1';
set local role service_role;
select is((select array_agg(token order by token) from public.alert_targets((select id from public.safety_events where kind = 'sos'))),
  array['tok-D', 'tok-R'], 'alertes aux soignants activées : D affecté en plus, jamais X non affecté');
select lives_ok($$ select public.record_alert_dispatch((select id from public.safety_events where kind = 'sos'), 2) $$, 'nombre de destinataires enregistré');
select is(public.forget_device_tokens(array['tok-R', 'inconnu']), 1, 'jeton invalide supprimé');
reset role;
select is((select alert_recipients from public.safety_events where kind = 'sos'), 2, 'alert_recipients enregistré');
select is((select count(*)::int from public.device_tokens where token = 'tok-R'), 0, 'le jeton de R n''existe plus');

-- Événement fermé : plus de diffusion ni de destinataires
update public.safety_events set status = 'closed' where kind = 'sos';
set local role service_role;
select is(public.claim_alert_dispatch((select id from public.safety_events where kind = 'sos')), 'not_open', 'événement fermé : pas de diffusion');
select is((select count(*)::int from public.alert_targets((select id from public.safety_events where kind = 'sos'))), 0, 'événement fermé : aucun destinataire');
reset role;

-- Anti-abus : 10 diffusions par heure et par patient
insert into public.safety_events (patient_id, kind, alert_sent_at)
select '00000000-0000-0000-0000-0000000116a1', 'sos', now() - interval '10 minutes' from generate_series(1, 9);
insert into public.safety_events (id, patient_id, kind) values ('11600000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000116a1', 'sos');
set local role service_role;
select is(public.claim_alert_dispatch('11600000-0000-0000-0000-000000000001'), 'rate_limited', 'au-delà de 10 diffusions par heure : refus');
reset role;

-- ---------- anon ----------
set local role anon;
select throws_ok($$ select count(*) from public.device_tokens $$, '42501', null, 'anon : aucun accès');
reset role;

select * from finish();
rollback;
