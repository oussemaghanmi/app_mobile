-- Compteur quotidien de « Dites votre journée » (0031, #196) : propre à la fonction, plafonné, sans texte, non modifiable.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'c@t.l', 'authenticated', 'authenticated');

select has_table('public', 'day_extraction_usage', 'la table du compteur existe');
select ok((select relrowsecurity from pg_class where oid = 'public.day_extraction_usage'::regclass), 'RLS activé');
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and table_name = 'day_extraction_usage'
      and data_type in ('text', 'character varying', 'jsonb', 'json')),
  0, 'aucune colonne de texte : la phrase dictée n''est jamais stockée');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
select is(public.consume_day_extraction_quota(), 19, 'premier appel : 19 restants (plafond par défaut : 20)');
select is((select min(r) from (select public.consume_day_extraction_quota() as r from generate_series(1, 18)) s), 1,
  '18 appels de plus : 1 restant');
select is(public.consume_day_extraction_quota(), 0, '20e appel : 0 restant');
select is(public.consume_day_extraction_quota(), -1, '21e appel : refusé');
select is((select calls from public.day_extraction_usage), 20, 'le compteur reste plafonné');
select throws_ok($$ update public.day_extraction_usage set calls = 0 $$, '42501', null, 'remise à zéro impossible');
select throws_ok($$ insert into public.day_extraction_usage (user_id, day, calls) values (auth.uid(), current_date - 1, 0) $$,
  '42501', null, 'insertion directe impossible');
select throws_ok($$ select public.consume_day_extraction_quota(0) $$, '22023', null, 'plafond 0 refusé');
select throws_ok($$ select public.consume_day_extraction_quota(51) $$, '22023', null, 'plafond au-dessus de 50 refusé');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.day_extraction_usage), 0, 'B ne voit pas la consommation de A');
reset role;

set local role anon;
select throws_ok($$ select public.consume_day_extraction_quota() $$, '42501', null, 'anon ne peut pas appeler la fonction');
reset role;

-- Supprimer le compte de A efface son compteur.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.day_extraction_usage where user_id = '00000000-0000-0000-0000-00000000000a'), 0,
  'compte supprimé : compteur effacé');

select * from finish();
rollback;
