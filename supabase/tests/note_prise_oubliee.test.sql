-- Note du médecin « si une prise est oubliée » (#202, migration 0027) : qui écrit, qui lit.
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

-- P patiente ; D médecin affecté ; X médecin NON affecté ; N infirmier affecté ; R proche de P (cercle)
select tests.create_user('00000000-0000-0000-0000-0000000202a1', 'patient', 'noteP');
select tests.create_user('00000000-0000-0000-0000-0000000202d1', 'doctor', 'noteD');
select tests.create_user('00000000-0000-0000-0000-0000000202e1', 'doctor', 'noteX');
select tests.create_user('00000000-0000-0000-0000-0000000202f1', 'nurse', 'noteN');
select tests.create_user('00000000-0000-0000-0000-0000000202c1', 'patient', 'noteR');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000202a1', '00000000-0000-0000-0000-0000000202d1'),
  ('00000000-0000-0000-0000-0000000202a1', '00000000-0000-0000-0000-0000000202f1');
insert into public.care_circle (patient_id, member_id) values
  ('00000000-0000-0000-0000-0000000202a1', '00000000-0000-0000-0000-0000000202c1');

select has_column('public', 'prescriptions', 'missed_dose_note', 'colonne missed_dose_note');
select col_is_null('public', 'prescriptions', 'missed_dose_note', 'facultative (null = pas de consigne)');

-- ---------- Médecin affecté : crée avec la note, la modifie ----------
select tests.login_as('00000000-0000-0000-0000-0000000202d1');
select lives_ok($$
  insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day, missed_dose_note)
  values ('20200000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000202a1', auth.uid(), 'MedA', '1 cp',
          '{08:00}', 'Consigne de démonstration écrite par le médecin.')
$$, 'le médecin affecté renseigne la note à la création');
select lives_ok($$ update public.prescriptions set missed_dose_note = 'Nouvelle consigne de démonstration.'
                   where id = '20200000-0000-0000-0000-0000000000a1' $$, 'le médecin affecté modifie la note');
select is((select missed_dose_note from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'),
  'Nouvelle consigne de démonstration.', 'le médecin lit la note');
select throws_ok($$ update public.prescriptions set missed_dose_note = '   ' where id = '20200000-0000-0000-0000-0000000000a1' $$,
  '23514', null, 'une note vide est refusée');
select throws_ok(format($$ update public.prescriptions set missed_dose_note = %L where id = '20200000-0000-0000-0000-0000000000a1' $$,
  repeat('a', 501)), '23514', null, 'plus de 500 caractères : refusé');
select lives_ok(format($$ update public.prescriptions set missed_dose_note = %L where id = '20200000-0000-0000-0000-0000000000a1' $$,
  repeat('a', 500)), '500 caractères : accepté');
select lives_ok($$ update public.prescriptions set missed_dose_note = 'Consigne de démonstration.'
                   where id = '20200000-0000-0000-0000-0000000000a1' $$, 'retour à une note courte');
select tests.logout();

-- ---------- Médecin non affecté : ni lecture ni écriture ----------
select tests.login_as('00000000-0000-0000-0000-0000000202e1');
select is((select count(*)::int from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'), 0,
  'médecin non affecté : ne voit pas la prescription');
update public.prescriptions set missed_dose_note = 'pirate' where id = '20200000-0000-0000-0000-0000000000a1';
select tests.logout();
select is((select missed_dose_note from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'),
  'Consigne de démonstration.', 'médecin non affecté : aucune modification');

-- ---------- Infirmier affecté : lit, n'écrit pas ----------
select tests.login_as('00000000-0000-0000-0000-0000000202f1');
select is((select missed_dose_note from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'),
  'Consigne de démonstration.', 'infirmier affecté : lit la note');
update public.prescriptions set missed_dose_note = 'infirmier' where id = '20200000-0000-0000-0000-0000000000a1';
select tests.logout();
select is((select missed_dose_note from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'),
  'Consigne de démonstration.', 'infirmier : aucune modification (rx_update réservée au médecin)');

-- ---------- Patient : lit, n'écrit pas ----------
select tests.login_as('00000000-0000-0000-0000-0000000202a1');
select is((select missed_dose_note from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'),
  'Consigne de démonstration.', 'le patient lit la note de sa prescription');
update public.prescriptions set missed_dose_note = 'patient' where id = '20200000-0000-0000-0000-0000000000a1';
select is((select jsonb_array_length(public.export_my_data()->'prescriptions')), 1, 'export : la prescription');
select is((select public.export_my_data()->'prescriptions'->0->>'missed_dose_note'), 'Consigne de démonstration.',
  'export : la note y figure');
select tests.logout();
select is((select missed_dose_note from public.prescriptions where id = '20200000-0000-0000-0000-0000000000a1'),
  'Consigne de démonstration.', 'patient : aucune modification');

-- ---------- Proche du cercle : ne lit pas ----------
select tests.login_as('00000000-0000-0000-0000-0000000202c1');
select is((select count(*)::int from public.prescriptions), 0, 'le proche du cercle ne voit aucune prescription');
select tests.logout();

set local role anon;
select throws_ok($$ select missed_dose_note from public.prescriptions $$, '42501', null, 'anon refusé');
reset role;

select * from finish();
rollback;
