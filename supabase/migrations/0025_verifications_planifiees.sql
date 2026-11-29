-- =============================================================
-- 0025 — « Allez-vous bien ? » : le SERVEUR ouvre la vérification à l'heure choisie (#120, ADR-0016)
-- Une notification locale ne réveille pas l'application fermée : si l'échéance n'était enregistrée qu'à l'ouverture de
-- la notification (start_checkin, 0023), une personne qui ne répond pas ne déclencherait jamais d'escalade. Désormais
-- la fonction planifiée process-checkins appelle d'abord open_scheduled_checkins() : chaque jour, à l'heure choisie
-- (reportée à la fin de la plage de silence si elle y tombe, heure de Tunis), une vérification en attente est créée
-- avec son échéance. Le téléphone affiche la notification à la même heure et ne fait que répondre (answer_checkin).
-- current_checkin() donne au patient la vérification en attente à laquelle répondre.
-- =============================================================

-- Moment de la vérification d'un jour donné, en tenant compte de la plage de silence (comme l'application).
create function public.checkin_moment(p_settings public.checkin_settings, p_day date) returns timestamptz
language sql immutable as $$
  select ((p_day + case
             when p_settings.quiet_start is null or p_settings.quiet_start = p_settings.quiet_end then p_settings.check_time
             when p_settings.quiet_start < p_settings.quiet_end
                  and p_settings.check_time >= p_settings.quiet_start and p_settings.check_time < p_settings.quiet_end
               then p_settings.quiet_end
             when p_settings.quiet_start > p_settings.quiet_end
                  and (p_settings.check_time >= p_settings.quiet_start or p_settings.check_time < p_settings.quiet_end)
               then p_settings.quiet_end
             else p_settings.check_time end) at time zone 'Africa/Tunis')
$$;
revoke all on function public.checkin_moment(public.checkin_settings, date) from public, anon, authenticated;

-- Crée les vérifications du jour dont le moment est arrivé (au plus une par jour et par patient, jamais deux en
-- attente). Une vérification créée trop tard (serveur arrêté plus longtemps que le délai) n'est pas créée.
create function public.open_scheduled_checkins() returns integer
language plpgsql volatile security definer set search_path = public as $$
declare
  s     public.checkin_settings%rowtype;
  today date := (now() at time zone 'Africa/Tunis')::date;
  m     timestamptz;
  n     integer := 0;
begin
  for s in select * from public.checkin_settings where enabled and check_time is not null loop
    m := public.checkin_moment(s, today);
    continue when m > now() or now() >= m + make_interval(mins => s.response_minutes);
    continue when exists (select 1 from public.pending_checkins p
                           where p.patient_id = s.patient_id
                             and (p.status = 'pending' or p.sent_at >= m - interval '1 minute'));
    insert into public.pending_checkins (patient_id, sent_at, due_at)
    values (s.patient_id, m, m + make_interval(mins => s.response_minutes));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.open_scheduled_checkins() from public, anon, authenticated;
grant execute on function public.open_scheduled_checkins() to service_role;

-- La vérification en attente de la personne connectée (à afficher et à laquelle répondre), s'il y en a une.
create function public.current_checkin() returns setof public.pending_checkins
language sql stable security invoker set search_path = public as $$
  select * from public.pending_checkins
   where patient_id = auth.uid() and status = 'pending'
   order by sent_at desc limit 1
$$;
revoke all on function public.current_checkin() from public, anon;
grant execute on function public.current_checkin() to authenticated;
