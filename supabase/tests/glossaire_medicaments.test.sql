-- Glossaire validé des noms de médicaments (0029, #210) : lecture limitée aux lignes validées (et aux candidats de leur
-- auteur), aucune écriture par un utilisateur, lignes validées non modifiables sur place, compte de l'auteur supprimable.
-- Tous les noms de médicaments ci-dessous sont INVENTÉS (démonstration).
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'd1@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@t.l', 'authenticated', 'authenticated');
update public.profiles set role = 'doctor' where id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d2');

insert into public.drug_glossary (id, latin_name, source, status, validated_by, validated_at) values
  ('20000000-0000-0000-0000-000000000001', 'Exemplium', 'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now());
insert into public.drug_glossary (id, latin_name, source, status, created_by) values
  ('20000000-0000-0000-0000-000000000002', 'Candidatum', 'Proposé par un médecin', 'candidate', '00000000-0000-0000-0000-0000000000d1'),
  ('20000000-0000-0000-0000-000000000003', 'Erratum', 'Démonstration', 'rejected', null);

select has_table('public', 'drug_glossary', 'la table du glossaire existe');
select ok((select relrowsecurity from pg_class where oid = 'public.drug_glossary'::regclass), 'RLS activé');

-- ---------- Clé normalisée, calculée par la base ----------
insert into public.drug_glossary (id, latin_name, source) values
  ('20000000-0000-0000-0000-000000000009', '  Évalène   DÉMO ', 'Démonstration');
select is((select name_key from public.drug_glossary where id = '20000000-0000-0000-0000-000000000009'),
  'evalene demo', 'clé : minuscules, sans accents, espaces réduits');
delete from public.drug_glossary where id = '20000000-0000-0000-0000-000000000009';

-- ---------- Qui lit ? ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(latin_name order by latin_name) from public.drug_glossary), array['Exemplium'],
  'un patient ne lit que les lignes validées');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(latin_name order by latin_name) from public.drug_glossary), array['Candidatum', 'Exemplium'],
  'le médecin auteur lit les lignes validées et son candidat');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
set local role authenticated;
select is((select array_agg(latin_name order by latin_name) from public.drug_glossary), array['Exemplium'],
  'un autre médecin ne lit pas le candidat d''un confrère');
reset role;

-- ---------- Aucune écriture par un utilisateur ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.drug_glossary (latin_name, source) values ('Pirate', 'x') $$, '42501', null,
  'le médecin ne crée pas de ligne directement');
select throws_ok($$ update public.drug_glossary set status = 'validated', validated_by = 'moi', validated_at = now()
                    where latin_name = 'Candidatum' $$, '42501', null, 'le médecin ne valide pas son propre candidat');
select throws_ok($$ delete from public.drug_glossary $$, '42501', null, 'ni ne supprime');
reset role;

set local role anon;
select throws_ok($$ select * from public.drug_glossary $$, '42501', null, 'anon ne lit rien');
reset role;

-- ---------- Contraintes ----------
select throws_ok($$ insert into public.drug_glossary (latin_name, source, status, validated_by, validated_at)
                    values ('Exemplium', 'Autre', 'validated', 'X', now()) $$, '23505', null,
  'deux lignes validées avec la même clé : refusé');
select throws_ok($$ insert into public.drug_glossary (latin_name, source, arabic_name) values ('Arabum', 'Démonstration', 'اسم') $$,
  '23514', null, 'forme arabe sans son type : refusé');
select throws_ok($$ insert into public.drug_glossary (latin_name, source, arabic_name, arabic_kind) values ('Arabum', 'Démonstration', 'اسم', 'invente') $$,
  '23514', null, 'type de forme arabe inconnu : refusé');
select lives_ok($$ insert into public.drug_glossary (latin_name, source, arabic_name, arabic_kind) values ('Arabum', 'Démonstration', 'اسم', 'transliteration') $$,
  'forme arabe avec son type : accepté');
select throws_ok($$ insert into public.drug_glossary (latin_name, source) values ('Sansource', '   ') $$, '23514', null, 'source vide : refusée');
select throws_ok($$ insert into public.drug_glossary (latin_name, source, status) values ('Sansvalideur', 'Démonstration', 'validated') $$,
  '23514', null, 'ligne validée sans validateur : refusée');
select throws_ok($$ insert into public.drug_glossary (latin_name, source, source_url) values ('Lien', 'Démonstration', 'javascript:alert(1)') $$,
  '23514', null, 'lien source qui n''est pas http(s) : refusé');
select throws_ok($$ insert into public.drug_glossary (latin_name, source, created_by) values ('Candidatum', 'Autre', '00000000-0000-0000-0000-0000000000d1') $$,
  '23505', null, 'même candidat deux fois pour un médecin : refusé');

-- ---------- Une ligne validée ne change pas sur place ----------
select throws_ok($$ update public.drug_glossary set latin_name = 'Autre' where id = '20000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'modifier le nom d''une ligne validée : refusé');
select throws_ok($$ update public.drug_glossary set arabic_name = 'اسم', arabic_kind = 'transliteration' where id = '20000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'ajouter une forme arabe à une ligne validée : refusé (nouvelle ligne à créer)');
select throws_ok($$ delete from public.drug_glossary where id = '20000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'supprimer une ligne validée : refusé');
select throws_ok($$ update public.drug_glossary set status = 'validated', validated_by = 'X', validated_at = now()
                    where id = '20000000-0000-0000-0000-000000000003' $$, 'P0001', null,
  'une ligne rejetée ne redevient pas validée');

-- Remplacement : nouvelle ligne validée avec la forme arabe, l'ancienne devient « superseded »
update public.drug_glossary set status = 'superseded' where id = '20000000-0000-0000-0000-000000000001';
insert into public.drug_glossary (id, latin_name, arabic_name, arabic_kind, source, status, validated_by, validated_at) values
  ('20000000-0000-0000-0000-000000000004', 'Exemplium', 'اكسمبليوم', 'transliteration', 'Démonstration v2', 'validated', 'Pharmacien·ne de démonstration', now());
update public.drug_glossary set replaced_by = '20000000-0000-0000-0000-000000000004' where id = '20000000-0000-0000-0000-000000000001';
select is((select status from public.drug_glossary where id = '20000000-0000-0000-0000-000000000001'), 'superseded',
  'l''ancienne ligne est « superseded » et pointe vers la nouvelle');
select throws_ok($$ update public.drug_glossary set source = 'réécrit' where id = '20000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'une ligne remplacée ne change plus');
select throws_ok($$ update public.drug_glossary set replaced_by = '20000000-0000-0000-0000-000000000002' where id = '20000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'le lien vers la remplaçante ne se change pas une fois posé');
select throws_ok($$ update public.drug_glossary set status = 'validated' where id = '20000000-0000-0000-0000-000000000001' $$,
  'P0001', null, 'une ligne remplacée ne redevient pas validée');
select is((select count(*)::int from public.drug_glossary where name_key = 'exemplium' and status = 'validated'), 1,
  'une seule ligne validée pour ce nom');

-- Un candidat se valide (administration) : autorisé
update public.drug_glossary set status = 'validated', validated_by = 'Pharmacien·ne de démonstration', validated_at = now()
 where id = '20000000-0000-0000-0000-000000000002';
select is((select status from public.drug_glossary where id = '20000000-0000-0000-0000-000000000002'), 'validated',
  'un candidat peut être validé par l''administration');

-- ---------- Compte de l'auteur supprimé : le glossaire reste ----------
insert into public.drug_glossary (id, latin_name, source, created_by) values
  ('20000000-0000-0000-0000-000000000005', 'Candidatissimum', 'Proposé par un médecin', '00000000-0000-0000-0000-0000000000d2');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d2';
select is((select created_by from public.drug_glossary where id = '20000000-0000-0000-0000-000000000005'), null::uuid,
  'compte de l''auteur supprimé : le candidat reste, auteur à null');

-- ---------- Privilèges et export ----------
select ok(not has_function_privilege('authenticated', 'public.drug_name_key(text)', 'execute'),
  'drug_name_key n''est pas appelable par un utilisateur');
select ok(not has_function_privilege('authenticated', 'public.drug_glossary_guard()', 'execute'),
  'le déclencheur de garde n''est pas appelable par un utilisateur');
select ok((select prosrc not ilike '%drug_glossary%' from pg_proc where oid = 'public.export_my_data()'::regprocedure),
  'export_my_data ne contient pas le glossaire (contenu de référence, non personnel)');

select * from finish();
rollback;
