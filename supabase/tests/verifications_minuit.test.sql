-- Vérification planifiée juste avant minuit, traitée juste après (migration 0035) : elle n'est plus ratée.
-- open_scheduled_checkins_at(p_now) fixe l'heure : le test ne dépend pas de l'heure à laquelle il tourne.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000135a1', 'minuit@t.local', 'authenticated', 'authenticated');
insert into public.checkin_settings (patient_id, enabled, check_time, response_minutes) values
  ('00000000-0000-0000-0000-0000000135a1', true, '23:55', 15);

select is(public.open_scheduled_checkins_at('2026-12-10 00:05 Africa/Tunis'), 1,
  'prévue à 23:55, traitée à 00:05 : la vérification de la veille est créée');
select is((select sent_at from public.pending_checkins where patient_id = '00000000-0000-0000-0000-0000000135a1'),
  '2026-12-09 23:55 Africa/Tunis'::timestamptz, 'elle porte le moment de la veille');
select is(public.open_scheduled_checkins_at('2026-12-10 00:06 Africa/Tunis'), 0, 'pas de doublon au passage suivant');

update public.pending_checkins set status = 'ok', answered_at = '2026-12-10 00:07 Africa/Tunis'
 where patient_id = '00000000-0000-0000-0000-0000000135a1';
select is(public.open_scheduled_checkins_at('2026-12-10 00:08 Africa/Tunis'), 0, 'répondue : pas de nouvelle pour le même moment');
select is(public.open_scheduled_checkins_at('2026-12-10 23:56 Africa/Tunis'), 1, 'le soir même : la vérification du jour est créée');
select is(public.open_scheduled_checkins_at('2026-12-12 00:30 Africa/Tunis'), 0, 'hors du délai de réponse : rien');

select ok(not has_function_privilege('service_role', 'public.open_scheduled_checkins_at(timestamptz)', 'execute'),
  'la fonction à heure donnée n''est accordée à personne');
select ok(not has_function_privilege('authenticated', 'public.open_scheduled_checkins_at(timestamptz)', 'execute'),
  'ni aux utilisateurs connectés');
select ok(has_function_privilege('service_role', 'public.open_scheduled_checkins()', 'execute'),
  'open_scheduled_checkins() reste réservée à service_role');

select * from finish();
rollback;
