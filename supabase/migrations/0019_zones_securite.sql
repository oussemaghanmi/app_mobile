-- =============================================================
-- 0019 — Zones de sécurité, événements d'alerte et position en direct (#115 ; ADR-0014, ADR-0015, ADR-0020)
-- La détection (sortie de zone, SOS, vérification manquée) se fait sur le téléphone ; la base stocke et filtre.
--   - safety_settings : consentements du patient, par fonction (ADR-0014) : partage de position pendant un
--     incident (désactivé par défaut, horodaté) et alertes aux soignants affectés (désactivées par défaut).
--   - safe_zones : centre et rayon ; le patient crée (active) ou accepte ; un proche accepté ou un soignant affecté
--     propose seulement. 20 zones actives au plus par patient (limite iOS).
--   - safety_events : événements ouverts et fermés par le patient ; lus par ceux qui reçoivent ses alertes.
--   - safety_event_acks : « pris en compte » par un destinataire, sans rien modifier d'autre.
--   - live_locations : positions SEULEMENT pendant un événement ouvert et si le patient a consenti ; lisibles par les
--     destinataires de ses alertes tant que l'événement est ouvert ; EFFACÉES à sa fermeture. Jamais d'historique.
-- Destinataires des alertes (can_receive_alerts) : membres acceptés du cercle avec « reçoit les alertes », et
-- soignants affectés si le patient l'a activé. Un proche ne voit toujours aucune donnée médicale.
-- export_my_data() est remplacée (24 clés).
-- =============================================================

-- ---------- Réglages et consentements ----------
create table public.safety_settings (
  patient_id                  uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  location_sharing_enabled    boolean not null default false,
  location_sharing_changed_at timestamptz,
  alert_caregivers            boolean not null default false,
  updated_at                  timestamptz not null default now()
);
alter table public.safety_settings enable row level security;
create policy ss_select on public.safety_settings for select to authenticated using (patient_id = auth.uid());
create policy ss_insert on public.safety_settings for insert to authenticated
  with check (patient_id = auth.uid() and public.my_role() = 'patient');
create policy ss_update on public.safety_settings for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
revoke all on public.safety_settings from anon, authenticated;
grant select, insert, delete on public.safety_settings to authenticated;
grant update (location_sharing_enabled, alert_caregivers) on public.safety_settings to authenticated;
create policy ss_delete on public.safety_settings for delete to authenticated using (patient_id = auth.uid());

-- Horodatage du consentement à chaque changement (la date n'est pas modifiable à la main).
create function public.safety_settings_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.location_sharing_enabled is distinct from old.location_sharing_enabled then
    new.location_sharing_changed_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.safety_settings_stamp() from public, anon, authenticated;
create trigger safety_settings_stamp before insert or update on public.safety_settings
  for each row execute function public.safety_settings_stamp();

-- Qui reçoit les alertes du patient (et voit sa position pendant un incident) ?
create function public.can_receive_alerts(p_patient uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
           select 1 from public.care_circle
           where patient_id = p_patient and member_id = auth.uid() and status = 'accepted' and receives_alerts)
      or (public.is_assigned_to(p_patient)
          and exists (select 1 from public.safety_settings where patient_id = p_patient and alert_caregivers))
$$;
revoke all on function public.can_receive_alerts(uuid) from public, anon;
grant execute on function public.can_receive_alerts(uuid) to authenticated;

-- ---------- Zones ----------
create table public.safe_zones (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  center_lat  numeric(9, 6) not null check (center_lat between -90 and 90),
  center_lng  numeric(9, 6) not null check (center_lng between -180 and 180),
  -- 100 m : rayon minimal recommandé par Android et Apple ; 10 km : au-delà, la zone ne désigne plus un lieu
  radius_m    integer not null check (radius_m between 100 and 10000),
  status      text not null default 'proposed' check (status in ('proposed', 'active', 'disabled')),
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  accepted_at timestamptz
);
create index on public.safe_zones (patient_id);

alter table public.safe_zones enable row level security;
create policy sz_select on public.safe_zones for select to authenticated
  using (patient_id = auth.uid() or public.in_my_circle(patient_id) or public.is_assigned_to(patient_id));
-- Le patient crée ses zones (actives ou non) ; un proche accepté ou un soignant affecté ne fait que proposer.
create policy sz_insert on public.safe_zones for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      (patient_id = auth.uid() and public.my_role() = 'patient')
      or (status = 'proposed' and (public.in_my_circle(patient_id) or public.is_assigned_to(patient_id)))
    ));
create policy sz_update on public.safe_zones for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
create policy sz_delete on public.safe_zones for delete to authenticated
  using (patient_id = auth.uid() or (status = 'proposed' and created_by = auth.uid()));
revoke all on public.safe_zones from anon, authenticated;
grant select, insert, delete on public.safe_zones to authenticated;
grant update (name, status) on public.safe_zones to authenticated;

create function public.safe_zones_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    if (select count(*) from public.safe_zones
         where patient_id = new.patient_id and status = 'active' and id <> new.id) >= 20 then
      raise exception 'safe_zones : 20 zones actives au plus' using errcode = 'P0001';
    end if;
    new.accepted_at := now();
  end if;
  return new;
end $$;
revoke all on function public.safe_zones_guard() from public, anon, authenticated;
create trigger safe_zones_guard before insert or update on public.safe_zones
  for each row execute function public.safe_zones_guard();

-- ---------- Événements ----------
create table public.safety_events (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('zone_exit', 'zone_return', 'checkin_missed', 'sos')),
  zone_id    uuid references public.safe_zones(id) on delete set null,
  status     text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  closed_at  timestamptz,
  constraint safety_events_closed_at check ((status = 'closed') = (closed_at is not null))
);
create index on public.safety_events (patient_id, status);

alter table public.safety_events enable row level security;
create policy se_select on public.safety_events for select to authenticated
  using (patient_id = auth.uid() or public.can_receive_alerts(patient_id));
create policy se_insert on public.safety_events for insert to authenticated
  with check (patient_id = auth.uid() and status = 'open'
              and (zone_id is null or exists (select 1 from public.safe_zones z
                                              where z.id = zone_id and z.patient_id = auth.uid())));
create policy se_update on public.safety_events for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
revoke all on public.safety_events from anon, authenticated;
grant select, insert on public.safety_events to authenticated;
grant update (status) on public.safety_events to authenticated;

-- Fermeture définitive, horodatée ; les positions de l'événement sont effacées (ADR-0014).
create function public.safety_events_close() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'closed' and new.status = 'open' then
    raise exception 'safety_events : un événement fermé ne se rouvre pas' using errcode = 'P0001';
  end if;
  if new.status = 'closed' and old.status = 'open' then
    new.closed_at := now();
    delete from public.live_locations where event_id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.safety_events_close() from public, anon, authenticated;
create trigger safety_events_close before update on public.safety_events
  for each row execute function public.safety_events_close();

create table public.safety_event_acks (
  event_id   uuid not null references public.safety_events(id) on delete cascade,
  member_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  acked_at   timestamptz not null default now(),
  primary key (event_id, member_id)
);
alter table public.safety_event_acks enable row level security;
create policy sea_select on public.safety_event_acks for select to authenticated
  using (member_id = auth.uid()
         or exists (select 1 from public.safety_events e
                    where e.id = event_id and (e.patient_id = auth.uid() or public.can_receive_alerts(e.patient_id))));
create policy sea_insert on public.safety_event_acks for insert to authenticated
  with check (member_id = auth.uid()
              and exists (select 1 from public.safety_events e
                          where e.id = event_id and public.can_receive_alerts(e.patient_id)));
revoke all on public.safety_event_acks from anon, authenticated;
grant select, insert on public.safety_event_acks to authenticated;

-- ---------- Position en direct ----------
create table public.live_locations (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.safety_events(id) on delete cascade,
  patient_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  lat         numeric(9, 6) not null check (lat between -90 and 90),
  lng         numeric(9, 6) not null check (lng between -180 and 180),
  accuracy_m  integer check (accuracy_m between 0 and 100000),
  recorded_at timestamptz not null default now()
);
create index on public.live_locations (event_id, recorded_at desc);

alter table public.live_locations enable row level security;
create policy ll_select on public.live_locations for select to authenticated
  using (exists (select 1 from public.safety_events e
                 where e.id = event_id and e.status = 'open'
                   and (e.patient_id = auth.uid() or public.can_receive_alerts(e.patient_id))));
create policy ll_insert on public.live_locations for insert to authenticated
  with check (patient_id = auth.uid()
              and exists (select 1 from public.safety_events e
                          where e.id = event_id and e.patient_id = auth.uid() and e.status = 'open')
              and exists (select 1 from public.safety_settings s
                          where s.patient_id = auth.uid() and s.location_sharing_enabled));
revoke all on public.live_locations from anon, authenticated;
grant select, insert on public.live_locations to authenticated;

-- Retirer son consentement coupe le partage tout de suite : positions des événements ouverts effacées.
create function public.safety_settings_revoke_sharing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.location_sharing_enabled and not new.location_sharing_enabled then
    delete from public.live_locations where patient_id = new.patient_id;
  end if;
  return new;
end $$;
revoke all on function public.safety_settings_revoke_sharing() from public, anon, authenticated;
create trigger safety_settings_revoke_sharing after update on public.safety_settings
  for each row execute function public.safety_settings_revoke_sharing();

-- ---------- Export (24 clés) ----------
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
    'live_locations',      coalesce((select jsonb_agg(to_jsonb(t) order by t.recorded_at) from public.live_locations t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (24 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
