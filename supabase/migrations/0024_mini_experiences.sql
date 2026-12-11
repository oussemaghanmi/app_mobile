-- =============================================================
-- 0024 — « Mes mini-expériences » : essais N-de-1 d'habitudes de vie (#174 ; décision #143, ADR-0019)
-- Calcul en base, sans envoi de données à un fournisseur de modèle, sans interprétation médicale.
--   - n1_experiments : une habitude de vie de la LISTE FERMÉE (jamais un médicament ni un changement de traitement ;
--     l'alimentation n'y figure pas car elle demande l'accord du médecin), un critère suivi (douleur, selles, humeur),
--     un calendrier « avec » (A) / « sans » (B) tiré au hasard par blocs équilibrés (AB ou BA), des périodes de
--     quelques jours.
--   - n1_experiment_result() : moyennes par condition, en écartant les premiers jours de chaque période (« lavage ») ;
--     probabilité a posteriori que les périodes AVEC l'habitude aient été meilleures (a priori plat, approximation
--     normale) ; l'erreur type est gonflée selon l'autocorrélation d'un jour au suivant (les symptômes ne sont pas
--     indépendants d'un jour à l'autre). Verdict : insufficient, little_difference, likely_better, likely_worse
--     (seuils STATISTIQUES 0,975 et 0,025, sans valeur médicale : sur 300 expériences simulées SANS effet, ils donnent
--     environ 5 % de verdicts « probablement », contre 18 % avec 0,9 et 0,1 ; voir le banc des tests).
-- export_my_data() est remplacée (29 clés).
-- =============================================================

-- Index manquant depuis 0001 : les lectures par patient et par jour (suivi, habitude, mini-expériences) parcouraient
-- toute la table des symptômes.
create index if not exists symptom_logs_patient_logged_idx on public.symptom_logs (patient_id, logged_at);

create table public.n1_experiments (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  habit       text not null check (habit in ('sleep_routine', 'daily_walk', 'breathing', 'hydration', 'smoking_stop')),
  outcome     text not null check (outcome in ('pain', 'stools', 'mood')),
  start_date  date not null,
  period_days smallint not null default 7 check (period_days between 3 and 14),
  washout_days smallint not null default 1 check (washout_days between 0 and 3),
  schedule    text[] not null check (cardinality(schedule) between 2 and 8 and schedule <@ array['A', 'B']),
  status      text not null default 'active' check (status in ('active', 'completed', 'stopped')),
  created_at  timestamptz not null default now(),
  constraint n1_washout check (washout_days < period_days)
);
create index on public.n1_experiments (patient_id);

alter table public.n1_experiments enable row level security;
create policy n1_select on public.n1_experiments for select to authenticated using (patient_id = auth.uid());
create policy n1_update on public.n1_experiments for update to authenticated
  using (patient_id = auth.uid()) with check (patient_id = auth.uid());
create policy n1_delete on public.n1_experiments for delete to authenticated using (patient_id = auth.uid());
-- Création par create_n1_experiment() seulement (calendrier tiré au hasard par la base) ; seul le statut change.
revoke all on public.n1_experiments from anon, authenticated;
grant select, delete on public.n1_experiments to authenticated;
grant update (status) on public.n1_experiments to authenticated;

create function public.create_n1_experiment(
  p_habit text, p_outcome text, p_start date default null, p_period_days integer default 7, p_blocks integer default 2
) returns public.n1_experiments
language plpgsql volatile security definer set search_path = public as $$
declare
  sched text[] := '{}';
  row   public.n1_experiments%rowtype;
  i     int;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if public.my_role() <> 'patient' then
    raise exception 'create_n1_experiment : réservé aux patients' using errcode = '42501';
  end if;
  if p_blocks not between 1 and 4 then raise exception 'p_blocks hors de 1 à 4' using errcode = '22023'; end if;
  for i in 1..p_blocks loop
    sched := sched || case when random() < 0.5 then array['A', 'B'] else array['B', 'A'] end;
  end loop;
  insert into public.n1_experiments (patient_id, habit, outcome, start_date, period_days, schedule)
  values (auth.uid(), p_habit, p_outcome,
          coalesce(p_start, (now() at time zone 'Africa/Tunis')::date + 1), p_period_days, sched)
  returning * into row;
  return row;
end $$;

-- Fonction de répartition de la loi normale (approximation d'Abramowitz et Stegun 7.1.26, erreur < 1,5e-7).
create function public.n1_normal_cdf(x double precision) returns double precision
language sql immutable as $$
  select case when x is null then null else
    0.5 * (1 + sign(x) * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t
           + 0.254829592) * t * exp(-(x * x / 2))))
  end
  from (select 1 / (1 + 0.3275911 * abs(x) / sqrt(2)) as t) s
$$;

create function public.n1_experiment_result(p_experiment uuid, p_today date default null)
returns table (
  n_with integer, n_without integer, mean_with numeric, mean_without numeric,
  prob_better numeric, autocorrelation numeric, verdict text
)
language sql stable security invoker set search_path = public as $$
  with e as (
    select * from public.n1_experiments where id = p_experiment and patient_id = auth.uid()
  ),
  days as (
    select e.*, d::date as day,
           (d::date - e.start_date) / e.period_days as period_index,
           (d::date - e.start_date) % e.period_days as day_in_period
      from e, generate_series(e.start_date,
                              least(e.start_date + cardinality(e.schedule) * e.period_days - 1,
                                    coalesce(p_today, (now() at time zone 'Africa/Tunis')::date)),
                              interval '1 day') d
  ),
  daily as (
    select d.day, d.schedule[d.period_index + 1] as cond, d.outcome,
           case d.outcome
             when 'pain'   then (select avg(s.pain_level) from public.symptom_logs s
                                  where s.patient_id = auth.uid() and s.pain_level is not null
                                    and (s.logged_at at time zone 'Africa/Tunis')::date = d.day)
             when 'stools' then (select avg(s.stools_per_day) from public.symptom_logs s
                                  where s.patient_id = auth.uid() and s.stools_per_day is not null
                                    and (s.logged_at at time zone 'Africa/Tunis')::date = d.day)
             else (select m.mood from public.mood_logs m where m.patient_id = auth.uid() and m.day = d.day)
           end::double precision as value
      from days d
     where d.day_in_period >= d.washout_days
  ),
  obs as (select * from daily where value is not null),
  stats as (
    select count(*) filter (where cond = 'A') as na, count(*) filter (where cond = 'B') as nb,
           avg(value) filter (where cond = 'A') as ma, avg(value) filter (where cond = 'B') as mb,
           coalesce(var_samp(value) filter (where cond = 'A'), 0) as va,
           coalesce(var_samp(value) filter (where cond = 'B'), 0) as vb,
           max(outcome) as outcome
      from obs
  ),
  resid as (
    select o.day, o.value - case o.cond when 'A' then s.ma else s.mb end as r from obs o, stats s
  ),
  ac as (
    -- autocorrélation d'ordre 1 des résidus, bornée à [0 ; 0,9] (une valeur négative ne réduit pas l'incertitude)
    select greatest(0, least(0.9, coalesce(
             sum(r * prev) / nullif(sum(r * r), 0), 0))) as rho
      from (select r, lag(r) over (order by day) as prev from resid) x
  ),
  post as (
    select s.*, ac.rho,
           -- écart orienté pour que positif = mieux AVEC l'habitude (douleur et selles : plus bas ; humeur : plus haut)
           case when s.outcome = 'mood' then s.ma - s.mb else s.mb - s.ma end as better_diff,
           sqrt(((1 + ac.rho) / (1 - ac.rho)) * (s.va / nullif(s.na, 0) + s.vb / nullif(s.nb, 0))) as se
      from stats s, ac
  )
  select na::int, nb::int, round(ma::numeric, 2), round(mb::numeric, 2),
         case when na < 5 or nb < 5 then null
              when se = 0 then case when better_diff > 0 then 1 when better_diff < 0 then 0 else 0.5 end
              else round(public.n1_normal_cdf(better_diff / se)::numeric, 3) end,
         round(rho::numeric, 2),
         case when na < 5 or nb < 5 then 'insufficient'
              when (case when se = 0 then sign(better_diff) * 1 else public.n1_normal_cdf(better_diff / se) end) >= 0.975
                then 'likely_better'
              when se = 0 and better_diff < 0 then 'likely_worse'
              when se > 0 and public.n1_normal_cdf(better_diff / se) <= 0.025 then 'likely_worse'
              else 'little_difference' end
    from post
$$;

revoke all on function public.create_n1_experiment(text, text, date, integer, integer) from public, anon;
revoke all on function public.n1_experiment_result(uuid, date) from public, anon;
grant execute on function public.create_n1_experiment(text, text, date, integer, integer) to authenticated;
grant execute on function public.n1_experiment_result(uuid, date) to authenticated;
revoke all on function public.n1_normal_cdf(double precision) from public, anon;
grant execute on function public.n1_normal_cdf(double precision) to authenticated;

-- ---------- Export (29 clés) ----------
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
    'pending_checkins',    coalesce((select jsonb_agg(to_jsonb(t) order by t.sent_at) from public.pending_checkins t where t.patient_id = auth.uid()), '[]'::jsonb),
    'n1_experiments',      coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from public.n1_experiments t where t.patient_id = auth.uid()), '[]'::jsonb)
  )
$$;

comment on function public.export_my_data() is
  'Export complet (29 clés) des données de la personne connectée. security invoker + filtre auth.uid().';
