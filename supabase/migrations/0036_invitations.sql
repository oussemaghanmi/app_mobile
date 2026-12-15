-- =============================================================
-- CrohnCare — codes d'invitation (0036, ADR-0031)
-- Jusqu'ici, un compte médecin ou infirmier, et toute affectation patient ↔ soignant, passaient par le SQL Editor
-- (admin_set_role, admin_assign, 0012). Les codes d'invitation permettent de le faire depuis l'application,
-- sans affaiblir la règle : personne ne choisit son propre rôle.
--   * Un médecin crée un code « médecin » ou « infirmier » ; la personne invitée, inscrite comme patient (compte
--     sans équipe soignante), saisit le code et reçoit ce rôle. Option : elle reçoit aussi les patients du médecin.
--   * Un médecin ou un infirmier crée un code « patient » ; le patient qui le saisit est affecté à ce soignant.
-- Code : 8 caractères (sans 0/O/1/I/L), usage unique, valable 7 jours, seule l'empreinte SHA-256 est stockée.
-- Le premier médecin reste créé par l'administration (admin_set_role) : c'est la racine de confiance.
-- =============================================================

create table public.invitations (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('patient', 'nurse', 'doctor')),
  share_patients boolean not null default false,
  created_by     uuid not null references public.profiles(id) on delete cascade,
  code_hash      text not null unique,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null default now() + interval '7 days',
  used_by        uuid references public.profiles(id) on delete set null,
  used_at        timestamptz
);
create index invitations_created_by_idx on public.invitations (created_by, created_at desc);

alter table public.invitations enable row level security;

-- Le soignant voit et peut retirer ses propres codes (retrait seulement s'ils n'ont pas servi).
create policy invitations_select on public.invitations for select to authenticated
  using (created_by = auth.uid());
create policy invitations_delete on public.invitations for delete to authenticated
  using (created_by = auth.uid() and used_at is null);
revoke all on public.invitations from anon, authenticated;
grant select, delete on public.invitations to authenticated;

-- Empreinte d'un code saisi : majuscules, sans espace ni tiret.
create function public.invitation_code_hash(p_code text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;
revoke all on function public.invitation_code_hash(text) from public, anon, authenticated;

-- Crée un code et le renvoie, au format « ABCD-EFGH » (seule fois où il est visible).
create function public.create_invitation(p_kind text, p_share_patients boolean default false) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  me    public.app_role;
  raw   bytea;
  code  text := '';
  i     int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  me := public.my_role();
  if coalesce(p_kind, '') not in ('patient', 'nurse', 'doctor') then
    raise exception 'create_invitation : type inconnu (%)', p_kind using errcode = '22023';
  end if;
  if p_kind = 'patient' and coalesce(me::text, '') not in ('doctor', 'nurse') then
    raise exception 'create_invitation : réservé aux soignants' using errcode = '42501';
  end if;
  if p_kind in ('nurse', 'doctor') and me is distinct from 'doctor' then
    raise exception 'create_invitation : seul un médecin invite un soignant' using errcode = '42501';
  end if;
  if (select count(*) from public.invitations
       where created_by = auth.uid() and used_at is null and expires_at > now()) >= 20 then
    raise exception 'too_many_invitations' using errcode = 'P0001';
  end if;
  raw := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  for i in 0..7 loop
    code := code || substr(alphabet, 1 + (get_byte(raw, i) % length(alphabet)), 1);
  end loop;
  insert into public.invitations (kind, share_patients, created_by, code_hash)
  values (p_kind, p_kind <> 'patient' and coalesce(p_share_patients, false), auth.uid(), public.invitation_code_hash(code));
  return substr(code, 1, 4) || '-' || substr(code, 5, 4);
end $$;

-- Utilise un code ; renvoie son type ('patient', 'nurse' ou 'doctor').
-- Erreurs : invalid_invitation (inconnu, expiré, déjà utilisé, le sien, ou créateur qui n'a plus ce droit),
-- invitation_wrong_role (le compte n'est pas un compte patient), invitation_has_care_team (un compte suivi par
-- des soignants ne peut pas devenir soignant : ses affectations sont d'abord retirées par l'administration).
create function public.redeem_invitation(p_code text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  inv     public.invitations%rowtype;
  me      public.app_role;
  creator public.app_role;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into inv from public.invitations
   where code_hash = public.invitation_code_hash(p_code)
     and used_at is null and expires_at > now() and created_by <> auth.uid()
   for update;
  if not found then raise exception 'invalid_invitation' using errcode = 'P0001'; end if;
  select role into creator from public.profiles where id = inv.created_by;
  if (inv.kind = 'patient' and coalesce(creator::text, '') not in ('doctor', 'nurse'))
     or (inv.kind <> 'patient' and creator is distinct from 'doctor') then
    raise exception 'invalid_invitation' using errcode = 'P0001';
  end if;

  me := public.my_role();
  if me is distinct from 'patient' then raise exception 'invitation_wrong_role' using errcode = 'P0001'; end if;

  if inv.kind = 'patient' then
    insert into public.care_assignments (patient_id, professional_id)
    values (auth.uid(), inv.created_by)
    on conflict do nothing;
  else
    if exists (select 1 from public.care_assignments where patient_id = auth.uid()) then
      raise exception 'invitation_has_care_team' using errcode = 'P0001';
    end if;
    update public.profiles set role = inv.kind::public.app_role where id = auth.uid();
    if inv.share_patients then
      insert into public.care_assignments (patient_id, professional_id)
      select ca.patient_id, auth.uid() from public.care_assignments ca where ca.professional_id = inv.created_by
      on conflict do nothing;
    end if;
  end if;

  update public.invitations set used_by = auth.uid(), used_at = now() where id = inv.id;
  return inv.kind;
end $$;

revoke all on function public.create_invitation(text, boolean) from public, anon;
revoke all on function public.redeem_invitation(text) from public, anon;
grant execute on function public.create_invitation(text, boolean) to authenticated;
grant execute on function public.redeem_invitation(text) to authenticated;
