-- « Mes mini-expériences » (#174, migration 0024, ADR-0019), sur données SIMULÉES.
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

-- E : effet net de l'habitude ; N : aucun effet ; C : trop peu de saisies ; T : tiers ; D : médecin affecté à E
select tests.create_user('00000000-0000-0000-0000-0000000174a1', 'patient', 'n1E');
select tests.create_user('00000000-0000-0000-0000-0000000174b1', 'patient', 'n1N');
select tests.create_user('00000000-0000-0000-0000-0000000174c1', 'patient', 'n1C');
select tests.create_user('00000000-0000-0000-0000-0000000174e1', 'patient', 'n1T');
select tests.create_user('00000000-0000-0000-0000-0000000174d1', 'doctor', 'n1D');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000174a1', '00000000-0000-0000-0000-0000000174d1');

-- Expériences à calendrier FIXÉ (ABBA), insérées en superutilisateur pour des tests déterministes :
-- 4 périodes de 7 jours à partir du 2026-10-01, un jour de lavage par période.
insert into public.n1_experiments (id, patient_id, habit, outcome, start_date, period_days, schedule) values
  ('17400000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000174a1', 'daily_walk', 'pain', '2026-10-01', 7, '{A,B,B,A}'),
  ('17400000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000174b1', 'breathing', 'pain', '2026-10-01', 7, '{A,B,B,A}'),
  ('17400000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000174c1', 'hydration', 'mood', '2026-10-01', 7, '{A,B,B,A}');

select setseed(0.17);
-- E : douleur autour de 2 AVEC l'habitude (périodes 0 et 3), autour de 6 SANS (périodes 1 et 2)
insert into public.symptom_logs (patient_id, logged_at, pain_level)
select '00000000-0000-0000-0000-0000000174a1',
       ((date '2026-10-01' + g) + time '12:00') at time zone 'Africa/Tunis',
       case when g / 7 in (0, 3) then 2 else 6 end + floor(random() * 3)::int - 1
  from generate_series(0, 27) g;
-- N : même bruit, aucun effet
insert into public.symptom_logs (patient_id, logged_at, pain_level)
select '00000000-0000-0000-0000-0000000174b1',
       ((date '2026-10-01' + g) + time '12:00') at time zone 'Africa/Tunis',
       4 + floor(random() * 3)::int - 1
  from generate_series(0, 27) g;
-- C : 3 jours d'humeur seulement
insert into public.mood_logs (patient_id, day, mood)
select '00000000-0000-0000-0000-0000000174c1', date '2026-10-02' + g, 3 from generate_series(0, 2) g;

select is((select relrowsecurity from pg_class where oid = 'public.n1_experiments'::regclass), true, 'RLS activé');
select ok((select prosrc not ilike '%private_journal%' from pg_proc where oid = 'public.n1_experiment_result(uuid,date)'::regprocedure),
  'ne lit jamais le journal privé');
select is(round(public.n1_normal_cdf(0)::numeric, 4), 0.5000, 'Φ(0) = 0,5');
select is(round(public.n1_normal_cdf(1.959964)::numeric, 3), 0.975, 'Φ(1,96) = 0,975');
select is(round(public.n1_normal_cdf(-1.281552)::numeric, 3), 0.100, 'Φ(-1,28) = 0,1');

-- ---------- Création ----------
select tests.login_as('00000000-0000-0000-0000-0000000174e1');
select lives_ok($$ select public.create_n1_experiment('sleep_routine', 'mood', '2026-12-01', 7, 3) $$, 'T crée une expérience');
select ok((select cardinality(schedule) = 6
              and (select count(*) from unnest(schedule) s where s = 'A') = 3
              and schedule[1] <> schedule[2] and schedule[3] <> schedule[4] and schedule[5] <> schedule[6]
             from public.n1_experiments),
  'calendrier par blocs équilibrés : autant de périodes avec que sans, chaque bloc AB ou BA');
select throws_ok($$ select public.create_n1_experiment('medication_dose', 'pain') $$, '23514', null,
  'une habitude hors de la liste (médicament) est refusée');
select throws_ok($$ select public.create_n1_experiment('diet', 'pain') $$, '23514', null,
  'l''alimentation n''est pas proposée (accord du médecin nécessaire)');
select throws_ok($$ insert into public.n1_experiments (habit, outcome, start_date, schedule) values ('breathing', 'pain', current_date, '{A,B}') $$,
  '42501', null, 'insertion directe refusée (le calendrier est tiré par la base)');
select throws_ok($$ update public.n1_experiments set schedule = '{A,A}' $$, '42501', null, 'le calendrier ne se modifie pas');
select lives_ok($$ update public.n1_experiments set status = 'stopped' $$, 'T arrête son expérience');
select is((select count(*)::int from public.n1_experiments), 1, 'T ne voit que la sienne');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000174d1');
select throws_ok($$ select public.create_n1_experiment('daily_walk', 'pain') $$, '42501', null, 'un médecin ne crée pas d''expérience');
select is((select count(*)::int from public.n1_experiments), 0, 'le médecin affecté ne voit pas le laboratoire personnel de E');
select tests.logout();

-- ---------- Résultats ----------
select tests.login_as('00000000-0000-0000-0000-0000000174a1');
select is((select n_with || '/' || n_without from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e1', '2026-12-31')),
  '12/12', 'E : 12 jours analysés de chaque côté (premier jour de chaque période écarté)');
select ok((select prob_better >= 0.99 from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e1', '2026-12-31')),
  'E : probabilité très élevée que les périodes avec la marche aient été meilleures');
select is((select verdict from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e1', '2026-12-31')), 'likely_better',
  'E : verdict « probablement mieux »');
select is((select verdict from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e1', '2026-10-09')), 'insufficient',
  'E en cours (9 jours) : pas encore assez de données de chaque côté');
select is((select count(*)::int from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e2', '2026-12-31')), 1,
  'la fonction répond pour l''expérience d''autrui...');
select is((select n_with from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e2', '2026-12-31')), 0,
  '... mais sans aucune donnée (filtre auth.uid())');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000174b1');
select is((select verdict from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e2', '2026-12-31')), 'little_difference',
  'N : aucun effet simulé → « peu de différence », dit honnêtement');
select ok((select prob_better between 0.025 and 0.975 from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e2', '2026-12-31')),
  'N : probabilité intermédiaire');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000174c1');
select is((select verdict || '/' || coalesce(prob_better::text, 'null') from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e3', '2026-12-31')),
  'insufficient/null', 'C : trop peu de saisies → aucune probabilité affichée');
select tests.logout();

-- ---------- Banc d'évaluation : 200 expériences simulées SANS effet ----------
-- Un verdict « probablement mieux » ou « probablement moins bien » y est une fausse conclusion. Attendu : ~5 %.
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-' || lpad((900000 + g)::text, 12, '0'))::uuid, 'banc' || g || '@t.local', 'authenticated', 'authenticated'
  from generate_series(1, 200) g;
insert into public.n1_experiments (patient_id, habit, outcome, start_date, period_days, schedule)
select ('00000000-0000-0000-0000-' || lpad((900000 + g)::text, 12, '0'))::uuid, 'breathing', 'pain', '2026-10-01', 7,
       case when g % 2 = 0 then '{A,B,B,A}'::text[] else '{B,A,A,B}'::text[] end
  from generate_series(1, 200) g;
select setseed(0.5);
insert into public.symptom_logs (patient_id, logged_at, pain_level)
select ('00000000-0000-0000-0000-' || lpad((900000 + g)::text, 12, '0'))::uuid,
       ((date '2026-10-01' + d) + time '12:00') at time zone 'Africa/Tunis', 4 + floor(random() * 3)::int - 1
  from generate_series(1, 200) g, generate_series(0, 27) d;
create temp table banc (verdict text);
do $$ declare i int; begin
  for i in 1..200 loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', '00000000-0000-0000-0000-' || lpad((900000 + i)::text, 12, '0'))::text, true);
    insert into banc select verdict from public.n1_experiment_result(
      (select id from public.n1_experiments where patient_id = ('00000000-0000-0000-0000-' || lpad((900000 + i)::text, 12, '0'))::uuid),
      '2026-12-31');
  end loop;
  perform set_config('request.jwt.claims', null, true);
end $$;
select cmp_ok((select count(*)::int from banc where verdict <> 'little_difference'), '<=', 16,
  'banc : au plus 8 % de fausses conclusions sur 200 expériences sans effet');
select is((select count(*)::int from banc), 200, 'banc : les 200 expériences ont un résultat');

set local role anon;
select throws_ok($$ select * from public.n1_experiment_result('17400000-0000-0000-0000-0000000000e1') $$, '42501', null, 'anon refusé');
reset role;

select * from finish();
rollback;
