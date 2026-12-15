-- Administrateurs (ADR-0032) : une personne de confiance gère les rôles depuis l'application.
-- Les fonctions s'appellent manage_* : le préfixe admin_* reste réservé à service_role (garde-fou de administration.test.sql).
-- Le premier administrateur est désigné UNE SEULE FOIS dans l'éditeur SQL de Supabase :
--   insert into public.admins (user_id) select id from auth.users where lower(email) = lower('adresse@exemple.com');
-- Ensuite, tout se fait dans l'écran « Administration » : donner le rôle médecin, infirmier ou patient,
-- et nommer d'autres administrateurs. L'administration est un droit EN PLUS du rôle (un médecin peut être admin) ;
-- elle ne donne accès à aucune donnée de santé : seulement nom, adresse e-mail et rôle des comptes.

create table public.admins (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

-- Chacun peut seulement savoir s'il est lui-même administrateur. Aucune écriture directe : tout passe par les fonctions.
create policy admins_select_self on public.admins for select to authenticated using (user_id = auth.uid());
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- Liste des comptes pour l'écran Administration (200 au plus, filtre sur nom ou e-mail).
create function public.manage_list_users(p_search text default '')
returns table (id uuid, first_name text, last_name text, email text, role public.app_role, is_admin boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  q text := '%' || lower(coalesce(trim(p_search), '')) || '%';
begin
  if not public.is_admin() then raise exception 'admin_only' using errcode = '42501'; end if;
  return query
    select p.id, p.first_name, p.last_name, u.email::text, p.role,
           exists (select 1 from public.admins a where a.user_id = p.id), p.created_at
      from public.profiles p
      join auth.users u on u.id = p.id
     where lower(coalesce(u.email, '')) like q
        or lower(p.first_name || ' ' || p.last_name) like q
     order by p.created_at desc
     limit 200;
end $$;

-- Change le rôle d'un compte. Les affectations qui ne correspondent plus au nouveau rôle sont retirées
-- (un patient devenu soignant n'est plus suivi ; un soignant redevenu patient ne suit plus personne),
-- ainsi que ses codes d'invitation non utilisés. Les données personnelles du compte ne sont pas touchées.
create function public.manage_change_role(p_user uuid, p_role public.app_role) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_role is null then raise exception 'manage_change_role : rôle manquant' using errcode = '22023'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'manage_change_role : compte inconnu' using errcode = '22023';
  end if;
  if p_role = 'patient' then
    delete from public.care_assignments where professional_id = p_user;
  else
    delete from public.care_assignments where patient_id = p_user;
  end if;
  delete from public.invitations where created_by = p_user and used_at is null;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- Nomme ou retire un administrateur. On ne peut pas se retirer soi-même (il reste toujours au moins un admin).
create function public.manage_set_admin(p_user uuid, p_admin boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin_only' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'manage_set_admin : compte inconnu' using errcode = '22023';
  end if;
  if coalesce(p_admin, false) then
    insert into public.admins (user_id, granted_by) values (p_user, auth.uid()) on conflict do nothing;
  else
    if p_user = auth.uid() then raise exception 'admin_cannot_remove_self' using errcode = 'P0001'; end if;
    delete from public.admins where user_id = p_user;
  end if;
end $$;

revoke execute on function public.is_admin()                                  from public, anon;
revoke execute on function public.manage_list_users(text)                      from public, anon;
revoke execute on function public.manage_change_role(uuid, public.app_role)    from public, anon;
revoke execute on function public.manage_set_admin(uuid, boolean)              from public, anon;
grant  execute on function public.is_admin()                                  to authenticated;
grant  execute on function public.manage_list_users(text)                      to authenticated;
grant  execute on function public.manage_change_role(uuid, public.app_role)    to authenticated;
grant  execute on function public.manage_set_admin(uuid, boolean)              to authenticated;
