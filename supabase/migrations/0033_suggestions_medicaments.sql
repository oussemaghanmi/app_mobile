-- =============================================================
-- 0033 — Suggestions de médicaments pour le médecin (#211, plan #192, ADR-0024)
-- Le nom du médicament d'une prescription était un texte libre : « Imurel », « imurel » et « Imurell » faisaient trois
-- médicaments, sans lien possible avec le glossaire (0030) ni avec les notices (0028).
--   - prescriptions.glossary_id : lien EXPLICITE vers une ligne du glossaire (nullable). Le choisir aligne
--     `medication` sur le nom latin du glossaire. Les prescriptions antérieures gardent null : rien n'est deviné.
--     Archivé dans prescription_versions (0029) comme les autres colonnes métier ; exporté par to_jsonb.
--   - drug_glossary.usage_count : simple compteur global (pas une donnée de patient), +1 à chaque prescription liée.
--   - suggest_medications(prefix, max) : médecins seulement ; noms qui COMMENCENT par les lettres tapées (sans casse
--     ni accents, clé drug_name_key de 0030, sans l'extension unaccent) parmi les lignes validées et les candidats du
--     médecin lui-même. Tri : (1) usage par CE médecin (ses prescriptions liées), (2) usage global, (3) ordre
--     alphabétique de la clé, puis du nom. Renvoie des noms et des compteurs, jamais une donnée de patient.
--   - propose_medication(name) : le médecin écrit un nom absent ; une ligne « candidate » visible de lui seul est créée
--     (ou retrouvée sur la clé). Au plus 50 candidats en attente par médecin. Jamais d'apprentissage global : un
--     candidat n'apparaît chez personne d'autre et ne sert pas de notice tant que l'administration ne l'a pas validé.
--   - purge_stale_drug_candidates() : service_role seulement ; supprime les candidats de plus de 180 jours qu'aucune
--     prescription (ni version archivée) ne cite. Une prescription enregistrée n'est jamais modifiée.
-- export_my_data() ne change pas (la colonne suit to_jsonb(prescriptions) et to_jsonb(prescription_versions)).
-- =============================================================

-- ---------- Compteur global sur le glossaire ----------
alter table public.drug_glossary
  add column usage_count integer not null default 0 check (usage_count >= 0);
comment on column public.drug_glossary.usage_count is
  'Nombre de prescriptions liées à cette ligne (compteur, aucune donnée de patient) ; tri des suggestions (#211).';

-- La garde de 0030 interdit toute modification d'une ligne validée : on autorise en plus le seul changement du compteur.
create or replace function public.drug_glossary_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  same_content boolean;
begin
  if tg_op = 'DELETE' then
    if old.status in ('validated', 'superseded') then
      raise exception 'drug_glossary : une ligne validée ne se supprime pas' using errcode = 'P0001';
    end if;
    return old;
  end if;
  -- seul le compteur d'usage change (déclencheur des prescriptions) : autorisé quel que soit le statut
  if (to_jsonb(new) - 'usage_count') = (to_jsonb(old) - 'usage_count') then
    return new;
  end if;
  if old.status = 'candidate' then
    return new;
  end if;
  same_content :=
    (new.latin_name, new.active_ingredient, new.french_name, new.arabic_name, new.arabic_kind, new.source,
     new.source_url, new.validated_by, new.validated_at, new.created_by)
    is not distinct from
    (old.latin_name, old.active_ingredient, old.french_name, old.arabic_name, old.arabic_kind, old.source,
     old.source_url, old.validated_by, old.validated_at, old.created_by);
  if same_content and old.status = 'validated' and new.status in ('superseded', 'rejected')
     and new.replaced_by is not distinct from old.replaced_by then
    return new;
  end if;
  if same_content and old.status = 'superseded' and new.status = 'superseded'
     and old.replaced_by is null and new.replaced_by is not null then
    return new;
  end if;
  raise exception 'drug_glossary : une ligne validée, remplacée ou rejetée ne se modifie pas sur place' using errcode = 'P0001';
end $$;
revoke all on function public.drug_glossary_guard() from public, anon, authenticated;

-- ---------- Lien prescription → glossaire ----------
alter table public.prescriptions
  add column glossary_id uuid references public.drug_glossary(id);
create index on public.prescriptions (glossary_id);
create index on public.prescriptions (prescribed_by, glossary_id);
comment on column public.prescriptions.glossary_id is
  'Ligne du glossaire choisie par le médecin (#211) ; null = nom libre ou prescription antérieure (aucun rapprochement deviné).';

-- 0011 n'accorde update que colonne par colonne (même piège que 0027) ; insert : droit de table existant (rx_insert).
grant update (glossary_id) on public.prescriptions to authenticated;

-- Vérifie le lien et aligne le nom :
--   - la ligne doit être validée, ou un candidat de l'auteur de la requête (un médecin ne cite pas le candidat d'un
--     confrère, même s'il en connaît l'identifiant) ;
--   - le nom écrit doit avoir la même clé que la ligne ; il est alors remplacé par le nom latin du glossaire ;
--   - le médecin change le nom sans toucher au lien : le lien devient null (il ne désigne plus ce médicament).
create function public.prescriptions_glossary_link() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  g public.drug_glossary%rowtype;
begin
  if tg_op = 'UPDATE' and new.glossary_id is not distinct from old.glossary_id then
    if new.glossary_id is not null
       and public.drug_name_key(new.medication) is distinct from public.drug_name_key(old.medication) then
      new.glossary_id := null;
    end if;
    return new;
  end if;
  if new.glossary_id is null then
    return new;
  end if;
  select * into g from public.drug_glossary where id = new.glossary_id;
  if not found
     or not (g.status = 'validated'
             or (g.status = 'candidate' and (auth.uid() is null or g.created_by = auth.uid()))) then
    raise exception 'prescriptions : ligne du glossaire inconnue ou non autorisée' using errcode = '42501';
  end if;
  if public.drug_name_key(new.medication) is distinct from g.name_key then
    raise exception 'prescriptions : le nom du médicament ne correspond pas à la ligne du glossaire' using errcode = '22023';
  end if;
  new.medication := g.latin_name;
  return new;
end $$;
revoke all on function public.prescriptions_glossary_link() from public, anon, authenticated;
create trigger prescriptions_glossary_link
  before insert or update of glossary_id, medication on public.prescriptions
  for each row execute function public.prescriptions_glossary_link();

-- +1 sur la ligne liée (création, ou nouveau lien). Jamais décrémenté : c'est une mesure de popularité, pas un
-- inventaire (un simple compteur, comme demandé dans #211, sans recalcul).
create function public.prescriptions_count_usage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.drug_glossary set usage_count = usage_count + 1 where id = new.glossary_id;
  return null;
end $$;
revoke all on function public.prescriptions_count_usage() from public, anon, authenticated;
create trigger prescriptions_count_usage_insert
  after insert on public.prescriptions
  for each row when (new.glossary_id is not null)
  execute function public.prescriptions_count_usage();
create trigger prescriptions_count_usage_update
  after update of glossary_id on public.prescriptions
  for each row when (new.glossary_id is not null and new.glossary_id is distinct from old.glossary_id)
  execute function public.prescriptions_count_usage();

-- ---------- Historique (0029) : glossary_id archivé aussi ----------
alter table public.prescription_versions
  add column glossary_id uuid references public.drug_glossary(id);

create or replace function public.prescriptions_archive_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_next int;
  v_from timestamptz;
begin
  select coalesce(max(version), 0) + 1, coalesce(max(replaced_at), old.created_at)
    into v_next, v_from
    from public.prescription_versions where prescription_id = old.id;
  insert into public.prescription_versions
    (prescription_id, patient_id, version, medication, dosage, times_of_day, start_date, end_date, active,
     missed_dose_note, glossary_id, valid_from, changed_by)
  values
    (old.id, old.patient_id, v_next, old.medication, old.dosage, old.times_of_day, old.start_date, old.end_date,
     old.active, old.missed_dose_note, old.glossary_id, v_from, auth.uid());
  return new;
end $$;
revoke all on function public.prescriptions_archive_version() from public, anon, authenticated;

drop trigger prescriptions_archive_version on public.prescriptions;
create trigger prescriptions_archive_version
  before update on public.prescriptions
  for each row
  when (old.medication is distinct from new.medication
        or old.dosage is distinct from new.dosage
        or old.times_of_day is distinct from new.times_of_day
        or old.start_date is distinct from new.start_date
        or old.end_date is distinct from new.end_date
        or old.active is distinct from new.active
        or old.missed_dose_note is distinct from new.missed_dose_note
        or old.glossary_id is distinct from new.glossary_id)
  execute function public.prescriptions_archive_version();

-- ---------- Suggestions ----------
create function public.suggest_medications(p_prefix text, p_max integer default 10)
returns table (
  id                uuid,
  latin_name        text,
  active_ingredient text,
  french_name       text,
  validated         boolean,
  my_usage          integer,
  global_usage      integer
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_key text := public.drug_name_key(coalesce(left(p_prefix, 120), ''));
  v_max int  := least(greatest(coalesce(p_max, 10), 1), 25);
begin
  if auth.uid() is null or public.my_role() is distinct from 'doctor' then
    raise exception 'suggest_medications : réservé aux médecins' using errcode = '42501';
  end if;
  if v_key = '' then
    return;
  end if;
  return query
    select g.id, g.latin_name, g.active_ingredient, g.french_name, g.status = 'validated',
           coalesce(m.n, 0)::int, g.usage_count
      from public.drug_glossary g
      left join lateral (
        select count(*) as n from public.prescriptions p
         where p.glossary_id = g.id and p.prescribed_by = auth.uid()
      ) m on true
     where left(g.name_key, char_length(v_key)) = v_key
       and (g.status = 'validated'
            or (g.status = 'candidate' and g.created_by = auth.uid()
                -- un candidat dont le nom a depuis été validé n'est plus proposé (la ligne validée l'est)
                and not exists (select 1 from public.drug_glossary v
                                 where v.status = 'validated' and v.name_key = g.name_key)))
     order by coalesce(m.n, 0) desc, g.usage_count desc, g.name_key, g.latin_name
     limit v_max;
end $$;
revoke all on function public.suggest_medications(text, integer) from public, anon;
grant execute on function public.suggest_medications(text, integer) to authenticated;

-- ---------- Apprendre un nouveau nom (candidat du médecin seul) ----------
create function public.propose_medication(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_key  text;
  v_id   uuid;
begin
  if auth.uid() is null or public.my_role() is distinct from 'doctor' then
    raise exception 'propose_medication : réservé aux médecins' using errcode = '42501';
  end if;
  -- 2 à 120 caractères ; lettres latines (accents compris), chiffres et ponctuation d'un nom de boîte seulement.
  if char_length(v_name) not between 2 and 120
     or v_name !~ '^[A-Za-zÀ-ÖØ-öø-ÿ0-9][A-Za-zÀ-ÖØ-öø-ÿ0-9 .,''/()+%-]*$' then
    raise exception 'propose_medication : nom invalide' using errcode = '22023';
  end if;
  v_key := public.drug_name_key(v_name);

  select g.id into v_id from public.drug_glossary g where g.status = 'validated' and g.name_key = v_key;
  if found then
    return v_id;
  end if;
  select g.id into v_id from public.drug_glossary g
   where g.status = 'candidate' and g.created_by = auth.uid() and g.name_key = v_key;
  if found then
    return v_id;
  end if;

  -- Au plus 50 candidats en attente par médecin : assez pour les noms absents du glossaire entre deux relectures
  -- par l'administration, assez peu pour qu'un champ mal utilisé ne remplisse pas la table.
  if (select count(*) from public.drug_glossary g
       where g.status = 'candidate' and g.created_by = auth.uid()) >= 50 then
    raise exception 'propose_medication : trop de noms en attente de validation' using errcode = 'P0001';
  end if;

  insert into public.drug_glossary (latin_name, source, status, created_by)
  values (v_name, 'Proposé par un médecin dans une ordonnance (#211), non validé', 'candidate', auth.uid())
  on conflict (created_by, name_key) where status = 'candidate' and created_by is not null do nothing
  returning drug_glossary.id into v_id;
  if v_id is null then
    select g.id into v_id from public.drug_glossary g
     where g.status = 'candidate' and g.created_by = auth.uid() and g.name_key = v_key;
  end if;
  return v_id;
end $$;
revoke all on function public.propose_medication(text) from public, anon;
grant execute on function public.propose_medication(text) to authenticated;

-- ---------- Purge des candidats abandonnés (administration) ----------
-- 180 jours : proposition à valider par l'équipe (#211). Lancée à la main ou par une tâche planifiée (non branchée ici).
create function public.purge_stale_drug_candidates(p_age interval default interval '180 days') returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  delete from public.drug_glossary g
   where g.status = 'candidate'
     and g.created_at < now() - p_age
     and not exists (select 1 from public.prescriptions p where p.glossary_id = g.id)
     and not exists (select 1 from public.prescription_versions v where v.glossary_id = g.id);
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function public.purge_stale_drug_candidates(interval) from public, anon, authenticated;
grant execute on function public.purge_stale_drug_candidates(interval) to service_role;
