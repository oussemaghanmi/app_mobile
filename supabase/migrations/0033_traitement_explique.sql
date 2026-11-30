-- =============================================================
-- 0033 — « Mon traitement expliqué » : compteur et noms validés (#200, plan #192, ADR-0022)
-- 1. Compteur quotidien PROPRE à l'Edge Function explain-treatment (même modèle que 0031) : date et nombre seulement,
--    jamais la question ni la réponse. Plafond choisi par l'Edge Function (réglage de coût), la base accepte 1 à 50.
-- 2. glossary_names(medication) : noms VALIDÉS du glossaire (0030) pour un nom de prescription. security definer car
--    drug_name_key() n'est pas appelable par les clients ; ne lit que les lignes validées, ne renvoie que des noms.
-- export_my_data() est remplacée (33 clés).
-- =============================================================

create table public.treatment_explanation_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day     date not null,
  calls   int not null default 0 check (calls >= 0),
  primary key (user_id, day)
);

alter table public.treatment_explanation_usage enable row level security;
create policy treatment_explanation_usage_read on public.treatment_explanation_usage for select to authenticated
  using (user_id = auth.uid());
revoke all on public.treatment_explanation_usage from anon, authenticated;
grant select on public.treatment_explanation_usage to authenticated;

-- Réserve un appel pour l'utilisateur connecté. Renvoie le nombre d'appels restants après celui-ci, ou -1 si le plafond
-- du jour est déjà atteint (rien n'est alors compté).
create function public.consume_treatment_explanation_quota(p_limit int default 20) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_day   date := (now() at time zone 'Africa/Tunis')::date;
  v_count int;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'limite invalide' using errcode = '22023';
  end if;

  insert into public.treatment_explanation_usage (user_id, day, calls) values (v_uid, v_day, 1)
  on conflict (user_id, day) do update set calls = treatment_explanation_usage.calls + 1
    where treatment_explanation_usage.calls < p_limit
  returning calls into v_count;

  if v_count is null then return -1; end if;
  return p_limit - v_count;
end $$;
revoke all on function public.consume_treatment_explanation_quota(int) from public, anon;
grant execute on function public.consume_treatment_explanation_quota(int) to authenticated;

-- Noms validés pour un nom de prescription (correspondance par clé de nom, sans accents ni casse). Aucune ligne si le
-- médicament n'a pas de ligne validée : l'appelant garde alors le nom tel qu'écrit dans la prescription. La forme
-- arabe n'est renvoyée que si elle est validée (la contrainte de 0030 l'associe à son type).
create function public.glossary_names(p_medication text)
returns table (latin_name text, arabic_name text)
language sql stable security definer set search_path = public as $$
  select g.latin_name, g.arabic_name
    from public.drug_glossary g
   where g.status = 'validated' and g.name_key = public.drug_name_key(p_medication)
   limit 1
$$;
revoke all on function public.glossary_names(text) from public, anon;
grant execute on function public.glossary_names(text) to authenticated;

-- ---------- Export : 33 clés ----------
create or replace function public.export_my_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'profiles',            coalesce((select jsonb_agg(to_jsonb(t)) from public.profiles t           where t.id = auth.uid()), '[]'::jsonb),
    'care_assignments',    coalesce((select jsonb_agg(to_jsonb(t)) from public.care_assignments t   where t.patient_id = auth.uid()), '[]'::jsonb),
    'prescriptions',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.prescriptions t where t.patient_id = auth.uid()), '[]'::jsonb),
    'medication_intakes',  coalesce((select jsonb_agg(to_jsonb(t) order by t.scheduled_at) from public.medication_intakes t where t.patient_id = auth.uid()), '[]'::jsonb),
    'mood_logs',           coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from public.mood_logs t where t.patient_id = auth.uid()), '[]'::jsonb),
    'symptom_logs',        coalesce((select jsonb_agg(to_jsonb(t) order by t.logged_at) from public.symptom_logs t where t.patient_id = auth.uid()), '[]'::jsonb),
    'private_journal',     coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.private_journal t where t.patient_id = auth.uid()), '[]'::jsonb),
    'nursing_notes',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.nursing_notes t where t.patient_id = auth.uid()), '[]'::jsonb),
    'appointments',        coalesce((select jsonb_agg(to_jsonb(t) order by t.starts_at) from public.appointments t where t.patient_id = auth.uid()), '[]'::jsonb),
    'community_profiles',  coalesce((select jsonb_agg(to_jsonb(t)) from public.community_profiles t where t.user_id = auth.uid()), '[]'::jsonb),
    'community_posts',     coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.community_posts t where t.author_id = auth.uid()), '[]'::jsonb),
    'community_comments',  coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.community_comments t where t.author_id = auth.uid()), '[]'::jsonb),
    'reports',             coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.reports t where t.reporter_id = auth.uid()), '[]'::jsonb),
    'chatbot_usage',       coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from public.chatbot_usage t where t.user_id = auth.uid()), '[]'::jsonb),
    'health_measurements', coalesce((select jsonb_agg(to_jsonb(t) order by t.measured_at) from public.health_measurements t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- types PERSONNALISÉS seulement : les types standard sont communs, pas des données personnelles
    'measurement_types',   coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.measurement_types t where t.patient_id = auth.uid()), '[]'::jsonb),
    'health_devices',      coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.health_devices t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- liens dans les deux sens : mon cercle (je suis le patient) et les cercles dont je suis membre
    'care_circle',         coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.care_circle t where auth.uid() in (t.patient_id, t.member_id)), '[]'::jsonb),
    -- sans l'empreinte du code, inutile hors de la base
    'circle_invitations',  coalesce((select jsonb_agg(to_jsonb(t) - 'code_hash' order by t.created_at) from public.circle_invitations t where t.patient_id = auth.uid()), '[]'::jsonb),
    'safety_settings',     coalesce((select jsonb_agg(to_jsonb(t)) from public.safety_settings t where t.patient_id = auth.uid()), '[]'::jsonb),
    'safe_zones',          coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.safe_zones t where t.patient_id = auth.uid()), '[]'::jsonb),
    'safety_events',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.safety_events t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- « pris en compte » que j'ai donnés pour les alertes d'autres patients
    'safety_event_acks',   coalesce((select jsonb_agg(to_jsonb(t) order by t.acked_at) from public.safety_event_acks t where t.member_id = auth.uid()), '[]'::jsonb),
    'live_locations',      coalesce((select jsonb_agg(to_jsonb(t) order by t.recorded_at) from public.live_locations t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- inscriptions d'appareils à mon nom, sans l'empreinte du jeton
    'device_enrollments',  coalesce((select jsonb_agg(to_jsonb(t) - 'token_hash' order by t.created_at) from public.device_enrollments t where t.patient_id = auth.uid()), '[]'::jsonb),
    'device_tokens',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.device_tokens t where t.user_id = auth.uid()), '[]'::jsonb),
    'checkin_settings',    coalesce((select jsonb_agg(to_jsonb(t)) from public.checkin_settings t where t.patient_id = auth.uid()), '[]'::jsonb),
    'pending_checkins',    coalesce((select jsonb_agg(to_jsonb(t) order by t.sent_at) from public.pending_checkins t where t.patient_id = auth.uid()), '[]'::jsonb),
    'n1_experiments',      coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.n1_experiments t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- clé de surveillance : dates seulement, jamais l'empreinte
    'monitoring_keys',     coalesce((select jsonb_agg(to_jsonb(t) - 'key_hash') from public.monitoring_keys t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- anciennes valeurs de mes prescriptions (médicament, dosage, horaires, dates) : l'historique m'appartient aussi
    'prescription_versions', coalesce((select jsonb_agg(to_jsonb(t) order by t.prescription_id, t.version) from public.prescription_versions t where t.patient_id = auth.uid()), '[]'::jsonb),
    -- compteur quotidien de « Dites votre journée » : dates et nombres d'appels seulement, jamais le texte dicté
    'day_extraction_usage', coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from public.day_extraction_usage t where t.user_id = auth.uid()), '[]'::jsonb),
    -- compteur quotidien de « Mon traitement expliqué » : dates et nombres d'appels seulement, jamais la question posée
    'treatment_explanation_usage', coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from public.treatment_explanation_usage t where t.user_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (33 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
