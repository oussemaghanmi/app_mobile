-- =============================================================
-- 0017 — Suppression du compte d'un soignant (#65, décision provisoire C : ADR-0012)
-- Un compte qui a écrit au moins une prescription ou une observation infirmière ne peut pas être supprimé :
-- ces écritures font partie du dossier des patients. Jusqu'ici la base le refusait par une erreur brute de clé
-- étrangère (23503) ; delete_my_account() vérifie désormais avant de supprimer et renvoie un message clair.
-- Le cas vaut aussi pour un ancien soignant repassé « patient » par l'administration (docs/ADMIN.md).
-- Rien ne change pour un patient ni pour un soignant sans écriture : suppression en cascade comme avant.
-- La fonction reste security definer, sans droit pour public ni anon (0001).
-- =============================================================

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if exists (select 1 from public.prescriptions where prescribed_by = auth.uid())
     or exists (select 1 from public.nursing_notes where nurse_id = auth.uid()) then
    raise exception using
      errcode = 'P0001',
      message = 'caregiver_has_history',
      detail  = 'Ce compte a écrit des prescriptions ou des observations qui font partie du dossier de patients.',
      hint    = 'Demander le retrait des accès à l''administration (docs/ADMIN.md, ADR-0012).';
  end if;
  delete from auth.users where id = auth.uid();   -- cascade sur toutes les tables
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
