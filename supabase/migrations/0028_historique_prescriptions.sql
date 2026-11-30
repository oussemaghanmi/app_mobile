-- =============================================================
-- 0028 — Historique des prescriptions (#208 ; décision #198, option E)
-- Jusqu'ici, une modification par le médecin (médicament, dosage, horaires, dates, arrêt ou reprise) ÉCRASAIT
-- l'ancienne valeur : après un changement de dosage, l'ordonnance d'origine n'existait plus nulle part.
--   - prescription_versions : copie, AVANT chaque modification, des anciennes valeurs de la prescription. Écrite par
--     le seul déclencheur ci-dessous ; lisible par le patient et ses soignants affectés (comme la prescription) ;
--     jamais par le cercle de proches ; ni insertion, ni modification, ni suppression par un utilisateur.
--   - valid_from / replaced_at : période pendant laquelle ces valeurs étaient en vigueur (la première commence à la
--     création de la prescription).
--   - changed_by : auteur de la modification ; mis à null (sans bloquer ni effacer l'historique) si son compte
--     disparaît.
-- Colonnes archivées : médicament, dosage, horaires, dates, état et la note « si prise oubliée » (0027, #202).
-- Les modifications faites AVANT cette migration ne peuvent pas être reconstituées.
-- Toute colonne métier ajoutée plus tard à prescriptions doit être ajoutée ici (table, déclencheur, export).
-- export_my_data() est remplacée (31 clés).
-- =============================================================

create table public.prescription_versions (
  id              uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.prescriptions(id) on delete cascade,
  patient_id      uuid not null references public.profiles(id) on delete cascade,
  version         integer not null check (version >= 1),
  medication      text not null,
  dosage          text not null,
  times_of_day    time[] not null,
  start_date      date not null,
  end_date        date,
  active          boolean not null,
  missed_dose_note text,
  valid_from      timestamptz not null,
  replaced_at     timestamptz not null default now(),
  changed_by      uuid references public.profiles(id) on delete set null,
  constraint prescription_versions_unique unique (prescription_id, version)
);
create index on public.prescription_versions (patient_id);

alter table public.prescription_versions enable row level security;
create policy pv_select on public.prescription_versions for select to authenticated
  using (patient_id = auth.uid() or public.is_assigned_to(patient_id));
revoke all on public.prescription_versions from anon, authenticated;
grant select on public.prescription_versions to authenticated;

-- Archive les anciennes valeurs quand une colonne métier change (pas pour une mise à jour sans effet).
create function public.prescriptions_archive_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_next int;
  v_from timestamptz;
begin
  select coalesce(max(version), 0) + 1, coalesce(max(replaced_at), old.created_at)
    into v_next, v_from
    from public.prescription_versions where prescription_id = old.id;
  insert into public.prescription_versions
    (prescription_id, patient_id, version, medication, dosage, times_of_day, start_date, end_date, active,
     missed_dose_note, valid_from, changed_by)
  values
    (old.id, old.patient_id, v_next, old.medication, old.dosage, old.times_of_day, old.start_date, old.end_date,
     old.active, old.missed_dose_note, v_from, auth.uid());
  return new;
end $$;
revoke all on function public.prescriptions_archive_version() from public, anon, authenticated;

create trigger prescriptions_archive_version
  before update on public.prescriptions
  for each row
  when (old.medication is distinct from new.medication
        or old.dosage is distinct from new.dosage
        or old.times_of_day is distinct from new.times_of_day
        or old.start_date is distinct from new.start_date
        or old.end_date is distinct from new.end_date
        or old.active is distinct from new.active
        or old.missed_dose_note is distinct from new.missed_dose_note)
  execute function public.prescriptions_archive_version();

-- ---------- Export : 31 clés ----------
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
    'prescription_versions', coalesce((select jsonb_agg(to_jsonb(t) order by t.prescription_id, t.version) from public.prescription_versions t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (31 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
