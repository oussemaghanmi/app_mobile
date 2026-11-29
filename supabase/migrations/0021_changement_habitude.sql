-- =============================================================
-- 0021 — « Changement par rapport à votre habitude » (#165 ; décision #143, ADR-0019, premier temps)
-- Calcul statistique dans la base, sans aucun envoi de données à un fournisseur de modèle, sans interprétation
-- médicale. Pour chaque variable quotidienne de l'appelant (douleur, selles, humeur, observance) :
--   - référence : les 28 jours qui précèdent la fenêtre récente ; médiane et écart absolu médian (MAD) ;
--   - fenêtre récente : les 5 derniers jours (jour de p_today inclus, calendrier de Tunis) ; médiane ;
--   - score robuste = (médiane récente − médiane de référence) / max(1,4826 × MAD, plancher de la variable) ;
--     plancher = résolution de l'échelle (1 point pour douleur et selles, 0,75 pour l'humeur, 5 % pour l'observance) ;
--   - signal si |score| ≥ p_threshold (seuil STATISTIQUE, pas un seuil médical).
-- Silencieuse quand l'historique est trop court : une variable n'apparaît que si la référence compte au moins
-- 14 jours renseignés et la fenêtre récente au moins 3.
-- security invoker : le RLS reste la barrière, et chaque requête filtre en plus patient_id = auth.uid().
-- Ne lit JAMAIS private_journal (règle 2 de CLAUDE.md).
-- =============================================================

create function public.my_habit_changes(p_today date default null, p_threshold numeric default 2.5)
returns table (
  variable         text,
  direction        text,
  score            numeric,
  recent_median    numeric,
  reference_median numeric,
  recent_days      integer,
  reference_days   integer,
  is_signal        boolean
)
language sql stable security invoker set search_path = public as $$
  with params as (
    select coalesce(p_today, (now() at time zone 'Africa/Tunis')::date) as today
  ),
  daily as (
    -- douleur et selles : moyenne des saisies du jour
    select 'pain'::text as variable, (s.logged_at at time zone 'Africa/Tunis')::date as day, avg(s.pain_level)::numeric as value
      from public.symptom_logs s
     where s.patient_id = auth.uid() and s.pain_level is not null
     group by 2
    union all
    select 'stools', (s.logged_at at time zone 'Africa/Tunis')::date, avg(s.stools_per_day)::numeric
      from public.symptom_logs s
     where s.patient_id = auth.uid() and s.stools_per_day is not null
     group by 2
    union all
    select 'mood', m.day, m.mood::numeric
      from public.mood_logs m
     where m.patient_id = auth.uid()
    union all
    -- observance : part des prises prévues ce jour-là (déjà passées) qui ont été cochées
    select 'adherence', (i.scheduled_at at time zone 'Africa/Tunis')::date,
           avg(case when i.status = 'taken' then 1 else 0 end)::numeric
      from public.medication_intakes i
     where i.patient_id = auth.uid() and i.scheduled_at <= now()
     group by 2
  ),
  windowed as (
    select d.variable, d.value,
           case when d.day between p.today - 4 and p.today then 'recent'
                when d.day between p.today - 32 and p.today - 5 then 'reference' end as win
      from daily d cross join params p
  ),
  ref as (
    select variable, count(*)::int as n,
           percentile_cont(0.5) within group (order by value)::numeric as med
      from windowed where win = 'reference' group by variable
  ),
  ref_mad as (
    select w.variable, percentile_cont(0.5) within group (order by abs(w.value - r.med))::numeric as mad
      from windowed w join ref r using (variable)
     where w.win = 'reference' group by w.variable
  ),
  rec as (
    select variable, count(*)::int as n,
           percentile_cont(0.5) within group (order by value)::numeric as med
      from windowed where win = 'recent' group by variable
  ),
  scored as (
    select r.variable, rec.med as recent_median, r.med as reference_median, rec.n as recent_days, r.n as reference_days,
           (rec.med - r.med) / greatest(1.4826 * m.mad,
             -- plancher = résolution de l'échelle : sur des notes entières, le MAD tombe à 0 dès que la majorité
             -- des jours ont la même valeur (constaté par le banc d'évaluation des tests)
             case r.variable when 'adherence' then 0.05 when 'mood' then 0.75 else 1 end) as score
      from ref r join ref_mad m using (variable) join rec using (variable)
     where r.n >= 14 and rec.n >= 3
  )
  select variable,
         case when score > 0 then 'higher' when score < 0 then 'lower' else 'same' end,
         round(score, 2), round(recent_median, 2), round(reference_median, 2), recent_days, reference_days,
         abs(score) >= p_threshold
    from scored
   order by abs(score) desc, variable
$$;

revoke all on function public.my_habit_changes(date, numeric) from public, anon;
grant execute on function public.my_habit_changes(date, numeric) to authenticated;

comment on function public.my_habit_changes(date, numeric) is
  'Écart des 5 derniers jours par rapport aux 28 précédents (médiane, MAD), sans interprétation médicale (ADR-0019).';
