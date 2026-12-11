-- =============================================================
-- 0022 — Jetons de notification push et envoi des alertes (#116 ; ADR-0015, ADR-0018, ADR-0020)
--   - device_tokens : jetons push de chaque personne (android ou ios). Enregistrés par register_device_token(), qui
--     retire le même jeton des autres comptes (téléphone partagé : les alertes d'un compte ne doivent pas arriver
--     sur le compte suivant). Chacun lit et supprime les siens ; personne ne lit ceux des autres.
--   - safety_events.alert_sent_at / alert_recipients : une seule diffusion par événement, écrite par la fonction.
--   - Fonctions RÉSERVÉES à service_role, appelées par l'Edge Function send-alert APRÈS vérification de l'appelant :
--     claim_alert_dispatch() (une diffusion par événement ouvert, 10 par heure et par patient au plus),
--     alert_targets() (jetons des destinataires, prénom du patient, langue du destinataire) et
--     forget_device_tokens() (jetons déclarés invalides par le service de notification).
-- export_my_data() est remplacée (26 clés).
-- =============================================================

create table public.device_tokens (
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  token      text not null check (char_length(token) between 1 and 4096),
  platform   text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);
create index on public.device_tokens (token);

alter table public.device_tokens enable row level security;
create policy dt_select on public.device_tokens for select to authenticated using (user_id = auth.uid());
create policy dt_delete on public.device_tokens for delete to authenticated using (user_id = auth.uid());
-- Enregistrement uniquement par register_device_token().
revoke all on public.device_tokens from anon, authenticated;
grant select, delete on public.device_tokens to authenticated;

create function public.register_device_token(p_token text, p_platform text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  delete from public.device_tokens where token = p_token and user_id <> auth.uid();
  insert into public.device_tokens (user_id, token, platform)
  values (auth.uid(), p_token, p_platform)
  on conflict (user_id, token) do update set platform = excluded.platform, updated_at = now();
end $$;
revoke all on function public.register_device_token(text, text) from public, anon;
grant execute on function public.register_device_token(text, text) to authenticated;

-- ---------- Diffusion d'une alerte ----------
alter table public.safety_events
  add column alert_sent_at    timestamptz,
  add column alert_recipients integer check (alert_recipients >= 0);

-- Une diffusion par événement ouvert ; au plus 10 par heure pour un même patient (anti-abus).
create function public.claim_alert_dispatch(p_event uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  ev public.safety_events%rowtype;
begin
  select * into ev from public.safety_events where id = p_event for update;
  if not found or ev.status <> 'open' then return 'not_open'; end if;
  if ev.alert_sent_at is not null then return 'already_sent'; end if;
  if (select count(*) from public.safety_events
       where patient_id = ev.patient_id and alert_sent_at > now() - interval '1 hour') >= 10 then
    return 'rate_limited';
  end if;
  update public.safety_events set alert_sent_at = now() where id = p_event;
  return 'ok';
end $$;

-- Jetons des destinataires de l'événement : membres acceptés « reçoit les alertes », et soignants affectés si le
-- patient l'a activé. Rien d'autre que le prénom du patient et la langue du destinataire (pour le texte).
create function public.alert_targets(p_event uuid)
returns table (token text, platform text, recipient_language text, patient_first_name text, kind text)
language sql stable security definer set search_path = public as $$
  with ev as (
    select e.id, e.patient_id, e.kind from public.safety_events e where e.id = p_event and e.status = 'open'
  ),
  recipients as (
    select c.member_id as user_id from ev join public.care_circle c on c.patient_id = ev.patient_id
     where c.status = 'accepted' and c.receives_alerts
    union
    select ca.professional_id from ev
      join public.care_assignments ca on ca.patient_id = ev.patient_id
      join public.profiles pro on pro.id = ca.professional_id and pro.role in ('doctor', 'nurse')
     where exists (select 1 from public.safety_settings s where s.patient_id = ev.patient_id and s.alert_caregivers)
  )
  select t.token, t.platform, coalesce(rp.language, 'fr'), pp.first_name, ev.kind
    from ev
    join recipients r on true
    join public.device_tokens t on t.user_id = r.user_id
    join public.profiles rp on rp.id = r.user_id
    join public.profiles pp on pp.id = ev.patient_id
   where r.user_id <> ev.patient_id
$$;

create function public.forget_device_tokens(p_tokens text[]) returns integer
language sql volatile security definer set search_path = public as $$
  with d as (delete from public.device_tokens where token = any(p_tokens) returning 1)
  select count(*)::int from d
$$;

create function public.record_alert_dispatch(p_event uuid, p_recipients integer) returns void
language sql volatile security definer set search_path = public as $$
  update public.safety_events set alert_recipients = p_recipients where id = p_event
$$;

revoke all on function public.claim_alert_dispatch(uuid) from public, anon, authenticated;
revoke all on function public.alert_targets(uuid) from public, anon, authenticated;
revoke all on function public.forget_device_tokens(text[]) from public, anon, authenticated;
revoke all on function public.record_alert_dispatch(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_alert_dispatch(uuid) to service_role;
grant execute on function public.alert_targets(uuid) to service_role;
grant execute on function public.forget_device_tokens(text[]) to service_role;
grant execute on function public.record_alert_dispatch(uuid, integer) to service_role;

-- ---------- Export (26 clés) ----------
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
    'device_tokens',       coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.device_tokens t where t.user_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (26 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
