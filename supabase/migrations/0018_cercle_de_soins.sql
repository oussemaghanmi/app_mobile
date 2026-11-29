-- =============================================================
-- 0018 — Cercle de soins : un patient invite des proches (#114, décision provisoire ADR-0015)
-- Un proche est une RELATION choisie par le patient, pas un rôle : aucune modification de app_role, et une même
-- personne peut être patiente et proche d'une autre.
--   - circle_invitations : codes d'invitation à usage unique, créés par le patient, valables 72 heures. Seule
--     l'empreinte SHA-256 du code est stockée ; le code n'est montré qu'une fois, au patient qui le transmet.
--   - care_circle : les membres du cercle. Une ligne n'est créée qu'en utilisant un code (acceptation du proche) ;
--     le patient règle « reçoit les alertes », révoque ou supprime ; le membre peut quitter le cercle.
--   - in_my_circle(p_patient) : vraie si l'appelant est membre accepté (pour les zones et alertes, #115, #116).
--   - circle_overview() : prénoms et noms des personnes liées, sans ouvrir la table profiles.
-- Un membre du cercle ne lit AUCUNE donnée médicale (aucune policy existante ne le mentionne) ni le journal privé.
-- export_my_data() est remplacée (19 clés).
-- =============================================================

-- ---------- Invitations ----------
create table public.circle_invitations (
  id              uuid primary key default gen_random_uuid(),
  patient_id      uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  code_hash       text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  receives_alerts boolean not null default true,
  expires_at      timestamptz not null default now() + interval '72 hours',
  used_at         timestamptz,
  used_by         uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index on public.circle_invitations (patient_id);

alter table public.circle_invitations enable row level security;
create policy ci_select on public.circle_invitations for select to authenticated
  using (patient_id = auth.uid());
create policy ci_delete on public.circle_invitations for delete to authenticated
  using (patient_id = auth.uid());
-- Création et utilisation uniquement par les fonctions ci-dessous.
revoke all on public.circle_invitations from anon, authenticated;
grant select, delete on public.circle_invitations to authenticated;

-- ---------- Membres du cercle ----------
create table public.care_circle (
  id              uuid primary key default gen_random_uuid(),
  patient_id      uuid not null references public.profiles(id) on delete cascade,
  member_id       uuid not null references public.profiles(id) on delete cascade,
  status          text not null default 'accepted' check (status in ('accepted', 'revoked')),
  receives_alerts boolean not null default true,
  created_at      timestamptz not null default now(),
  revoked_at      timestamptz,
  constraint care_circle_unique unique (patient_id, member_id),
  constraint care_circle_not_self check (patient_id <> member_id),
  constraint care_circle_revoked_at check ((status = 'revoked') = (revoked_at is not null))
);
create index on public.care_circle (member_id);

alter table public.care_circle enable row level security;
create policy cc_select on public.care_circle for select to authenticated
  using (patient_id = auth.uid() or member_id = auth.uid());
create policy cc_update on public.care_circle for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
-- Le patient retire un proche ; le proche quitte le cercle.
create policy cc_delete on public.care_circle for delete to authenticated
  using (patient_id = auth.uid() or member_id = auth.uid());
revoke all on public.care_circle from anon, authenticated;
grant select, delete on public.care_circle to authenticated;
grant update (status, receives_alerts) on public.care_circle to authenticated;

-- Une révocation est définitive : réactiver un proche demande une nouvelle invitation, qu'il accepte lui-même.
create function public.care_circle_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'revoked' and new.status = 'accepted' then
    raise exception 'care_circle : un proche révoqué doit être invité à nouveau' using errcode = 'P0001';
  end if;
  if new.status = 'revoked' and old.status <> 'revoked' then
    new.revoked_at := now();
    new.receives_alerts := false;
  end if;
  return new;
end $$;
revoke all on function public.care_circle_guard() from public, anon, authenticated;
create trigger care_circle_guard before update on public.care_circle
  for each row execute function public.care_circle_guard();

-- ---------- Fonctions ----------
-- Code de 10 caractères sans caractère ambigu (ni 0/O, ni 1/I/L) : environ 49 bits, valable 72 heures.
create function public.create_circle_invitation(p_receives_alerts boolean default true) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  raw  bytea;
  code text := '';
  i    int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if public.my_role() <> 'patient' then
    raise exception 'create_circle_invitation : réservé aux patients' using errcode = '42501';
  end if;
  if (select count(*) from public.circle_invitations
       where patient_id = auth.uid() and used_at is null and expires_at > now()) >= 10 then
    raise exception 'create_circle_invitation : trop d''invitations en attente' using errcode = 'P0001';
  end if;
  raw := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  for i in 0..9 loop
    code := code || substr(alphabet, 1 + (get_byte(raw, i) % length(alphabet)), 1);
  end loop;
  insert into public.circle_invitations (patient_id, code_hash, receives_alerts)
  values (auth.uid(), encode(sha256(convert_to(code, 'UTF8')), 'hex'), coalesce(p_receives_alerts, true));
  return code;
end $$;

-- Le proche utilise le code : il devient membre accepté. Code inconnu, expiré ou déjà utilisé : même erreur.
create function public.accept_circle_invitation(p_code text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  inv public.circle_invitations%rowtype;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into inv from public.circle_invitations
   where code_hash = encode(sha256(convert_to(upper(btrim(coalesce(p_code, ''))), 'UTF8')), 'hex')
     and used_at is null and expires_at > now()
   for update;
  if not found then
    raise exception 'invalid_invitation' using errcode = 'P0001';
  end if;
  if inv.patient_id = auth.uid() then
    raise exception 'accept_circle_invitation : on ne rejoint pas son propre cercle' using errcode = 'P0001';
  end if;
  update public.circle_invitations set used_at = now(), used_by = auth.uid() where id = inv.id;
  -- Un ancien lien révoqué est remplacé par un lien neuf (le garde-fou interdit de « dé-révoquer » une ligne).
  delete from public.care_circle
   where patient_id = inv.patient_id and member_id = auth.uid() and status = 'revoked';
  insert into public.care_circle (patient_id, member_id, receives_alerts)
  values (inv.patient_id, auth.uid(), inv.receives_alerts)
  on conflict (patient_id, member_id) do update set receives_alerts = excluded.receives_alerts;
  return inv.patient_id;
end $$;

create function public.in_my_circle(p_patient uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.care_circle
    where patient_id = p_patient and member_id = auth.uid() and status = 'accepted'
  )
$$;

-- Liens de l'appelant dans les deux sens, avec le prénom et le nom de l'autre personne seulement.
create function public.circle_overview()
returns table (
  circle_id uuid, i_am_patient boolean, other_id uuid, other_first_name text, other_last_name text,
  status text, receives_alerts boolean, created_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select c.id, c.patient_id = auth.uid(),
         case when c.patient_id = auth.uid() then c.member_id else c.patient_id end,
         p.first_name, p.last_name, c.status, c.receives_alerts, c.created_at
  from public.care_circle c
  join public.profiles p on p.id = case when c.patient_id = auth.uid() then c.member_id else c.patient_id end
  where auth.uid() in (c.patient_id, c.member_id)
  order by c.created_at
$$;

revoke all on function public.create_circle_invitation(boolean) from public, anon;
revoke all on function public.accept_circle_invitation(text) from public, anon;
revoke all on function public.in_my_circle(uuid) from public, anon;
revoke all on function public.circle_overview() from public, anon;
grant execute on function public.create_circle_invitation(boolean) to authenticated;
grant execute on function public.accept_circle_invitation(text) to authenticated;
grant execute on function public.in_my_circle(uuid) to authenticated;
grant execute on function public.circle_overview() to authenticated;

-- ---------- Export (19 clés) ----------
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
    'circle_invitations',  coalesce((select jsonb_agg(to_jsonb(t) - 'code_hash' order by t.created_at) from public.circle_invitations t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (19 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
