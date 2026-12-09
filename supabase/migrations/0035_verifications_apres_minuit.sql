-- =============================================================
-- 0035 — Vérifications planifiées : ne plus rater celle de la veille juste après minuit (#120, suite de 0025)
-- open_scheduled_checkins() ne regardait que le moment du jour (heure de Tunis). Une vérification prévue à 23:59,
-- avec un passage de process-checkins à 00:00:30, tombait le « lendemain » et n'était jamais créée.
-- Désormais le moment de la veille est aussi examiné, avec les mêmes règles : dans le délai de réponse, au plus une
-- vérification en attente par patient, jamais deux pour le même moment.
-- open_scheduled_checkins_at(p_now) porte la logique avec une heure donnée, pour la tester à minuit ; elle n'est
-- accordée à personne (seule open_scheduled_checkins(), réservée à service_role, l'appelle).
-- =============================================================

create function public.open_scheduled_checkins_at(p_now timestamptz) returns integer
language plpgsql volatile security definer set search_path = public as $$
declare
  s     public.checkin_settings%rowtype;
  today date := (p_now at time zone 'Africa/Tunis')::date;
  d     date;
  m     timestamptz;
  n     integer := 0;
begin
  for s in select * from public.checkin_settings where enabled and check_time is not null loop
    foreach d in array array[today - 1, today] loop
      m := public.checkin_moment(s, d);
      continue when m > p_now or p_now >= m + make_interval(mins => s.response_minutes);
      continue when exists (select 1 from public.pending_checkins p
                             where p.patient_id = s.patient_id
                               and (p.status = 'pending' or p.sent_at >= m - interval '1 minute'));
      insert into public.pending_checkins (patient_id, sent_at, due_at)
      values (s.patient_id, m, m + make_interval(mins => s.response_minutes));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.open_scheduled_checkins_at(timestamptz) from public, anon, authenticated, service_role;

create or replace function public.open_scheduled_checkins() returns integer
language sql volatile security definer set search_path = public as $$
  select public.open_scheduled_checkins_at(now())
$$;
revoke all on function public.open_scheduled_checkins() from public, anon, authenticated;
grant execute on function public.open_scheduled_checkins() to service_role;
