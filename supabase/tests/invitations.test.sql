-- Codes d'invitation (0036, ADR-0031) : rôles et affectations depuis l'application, sans choisir son propre rôle.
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

-- P patient suivi par D ; P2 patient sans équipe ; U futur infirmier (inscrit comme patient) ;
-- V futur médecin (inscrit comme patient) ; D médecin ; N infirmière.
select tests.create_user('00000000-0000-0000-0000-0000000000a1', 'patient', 'P');
select tests.create_user('00000000-0000-0000-0000-0000000000a2', 'patient', 'P2');
select tests.create_user('00000000-0000-0000-0000-0000000000a3', 'patient', 'U');
select tests.create_user('00000000-0000-0000-0000-0000000000a4', 'patient', 'V');
select tests.create_user('00000000-0000-0000-0000-0000000000d1', 'doctor', 'D');
select tests.create_user('00000000-0000-0000-0000-0000000000c1', 'nurse', 'N');
insert into public.care_assignments (patient_id, professional_id)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1');

-- ---------- Création : qui peut inviter qui ----------
select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.create_invitation('patient')$$, '42501', null, 'un patient ne crée aucun code');
select throws_ok($$select public.create_invitation('doctor')$$, '42501', null, 'un patient ne peut pas s''inviter médecin');
select throws_ok($$insert into public.invitations (kind, created_by, code_hash)
  values ('doctor', '00000000-0000-0000-0000-0000000000a1', 'x')$$, '42501', null,
  'aucune écriture directe dans invitations');

select tests.login_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.create_invitation('nurse')$$, '42501', null, 'une infirmière n''invite pas de soignant');
select throws_ok($$select public.create_invitation('doctor')$$, '42501', null, 'une infirmière n''invite pas de médecin');
select set_config('tests.code_patient_n', public.create_invitation('patient'), true);
select matches(current_setting('tests.code_patient_n'), '^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$',
  'code au format ABCD-EFGH, sans caractère ambigu');

select tests.login_as('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$select public.create_invitation('admin')$$, '22023', null, 'type de code inconnu refusé');
select set_config('tests.code_nurse', public.create_invitation('nurse', true), true);
select set_config('tests.code_doctor', public.create_invitation('doctor', false), true);
select set_config('tests.code_patient_d', public.create_invitation('patient', true), true);
select is((select count(*)::int from public.invitations), 3, 'le médecin voit ses 3 codes');
select is((select share_patients from public.invitations where kind = 'patient'), false,
  'un code patient ne partage jamais de patients');
select is((select count(*)::int from public.invitations where code_hash = current_setting('tests.code_nurse')), 0,
  'le code en clair n''est pas stocké');

select tests.login_as('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.invitations where created_by = '00000000-0000-0000-0000-0000000000d1'), 0,
  'l''infirmière ne voit pas les codes du médecin');

-- ---------- Utilisation ----------
select tests.login_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.redeem_invitation('ZZZZ-ZZZZ')$$, 'P0001', 'invalid_invitation', 'code inconnu refusé');
-- Saisie en minuscules, sans tiret : acceptée.
select is(public.redeem_invitation(lower(replace(current_setting('tests.code_nurse'), '-', ''))), 'nurse',
  'U utilise le code infirmier');
select tests.logout();
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'nurse',
  'U est devenu infirmier');
select ok(exists (select 1 from public.care_assignments
  where patient_id = '00000000-0000-0000-0000-0000000000a1' and professional_id = '00000000-0000-0000-0000-0000000000a3'),
  'U reçoit les patients du médecin (option choisie)');
select isnt((select used_at from public.invitations where code_hash = public.invitation_code_hash(current_setting('tests.code_nurse'))),
  null, 'le code est marqué utilisé');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format('select public.redeem_invitation(%L)', current_setting('tests.code_nurse')), 'P0001',
  'invalid_invitation', 'un code ne sert qu''une fois');

select tests.login_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format('select public.redeem_invitation(%L)', current_setting('tests.code_doctor')), 'P0001',
  'invitation_has_care_team', 'un patient suivi ne devient pas soignant');

select tests.login_as('00000000-0000-0000-0000-0000000000a4');
select is(public.redeem_invitation(current_setting('tests.code_doctor')), 'doctor', 'V utilise le code médecin');
select tests.logout();
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a4'), 'doctor',
  'V est devenu médecin');
select is((select count(*)::int from public.care_assignments where professional_id = '00000000-0000-0000-0000-0000000000a4'),
  0, 'sans l''option, V ne reçoit aucun patient');

select tests.login_as('00000000-0000-0000-0000-0000000000d1');
select throws_ok(format('select public.redeem_invitation(%L)', current_setting('tests.code_patient_n')), 'P0001',
  'invitation_wrong_role', 'un médecin ne peut pas utiliser un code patient');
select throws_ok(format('select public.redeem_invitation(%L)', current_setting('tests.code_patient_d')), 'P0001',
  'invalid_invitation', 'on ne peut pas utiliser son propre code');

select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select is(public.redeem_invitation(current_setting('tests.code_patient_n')), 'patient', 'P2 utilise le code de N');
select tests.logout();
select ok(exists (select 1 from public.care_assignments
  where patient_id = '00000000-0000-0000-0000-0000000000a2' and professional_id = '00000000-0000-0000-0000-0000000000c1'),
  'P2 est affecté à l''infirmière');
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'), 'patient',
  'P2 reste patient');

-- ---------- Expiration, retrait, limite ----------
update public.invitations set expires_at = now() - interval '1 minute'
 where code_hash = public.invitation_code_hash(current_setting('tests.code_patient_d'));
select tests.login_as('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format('select public.redeem_invitation(%L)', current_setting('tests.code_patient_d')), 'P0001',
  'invalid_invitation', 'un code expiré est refusé');

select tests.login_as('00000000-0000-0000-0000-0000000000d1');
delete from public.invitations where kind = 'doctor';
select is((select count(*)::int from public.invitations where kind = 'doctor'), 1, 'un code utilisé ne peut pas être retiré');
delete from public.invitations where kind = 'patient';
select is((select count(*)::int from public.invitations where kind = 'patient'), 0, 'un code non utilisé peut être retiré');
select public.create_invitation('patient') from generate_series(1, 20);
select throws_ok($$select public.create_invitation('patient')$$, 'P0001', 'too_many_invitations',
  'au plus 20 codes actifs par soignant');

select tests.logout();
select * from finish();
rollback;
