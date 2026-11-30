-- Base documentaire des notices (#199, migration 0028) sur des documents de DÉMONSTRATION inventés :
-- « Démonstramol » n'est pas un vrai médicament. Aucun vrai texte de notice avant la décision #198.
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
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, service_role;

select tests.create_user('00000000-0000-0000-0000-0000000199a1', 'patient', 'docP');
select tests.create_user('00000000-0000-0000-0000-0000000199d1', 'doctor', 'docD');

-- ---------- Contrat ----------
select ok(exists (select 1 from pg_ts_config where cfgname = 'french'),
  'la configuration plein texte « french » existe (vérifiée, pas supposée)');
select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.drug_documents'::regclass, 'public.drug_document_passages'::regclass, 'public.medication_aliases'::regclass)),
  'RLS sur les trois tables');
select ok((select prosrc not ilike '%private_journal%' and prosrc not ilike '%patient%'
             from pg_proc where oid = 'public.ingest_drug_document(text,text,text,text,text,date,text,jsonb)'::regprocedure),
  'ingestion sans aucune donnée de patient');

-- ---------- Ingestion (service_role), deux versions ----------
set local role service_role;
insert into ids select 'v1', public.ingest_drug_document(
  'Démonstramol', 'Démonstramol — DÉMONSTRATION, pas un vrai médicament', 'fr', 'Document inventé pour les tests', null,
  '2024-01-01', 'Équipe de démonstration',
  '[{"section": "Qu''est-ce que Démonstramol et dans quel cas est-il utilisé", "body": "DÉMONSTRATION. Démonstramol est un médicament imaginaire utilisé pour vérifier la recherche de passages dans la maladie de Crohn."},
    {"section": "Quelles sont les informations à connaître avant de prendre Démonstramol", "body": "DÉMONSTRATION. Prévenez votre médecin en cas de grossesse, d''allaitement ou d''autre traitement en cours."},
    {"section": "Comment prendre Démonstramol", "body": "DÉMONSTRATION. Respectez toujours la prescription de votre médecin. En cas d''oubli, demandez conseil à votre médecin ou à votre pharmacien."},
    {"section": "Quels sont les effets indésirables éventuels", "body": "DÉMONSTRATION. Comme tous les médicaments, celui-ci peut provoquer des effets indésirables : nausées, maux de tête. Signalez-les à votre médecin."},
    {"section": "Comment conserver Démonstramol", "body": "DÉMONSTRATION. Conserver à l''abri de la chaleur et de l''humidité, hors de la vue et de la portée des enfants."}]'::jsonb);
insert into ids select 'v2', public.ingest_drug_document(
  'démonstramol ', 'Démonstramol — DÉMONSTRATION, version 2', 'fr', 'Document inventé pour les tests', null,
  '2025-06-01', 'Équipe de démonstration',
  '[{"section": "Qu''est-ce que Démonstramol et dans quel cas est-il utilisé", "body": "DÉMONSTRATION, version 2. Médicament imaginaire."},
    {"section": "Quels sont les effets indésirables éventuels", "body": "DÉMONSTRATION, version 2. Fatigue possible."}]'::jsonb);
select throws_ok($$ select public.ingest_drug_document('X', 'X', 'fr', '', null, '2025-01-01', 'Équipe', '[{"section":"a","body":"b"}]') $$,
  'P0001', 'source_missing', 'document sans source refusé');
select throws_ok($$ select public.ingest_drug_document('X', 'X', 'fr', 'Source', null, null, 'Équipe', '[{"section":"a","body":"b"}]') $$,
  'P0001', 'date_missing', 'document sans date refusé');
select throws_ok($$ select public.ingest_drug_document('X', 'X', 'fr', 'Source', null, '2025-01-01', '', '[{"section":"a","body":"b"}]') $$,
  'P0001', 'validator_missing', 'document sans validateur refusé');
insert into public.medication_aliases (alias_key, medication_key, validated_by) values
  ('démonstramol 500 mg', 'démonstramol', 'Équipe de démonstration');
reset role;

-- Brouillon (inséré hors ingestion) : invisible
insert into public.drug_documents (id, medication_key, title, source, document_date, version)
values ('19900000-0000-0000-0000-0000000000d1', 'brouillonine', 'Brouillon', 'Source', '2025-01-01', 1);

select is((select version || '/' || status from public.drug_documents where id = (select id from ids where name = 'v1')),
  '1/superseded', 'v1 remplacée...');
select is((select version || '/' || status from public.drug_documents where id = (select id from ids where name = 'v2')),
  '2/validated', '... par v2 validée');
select is((select count(*)::int from public.drug_document_passages where document_id = (select id from ids where name = 'v1')), 5,
  'les passages de v1 sont conservés');

-- ---------- Immuabilité ----------
select throws_ok($$ update public.drug_document_passages set body = 'modifié' where document_id = (select id from ids where name = 'v1') $$,
  'P0001', null, 'un passage publié ne se modifie pas (même en superutilisateur)');
select throws_ok($$ delete from public.drug_document_passages where document_id = (select id from ids where name = 'v2') $$,
  'P0001', null, 'un passage publié ne se supprime pas');
select throws_ok($$ delete from public.drug_documents where id = (select id from ids where name = 'v1') $$,
  'P0001', null, 'un document publié ne se supprime pas');
select throws_ok($$ update public.drug_documents set title = 'autre' where id = (select id from ids where name = 'v2') $$,
  'P0001', null, 'le contenu d''un document publié ne change pas');
select throws_ok($$ update public.drug_documents set status = 'validated' where id = (select id from ids where name = 'v1') $$,
  'P0001', null, 'une version remplacée ne redevient pas valide');
select throws_ok($$ insert into public.drug_document_passages (document_id, seq, section, body)
                   values ((select id from ids where name = 'v2'), 9, 'ajout', 'ajout') $$,
  'P0001', null, 'aucun passage ajouté à un document publié');

-- ---------- Lecture ----------
select tests.login_as('00000000-0000-0000-0000-0000000199a1');
select is((select count(*)::int from public.drug_documents), 2, 'patient : les deux versions publiées, pas le brouillon');
select is((select count(*)::int from public.drug_document_passages), 7, 'patient : les passages publiés');
select throws_ok($$ insert into public.medication_aliases (alias_key, medication_key, validated_by) values ('x', 'x', 'moi') $$,
  '42501', null, 'patient : aucune écriture');
select throws_ok($$ select public.ingest_drug_document('X', 'X', 'fr', 'S', null, '2025-01-01', 'V', '[{"section":"a","body":"b"}]') $$,
  '42501', null, 'patient : pas d''ingestion');

-- document_for : correspondance explicite et version selon la date
select is((select count(*)::int from public.document_for('Démonstramol 1000 mg', '2026-01-01')), 0,
  'nom sans correspondance validée : aucun document (jamais de rapprochement approximatif)');
select is((select version || '/' || is_exact from public.document_for('Démonstramol 500 mg', '2023-06-01')), '1/false',
  'avant la première version : la plus ancienne, signalée comme non exacte');
select is((select version || '/' || is_exact from public.document_for('Démonstramol 500 mg', '2024-09-01')), '1/true',
  'entre les deux : v1, l''ancienne notice de l''époque');
select is((select version || '/' || is_exact from public.document_for('  DÉMONSTRAMOL   500 MG', '2026-01-01')), '2/true',
  'après : v2 (casse et espaces normalisés)');

-- search_passages
select is((select section from public.search_passages((select id from ids where name = 'v1'), 'effets indésirables') limit 1),
  'Quels sont les effets indésirables éventuels', 'recherche plein texte : la bonne rubrique en premier');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000199d1');
select is((select count(*)::int from public.drug_documents), 2, 'médecin : les versions publiées');
select tests.logout();

set local role anon;
select throws_ok($$ select count(*) from public.drug_documents $$, '42501', null, 'anon refusé (table)');
select throws_ok($$ select * from public.document_for('Démonstramol 500 mg') $$, '42501', null, 'anon refusé (fonction)');
reset role;

-- ---------- Banc de comparaison des méthodes (questions de DÉMONSTRATION, v1) ----------
-- (1) toute la notice (5 passages) : la bonne rubrique y est toujours, au prix de tout le texte ;
-- (2) plein texte « french », 3 premiers passages. Mesure : la rubrique attendue est-elle parmi les passages fournis ?
create temp table banc (question text, attendu integer);
insert into banc values
  ('effets indésirables', 4), ('nausées', 4), ('mal de tête', 4), ('comment conserver', 5), ('chaleur', 5),
  ('enfants', 5), ('oubli', 3), ('j''ai oublié une prise', 3), ('grossesse', 2), ('allaitement', 2),
  ('à quoi sert ce médicament', 1), ('dans quel cas est-il utilisé', 1);
create temp table banc_res as
select b.question, b.attendu,
       exists (select 1 from public.search_passages((select id from ids where name = 'v1'), b.question, 3) s
               where s.seq = b.attendu) as trouve
  from banc b;
select diag('banc plein texte : ' || count(*) filter (where trouve) || '/' || count(*) || ' questions trouvées dans les 3 premiers passages ; manquées : '
            || coalesce(string_agg(question, ' | ') filter (where not trouve), 'aucune')) from banc_res;
select cmp_ok((select (count(*) filter (where trouve))::int from banc_res), '>=', 1, 'banc : mesure effectuée');

select * from finish();
rollback;
