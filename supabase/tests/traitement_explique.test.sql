-- « Mon traitement expliqué » (0032, #200) : compteur propre à la fonction (sans texte, plafonné, non modifiable) et
-- noms validés du glossaire (seulement les lignes validées ; forme arabe seulement si validée). Noms INVENTÉS.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@t.l', 'authenticated', 'authenticated');

insert into public.drug_glossary (latin_name, arabic_name, arabic_kind, source, status, validated_by, validated_at) values
  ('Exemplium', 'إكزمبليوم', 'transliteration', 'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now());
insert into public.drug_glossary (latin_name, source, status, validated_by, validated_at) values
  ('Latinum', 'Démonstration', 'validated', 'Pharmacien·ne de démonstration', now());
insert into public.drug_glossary (latin_name, arabic_name, arabic_kind, source, status, created_by) values
  ('Candidatum', 'مرشح', 'transliteration', 'Proposé', 'candidate', null),
  ('Erratum', 'خطأ', 'transliteration', 'Démonstration', 'rejected', null);

-- ---------- Compteur ----------
select has_table('public', 'treatment_explanation_usage', 'la table du compteur existe');
select ok((select relrowsecurity from pg_class where oid = 'public.treatment_explanation_usage'::regclass), 'RLS activé');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'treatment_explanation_usage'
      and data_type in ('text', 'character varying', 'jsonb', 'json')),
  0, 'aucune colonne de texte : la question n''est jamais stockée');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select is(public.consume_treatment_explanation_quota(), 19, 'premier appel : 19 restants (plafond par défaut : 20)');
select is((select min(r) from (select public.consume_treatment_explanation_quota() as r from generate_series(1, 18)) s), 1,
  '18 appels de plus : 1 restant');
select is(public.consume_treatment_explanation_quota(), 0, '20e appel : 0 restant');
select is(public.consume_treatment_explanation_quota(), -1, '21e appel : refusé');
select is((select calls from public.treatment_explanation_usage), 20, 'le compteur reste plafonné');
select throws_ok($$ update public.treatment_explanation_usage set calls = 0 $$, '42501', null, 'remise à zéro impossible');
select throws_ok($$ select public.consume_treatment_explanation_quota(0) $$, '22023', null, 'plafond 0 refusé');
select throws_ok($$ select public.consume_treatment_explanation_quota(51) $$, '22023', null, 'plafond au-dessus de 50 refusé');
select is((select count(*)::int from public.day_extraction_usage), 0, 'indépendant du compteur de « Dites votre journée »');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.treatment_explanation_usage), 0, 'B ne voit pas la consommation de A');
reset role;

set local role anon;
select throws_ok($$ select public.consume_treatment_explanation_quota() $$, '42501', null, 'anon : compteur inaccessible');
select throws_ok($$ select * from public.glossary_names('Exemplium') $$, '42501', null, 'anon : glossary_names inaccessible');
reset role;

-- ---------- Noms validés ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select is((select latin_name from public.glossary_names('  EXEMPLIUM ')), 'Exemplium', 'nom latin retrouvé sans tenir compte de la casse ni des espaces');
select is((select arabic_name from public.glossary_names('Exemplium')), 'إكزمبليوم', 'forme arabe validée renvoyée');
select is((select arabic_name from public.glossary_names('Latinum')), null, 'sans forme arabe validée : null, jamais inventée');
select is((select count(*)::int from public.glossary_names('Candidatum')), 0, 'un candidat n''est pas renvoyé');
select is((select count(*)::int from public.glossary_names('Erratum')), 0, 'une ligne rejetée n''est pas renvoyée');
reset role;

select * from finish();
rollback;
