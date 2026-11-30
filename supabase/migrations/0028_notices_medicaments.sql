-- =============================================================
-- 0028 — Base documentaire des notices (#199, plan #192, ADR-0022) : partie « retrouver » de « Mon traitement
-- expliqué ». Contenu de RÉFÉRENCE, non personnel (aucune ligne liée à un patient) : export_my_data() inchangé.
--   - drug_documents : une notice par médicament, langue et VERSION ; une nouvelle version ne remplace pas
--     l'ancienne, qui passe en `superseded` et reste lisible. Brouillons invisibles.
--   - drug_document_passages : passages citables (rubrique, ordre) ; immuables une fois le document validé.
--   - medication_aliases : correspondance EXPLICITE, validée par une personne, entre le nom libre d'une
--     prescription et un médicament documenté. Aucun rapprochement approximatif : sans correspondance, aucun
--     document, et la fonction d'explication dit qu'elle ne sait pas (#200).
--   - ingest_drug_document() (service_role) ; document_for(nom, date) et search_passages() (lecture).
-- Écriture : service_role seulement (ingestion, docs/ADMIN.md). Aucun droit pour anon (ADR-0007).
-- =============================================================

-- Clé de rapprochement : minuscules, espaces réduits. Ni accents retirés ni approximation : « exact ou rien ».
-- Les majuscules accentuées du français sont abaissées explicitement : lower() ne le fait pas dans une base en
-- locale C, et la clé ne doit pas dépendre de la configuration de la base.
create function public.medication_key(p_name text) returns text
language sql immutable set search_path = public as $$
  select nullif(regexp_replace(
           lower(translate(btrim(coalesce(p_name, '')), 'ÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸ', 'àâäçéèêëîïôöùûüÿ')),
           '\s+', ' ', 'g'), '')
$$;
revoke all on function public.medication_key(text) from public, anon;
grant execute on function public.medication_key(text) to authenticated, service_role;

create table public.drug_documents (
  id             uuid primary key default gen_random_uuid(),
  medication_key text not null check (medication_key = public.medication_key(medication_key)),
  title          text not null check (char_length(title) between 1 and 200),
  language       text not null default 'fr' check (language in ('fr', 'ar', 'en')),
  source         text not null check (char_length(btrim(source)) > 0),
  source_url     text,
  document_date  date not null,
  version        integer not null check (version >= 1),
  status         text not null default 'draft' check (status in ('draft', 'validated', 'superseded')),
  validated_by   text,
  validated_at   timestamptz,
  created_at     timestamptz not null default now(),
  unique (medication_key, language, version),
  -- un document publié porte toujours son validateur et sa date de validation
  constraint drug_documents_validation check (status = 'draft' or (validated_by is not null and validated_at is not null))
);

create table public.drug_document_passages (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.drug_documents(id) on delete restrict,
  seq         integer not null check (seq >= 1),
  section     text not null check (char_length(section) between 1 and 200),
  body        text not null check (char_length(btrim(body)) > 0),
  unique (document_id, seq)
);
-- Recherche plein texte (configuration « french » de PostgreSQL ; sa présence est vérifiée par les tests pgTAP).
create index drug_document_passages_fts on public.drug_document_passages
  using gin (to_tsvector('french', section || ' ' || body));

create table public.medication_aliases (
  alias_key      text primary key check (alias_key = public.medication_key(alias_key)),
  medication_key text not null check (medication_key = public.medication_key(medication_key)),
  validated_by   text not null,
  validated_at   timestamptz not null default now()
);

alter table public.drug_documents enable row level security;
alter table public.drug_document_passages enable row level security;
alter table public.medication_aliases enable row level security;

-- Lecture : personnes connectées, documents publiés seulement (validés ou remplacés), jamais les brouillons.
create policy dd_select on public.drug_documents for select to authenticated
  using (status in ('validated', 'superseded'));
create policy ddp_select on public.drug_document_passages for select to authenticated
  using (exists (select 1 from public.drug_documents d
                 where d.id = document_id and d.status in ('validated', 'superseded')));
create policy ma_select on public.medication_aliases for select to authenticated using (true);

revoke all on public.drug_documents, public.drug_document_passages, public.medication_aliases from anon, authenticated;
grant select on public.drug_documents, public.drug_document_passages, public.medication_aliases to authenticated;

-- Immuabilité : un document publié ne change plus (sauf validated → superseded) et ne se supprime pas ; ses
-- passages ne se modifient ni ne se suppriment (y compris par service_role : un passage cité reste vrai).
create function public.drug_documents_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'drug_documents : un document publié ne se supprime pas' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status <> 'draft' then
    if (new.status, old.status) is distinct from ('superseded', 'validated') and new.status is distinct from old.status then
      raise exception 'drug_documents : seul le passage de validated à superseded est permis' using errcode = 'P0001';
    end if;
    if (new.medication_key, new.title, new.language, new.source, new.source_url, new.document_date, new.version,
        new.validated_by, new.validated_at)
       is distinct from
       (old.medication_key, old.title, old.language, old.source, old.source_url, old.document_date, old.version,
        old.validated_by, old.validated_at) then
      raise exception 'drug_documents : le contenu d''un document publié ne change pas' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.drug_documents_guard() from public, anon, authenticated;
create trigger drug_documents_guard before update or delete on public.drug_documents
  for each row execute function public.drug_documents_guard();

create function public.drug_document_passages_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.drug_documents where id = new.document_id and status <> 'draft') then
      raise exception 'drug_document_passages : les passages d''un document publié sont immuables' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if exists (select 1 from public.drug_documents where id = old.document_id and status <> 'draft') then
    raise exception 'drug_document_passages : les passages d''un document publié sont immuables' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function public.drug_document_passages_guard() from public, anon, authenticated;
create trigger drug_document_passages_guard before insert or update or delete on public.drug_document_passages
  for each row execute function public.drug_document_passages_guard();

-- Ingestion (service_role) : nouvelle version publiée ; la version validée précédente passe en superseded.
-- p_passages : [{ "section": "...", "body": "..." }, ...] dans l'ordre du document.
create function public.ingest_drug_document(
  p_medication text, p_title text, p_language text, p_source text, p_source_url text, p_document_date date,
  p_validated_by text, p_passages jsonb
) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  v_key text := public.medication_key(p_medication);
  v_version integer;
  v_id uuid;
begin
  if v_key is null then raise exception 'medication_missing' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_source), '') = '' then raise exception 'source_missing' using errcode = 'P0001'; end if;
  if p_document_date is null then raise exception 'date_missing' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_validated_by), '') = '' then raise exception 'validator_missing' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_passages) <> 'array' or jsonb_array_length(p_passages) = 0 then
    raise exception 'passages_missing' using errcode = 'P0001';
  end if;
  select coalesce(max(version), 0) + 1 into v_version
    from public.drug_documents where medication_key = v_key and language = coalesce(p_language, 'fr');
  insert into public.drug_documents (medication_key, title, language, source, source_url, document_date, version)
  values (v_key, p_title, coalesce(p_language, 'fr'), p_source, p_source_url, p_document_date, v_version)
  returning id into v_id;
  insert into public.drug_document_passages (document_id, seq, section, body)
  select v_id, ord, p->>'section', p->>'body'
    from jsonb_array_elements(p_passages) with ordinality as t(p, ord);
  update public.drug_documents set status = 'superseded'
   where medication_key = v_key and language = coalesce(p_language, 'fr') and status = 'validated';
  update public.drug_documents set status = 'validated', validated_by = p_validated_by, validated_at = now()
   where id = v_id;
  return v_id;
end $$;
revoke all on function public.ingest_drug_document(text, text, text, text, text, date, text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_drug_document(text, text, text, text, text, date, text, jsonb) to service_role;

-- Version valable à une date, pour un nom de prescription : correspondance explicite obligatoire.
-- Avant la première version : la plus ancienne, avec is_exact = false (l'explication doit le dire).
create function public.document_for(p_medication text, p_at date default current_date, p_language text default 'fr')
returns table (document_id uuid, medication_key text, title text, version integer, document_date date, status text,
               source text, source_url text, is_exact boolean)
language sql stable security invoker set search_path = public as $$
  with target as (
    select a.medication_key from public.medication_aliases a where a.alias_key = public.medication_key(p_medication)
  ),
  docs as (
    select d.* from public.drug_documents d join target t on t.medication_key = d.medication_key
     where d.language = p_language and d.status in ('validated', 'superseded')
  ),
  exact as (
    select d.*, true as is_exact from docs d where d.document_date <= p_at order by d.version desc limit 1
  ),
  closest as (
    select d.*, false as is_exact from docs d order by d.version asc limit 1
  )
  select id, medication_key, title, version, document_date, status, source, source_url, is_exact
    from (select * from exact union all select * from closest where not exists (select 1 from exact)) x
$$;
revoke all on function public.document_for(text, date, text) from public, anon;
grant execute on function public.document_for(text, date, text) to authenticated;

-- Recherche plein texte dans UN document (configuration french), passages classés par pertinence.
create function public.search_passages(p_document uuid, p_query text, p_limit integer default 3)
returns table (passage_id uuid, seq integer, section text, body text, rank real)
language sql stable security invoker set search_path = public as $$
  select p.id, p.seq, p.section, p.body,
         ts_rank(to_tsvector('french', p.section || ' ' || p.body), websearch_to_tsquery('french', p_query)) as rank
    from public.drug_document_passages p
   where p.document_id = p_document
     and to_tsvector('french', p.section || ' ' || p.body) @@ websearch_to_tsquery('french', p_query)
   order by rank desc, p.seq
   limit greatest(1, least(coalesce(p_limit, 3), 20))
$$;
revoke all on function public.search_passages(uuid, text, integer) from public, anon;
grant execute on function public.search_passages(uuid, text, integer) to authenticated;
