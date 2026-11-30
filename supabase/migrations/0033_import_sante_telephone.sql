-- =============================================================
-- 0033 — Import des mesures depuis le magasin de santé du téléphone (#124 ; ADR-0014, ADR-0017, ADR-0026)
-- Health Connect (Android) maintenant, Apple Santé (iOS, #148) plus tard : même chemin, `source` distincte.
--   - Consentement (ADR-0014) : la ligne health_devices de connexion 'health_connect' (ou 'health_kit') EST le
--     consentement de la personne ; créée par elle (horodatée par created_at), supprimée pour le retirer. Une seule
--     par patient et par magasin.
--   - import_health_measurements(source, lignes) : refuse tout import sans ce consentement ; insère les lignes en
--     ignorant celles déjà importées (index unique patient + source + source_ref de 0015) ; rattache les mesures à
--     l'appareil et met à jour last_sync_at. security invoker : le RLS et le déclencheur de validation de 0016
--     s'appliquent comme pour une saisie.
-- Aucune nouvelle table : export_my_data() et la suppression de compte sont inchangés (mesures et appareils déjà
-- exportés et supprimés en cascade).
-- =============================================================

-- Une seule connexion par magasin de santé et par patient : c'est le consentement, pas un appareil physique.
create unique index health_devices_store_key on public.health_devices (patient_id, connection)
  where connection in ('health_connect', 'health_kit');

create function public.import_health_measurements(p_source text, p_rows jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  dev uuid;
  inserted integer;
begin
  if p_source is null or p_source not in ('health_connect', 'health_kit') then
    raise invalid_parameter_value using message = 'source d''import inconnue';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise invalid_parameter_value using message = 'lignes attendues sous forme de tableau';
  end if;
  -- Limite technique par appel (la synchronisation découpe en lots) : protège la base d'un envoi démesuré.
  if jsonb_array_length(p_rows) > 500 then
    raise program_limit_exceeded using message = 'trop de lignes dans un seul import (500 au plus)';
  end if;

  select id into dev from public.health_devices
   where patient_id = auth.uid() and connection = p_source;
  if dev is null then
    raise insufficient_privilege using message = 'consent_required';
  end if;

  with ins as (
    insert into public.health_measurements
      (kind, value_1, value_2, unit, measured_at, source, source_ref, device_id)
    select r.kind, r.value_1, r.value_2, r.unit, r.measured_at, p_source, r.source_ref, dev
      from jsonb_to_recordset(p_rows)
           as r(kind text, value_1 numeric, value_2 numeric, unit text, measured_at timestamptz, source_ref text)
     where r.source_ref is not null
    on conflict (patient_id, source, source_ref) where source_ref is not null do nothing
    returning 1
  )
  select count(*) into inserted from ins;

  update public.health_devices set last_sync_at = now() where id = dev;
  return inserted;
end $$;

revoke all on function public.import_health_measurements(text, jsonb) from public, anon;
grant execute on function public.import_health_measurements(text, jsonb) to authenticated;

comment on function public.import_health_measurements(text, jsonb) is
  'Import (Health Connect, Apple Santé) des mesures du patient connecté, seulement après consentement '
  '(health_devices de la même connexion) ; doublons ignorés par source_ref. security invoker.';
