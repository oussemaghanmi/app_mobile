-- Import depuis le magasin de santé du téléphone (0033, #124) : consentement obligatoire, doublons ignorés,
-- validation de 0016 appliquée, aucun import pour un autre patient ni pour un soignant.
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
grant usage on schema tests to anon, authenticated;
grant execute on all functions in schema tests to anon, authenticated;

-- A et B patientes ; D médecin affecté à A
select tests.create_user('00000000-0000-0000-0000-0000000033a1', 'patient', 'hcA');
select tests.create_user('00000000-0000-0000-0000-0000000033b1', 'patient', 'hcB');
select tests.create_user('00000000-0000-0000-0000-0000000033d1', 'doctor', 'hcDoc');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000033a1', '00000000-0000-0000-0000-0000000033d1');

select has_function('public', 'import_health_measurements', array['text', 'jsonb'], 'la fonction d''import existe');
select is((select prosecdef from pg_proc where oid = 'public.import_health_measurements(text, jsonb)'::regprocedure),
  false, 'security invoker : le RLS et la validation s''appliquent');
select ok(not has_function_privilege('anon', 'public.import_health_measurements(text, jsonb)', 'execute'),
  'anon ne peut pas importer');

-- ---------- Sans consentement : rien n'est importé ----------
select tests.login_as('00000000-0000-0000-0000-0000000033a1');
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-01T08:00:00Z","source_ref":"r1:0"}]') $$,
  '42501', 'consent_required', 'import refusé sans consentement');
select is((select count(*)::int from public.health_measurements), 0, 'aucune mesure écrite sans consentement');

-- ---------- Consentement : la connexion Health Connect ----------
select lives_ok($$ insert into public.health_devices (display_name, connection) values ('Health Connect', 'health_connect') $$,
  'la patiente crée sa connexion Health Connect (consentement)');
select throws_ok($$ insert into public.health_devices (display_name, connection) values ('Encore', 'health_connect') $$,
  '23505', null, 'une seule connexion Health Connect par patient');
select lives_ok($$ insert into public.health_devices (display_name, connection) values ('Tensiomètre', 'manual'),
                                                                                     ('Glucomètre', 'manual') $$,
  'les appareils ordinaires restent multiples');

select throws_ok($$ select public.import_health_measurements('health_kit',
  '[{"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-01T08:00:00Z","source_ref":"r1:0"}]') $$,
  '42501', 'consent_required', 'le consentement est par magasin : pas d''import Apple Santé avec celui de Health Connect');
select throws_ok($$ select public.import_health_measurements('manual', '[]') $$,
  '22023', null, 'source autre qu''un magasin de santé refusée');
select throws_ok($$ select public.import_health_measurements('health_connect', '{}') $$,
  '22023', null, 'lignes hors tableau refusées');

select is(public.import_health_measurements('health_connect', $$[
  {"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-01T08:00:00Z","source_ref":"hr1:0"},
  {"kind":"heart_rate","value_1":72,"unit":"bpm","measured_at":"2026-11-01T08:05:00Z","source_ref":"hr1:1"},
  {"kind":"blood_pressure","value_1":121,"value_2":79,"unit":"mmHg","measured_at":"2026-11-01T09:00:00Z","source_ref":"bp1"},
  {"kind":"blood_glucose","value_1":5.4,"unit":"mmol/L","measured_at":"2026-11-01T10:00:00Z","source_ref":"bg1"}
]$$::jsonb), 4, 'quatre mesures importées');
select is((select count(*)::int from public.health_measurements where source = 'health_connect'), 4,
  'source health_connect posée par la fonction');
select is((select count(*)::int from public.health_measurements
            where device_id = (select id from public.health_devices where connection = 'health_connect')), 4,
  'mesures rattachées à la connexion Health Connect');
select is((select value_2 from public.health_measurements where source_ref = 'bp1'), 79::numeric,
  'tension : les deux valeurs');
select isnt((select last_sync_at from public.health_devices where connection = 'health_connect'), null,
  'dernière synchronisation enregistrée');

-- Deuxième synchronisation : mêmes enregistrements + un nouveau
select is(public.import_health_measurements('health_connect', $$[
  {"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-01T08:00:00Z","source_ref":"hr1:0"},
  {"kind":"blood_pressure","value_1":121,"value_2":79,"unit":"mmHg","measured_at":"2026-11-01T09:00:00Z","source_ref":"bp1"},
  {"kind":"oxygen_saturation","value_1":97,"unit":"%","measured_at":"2026-11-02T08:00:00Z","source_ref":"o1"}
]$$::jsonb), 1, 'deuxième synchronisation : seule la nouvelle mesure est ajoutée');
select is((select count(*)::int from public.health_measurements), 5, 'aucun doublon après deux synchronisations');
select is(public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":75,"unit":"bpm","measured_at":"2026-11-03T08:00:00Z"}]'), 0,
  'une ligne sans référence source est ignorée (pas de doublon possible à détecter)');

-- La validation de 0016 s'applique (unité, nombre de valeurs, date)
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":70,"unit":"mmHg","measured_at":"2026-11-01T08:00:00Z","source_ref":"x1"}]') $$,
  '23514', null, 'unité non prévue pour le type refusée');
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"blood_pressure","value_1":120,"unit":"mmHg","measured_at":"2026-11-01T08:00:00Z","source_ref":"x2"}]') $$,
  '23514', null, 'tension sans deuxième valeur refusée');
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"steps","value_1":7000,"unit":"count","measured_at":"2026-11-01T08:00:00Z","source_ref":"x3"}]') $$,
  '23503', null, 'type inconnu du registre refusé');
select throws_ok(format($$ select public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"%s","source_ref":"x4"}]') $$, (now() + interval '1 day')::text),
  '23514', null, 'mesure dans le futur refusée');
select throws_ok(format($$ select public.import_health_measurements('health_connect', '%s') $$,
  (select jsonb_agg(jsonb_build_object('kind', 'heart_rate', 'value_1', 70, 'unit', 'bpm',
                                       'measured_at', '2026-11-01T08:00:00Z', 'source_ref', 'n' || i))
     from generate_series(1, 501) i)::text),
  '54000', null, 'plus de 500 lignes par appel refusé');

-- ---------- Autres personnes ----------
select tests.login_as('00000000-0000-0000-0000-0000000033b1');
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-01T08:00:00Z","source_ref":"b1"}]') $$,
  '42501', 'consent_required', 'le consentement de A ne vaut pas pour B');
select is((select count(*)::int from public.health_measurements), 0, 'B ne voit aucune mesure de A');

select tests.login_as('00000000-0000-0000-0000-0000000033d1');
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-01T08:00:00Z","source_ref":"d1"}]') $$,
  '42501', 'consent_required', 'un médecin n''importe rien');
select is((select count(*)::int from public.health_measurements where source = 'health_connect'), 5,
  'le médecin affecté lit les mesures importées');

-- ---------- Retrait du consentement ----------
select tests.login_as('00000000-0000-0000-0000-0000000033a1');
select lives_ok($$ delete from public.health_devices where connection = 'health_connect' $$,
  'la patiente retire son consentement');
select throws_ok($$ select public.import_health_measurements('health_connect',
  '[{"kind":"heart_rate","value_1":70,"unit":"bpm","measured_at":"2026-11-04T08:00:00Z","source_ref":"z1"}]') $$,
  '42501', 'consent_required', 'plus aucun import après le retrait');
select is((select count(*)::int from public.health_measurements where source = 'health_connect' and device_id is null), 5,
  'les mesures déjà importées restent (la personne les supprime si elle le veut)');

select tests.logout();
select * from finish();
rollback;
