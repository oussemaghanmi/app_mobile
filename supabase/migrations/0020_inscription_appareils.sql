-- =============================================================
-- 0020 — Inscription d'un appareil prêté par la clinique, par code QR (#137 ; ADR-0017)
-- Le soignant affecté crée une inscription pour SON patient : la fonction renvoie un jeton aléatoire de 32 caractères
-- (environ 160 bits), valable 24 heures et à usage unique, que l'application affiche sous forme de code QR
-- « CRONCARE-ENROLL:1:<jeton> ». Le QR ne contient aucune donnée de santé. Seule l'empreinte SHA-256 est stockée.
-- Le patient scanne : redeem_device_enrollment(jeton) crée l'appareil dans health_devices, à son nom. Jeton inconnu,
-- expiré, déjà utilisé ou destiné à un autre patient : même erreur, sans révéler s'il existe.
-- export_my_data() est remplacée (25 clés).
-- =============================================================

create table public.device_enrollments (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references public.profiles(id) on delete cascade,
  created_by   uuid references public.profiles(id) on delete set null,
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  display_name text not null check (char_length(display_name) between 1 and 80),
  connection   text not null default 'manual' check (connection in (
                 'health_connect', 'health_kit', 'ble_standard', 'ble_vendor', 'cloud_vendor',
                 'screen_scan', 'file_import', 'manual')),
  expires_at   timestamptz not null default now() + interval '24 hours',
  used_at      timestamptz,
  device_id    uuid references public.health_devices(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index on public.device_enrollments (patient_id);

alter table public.device_enrollments enable row level security;
create policy de_select on public.device_enrollments for select to authenticated
  using (patient_id = auth.uid() or (created_by = auth.uid() and public.is_assigned_to(patient_id)));
create policy de_delete on public.device_enrollments for delete to authenticated
  using (used_at is null and created_by = auth.uid() and public.is_assigned_to(patient_id));
revoke all on public.device_enrollments from anon, authenticated;
grant select, delete on public.device_enrollments to authenticated;

create function public.create_device_enrollment(
  p_patient uuid, p_display_name text, p_connection text default 'manual'
) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  raw   bytea;
  token text := '';
  i     int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if public.my_role() not in ('doctor', 'nurse') or not public.is_assigned_to(p_patient) then
    raise exception 'create_device_enrollment : réservé aux soignants affectés à ce patient' using errcode = '42501';
  end if;
  raw := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  for i in 0..31 loop
    token := token || substr(alphabet, 1 + (get_byte(raw, i) % length(alphabet)), 1);
  end loop;
  insert into public.device_enrollments (patient_id, created_by, token_hash, display_name, connection)
  values (p_patient, auth.uid(), encode(sha256(convert_to(token, 'UTF8')), 'hex'), p_display_name,
          coalesce(p_connection, 'manual'));
  return token;
end $$;

create function public.redeem_device_enrollment(p_token text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  enr public.device_enrollments%rowtype;
  dev uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into enr from public.device_enrollments
   where token_hash = encode(sha256(convert_to(upper(btrim(coalesce(p_token, ''))), 'UTF8')), 'hex')
     and patient_id = auth.uid() and used_at is null and expires_at > now()
   for update;
  if not found then
    raise exception 'invalid_enrollment' using errcode = 'P0001';
  end if;
  insert into public.health_devices (patient_id, display_name, connection)
  values (auth.uid(), enr.display_name, enr.connection)
  returning id into dev;
  update public.device_enrollments set used_at = now(), device_id = dev where id = enr.id;
  return dev;
end $$;

revoke all on function public.create_device_enrollment(uuid, text, text) from public, anon;
revoke all on function public.redeem_device_enrollment(text) from public, anon;
grant execute on function public.create_device_enrollment(uuid, text, text) to authenticated;
grant execute on function public.redeem_device_enrollment(text) to authenticated;

-- ---------- Export (25 clés) ----------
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
    'device_enrollments',  coalesce((select jsonb_agg(to_jsonb(t) - 'token_hash' order by t.created_at) from public.device_enrollments t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (25 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
