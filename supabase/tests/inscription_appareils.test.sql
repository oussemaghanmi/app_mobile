-- Inscription d'un appareil prêté par la clinique, par code QR (#137, migration 0020, ADR-0017).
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
create temp table tokens (name text primary key, token text);
grant all on tokens to authenticated;

-- P et Q patientes ; N infirmière affectée à P seulement ; X médecin non affecté
select tests.create_user('00000000-0000-0000-0000-0000000137a1', 'patient', 'qrP');
select tests.create_user('00000000-0000-0000-0000-0000000137b1', 'patient', 'qrQ');
select tests.create_user('00000000-0000-0000-0000-0000000137e1', 'nurse', 'qrN');
select tests.create_user('00000000-0000-0000-0000-0000000137f1', 'doctor', 'qrX');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000137a1', '00000000-0000-0000-0000-0000000137e1');

select has_table('public', 'device_enrollments', 'table device_enrollments');
select is((select relrowsecurity from pg_class where oid = 'public.device_enrollments'::regclass), true, 'RLS activé');

-- ---------- Le soignant affecté crée un jeton pour SON patient ----------
select tests.login_as('00000000-0000-0000-0000-0000000137e1');
insert into tokens values ('t1', public.create_device_enrollment('00000000-0000-0000-0000-0000000137a1', 'Tensiomètre de la clinique', 'ble_standard'));
select matches((select token from tokens where name = 't1'), '^[A-HJKMNP-Z2-9]{32}$', 'jeton de 32 caractères sans caractère ambigu');
select is((select count(*)::int from public.device_enrollments), 1, 'N voit l''inscription qu''il a créée');
select ok((select token_hash <> (select token from tokens where name = 't1') from public.device_enrollments), 'seule l''empreinte est stockée');
select throws_ok($$ select public.create_device_enrollment('00000000-0000-0000-0000-0000000137b1', 'x') $$, '42501', null,
  'pas de jeton pour un patient non affecté');
select throws_ok($$ insert into public.device_enrollments (patient_id, token_hash, display_name)
                    values ('00000000-0000-0000-0000-0000000137a1', repeat('a', 64), 'x') $$, '42501', null,
  'insertion directe refusée');
insert into tokens values ('t2', public.create_device_enrollment('00000000-0000-0000-0000-0000000137a1', 'Glucomètre'));
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000137f1');
select throws_ok($$ select public.create_device_enrollment('00000000-0000-0000-0000-0000000137a1', 'x') $$, '42501', null,
  'médecin non affecté : refusé');
select is((select count(*)::int from public.device_enrollments), 0, 'médecin non affecté : ne voit rien');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000137a1');
select throws_ok($$ select public.create_device_enrollment('00000000-0000-0000-0000-0000000137a1', 'x') $$, '42501', null,
  'un patient ne crée pas d''inscription');
select tests.logout();

-- ---------- Un autre patient ne peut pas utiliser le jeton (même erreur qu'un jeton inconnu) ----------
select tests.login_as('00000000-0000-0000-0000-0000000137b1');
select throws_ok($$ select public.redeem_device_enrollment((select token from tokens where name = 't1')) $$, 'P0001',
  'invalid_enrollment', 'jeton d''un autre patient refusé');
select throws_ok($$ select public.redeem_device_enrollment('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA') $$, 'P0001',
  'invalid_enrollment', 'jeton inconnu refusé avec la même erreur');
select is((select count(*)::int from public.device_enrollments), 0, 'Q ne voit pas les inscriptions de P');
select tests.logout();

-- ---------- P utilise son jeton une fois ----------
select tests.login_as('00000000-0000-0000-0000-0000000137a1');
select is((select count(*)::int from public.device_enrollments), 2, 'P voit ses inscriptions');
select lives_ok($$ select public.redeem_device_enrollment(lower((select token from tokens where name = 't1'))) $$,
  'P rattache l''appareil (jeton insensible à la casse)');
select is((select display_name || '/' || connection from public.health_devices), 'Tensiomètre de la clinique/ble_standard',
  'l''appareil est créé à son nom, avec le nom et le moyen prévus');
select ok((select used_at is not null and device_id is not null from public.device_enrollments where display_name like 'Tensio%'),
  'inscription marquée utilisée et liée à l''appareil');
select throws_ok($$ select public.redeem_device_enrollment((select token from tokens where name = 't1')) $$, 'P0001',
  'invalid_enrollment', 'un jeton ne sert qu''une fois');
select tests.logout();

-- ---------- Jeton expiré ----------
update public.device_enrollments set expires_at = now() - interval '1 minute' where display_name = 'Glucomètre';
select tests.login_as('00000000-0000-0000-0000-0000000137a1');
select throws_ok($$ select public.redeem_device_enrollment((select token from tokens where name = 't2')) $$, 'P0001',
  'invalid_enrollment', 'jeton expiré refusé');
select tests.logout();

-- ---------- Le soignant retire une inscription non utilisée ----------
select tests.login_as('00000000-0000-0000-0000-0000000137e1');
select lives_ok($$ delete from public.device_enrollments $$, 'N supprime ses inscriptions');
select tests.logout();
select is((select count(*)::int from public.device_enrollments where used_at is not null), 1,
  'une inscription déjà utilisée n''est pas supprimée par le soignant');
select is((select count(*)::int from public.device_enrollments where used_at is null), 0, 'l''inscription non utilisée est supprimée');

-- ---------- anon ----------
set local role anon;
select throws_ok($$ select public.redeem_device_enrollment('X') $$, '42501', null, 'anon : refusé');
select throws_ok($$ select count(*) from public.device_enrollments $$, '42501', null, 'anon : aucune lecture');
reset role;

select * from finish();
rollback;
