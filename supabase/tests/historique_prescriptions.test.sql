-- Historique des prescriptions (0029, #208) : les anciennes valeurs sont conservées, lisibles par le patient et ses
-- soignants affectés, jamais par le cercle de proches, jamais modifiables par un utilisateur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000f1', 'f1@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'd1@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e1', 'e1@t.l', 'authenticated', 'authenticated');
update public.profiles set role = 'doctor'
 where id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d3');
update public.profiles set role = 'nurse' where id = '00000000-0000-0000-0000-0000000000e1';
-- d1, d3 et l'infirmière e1 suivent la patiente A ; d2 suit B ; F est un proche de A (cercle accepté)
insert into public.care_assignments values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d3'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000d2');
insert into public.care_circle (patient_id, member_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1');
insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day, created_at) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-0000000000d1', 'MedDemo', '1 cp', '{08:00}', now() - interval '10 days');

select has_table('public', 'prescription_versions', 'la table des versions existe');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.prescription_versions'::regclass),
  'RLS activé sur prescription_versions');
select is((select count(*)::int from public.prescription_versions), 0, 'aucune version avant la première modification');

-- ---------- Le médecin modifie : l'ancienne valeur est archivée ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
update public.prescriptions set dosage = '2 cp' where id = '10000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select dosage from public.prescription_versions where prescription_id = '10000000-0000-0000-0000-000000000001' and version = 1),
  '1 cp', 'version 1 : l''ancien dosage est conservé');
select is(
  (select dosage from public.prescriptions where id = '10000000-0000-0000-0000-000000000001'),
  '2 cp', 'la prescription porte la nouvelle valeur');
select is(
  (select changed_by from public.prescription_versions where version = 1),
  '00000000-0000-0000-0000-0000000000d1'::uuid, 'auteur de la modification renseigné');
select ok(
  (select valid_from < now() - interval '9 days' from public.prescription_versions where version = 1),
  'la première version commence à la création de la prescription');

-- Une mise à jour sans effet (mêmes valeurs) n'archive rien.
update public.prescriptions set dosage = '2 cp' where id = '10000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.prescription_versions), 1, 'mise à jour sans changement : pas de nouvelle version');

-- Arrêt du traitement : archivé aussi, et la période de la version 2 commence au remplacement de la version 1.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated"}', true);
set local role authenticated;
update public.prescriptions set active = false where id = '10000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select array[dosage, active::text] from public.prescription_versions where version = 2),
  array['2 cp', 'true'], 'version 2 : les valeurs avant l''arrêt');
select is(
  (select v2.valid_from = v1.replaced_at from public.prescription_versions v1, public.prescription_versions v2
    where v1.version = 1 and v2.version = 2),
  true, 'la version 2 commence exactement quand la version 1 est remplacée');

-- ---------- Qui lit ? ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.prescription_versions), 2, 'la patiente lit ses 2 versions');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.prescription_versions), 0, 'une autre patiente ne lit rien');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.prescription_versions), 2, 'le médecin affecté lit les versions');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.prescription_versions), 2, 'l''infirmière affectée lit les versions');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.prescription_versions), 0, 'un médecin non affecté ne lit rien');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.prescription_versions), 0, 'un proche du cercle ne lit aucune version');
reset role;

-- ---------- La note « si prise oubliée » (0027) est archivée aussi ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
update public.prescriptions set missed_dose_note = 'Consigne A' where id = '10000000-0000-0000-0000-000000000001';
update public.prescriptions set missed_dose_note = 'Consigne B' where id = '10000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select array_agg(coalesce(missed_dose_note, '∅') order by version) from public.prescription_versions where version >= 3),
  array['∅', 'Consigne A'], 'un changement de la seule note archive l''ancienne note (versions 3 et 4)');
select is(
  (select missed_dose_note from public.prescriptions where id = '10000000-0000-0000-0000-000000000001'),
  'Consigne B', 'la prescription porte la note actuelle');

-- ---------- Aucune écriture directe ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$ insert into public.prescription_versions (prescription_id, patient_id, version, medication, dosage, times_of_day, start_date, active, valid_from)
     values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 9, 'x', 'y', '{08:00}', current_date, true, now()) $$,
  '42501', null, 'le médecin ne peut pas écrire une version');
select throws_ok($$ update public.prescription_versions set dosage = 'altéré' $$, '42501', null, 'ni la modifier');
select throws_ok($$ delete from public.prescription_versions $$, '42501', null, 'ni la supprimer');
reset role;

set local role anon;
select throws_ok($$ select * from public.prescription_versions $$, '42501', null, 'anon ne lit rien');
reset role;

select ok(
  not has_function_privilege('authenticated', 'public.prescriptions_archive_version()', 'execute'),
  'la fonction du déclencheur n''est pas appelable par un utilisateur');

-- ---------- Suppression d'un auteur de modification : l'historique reste ----------
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d3';
select is(
  (select changed_by from public.prescription_versions where version = 2), null::uuid,
  'compte de l''auteur supprimé : la version reste, auteur à null');

select * from finish();
rollback;
