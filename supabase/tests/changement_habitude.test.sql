-- « Changement par rapport à votre habitude » (#165, migration 0021, ADR-0019), sur données SIMULÉES.
-- Comprend un petit banc d'évaluation hors ligne : nombre de fausses alertes sur une série stable bruitée.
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

-- S : série stable bruitée ; H : même habitude puis hausse nette de la douleur et baisse de l'observance ;
-- C : historique court ; D : médecin affecté à H
select tests.create_user('00000000-0000-0000-0000-0000000165a1', 'patient', 'habS');
select tests.create_user('00000000-0000-0000-0000-0000000165b1', 'patient', 'habH');
select tests.create_user('00000000-0000-0000-0000-0000000165c1', 'patient', 'habC');
select tests.create_user('00000000-0000-0000-0000-0000000165d1', 'doctor', 'habD');
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-0000000165b1', '00000000-0000-0000-0000-0000000165d1');
insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day) values
  ('16500000-0000-0000-0000-0000000165b1', '00000000-0000-0000-0000-0000000165b1',
   '00000000-0000-0000-0000-0000000165d1', 'MedH', '1 cp', '{08:00}');

-- Jour de référence fixe : le 2026-11-20 (midi, heure de Tunis). 90 jours d'historique pour S.
select setseed(0.42);
insert into public.symptom_logs (patient_id, logged_at, pain_level, stools_per_day)
select '00000000-0000-0000-0000-0000000165a1',
       ('2026-11-20 12:00'::timestamp - make_interval(days => g)) at time zone 'Africa/Tunis',
       3 + floor(random() * 3)::int - 1,           -- 2, 3 ou 4
       2 + floor(random() * 3)::int - 1            -- 1, 2 ou 3
  from generate_series(0, 89) g;
insert into public.mood_logs (patient_id, day, mood)
select '00000000-0000-0000-0000-0000000165a1', date '2026-11-20' - g, 3 + floor(random() * 2)::int
  from generate_series(0, 89) g;

-- H : même habitude pendant 28 jours, puis 5 derniers jours de douleur forte et de prises oubliées
insert into public.symptom_logs (patient_id, logged_at, pain_level, stools_per_day)
select '00000000-0000-0000-0000-0000000165b1',
       ('2026-11-20 12:00'::timestamp - make_interval(days => g)) at time zone 'Africa/Tunis',
       case when g < 5 then 8 else 3 + floor(random() * 3)::int - 1 end,
       2
  from generate_series(0, 32) g;
insert into public.medication_intakes (prescription_id, patient_id, scheduled_at, status, taken_at)
select '16500000-0000-0000-0000-0000000165b1', '00000000-0000-0000-0000-0000000165b1',
       ('2026-11-20 08:00'::timestamp - make_interval(days => g)) at time zone 'Africa/Tunis',
       (case when g < 5 then 'pending' else 'taken' end)::public.intake_status,
       case when g < 5 then null else now() end
  from generate_series(0, 32) g;

-- C : seulement 10 jours
insert into public.symptom_logs (patient_id, logged_at, pain_level)
select '00000000-0000-0000-0000-0000000165c1',
       ('2026-11-20 12:00'::timestamp - make_interval(days => g)) at time zone 'Africa/Tunis', 9
  from generate_series(0, 9) g;

-- ---------- Contrat ----------
select is((select prosecdef from pg_proc where oid = 'public.my_habit_changes(date,numeric)'::regprocedure), false,
  'security invoker (le RLS reste la barrière)');
select ok((select prosrc not ilike '%private_journal%' from pg_proc where oid = 'public.my_habit_changes(date,numeric)'::regprocedure),
  'ne lit jamais le journal privé');
select ok(not has_function_privilege('anon', 'public.my_habit_changes(date,numeric)', 'execute'), 'anon : pas d''exécution');

-- ---------- Série stable : aucun signal ----------
select tests.login_as('00000000-0000-0000-0000-0000000165a1');
select is((select count(*)::int from public.my_habit_changes('2026-11-20')), 3,
  'S : douleur, selles et humeur calculées (historique suffisant ; aucune prise : pas d''observance)');
select is((select count(*)::int from public.my_habit_changes('2026-11-20') where is_signal), 0, 'S : aucun signal');
-- Banc d'évaluation : 56 jours glissants (8 semaines) sur la série stable
select is(
  (select count(*)::int from generate_series(0, 55) k, public.my_habit_changes(date '2026-11-20' - k) c where c.is_signal),
  0, 'banc : 0 fausse alerte sur 8 semaines de série stable bruitée (seuil 2,5)');
select tests.logout();

-- ---------- Hausse nette : signal, avec les variables en cause ----------
select tests.login_as('00000000-0000-0000-0000-0000000165b1');
select is((select direction from public.my_habit_changes('2026-11-20') where variable = 'pain' and is_signal), 'higher',
  'H : douleur plus élevée que d''habitude');
select is((select direction from public.my_habit_changes('2026-11-20') where variable = 'adherence' and is_signal), 'lower',
  'H : observance plus basse que d''habitude');
select is((select recent_median from public.my_habit_changes('2026-11-20') where variable = 'pain'), 8.00::numeric,
  'H : médiane récente exposée pour l''explication');
select ok((select not is_signal from public.my_habit_changes('2026-11-20') where variable = 'stools'),
  'H : selles inchangées, pas de signal');
select is((select variable from public.my_habit_changes('2026-11-20') limit 1), 'adherence',
  'les variables sont triées par écart décroissant');
select is((select count(*)::int from public.my_habit_changes('2026-11-20', 1000) where is_signal), 0,
  'le seuil statistique est un paramètre');
select tests.logout();

-- ---------- Historique court : silence ----------
select tests.login_as('00000000-0000-0000-0000-0000000165c1');
select is((select count(*)::int from public.my_habit_changes('2026-11-20')), 0, 'C : historique trop court, rien du tout');
select tests.logout();

-- ---------- Chacun ne voit que ses propres données ----------
select tests.login_as('00000000-0000-0000-0000-0000000165d1');
select is((select count(*)::int from public.my_habit_changes('2026-11-20')), 0,
  'un médecin n''obtient pas les calculs de ses patients par cette fonction (seulement les siens)');
select tests.logout();

select * from finish();
rollback;
