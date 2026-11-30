-- =============================================================
-- 0029 — Glossaire validé des noms de médicaments (#210, plan #192, ADR-0023)
-- Pourquoi : une explication en arabe qui écrirait un nom de médicament inconnu de la personne, ou faux, serait
-- dangereuse. Les noms sont préparés une fois, VALIDÉS par une personne (pharmacien ou médecin de l'équipe), lus en
-- base. Aucune recherche web à l'exécution. Le modèle ne traduit jamais un nom.
--   - drug_glossary : nom latin (tel qu'écrit sur la boîte), ingrédient actif, nom français, forme arabe facultative
--     (avec son type, renseigné seulement si la source le dit), source obligatoire, statut, validateur (texte : il
--     n'existe pas de rôle « pharmacien » dans le RBAC).
--   - Lecture : les lignes validées pour toute personne connectée ; un médecin lit en plus SES candidats.
--   - Écriture : aucun droit pour les utilisateurs (ni anon). Validation, rejet et import : administration seulement
--     (SQL Editor ou service_role, docs/glossaire-medicaments.md). La création d'un candidat par un médecin est une
--     fonction de #211.
--   - Une ligne validée n'est jamais modifiée sur place : un changement crée une nouvelle ligne ; l'ancienne devient
--     « superseded » (remplacée) ou « rejected ». Une ligne validée ne se supprime pas.
--   - created_by : mis à null si le compte disparaît (ni blocage ni perte du glossaire, comme ADR-0012).
-- Contenu de référence, non personnel : export_my_data() ne change pas.
-- =============================================================

-- Clé de comparaison : minuscules, sans accents (liste fixe, sans extension), espaces réduits.
create function public.drug_name_key(p_name text) returns text
language sql immutable set search_path = public as $$
  select lower(regexp_replace(btrim(translate(p_name, 'ÀÂÄÉÈÊËÎÏÔÖÙÛÜÇÑàâäéèêëîïôöùûüçñ', 'AAAEEEEIIOOUUUCNaaaeeeeiioouuucn')), '\s+', ' ', 'g'))
$$;
revoke all on function public.drug_name_key(text) from public, anon, authenticated;

create table public.drug_glossary (
  id                uuid primary key default gen_random_uuid(),
  latin_name        text not null check (char_length(btrim(latin_name)) between 1 and 120),
  name_key          text not null,
  active_ingredient text check (active_ingredient is null or char_length(btrim(active_ingredient)) between 1 and 120),
  french_name       text check (french_name is null or char_length(btrim(french_name)) between 1 and 120),
  arabic_name       text check (arabic_name is null or char_length(btrim(arabic_name)) between 1 and 120),
  -- seulement si la source le dit : « translittération » (lettres latines écrites en arabe) ou « usage reconnu »
  arabic_kind       text check (arabic_kind in ('transliteration', 'recognized_use')),
  source            text not null check (char_length(btrim(source)) between 1 and 300),
  source_url        text check (source_url is null or (source_url ~ '^https?://' and char_length(source_url) <= 500)),
  status            text not null default 'candidate' check (status in ('candidate', 'validated', 'superseded', 'rejected')),
  validated_by      text check (validated_by is null or char_length(btrim(validated_by)) between 1 and 120),
  validated_at      timestamptz,
  replaced_by       uuid references public.drug_glossary(id),
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  constraint drug_glossary_arabic_pair check ((arabic_name is null) = (arabic_kind is null)),
  constraint drug_glossary_validated_has_validator
    check (status <> 'validated' or (validated_by is not null and validated_at is not null)),
  constraint drug_glossary_replaced_status check (replaced_by is null or (status = 'superseded' and replaced_by <> id))
);
-- Un seul nom validé par clé ; un candidat par médecin et par clé.
create unique index drug_glossary_validated_key on public.drug_glossary (name_key) where status = 'validated';
create unique index drug_glossary_candidate_key on public.drug_glossary (created_by, name_key)
  where status = 'candidate' and created_by is not null;
create index on public.drug_glossary (name_key);

alter table public.drug_glossary enable row level security;
create policy dg_select on public.drug_glossary for select to authenticated
  using (status = 'validated' or (status = 'candidate' and created_by = auth.uid()));
revoke all on public.drug_glossary from anon, authenticated;
grant select on public.drug_glossary to authenticated;

-- Clé calculée par la base : jamais fournie par un client.
create function public.drug_glossary_prepare() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.name_key := public.drug_name_key(new.latin_name);
  return new;
end $$;
revoke all on function public.drug_glossary_prepare() from public, anon, authenticated;
create trigger drug_glossary_prepare before insert or update on public.drug_glossary
  for each row execute function public.drug_glossary_prepare();

-- Une ligne validée ne change pas sur place ; elle peut seulement devenir « superseded » ou « rejected » (contenu
-- inchangé). Une ligne « superseded » peut recevoir, une seule fois, le lien vers sa remplaçante (replaced_by) : le
-- remplacement se fait en 3 temps (ancienne ligne « superseded », nouvelle ligne validée, lien), car deux lignes
-- validées de même nom ne peuvent pas coexister. Une ligne rejetée ne change plus. Une ligne validée ou remplacée ne
-- se supprime pas.
create function public.drug_glossary_guard() returns trigger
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
create trigger drug_glossary_guard before update or delete on public.drug_glossary
  for each row execute function public.drug_glossary_guard();
