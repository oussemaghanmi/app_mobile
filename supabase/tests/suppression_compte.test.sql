-- Tests de public.delete_my_account() : la suppression du compte d'une patiente efface toutes ses données
-- (cascades depuis auth.users) et uniquement les siennes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

create schema if not exists tests;
create or replace function tests.create_user(p_id uuid, p_role public.app_role, p_name text)
returns void language plpgsql as $$
begin
  insert into auth.users (id, email, aud, role)
  values (p_id, p_name || '@test.local', 'authenticated', 'authenticated');
  update public.profiles set role = p_role, first_name = p_name, last_name = 'Test' where id = p_id;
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
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- A : patiente qui supprime son compte ; B : autre patiente ; médecin affecté à A et B ; infirmière affectée à A
select tests.create_user('00000000-0000-0000-0000-00000000aaa1', 'patient', 'supprA');
select tests.create_user('00000000-0000-0000-0000-00000000bbb1', 'patient', 'supprB');
select tests.create_user('00000000-0000-0000-0000-00000000ddd1', 'doctor', 'supprDoc');
select tests.create_user('00000000-0000-0000-0000-00000000eee1', 'nurse', 'supprNurse');

-- Une ligne au moins par table pour A, et des données pour B (inséré en superutilisateur)
insert into public.care_assignments (patient_id, professional_id) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000ddd1'),
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000eee1'),
  ('00000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000ddd1');
-- nom de médicament INVENTÉ (démonstration), lié au glossaire chez A (0033, #211)
insert into public.drug_glossary (id, latin_name, source, status, validated_by, validated_at) values
  ('20000000-0000-0000-0000-00000000aaa1', 'MedA', 'Démonstration', 'validated', 'Démonstration', now());
insert into public.prescriptions (id, patient_id, prescribed_by, medication, dosage, times_of_day, glossary_id) values
  ('30000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000aaa1',
   '00000000-0000-0000-0000-00000000ddd1', 'MedA', '1 cp', '{08:00}', '20000000-0000-0000-0000-00000000aaa1'),
  ('30000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000bbb1',
   '00000000-0000-0000-0000-00000000ddd1', 'MedB', '1 cp', '{08:00}', null);
-- une modification chez A et chez B : une version archivée chacune (0027)
update public.prescriptions set dosage = '2 cp' where id in ('30000000-0000-0000-0000-00000000aaa1', '30000000-0000-0000-0000-00000000bbb1');
insert into public.day_extraction_usage (user_id, day, calls) values
  ('00000000-0000-0000-0000-00000000aaa1', current_date, 3), ('00000000-0000-0000-0000-00000000bbb1', current_date, 5);
insert into public.treatment_explanation_usage (user_id, day, calls) values
  ('00000000-0000-0000-0000-00000000aaa1', current_date, 2), ('00000000-0000-0000-0000-00000000bbb1', current_date, 7);
insert into public.feature_consents (patient_id, feature, enabled) values
  ('00000000-0000-0000-0000-00000000aaa1', 'day_extraction', true), ('00000000-0000-0000-0000-00000000bbb1', 'day_extraction', true);
insert into public.medication_intakes (prescription_id, patient_id, scheduled_at) values
  ('30000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000aaa1', now()),
  ('30000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000bbb1', now());
insert into public.mood_logs (patient_id, mood) values
  ('00000000-0000-0000-0000-00000000aaa1', 3), ('00000000-0000-0000-0000-00000000bbb1', 4);
insert into public.symptom_logs (patient_id, pain_level) values
  ('00000000-0000-0000-0000-00000000aaa1', 5), ('00000000-0000-0000-0000-00000000bbb1', 2);
insert into public.private_journal (patient_id, content) values
  ('00000000-0000-0000-0000-00000000aaa1', 'journal A'), ('00000000-0000-0000-0000-00000000bbb1', 'journal B');
insert into public.nursing_notes (patient_id, nurse_id, content) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000eee1', 'observation A');
insert into public.appointments (patient_id, professional_id, starts_at) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000ddd1', now() + interval '2 days'),
  ('00000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000ddd1', now() + interval '2 days');
insert into public.community_profiles (user_id, pseudonym) values
  ('00000000-0000-0000-0000-00000000aaa1', 'SupprA'), ('00000000-0000-0000-0000-00000000bbb1', 'SupprB');
insert into public.community_posts (id, author_id, content) values
  ('40000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000aaa1', 'publication A'),
  ('40000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000bbb1', 'publication B');
insert into public.community_comments (post_id, author_id, content) values
  ('40000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000aaa1', 'commentaire de A sous B'),
  ('40000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000bbb1', 'commentaire de B sous B');
insert into public.reports (reporter_id, post_id, reason) values
  ('00000000-0000-0000-0000-00000000aaa1', '40000000-0000-0000-0000-00000000bbb1', 'spam');
insert into public.chatbot_usage (user_id, day, messages) values
  ('00000000-0000-0000-0000-00000000aaa1', current_date, 3), ('00000000-0000-0000-0000-00000000bbb1', current_date, 7);
insert into public.health_measurements (patient_id, kind, value_1, value_2, unit, measured_at) values
  ('00000000-0000-0000-0000-00000000aaa1', 'blood_pressure', 120, 80, 'mmHg', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-00000000bbb1', 'blood_pressure', 130, 85, 'mmHg', now() - interval '1 hour');
-- Types personnalisés, appareils et mesures qui les utilisent (0016) : A les supprime avec son compte
insert into public.measurement_types (code, value_count, units, patient_id, label) values
  ('custom_suppr_a', 1, '{u}', '00000000-0000-0000-0000-00000000aaa1', 'perso A'),
  ('custom_suppr_b', 1, '{u}', '00000000-0000-0000-0000-00000000bbb1', 'perso B');
insert into public.health_devices (id, patient_id, display_name, connection) values
  ('50000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000aaa1', 'appareil A', 'manual'),
  ('50000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000bbb1', 'appareil B', 'manual');
insert into public.health_measurements (patient_id, kind, value_1, unit, measured_at, device_id) values
  ('00000000-0000-0000-0000-00000000aaa1', 'custom_suppr_a', 5, 'u', now() - interval '1 hour', '50000000-0000-0000-0000-00000000aaa1'),
  ('00000000-0000-0000-0000-00000000bbb1', 'custom_suppr_b', 6, 'u', now() - interval '1 hour', '50000000-0000-0000-0000-00000000bbb1');
-- Cercle de soins (0018) : B est membre du cercle de A ; A est membre du cercle de B ; l'infirmière aussi
insert into public.care_circle (patient_id, member_id) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000bbb1'),
  ('00000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000aaa1'),
  ('00000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000eee1');
insert into public.circle_invitations (patient_id, code_hash) values
  ('00000000-0000-0000-0000-00000000aaa1', repeat('a', 64));
-- Zones, événements, positions (0019) : A partage sa position pendant un SOS ; A a pris en compte un SOS de B
insert into public.safety_settings (patient_id, location_sharing_enabled) values ('00000000-0000-0000-0000-00000000aaa1', true);
insert into public.safe_zones (patient_id, name, center_lat, center_lng, radius_m, status, created_by) values
  ('00000000-0000-0000-0000-00000000aaa1', 'zone A', 36.8, 10.18, 200, 'active', '00000000-0000-0000-0000-00000000aaa1'),
  ('00000000-0000-0000-0000-00000000bbb1', 'zone B', 36.8, 10.18, 200, 'active', '00000000-0000-0000-0000-00000000bbb1');
insert into public.safety_events (id, patient_id, kind) values
  ('60000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000aaa1', 'sos'),
  ('60000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000bbb1', 'sos');
insert into public.live_locations (event_id, patient_id, lat, lng) values
  ('60000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000aaa1', 36.81, 10.19);
insert into public.safety_event_acks (event_id, member_id) values
  ('60000000-0000-0000-0000-00000000bbb1', '00000000-0000-0000-0000-00000000aaa1');
insert into public.device_enrollments (patient_id, created_by, token_hash, display_name) values
  ('00000000-0000-0000-0000-00000000aaa1', '00000000-0000-0000-0000-00000000ddd1', repeat('c', 64), 'inscription A');
insert into public.device_tokens (user_id, token, platform) values ('00000000-0000-0000-0000-00000000aaa1', 'jeton A', 'android');
insert into public.checkin_settings (patient_id, enabled, check_time) values ('00000000-0000-0000-0000-00000000aaa1', true, '09:30');
insert into public.pending_checkins (patient_id, due_at) values ('00000000-0000-0000-0000-00000000aaa1', now() + interval '30 minutes');
insert into public.n1_experiments (patient_id, habit, outcome, start_date, schedule) values
  ('00000000-0000-0000-0000-00000000aaa1', 'daily_walk', 'pain', '2026-10-01', '{A,B}');
insert into public.monitoring_keys (patient_id, key_hash) values ('00000000-0000-0000-0000-00000000aaa1', repeat('e', 64));

-- ---------- anon ne peut pas appeler la fonction ----------
set local role anon;
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'anon ne peut pas appeler delete_my_account()');
reset role;

-- ---------- A supprime son compte ----------
select tests.login_as('00000000-0000-0000-0000-00000000aaa1');
select lives_ok($$ select public.delete_my_account() $$, 'A supprime son compte');
select tests.logout();

-- ---------- Plus aucune ligne de A (vérifié en superutilisateur) ----------
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'auth.users : A supprimée');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'profiles');
select is((select count(*)::int from public.care_assignments where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'care_assignments');
select is((select count(*)::int from public.prescriptions where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'prescriptions');
select is((select count(*)::int from public.prescription_versions where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'prescription_versions');
select is((select count(*)::int from public.prescription_versions where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 1, 'prescription_versions : celles de B intactes');
select is((select count(*)::int from public.drug_glossary where id = '20000000-0000-0000-0000-00000000aaa1'), 1,
  'la ligne du glossaire citée par A reste (contenu de référence, non personnel)');
select is((select usage_count from public.drug_glossary where id = '20000000-0000-0000-0000-00000000aaa1'), 1,
  'le compteur global n''est pas décrémenté (mesure de popularité, pas un inventaire)');
select is((select count(*)::int from public.day_extraction_usage where user_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'day_extraction_usage');
select is((select count(*)::int from public.day_extraction_usage where user_id = '00000000-0000-0000-0000-00000000bbb1'), 1, 'day_extraction_usage : celui de B intact');
select is((select count(*)::int from public.treatment_explanation_usage where user_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'treatment_explanation_usage');
select is((select count(*)::int from public.treatment_explanation_usage where user_id = '00000000-0000-0000-0000-00000000bbb1'), 1, 'treatment_explanation_usage : celui de B intact');
select is((select count(*)::int from public.feature_consents where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'feature_consents');
select is((select count(*)::int from public.feature_consents where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 1, 'feature_consents : celui de B intact');
select is((select count(*)::int from public.medication_intakes where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'medication_intakes');
select is((select count(*)::int from public.mood_logs where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'mood_logs');
select is((select count(*)::int from public.symptom_logs where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'symptom_logs');
select is((select count(*)::int from public.private_journal where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'private_journal');
select is((select count(*)::int from public.nursing_notes where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'nursing_notes');
select is((select count(*)::int from public.appointments where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'appointments');
select is((select count(*)::int from public.community_profiles where user_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'community_profiles');
select is((select count(*)::int from public.community_posts where author_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'community_posts');
select is((select count(*)::int from public.community_comments where author_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'community_comments (dont celui sous la publication de B)');
select is((select count(*)::int from public.reports where reporter_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'reports');
select is((select count(*)::int from public.chatbot_usage where user_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'chatbot_usage');
select is((select count(*)::int from public.health_measurements where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'health_measurements (dont celle qui utilise un type personnalisé)');
select is((select count(*)::int from public.measurement_types where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'measurement_types personnalisés');
select is((select count(*)::int from public.health_devices where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'health_devices');
select is((select count(*)::int from public.care_circle where '00000000-0000-0000-0000-00000000aaa1' in (patient_id, member_id)), 0,
  'care_circle : son cercle et sa place dans le cercle de B');
select is((select count(*)::int from public.circle_invitations where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'circle_invitations');
select is(
  (select (select count(*) from public.safety_settings where patient_id = '00000000-0000-0000-0000-00000000aaa1')
        + (select count(*) from public.safe_zones where patient_id = '00000000-0000-0000-0000-00000000aaa1')
        + (select count(*) from public.safety_events where patient_id = '00000000-0000-0000-0000-00000000aaa1')
        + (select count(*) from public.live_locations where patient_id = '00000000-0000-0000-0000-00000000aaa1'))::int,
  0, 'safety_settings, safe_zones, safety_events et live_locations');
select is((select count(*)::int from public.safety_event_acks where member_id = '00000000-0000-0000-0000-00000000aaa1'), 0,
  'safety_event_acks donnés par A');
select is((select count(*)::int from public.device_enrollments where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'device_enrollments');
select is((select count(*)::int from public.device_tokens where user_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'device_tokens');
select is(
  (select (select count(*) from public.checkin_settings where patient_id = '00000000-0000-0000-0000-00000000aaa1')
        + (select count(*) from public.pending_checkins where patient_id = '00000000-0000-0000-0000-00000000aaa1'))::int,
  0, 'checkin_settings et pending_checkins');
select is((select count(*)::int from public.n1_experiments where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'n1_experiments');
select is((select count(*)::int from public.monitoring_keys where patient_id = '00000000-0000-0000-0000-00000000aaa1'), 0, 'monitoring_keys');
select is((select count(*)::int from public.safety_events where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 1,
  'l''événement de B est intact');
select is((select count(*)::int from public.safe_zones where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 1,
  'la zone de B est intacte');
select is((select count(*)::int from public.care_circle where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 1,
  'le reste du cercle de B est intact');

-- ---------- Les données de B, du médecin et de l'infirmière sont intactes ----------
select is((select count(*)::int from public.community_posts where id = '40000000-0000-0000-0000-00000000bbb1'), 1, 'la publication de B existe toujours');
select is((select count(*)::int from public.community_comments where author_id = '00000000-0000-0000-0000-00000000bbb1'), 1, 'le commentaire de B sous sa publication existe toujours');
select is((select content from public.private_journal where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 'journal B', 'journal privé de B intact');
select is(
  (select count(*)::int from public.prescriptions p join public.medication_intakes i on i.prescription_id = p.id
    where p.patient_id = '00000000-0000-0000-0000-00000000bbb1'), 1, 'prescription et prise de B intactes');
select is(
  (select (select count(*) from public.mood_logs where patient_id = '00000000-0000-0000-0000-00000000bbb1')
        + (select count(*) from public.symptom_logs where patient_id = '00000000-0000-0000-0000-00000000bbb1')
        + (select count(*) from public.appointments where patient_id = '00000000-0000-0000-0000-00000000bbb1')
        + (select count(*) from public.chatbot_usage where user_id = '00000000-0000-0000-0000-00000000bbb1'))::int,
  4, 'humeur, symptômes, rendez-vous et consommation CrohnBot de B intacts');
select is((select pseudonym from public.community_profiles where user_id = '00000000-0000-0000-0000-00000000bbb1'), 'SupprB', 'pseudonyme de B intact');
select is((select count(*)::int from public.health_measurements where patient_id = '00000000-0000-0000-0000-00000000bbb1'), 2, 'mesures de santé de B intactes');
select is(
  (select (select count(*) from public.measurement_types where patient_id = '00000000-0000-0000-0000-00000000bbb1')
        + (select count(*) from public.health_devices where patient_id = '00000000-0000-0000-0000-00000000bbb1'))::int,
  2, 'type personnalisé et appareil de B intacts');
select is((select count(*)::int from public.profiles where id in ('00000000-0000-0000-0000-00000000ddd1', '00000000-0000-0000-0000-00000000eee1')),
  2, 'les comptes du médecin et de l''infirmière existent toujours');
select is((select count(*)::int from public.care_assignments where professional_id = '00000000-0000-0000-0000-00000000ddd1'),
  1, 'l''affectation du médecin à B est conservée');

select * from finish();
rollback;
