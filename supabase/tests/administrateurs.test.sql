-- Administrateurs (0037, ADR-0032) : seul un admin gère les rôles ; personne ne se nomme admin soi-même.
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

-- A admin (médecin) ; P patient suivi par D ; U patient sans équipe ; D médecin ; N infirmière.
select tests.create_user('00000000-0000-0000-0000-0000000000e1', 'doctor', 'A');
select tests.create_user('00000000-0000-0000-0000-0000000000a1', 'patient', 'P');
select tests.create_user('00000000-0000-0000-0000-0000000000a3', 'patient', 'U');
select tests.create_user('00000000-0000-0000-0000-0000000000d1', 'doctor', 'D');
select tests.create_user('00000000-0000-0000-0000-0000000000c1', 'nurse', 'N');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1');
-- Amorçage unique (éditeur SQL, hors application).
insert into public.admins (user_id) values ('00000000-0000-0000-0000-0000000000e1');

-- ---------- Un non-admin ne peut rien ----------
select tests.login_as('00000000-0000-0000-0000-0000000000d1');
select is(public.is_admin(), false, 'un médecin ordinaire n''est pas admin');
select throws_ok($$select * from public.manage_list_users()$$, '42501', null, 'liste des comptes refusée');
select throws_ok($$select public.manage_change_role('00000000-0000-0000-0000-0000000000a3', 'doctor')$$, '42501', null,
  'changement de rôle refusé');
select throws_ok($$select public.manage_set_admin('00000000-0000-0000-0000-0000000000d1', true)$$, '42501', null,
  'personne ne se nomme admin soi-même');
select throws_ok($$insert into public.admins (user_id) values ('00000000-0000-0000-0000-0000000000d1')$$, '42501', null,
  'aucune écriture directe dans admins');
select is((select count(*)::int from public.admins), 0, 'un non-admin ne voit pas la liste des admins');

select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$update public.profiles set role = 'doctor' where id = auth.uid()$$, '42501', null,
  'un patient ne change toujours pas son propre rôle');

-- ---------- L'admin ----------
select tests.login_as('00000000-0000-0000-0000-0000000000e1');
select is(public.is_admin(), true, 'l''admin est reconnu');
select is((select count(*)::int from public.manage_list_users()), 5, 'l''admin voit tous les comptes');
select is((select email from public.manage_list_users('u@test')), 'U@test.local', 'recherche par e-mail, sans casse');
select is((select is_admin from public.manage_list_users('A@test')), true, 'la liste indique qui est admin');

select lives_ok($$select public.manage_change_role('00000000-0000-0000-0000-0000000000a3', 'nurse')$$,
  'l''admin donne le rôle infirmier');
select is((select role::text from public.manage_list_users('U@test')), 'nurse', 'U est infirmier');

select lives_ok($$select public.manage_change_role('00000000-0000-0000-0000-0000000000a1', 'doctor')$$,
  'un patient suivi peut devenir médecin');
select tests.logout();
select is((select count(*)::int from public.care_assignments where patient_id = '00000000-0000-0000-0000-0000000000a1'), 0,
  'ses anciennes affectations de patient sont retirées');

select tests.logout();
update public.profiles set role = 'patient' where id = '00000000-0000-0000-0000-0000000000a1';
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1');
select tests.login_as('00000000-0000-0000-0000-0000000000e1');
select lives_ok($$select public.manage_change_role('00000000-0000-0000-0000-0000000000d1', 'patient')$$,
  'un médecin peut redevenir patient');
select tests.logout();
select is((select count(*)::int from public.care_assignments where professional_id = '00000000-0000-0000-0000-0000000000d1'), 0,
  'il ne suit plus personne');
select tests.login_as('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$select public.manage_change_role('00000000-0000-0000-0000-0000000000ff', 'doctor')$$, '22023', null,
  'compte inconnu refusé');

select lives_ok($$select public.manage_set_admin('00000000-0000-0000-0000-0000000000c1', true)$$, 'l''admin nomme un autre admin');
select throws_ok($$select public.manage_set_admin('00000000-0000-0000-0000-0000000000e1', false)$$, 'P0001', 'admin_cannot_remove_self',
  'on ne peut pas se retirer soi-même');

select tests.login_as('00000000-0000-0000-0000-0000000000c1');
select is(public.is_admin(), true, 'le nouvel admin est reconnu');
select lives_ok($$select public.manage_set_admin('00000000-0000-0000-0000-0000000000e1', false)$$, 'un admin peut en retirer un autre');
select tests.login_as('00000000-0000-0000-0000-0000000000e1');
select is(public.is_admin(), false, 'l''admin retiré perd l''accès');

select tests.logout();
set local role anon;
select throws_ok($$select public.is_admin()$$, '42501', null, 'anon n''appelle pas is_admin');
reset role;

select * from finish();
rollback;
