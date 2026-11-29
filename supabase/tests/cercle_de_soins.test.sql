-- Cercle de soins (#114, ADR-0015, migration 0018) : invitations à usage unique, membres, révocation,
-- in_my_circle(), et aucun accès d'un proche aux données médicales ni au journal privé.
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
create temp table codes (name text primary key, code text);
grant all on codes to authenticated;

-- P : patiente ; R : proche (compte patient) ; T : tiers ; D : médecin affecté à P
select tests.create_user('00000000-0000-0000-0000-0000000114a1', 'patient', 'cercleP');
select tests.create_user('00000000-0000-0000-0000-0000000114b1', 'patient', 'cercleR');
select tests.create_user('00000000-0000-0000-0000-0000000114c1', 'patient', 'cercleT');
select tests.create_user('00000000-0000-0000-0000-0000000114d1', 'doctor', 'cercleD');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000114a1', '00000000-0000-0000-0000-0000000114d1');
-- Données médicales de P (superutilisateur)
insert into public.symptom_logs (patient_id, pain_level, notes) values ('00000000-0000-0000-0000-0000000114a1', 4, 'symptome-P');
insert into public.private_journal (patient_id, content) values ('00000000-0000-0000-0000-0000000114a1', 'journal-P');
insert into public.mood_logs (patient_id, mood) values ('00000000-0000-0000-0000-0000000114a1', 3);
insert into public.prescriptions (patient_id, prescribed_by, medication, dosage, times_of_day) values
  ('00000000-0000-0000-0000-0000000114a1', '00000000-0000-0000-0000-0000000114d1', 'MedP', '1 cp', '{08:00}');
insert into public.health_measurements (patient_id, kind, value_1, unit, measured_at) values
  ('00000000-0000-0000-0000-0000000114a1', 'heart_rate', 70, 'bpm', now() - interval '1 hour');

select has_table('public', 'care_circle', 'table care_circle');
select has_table('public', 'circle_invitations', 'table circle_invitations');
select is((select relrowsecurity from pg_class where oid = 'public.care_circle'::regclass), true, 'RLS sur care_circle');
select is((select relrowsecurity from pg_class where oid = 'public.circle_invitations'::regclass), true, 'RLS sur circle_invitations');

-- ---------- P crée une invitation ----------
select tests.login_as('00000000-0000-0000-0000-0000000114a1');
insert into codes values ('p1', public.create_circle_invitation(true));
select matches((select code from codes where name = 'p1'), '^[A-HJKMNP-Z2-9]{10}$', 'code de 10 caractères sans caractère ambigu');
select is((select count(*)::int from public.circle_invitations), 1, 'P voit son invitation');
select ok((select code_hash <> (select code from codes where name = 'p1') from public.circle_invitations limit 1),
  'seule l''empreinte du code est stockée');
select throws_ok($$ insert into public.circle_invitations (code_hash) values (repeat('a', 64)) $$, '42501', null,
  'insertion directe d''une invitation refusée');
select throws_ok($$ insert into public.care_circle (patient_id, member_id)
                    values ('00000000-0000-0000-0000-0000000114a1', '00000000-0000-0000-0000-0000000114c1') $$,
  '42501', null, 'P ne peut pas ajouter un membre sans son acceptation');
select throws_ok($$ select public.accept_circle_invitation((select code from codes where name = 'p1')) $$, 'P0001', null,
  'P ne rejoint pas son propre cercle');
select tests.logout();

-- ---------- Le médecin ne crée pas d'invitation ----------
select tests.login_as('00000000-0000-0000-0000-0000000114d1');
select throws_ok($$ select public.create_circle_invitation() $$, '42501', null, 'invitation réservée aux patients');
select tests.logout();

-- ---------- T ne voit pas l'invitation ; un mauvais code échoue ----------
select tests.login_as('00000000-0000-0000-0000-0000000114c1');
select is((select count(*)::int from public.circle_invitations), 0, 'T ne voit pas les invitations de P');
select throws_ok($$ select public.accept_circle_invitation('AAAAAAAAAA') $$, 'P0001', 'invalid_invitation', 'code inconnu refusé');
select tests.logout();

-- ---------- R accepte (code en minuscules et avec espaces) ----------
select tests.login_as('00000000-0000-0000-0000-0000000114b1');
select is(public.accept_circle_invitation('  ' || lower((select code from codes where name = 'p1')) || ' '),
  '00000000-0000-0000-0000-0000000114a1'::uuid, 'R rejoint le cercle de P');
select ok(public.in_my_circle('00000000-0000-0000-0000-0000000114a1'), 'in_my_circle vrai pour R');
select is((select count(*)::int from public.care_circle), 1, 'R voit son lien');
select is((select other_first_name from public.circle_overview()), 'cercleP', 'circle_overview : R voit le prénom de P');
select is((select i_am_patient from public.circle_overview()), false, 'circle_overview : R est membre');
-- Aucune donnée médicale ni journal privé
select is((select count(*)::int from public.symptom_logs), 0, 'R ne lit pas les symptômes de P');
select is((select count(*)::int from public.private_journal), 0, 'R ne lit pas le journal privé de P');
select is((select count(*)::int from public.mood_logs), 0, 'R ne lit pas l''humeur de P');
select is((select count(*)::int from public.prescriptions), 0, 'R ne lit pas les prescriptions de P');
select is((select count(*)::int from public.health_measurements), 0, 'R ne lit pas les mesures de P');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000114a1'), 0,
  'R ne lit pas le profil complet de P');
-- R ne modifie pas ses droits
update public.care_circle set receives_alerts = false;
select tests.logout();
select is((select receives_alerts from public.care_circle where member_id = '00000000-0000-0000-0000-0000000114b1'), true,
  'R ne peut pas modifier « reçoit les alertes »');

-- ---------- Le code est à usage unique ----------
select tests.login_as('00000000-0000-0000-0000-0000000114c1');
select throws_ok($$ select public.accept_circle_invitation((select code from codes where name = 'p1')) $$, 'P0001',
  'invalid_invitation', 'code déjà utilisé refusé');
select ok(not public.in_my_circle('00000000-0000-0000-0000-0000000114a1'), 'in_my_circle faux pour T');
select is((select count(*)::int from public.care_circle), 0, 'T ne voit pas le cercle de P');
select tests.logout();

-- ---------- Code expiré ----------
select tests.login_as('00000000-0000-0000-0000-0000000114a1');
insert into codes values ('p2', public.create_circle_invitation(false));
select tests.logout();
update public.circle_invitations set expires_at = now() - interval '1 minute' where used_at is null;
select tests.login_as('00000000-0000-0000-0000-0000000114c1');
select throws_ok($$ select public.accept_circle_invitation((select code from codes where name = 'p2')) $$, 'P0001',
  'invalid_invitation', 'code expiré refusé');
select tests.logout();

-- ---------- P règle et révoque ----------
select tests.login_as('00000000-0000-0000-0000-0000000114a1');
select is((select other_first_name from public.circle_overview()), 'cercleR', 'circle_overview : P voit le prénom de R');
select lives_ok($$ update public.care_circle set receives_alerts = false $$, 'P règle « reçoit les alertes »');
select throws_ok($$ update public.care_circle set member_id = '00000000-0000-0000-0000-0000000114c1' $$, '42501', null,
  'P ne change pas le membre d''un lien');
select lives_ok($$ update public.care_circle set status = 'revoked' $$, 'P révoque R');
select ok((select revoked_at is not null and not receives_alerts from public.care_circle), 'révocation horodatée, alertes coupées');
select throws_ok($$ update public.care_circle set status = 'accepted' $$, 'P0001', null,
  'une révocation est définitive (nouvelle invitation nécessaire)');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000114b1');
select ok(not public.in_my_circle('00000000-0000-0000-0000-0000000114a1'), 'après révocation, in_my_circle faux pour R');
select tests.logout();

-- ---------- Nouvelle invitation : R revient ; puis R quitte le cercle ----------
select tests.login_as('00000000-0000-0000-0000-0000000114a1');
insert into codes values ('p3', public.create_circle_invitation(true));
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000114b1');
select lives_ok($$ select public.accept_circle_invitation((select code from codes where name = 'p3')) $$, 'R accepte une nouvelle invitation');
select ok(public.in_my_circle('00000000-0000-0000-0000-0000000114a1'), 'R est de nouveau membre');
select lives_ok($$ delete from public.care_circle $$, 'R quitte le cercle');
select ok(not public.in_my_circle('00000000-0000-0000-0000-0000000114a1'), 'R n''est plus membre');
select tests.logout();

-- ---------- Limite d'invitations en attente ----------
select tests.login_as('00000000-0000-0000-0000-0000000114c1');
select lives_ok($$ select public.create_circle_invitation() from generate_series(1, 10) $$, '10 invitations en attente');
select throws_ok($$ select public.create_circle_invitation() $$, 'P0001', null, 'la 11e est refusée');
select tests.logout();

-- ---------- anon et privilèges ----------
set local role anon;
select throws_ok($$ select count(*) from public.care_circle $$, '42501', null, 'anon : aucun accès à care_circle');
select throws_ok($$ select public.in_my_circle('00000000-0000-0000-0000-0000000114a1') $$, '42501', null, 'anon : in_my_circle refusée');
reset role;
select ok(not has_function_privilege('public', 'public.accept_circle_invitation(text)', 'execute'), 'public : pas d''exécution');
select is((select prosecdef from pg_proc where oid = 'public.in_my_circle(uuid)'::regprocedure), true, 'in_my_circle est security definer');

select * from finish();
rollback;
