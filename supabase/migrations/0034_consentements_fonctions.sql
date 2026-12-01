-- =============================================================
-- 0034 — Consentements par fonction, enregistrés et datés en base (#197, #201, ADR-0014, ADR-0022)
-- Avant : « Dites votre journée » et « Mon traitement expliqué » gardaient le consentement sur le téléphone seulement
-- (non daté, non exporté, non vérifié par le serveur). Maintenant : une ligne par patient et par fonction, la date du
-- dernier changement est posée par la base (jamais à la main), et les Edge Functions REFUSENT d'appeler le modèle sans
-- consentement actif. Retirer son consentement est toujours possible. Aucun texte de santé n'est stocké ici.
-- export_my_data() est remplacée (34 clés) ; le compte supprimé efface ses lignes (cascade).
-- =============================================================

create table public.feature_consents (
  patient_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  feature    text not null check (feature in ('day_extraction', 'treatment_explanation')),
  enabled    boolean not null default false,
  changed_at timestamptz not null default now(),
  primary key (patient_id, feature)
);

alter table public.feature_consents enable row level security;
create policy fc_select on public.feature_consents for select to authenticated using (patient_id = auth.uid());
create policy fc_insert on public.feature_consents for insert to authenticated
  with check (patient_id = auth.uid() and public.my_role() = 'patient');
create policy fc_update on public.feature_consents for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
revoke all on public.feature_consents from anon, authenticated;
grant select, insert on public.feature_consents to authenticated;
-- seul l'état se modifie ; la date n'est pas modifiable à la main
grant update (enabled) on public.feature_consents to authenticated;

create function public.feature_consents_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.enabled is distinct from old.enabled then
    new.changed_at := now();
  else
    new.changed_at := old.changed_at;
  end if;
  return new;
end $$;
revoke all on function public.feature_consents_stamp() from public, anon, authenticated;
create trigger feature_consents_stamp before insert or update on public.feature_consents
  for each row execute function public.feature_consents_stamp();

-- ---------- Export : 34 clés ----------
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
    'treatment_explanation_usage', coalesce((select jsonb_agg(to_jsonb(t) order by t.day) from public.treatment_explanation_usage t where t.user_id = auth.uid()), '[]'::jsonb),
    -- consentements par fonction (envoi d'un texte à un fournisseur de modèle) : état et date du dernier changement
    'feature_consents', coalesce((select jsonb_agg(to_jsonb(t) order by t.feature) from public.feature_consents t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (34 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
