-- Suppression du compte d'un soignant (#65, décision provisoire C : ADR-0012, migration 0017).
-- Un soignant qui a écrit dans des dossiers ne supprime pas son compte (message clair, rien n'est effacé) ;
-- un soignant sans écriture le peut ; la procédure d'administration de docs/ADMIN.md retire tout accès.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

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

-- P : patiente ; D : médecin avec une prescription ; N : infirmière avec une observation ;
-- S : médecin affecté mais sans aucune écriture
select tests.create_user('00000000-0000-0000-0000-0000000065a1', 'patient', 'soinP');
select tests.create_user('00000000-0000-0000-0000-0000000065d1', 'doctor', 'soinD');
select tests.create_user('00000000-0000-0000-0000-0000000065e1', 'nurse', 'soinN');
select tests.create_user('00000000-0000-0000-0000-0000000065f1', 'doctor', 'soinS');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065d1'),
  ('00000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065e1'),
  ('00000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065f1');
insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day) values
  ('65000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065a1',
   '00000000-0000-0000-0000-0000000065d1', 'MedSoin', '1 cp', '{08:00}');
insert into public.medication_intakes (prescription_id, patient_id, scheduled_at, status, taken_at) values
  ('65000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065a1',
   now() - interval '1 day', 'taken', now() - interval '1 day');
insert into public.nursing_notes (patient_id, nurse_id, content) values
  ('00000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065e1', 'observation de N');

-- ---------- Contrat de la fonction ----------
select is((select prosecdef from pg_proc where oid = 'public.delete_my_account()'::regprocedure), true,
  'delete_my_account reste security definer');
select ok(not has_function_privilege('anon', 'public.delete_my_account()', 'execute'), 'anon ne peut pas l''exécuter');
select ok(not has_function_privilege('public', 'public.delete_my_account()', 'execute'), 'public ne peut pas l''exécuter');

-- ---------- Médecin avec une prescription : refus clair, rien n'est effacé ----------
select tests.login_as('00000000-0000-0000-0000-0000000065d1');
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'caregiver_has_history',
  'médecin avec prescription : refus explicite (plus d''erreur brute 23503)');
select tests.logout();
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000065d1'), 1, 'médecin : compte conservé');
select is((select prescribed_by::text from public.prescriptions where id = '65000000-0000-0000-0000-0000000065a1'),
  '00000000-0000-0000-0000-0000000065d1', 'prescription conservée avec son auteur');
select is((select count(*)::int from public.medication_intakes where prescription_id = '65000000-0000-0000-0000-0000000065a1'),
  1, 'prise déjà cochée par la patiente conservée');

-- ---------- Infirmière avec une observation : même refus ----------
select tests.login_as('00000000-0000-0000-0000-0000000065e1');
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'caregiver_has_history',
  'infirmière avec observation : refus explicite');
select tests.logout();
select is((select count(*)::int from public.nursing_notes where nurse_id = '00000000-0000-0000-0000-0000000065e1'), 1,
  'observation conservée avec son auteure');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000065e1'), 1, 'infirmière : compte conservé');

-- ---------- Médecin sans écriture : suppression possible ----------
select tests.login_as('00000000-0000-0000-0000-0000000065f1');
select lives_ok($$ select public.delete_my_account() $$, 'médecin sans écriture : suppression acceptée');
select tests.logout();
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000065f1'), 0, 'son compte est supprimé');
select is((select count(*)::int from public.care_assignments where professional_id = '00000000-0000-0000-0000-0000000065f1'), 0,
  'ses affectations partent avec lui');
select is((select count(*)::int from public.care_assignments where patient_id = '00000000-0000-0000-0000-0000000065a1'), 2,
  'les affectations des autres soignants à la patiente sont intactes');

-- ---------- Procédure d'administration (docs/ADMIN.md), exécutée en propriétaire ----------
select throws_ok($$ select public.admin_set_role('00000000-0000-0000-0000-0000000065d1', 'patient') $$, 'P0001', null,
  'changement de rôle refusé tant qu''il reste une affectation');
select lives_ok($$ select public.admin_unassign('00000000-0000-0000-0000-0000000065a1', '00000000-0000-0000-0000-0000000065d1') $$,
  'affectation retirée');
select lives_ok($$ select public.admin_set_role('00000000-0000-0000-0000-0000000065d1', 'patient') $$, 'rôle repassé à patient');

select tests.login_as('00000000-0000-0000-0000-0000000065d1');
select is((select count(*)::int from public.prescriptions where patient_id = '00000000-0000-0000-0000-0000000065a1'), 0,
  'l''ancien médecin ne voit plus les prescriptions de la patiente');
select is((select count(*)::int from public.medication_intakes where patient_id = '00000000-0000-0000-0000-0000000065a1'), 0,
  'ni ses prises');
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'caregiver_has_history',
  'repassé patient, il ne peut toujours pas supprimer son compte (ses écritures restent au dossier)');
select tests.logout();

-- ---------- La patiente voit toujours son traitement, avec son auteur ----------
select tests.login_as('00000000-0000-0000-0000-0000000065a1');
select is((select prescribed_by::text from public.prescriptions where id = '65000000-0000-0000-0000-0000000065a1'),
  '00000000-0000-0000-0000-0000000065d1', 'la patiente voit sa prescription et son auteur');
select lives_ok($$ select public.delete_my_account() $$, 'une patiente supprime toujours son compte (cascade inchangée)');
select tests.logout();

select * from finish();
rollback;
