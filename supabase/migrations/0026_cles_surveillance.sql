-- =============================================================
-- 0026 — Clé de surveillance des zones (#119, ADR-0021)
-- Une sortie de zone est détectée par le système du téléphone, souvent application FERMÉE : la session de la vue web
-- n'est alors pas disponible. Le téléphone garde une CLÉ DE SURVEILLANCE propre au patient, qui ne permet QUE
-- d'ouvrir (sortie) et de fermer (retour) un événement de zone pour ce patient, sur l'une de SES zones actives.
-- Elle ne lit rien. La base n'en garde que l'empreinte SHA-256 ; la clé est renvoyée une seule fois.
--   - monitoring_keys : une clé par patient (une nouvelle remplace l'ancienne) ; supprimée avec le compte.
--   - create_monitoring_key() : patient connecté seulement.
--   - zone_transition(clé, zone, 'exit' | 'return') : service_role seulement (Edge Function zone-event).
-- export_my_data() est remplacée (30 clés).
-- =============================================================

create table public.monitoring_keys (
  patient_id   uuid primary key references public.profiles(id) on delete cascade,
  key_hash     text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.monitoring_keys enable row level security;
create policy mk_select on public.monitoring_keys for select to authenticated using (patient_id = auth.uid());
create policy mk_delete on public.monitoring_keys for delete to authenticated using (patient_id = auth.uid());
revoke all on public.monitoring_keys from anon, authenticated;
-- Ni insertion ni modification directe : la clé est tirée par la base (create_monitoring_key).
grant select, delete on public.monitoring_keys to authenticated;

create function public.create_monitoring_key() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text;
begin
  if auth.uid() is null or public.my_role() is distinct from 'patient' then
    raise exception 'create_monitoring_key : réservé au patient' using errcode = '42501';
  end if;
  -- 244 bits aléatoires (deux UUID v4), comme les codes de 0018 et 0020 : sans extension supplémentaire.
  v_key := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.monitoring_keys (patient_id, key_hash)
  values (auth.uid(), encode(sha256(convert_to(v_key, 'UTF8')), 'hex'))
  on conflict (patient_id) do update
    set key_hash = excluded.key_hash, created_at = now(), last_used_at = null;
  return v_key;
end $$;
revoke all on function public.create_monitoring_key() from public, anon;
grant execute on function public.create_monitoring_key() to authenticated;

-- Sortie : ouvre un événement zone_exit (un seul ouvert par zone : une seconde sortie renvoie le même, is_new = false).
-- Retour : ferme les sorties ouvertes de la zone (positions effacées par le déclencheur de 0019) et ouvre un
-- événement zone_return, à diffuser puis fermer par l'Edge Function. 20 événements de zone par heure au plus.
create function public.zone_transition(p_key text, p_zone uuid, p_kind text)
returns table (event_id uuid, is_new boolean)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_patient uuid;
  v_event   uuid;
begin
  if p_kind not in ('exit', 'return') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  select k.patient_id into v_patient from public.monitoring_keys k
   where k.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex');
  if v_patient is null then
    raise exception 'invalid_key' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.safe_zones z where z.id = p_zone and z.patient_id = v_patient and z.status = 'active') then
    raise exception 'zone_not_active' using errcode = 'P0001';
  end if;
  update public.monitoring_keys set last_used_at = now() where patient_id = v_patient;

  if p_kind = 'exit' then
    select e.id into v_event from public.safety_events e
     where e.patient_id = v_patient and e.zone_id = p_zone and e.kind = 'zone_exit' and e.status = 'open'
     limit 1;
    if v_event is not null then
      return query select v_event, false;
      return;
    end if;
  end if;

  if (select count(*) from public.safety_events e
       where e.patient_id = v_patient and e.kind in ('zone_exit', 'zone_return')
         and e.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  if p_kind = 'return' then
    update public.safety_events e set status = 'closed'
     where e.patient_id = v_patient and e.zone_id = p_zone and e.kind = 'zone_exit' and e.status = 'open';
    if not found then
      -- retour sans sortie connue (zone enregistrée alors que la personne était dehors) : rien à annoncer
      return;
    end if;
  end if;

  insert into public.safety_events (patient_id, kind, zone_id)
  values (v_patient, case when p_kind = 'exit' then 'zone_exit' else 'zone_return' end, p_zone)
  returning id into v_event;
  return query select v_event, true;
end $$;
revoke all on function public.zone_transition(text, uuid, text) from public, anon, authenticated;
grant execute on function public.zone_transition(text, uuid, text) to service_role;

-- ---------- Export : 30 clés ----------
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
    'monitoring_keys',     coalesce((select jsonb_agg(to_jsonb(t) - 'key_hash') from public.monitoring_keys t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (30 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
