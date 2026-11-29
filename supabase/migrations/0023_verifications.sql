-- =============================================================
-- 0023 — Vérification « Allez-vous bien ? » : réglages, vérifications en attente, escalade serveur
-- (#120 ; décision provisoire ADR-0016, ADR-0020)
--   - checkin_settings : activée par la personne (désactivée par défaut), heure CHOISIE par elle (aucune heure par
--     défaut), délai de réponse 15, 30 ou 60 minutes (30 par défaut, ADR-0016), plage de silence facultative.
--   - pending_checkins : une vérification envoyée par le téléphone, avec son échéance. Le téléphone l'enregistre AVANT
--     d'afficher la notification : si le téléphone s'éteint ensuite, l'échéance reste en base.
--   - start_checkin() / answer_checkin(id, ok) : appelées par le patient. « Oui » acquitte ; « Non » acquitte aussi et
--     ouvre un événement sos (le téléphone ouvre le numéroteur avec le 190 et appelle send-alert).
--   - process_missed_checkins() : réservée à service_role, appelée chaque minute par la fonction planifiée
--     process-checkins. Toute vérification dont l'échéance est passée sans réponse ouvre un événement checkin_missed,
--     dont la fonction diffuse ensuite l'alerte. Une vérification acquittée n'alerte jamais.
-- export_my_data() est remplacée (28 clés).
-- =============================================================

create table public.checkin_settings (
  patient_id       uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  enabled          boolean not null default false,
  check_time       time,
  response_minutes smallint not null default 30 check (response_minutes in (15, 30, 60)),
  quiet_start      time,
  quiet_end        time,
  updated_at       timestamptz not null default now(),
  constraint checkin_settings_time check (not enabled or check_time is not null),
  constraint checkin_settings_quiet check ((quiet_start is null) = (quiet_end is null))
);
alter table public.checkin_settings enable row level security;
create policy cks_select on public.checkin_settings for select to authenticated using (patient_id = auth.uid());
create policy cks_insert on public.checkin_settings for insert to authenticated
  with check (patient_id = auth.uid() and public.my_role() = 'patient');
create policy cks_update on public.checkin_settings for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
create policy cks_delete on public.checkin_settings for delete to authenticated using (patient_id = auth.uid());
revoke all on public.checkin_settings from anon, authenticated;
grant select, insert, delete on public.checkin_settings to authenticated;
grant update (enabled, check_time, response_minutes, quiet_start, quiet_end) on public.checkin_settings to authenticated;

create table public.pending_checkins (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.profiles(id) on delete cascade,
  sent_at     timestamptz not null default now(),
  due_at      timestamptz not null,
  status      text not null default 'pending' check (status in ('pending', 'ok', 'help', 'missed')),
  answered_at timestamptz,
  event_id    uuid references public.safety_events(id) on delete set null,
  constraint pending_checkins_due check (due_at > sent_at)
);
create index on public.pending_checkins (status, due_at);
create unique index pending_checkins_one_pending on public.pending_checkins (patient_id) where status = 'pending';

alter table public.pending_checkins enable row level security;
create policy pc_select on public.pending_checkins for select to authenticated using (patient_id = auth.uid());
-- Écriture uniquement par les fonctions ci-dessous.
revoke all on public.pending_checkins from anon, authenticated;
grant select on public.pending_checkins to authenticated;

-- Le téléphone enregistre la vérification au moment où il l'affiche ; renvoie la vérification en attente.
create function public.start_checkin() returns public.pending_checkins
language plpgsql volatile security definer set search_path = public as $$
declare
  s public.checkin_settings%rowtype;
  p public.pending_checkins%rowtype;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into s from public.checkin_settings where patient_id = auth.uid() and enabled;
  if not found then raise exception 'checkin_disabled' using errcode = 'P0001'; end if;
  select * into p from public.pending_checkins where patient_id = auth.uid() and status = 'pending';
  if found then return p; end if;  -- déjà en attente : on ne repousse pas l'échéance
  insert into public.pending_checkins (patient_id, due_at)
  values (auth.uid(), now() + make_interval(mins => s.response_minutes))
  returning * into p;
  return p;
end $$;

-- « Oui » : acquitte. « Non » : acquitte et ouvre un événement sos, dont l'identifiant est renvoyé.
create function public.answer_checkin(p_checkin uuid, p_ok boolean) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  p  public.pending_checkins%rowtype;
  ev uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into p from public.pending_checkins
   where id = p_checkin and patient_id = auth.uid() and status = 'pending' for update;
  if not found then raise exception 'checkin_not_pending' using errcode = 'P0001'; end if;
  if p_ok then
    update public.pending_checkins set status = 'ok', answered_at = now() where id = p.id;
    return null;
  end if;
  insert into public.safety_events (patient_id, kind) values (auth.uid(), 'sos') returning id into ev;
  update public.pending_checkins set status = 'help', answered_at = now(), event_id = ev where id = p.id;
  return ev;
end $$;

-- Escalade serveur : chaque échéance dépassée sans réponse ouvre un événement checkin_missed (une seule fois).
create function public.process_missed_checkins()
returns table (checkin_id uuid, patient_id uuid, event_id uuid)
language plpgsql volatile security definer set search_path = public as $$
declare
  p  public.pending_checkins%rowtype;
  ev uuid;
begin
  for p in select * from public.pending_checkins
            where status = 'pending' and due_at <= now()
            order by due_at
            for update skip locked loop
    insert into public.safety_events (patient_id, kind) values (p.patient_id, 'checkin_missed') returning id into ev;
    update public.pending_checkins set status = 'missed', event_id = ev where id = p.id;
    checkin_id := p.id; patient_id := p.patient_id; event_id := ev;
    return next;
  end loop;
end $$;

revoke all on function public.start_checkin() from public, anon;
revoke all on function public.answer_checkin(uuid, boolean) from public, anon;
revoke all on function public.process_missed_checkins() from public, anon, authenticated;
grant execute on function public.start_checkin() to authenticated;
grant execute on function public.answer_checkin(uuid, boolean) to authenticated;
grant execute on function public.process_missed_checkins() to service_role;

-- ---------- Export (28 clés) ----------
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
    'pending_checkins',    coalesce((select jsonb_agg(to_jsonb(t) order by t.sent_at) from public.pending_checkins t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (28 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
