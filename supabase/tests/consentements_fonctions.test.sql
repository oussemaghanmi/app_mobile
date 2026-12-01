-- Consentements par fonction (0034) : une ligne par patient et par fonction, date posée par la base, lecture limitée à soi,
-- aucune écriture hors de soi, aucun changement de date à la main, aucune suppression directe.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'a@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'b@t.l', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'd1@t.l', 'authenticated', 'authenticated');
update public.profiles set role = 'doctor' where id = '00000000-0000-0000-0000-0000000000d1';

select has_table('public', 'feature_consents', 'la table existe');
select ok((select relrowsecurity from pg_class where oid = 'public.feature_consents'::regclass), 'RLS activé');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;
insert into public.feature_consents (feature, enabled) values ('day_extraction', true);
select is((select enabled from public.feature_consents where feature = 'day_extraction'), true, 'A active la fonction (patient_id posé par la base)');
select ok((select changed_at from public.feature_consents where feature = 'day_extraction') > now() - interval '1 minute', 'la date est posée à l''insertion');
select throws_ok($$ insert into public.feature_consents (feature, enabled) values ('autre_fonction', true) $$, '23514', null, 'une fonction inconnue est refusée');
select throws_ok($$ insert into public.feature_consents (feature, enabled) values ('day_extraction', true) $$, '23505', null, 'une seule ligne par fonction');
select throws_ok($$ update public.feature_consents set changed_at = now() - interval '10 years' $$, '42501', null, 'la date ne se modifie pas à la main');

-- retirer le consentement change la date ; la modifier sans changer l'état ne la change pas
reset role;
-- vieillit la date (le déclencheur est suspendu pour ce seul réglage du test)
set local session_replication_role = replica;
update public.feature_consents set changed_at = now() - interval '2 days' where feature = 'day_extraction';
set local session_replication_role = origin;
set local role authenticated;
update public.feature_consents set enabled = true where feature = 'day_extraction';
select ok((select changed_at from public.feature_consents) < now() - interval '1 day', 'même état : la date ne bouge pas');
update public.feature_consents set enabled = false where feature = 'day_extraction';
select ok((select changed_at from public.feature_consents) > now() - interval '1 minute', 'retrait : la date est celle du retrait');
select throws_ok($$ delete from public.feature_consents $$, '42501', null, 'pas de suppression directe (le retrait est un changement d''état)');
reset role;

-- B ne voit ni ne change le consentement de A
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.feature_consents), 0, 'B ne voit pas la ligne de A');
update public.feature_consents set enabled = true;
reset role;
select is((select enabled from public.feature_consents where patient_id = '00000000-0000-0000-0000-00000000000a'), false, 'B ne change pas le consentement de A');

-- un soignant n'a pas de consentement de patient
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.feature_consents (feature, enabled) values ('day_extraction', true) $$, '42501', null, 'un médecin ne crée pas de consentement de patient');
reset role;

set local role anon;
select throws_ok($$ select * from public.feature_consents $$, '42501', null, 'anon : table inaccessible');
reset role;

-- le compte supprimé emporte ses lignes
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.feature_consents), 0, 'compte supprimé : consentements effacés');

select * from finish();
rollback;
