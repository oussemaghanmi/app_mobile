-- Suggestions de médicaments pour le médecin (0033, #211) : préfixe sans casse ni accents, tri (usage du médecin, usage
-- global, alphabétique), candidats visibles de leur seul auteur, lien explicite prescription → glossaire, limites.
-- Tous les noms de médicaments ci-dessous sont INVENTÉS (démonstration).
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'd1@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000e1', 'e1@t.l', 'authenticated', 'authenticated');
update public.profiles set role = 'doctor' where id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2');
update public.profiles set role = 'nurse' where id = '00000000-0000-0000-0000-0000000000e1';
-- d1 et l'infirmière e1 suivent A ; d2 suit B
insert into public.care_assignments values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000d2');

insert into public.drug_glossary (id, latin_name, source, status, validated_by, validated_at) values
  ('20000000-0000-0000-0000-000000000001', 'Exemplium',  'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now()),
  ('20000000-0000-0000-0000-000000000002', 'Exemplar',   'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now()),
  ('20000000-0000-0000-0000-000000000003', 'Éxtra Démo', 'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now()),
  ('20000000-0000-0000-0000-000000000004', 'Autrum',     'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now());
insert into public.drug_glossary (id, latin_name, source, status, created_by) values
  ('20000000-0000-0000-0000-000000000005', 'Exorbitum', 'Proposé par un médecin', 'candidate', '00000000-0000-0000-0000-0000000000d2');
-- usage global : Exemplar et Éxtra Démo à égalité (5), Exemplium à 0
update public.drug_glossary set usage_count = 5
 where id in ('20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003');

select has_column('public', 'prescriptions', 'glossary_id', 'prescriptions.glossary_id existe');
select has_column('public', 'prescription_versions', 'glossary_id', 'prescription_versions.glossary_id existe (historique, 0029)');
select is((select usage_count from public.drug_glossary where id = '20000000-0000-0000-0000-000000000002'), 5,
  'le compteur d''une ligne validée peut changer (seule exception à la garde de 0030)');

-- ---------- Préfixe et tri ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(latin_name) from public.suggest_medications('ex')),
  array['Exemplar', 'Éxtra Démo', 'Exemplium'],
  'tri sans usage du médecin : usage global, puis alphabétique ; ni Autrum (préfixe) ni le candidat d''un confrère');
select is((select array_agg(latin_name) from public.suggest_medications('ÉXT')), array['Éxtra Démo'],
  'préfixe avec majuscules et accents');
select is((select array_agg(latin_name) from public.suggest_medications('  éxtra   DÉ ')), array['Éxtra Démo'],
  'préfixe : espaces au début, à la fin et répétés ignorés');
select is((select count(*)::int from public.suggest_medications('')), 0, 'préfixe vide : aucune suggestion');
select is((select count(*)::int from public.suggest_medications('zz')), 0, 'aucun nom ne commence ainsi : aucune suggestion');
select is((select count(*)::int from public.suggest_medications('ex', 1)), 1, 'max respecté');
select is((select count(*)::int from public.suggest_medications('%')), 0, 'un joker n''est pas interprété');

-- ---------- Lien explicite à la prescription ----------
insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day, glossary_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   '00000000-0000-0000-0000-0000000000d1', '  exemplium ', '1 cp', '{08:00}', '20000000-0000-0000-0000-000000000001');
select is((select medication from public.prescriptions where id = '10000000-0000-0000-0000-000000000001'), 'Exemplium',
  'un médecin affecté crée une prescription liée ; le nom devient celui du glossaire');
select is((select array_agg(latin_name) from public.suggest_medications('ex')),
  array['Exemplium', 'Exemplar', 'Éxtra Démo'],
  'tri : d''abord les médicaments que ce médecin prescrit');
select is((select my_usage from public.suggest_medications('exemplium')), 1, 'usage du médecin compté');
select throws_ok($$ insert into public.prescriptions (patient_id, prescribed_by, medication, dosage, times_of_day, glossary_id)
                    values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1', 'Exorbitum', '1 cp', '{08:00}',
                            '20000000-0000-0000-0000-000000000005') $$,
  '42501', null, 'le candidat d''un confrère ne peut pas être cité, même avec son identifiant');
select throws_ok($$ insert into public.prescriptions (patient_id, prescribed_by, medication, dosage, times_of_day, glossary_id)
                    values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1', 'Autrum', '1 cp', '{08:00}',
                            '20000000-0000-0000-0000-000000000001') $$,
  '22023', null, 'nom différent de la ligne choisie : refusé');
update public.prescriptions set glossary_id = '20000000-0000-0000-0000-000000000002', medication = 'Exemplar'
 where id = '10000000-0000-0000-0000-000000000001';
select is((select glossary_id from public.prescriptions where id = '10000000-0000-0000-0000-000000000001'),
  '20000000-0000-0000-0000-000000000002'::uuid, 'le médecin affecté change le lien (grant update vérifié)');
update public.prescriptions set medication = 'Nom libre' where id = '10000000-0000-0000-0000-000000000001';
select is((select glossary_id from public.prescriptions where id = '10000000-0000-0000-0000-000000000001'), null::uuid,
  'le nom change sans le lien : le lien tombe (il ne désignait plus ce médicament)');
reset role;

select is((select usage_count from public.drug_glossary where id = '20000000-0000-0000-0000-000000000001'), 1,
  'compteur global +1 à la création liée');
select is((select usage_count from public.drug_glossary where id = '20000000-0000-0000-0000-000000000002'), 6,
  'compteur global +1 au nouveau lien');
select is((select array_agg(glossary_id order by version) from public.prescription_versions
            where prescription_id = '10000000-0000-0000-0000-000000000001'),
  array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002']::uuid[],
  'les anciens liens sont archivés dans l''historique');

-- ---------- Infirmière, patient, anon ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
update public.prescriptions set glossary_id = '20000000-0000-0000-0000-000000000004', medication = 'Autrum'
 where id = '10000000-0000-0000-0000-000000000001';
select throws_ok($$ select * from public.suggest_medications('ex') $$, '42501', null, 'une infirmière n''appelle pas la fonction');
select throws_ok($$ insert into public.prescriptions (patient_id, prescribed_by, medication, dosage, times_of_day, glossary_id)
                    values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000e1', 'Autrum', '1 cp', '{08:00}',
                            '20000000-0000-0000-0000-000000000004') $$,
  '42501', null, 'une infirmière ne crée pas de prescription liée');
reset role;
select is((select glossary_id from public.prescriptions where id = '10000000-0000-0000-0000-000000000001'), null::uuid,
  'une infirmière ne change pas le lien');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select * from public.suggest_medications('ex') $$, '42501', null, 'un patient n''appelle pas la fonction');
select throws_ok($$ select public.propose_medication('Patientium') $$, '42501', null, 'un patient ne propose pas de nom');
reset role;

set local role anon;
select throws_ok($$ select * from public.suggest_medications('ex') $$, '42501', null, 'anon n''appelle pas la fonction');
reset role;

-- La fonction ne renvoie que des noms et des compteurs, jamais une donnée de patient.
select is(pg_get_function_result('public.suggest_medications(text, integer)'::regprocedure),
  'TABLE(id uuid, latin_name text, active_ingredient text, french_name text, validated boolean, my_usage integer, global_usage integer)',
  'colonnes renvoyées : noms et compteurs seulement');

-- ---------- Apprendre un nouveau nom ----------
create temporary table t_ids (k text, id uuid) on commit drop;
grant all on t_ids to authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into t_ids values ('nouv', public.propose_medication('Nouvelium'));
select is(public.propose_medication('  NOUVELIUM '), (select id from t_ids where k = 'nouv'),
  'même nom (casse, espaces) : le candidat existant est retrouvé');
select is(public.propose_medication('exemplium'), '20000000-0000-0000-0000-000000000001'::uuid,
  'nom déjà validé : la ligne validée est renvoyée, aucun candidat créé');
select is((select array_agg(latin_name || ':' || validated) from public.suggest_medications('nouv')), array['Nouvelium:false'],
  'le candidat est suggéré à son auteur, marqué non validé');
select throws_ok($$ select public.propose_medication('x') $$, '22023', null, 'nom trop court : refusé');
select throws_ok($$ select public.propose_medication('<script>') $$, '22023', null, 'caractères interdits : refusé');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.suggest_medications('nouv')), 0, 'le candidat n''apparaît pas chez un autre médecin');
reset role;

-- Limite : 50 candidats en attente par médecin (d1 en a 1 ; 49 ajoutés ici).
insert into public.drug_glossary (latin_name, source, status, created_by)
select 'Remplissage ' || n, 'Démonstration', 'candidate', '00000000-0000-0000-0000-0000000000d1' from generate_series(1, 49) n;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.propose_medication('Limitum') $$, 'P0001', null, 'au-delà de 50 candidats : refusé');
-- le médecin n'est jamais bloqué pour prescrire : le nom libre reste accepté sans lien
select lives_ok($$ insert into public.prescriptions (patient_id, prescribed_by, medication, dosage, times_of_day)
                   values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1', 'Limitum', '1 cp', '{08:00}') $$,
  'le nom libre reste possible sans lien');
-- son propre candidat peut être cité
insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day, glossary_id) values
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000d1',
   'Nouvelium', '1 cp', '{08:00}', (select id from t_ids where k = 'nouv'));
reset role;

-- ---------- Purge (administration) ----------
insert into public.drug_glossary (id, latin_name, source, status, created_by, created_at) values
  ('20000000-0000-0000-0000-000000000006', 'Oublium', 'Proposé par un médecin', 'candidate', '00000000-0000-0000-0000-0000000000d2', now() - interval '200 days');
update public.drug_glossary set created_at = now() - interval '200 days' where id = (select id from t_ids where k = 'nouv');
select is(public.purge_stale_drug_candidates(), 1, 'purge : un seul candidat ancien et non cité supprimé');
select is((select count(*)::int from public.drug_glossary where id = (select id from t_ids where k = 'nouv')), 1,
  'un candidat cité par une prescription n''est jamais purgé');
select ok(not has_function_privilege('authenticated', 'public.purge_stale_drug_candidates(interval)', 'execute'),
  'la purge n''est pas appelable par un utilisateur');

select * from finish();
rollback;
