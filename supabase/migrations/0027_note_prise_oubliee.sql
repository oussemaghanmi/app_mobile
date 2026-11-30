-- =============================================================
-- 0027 — Note du médecin « si une prise est oubliée » (#202, plan #192, ADR-0022)
-- Écrite par le MÉDECIN affecté, par prescription ; affichée telle quelle au patient. L'application n'invente jamais
-- cette consigne : sans note, elle renvoie vers le médecin (règle 7).
-- Lecture : rx_select existante (patient, soignants affectés ; jamais le cercle de soins).
-- Écriture : rx_insert et rx_update existantes (médecin affecté) ; 0011 n'accorde update que colonne par colonne, d'où
-- le grant ci-dessous. Export : la colonne suit to_jsonb(prescriptions) d'export_my_data(), sans modification.
-- =============================================================

alter table public.prescriptions
  add column missed_dose_note text
  -- 500 caractères : une consigne courte, lisible d'un coup d'œil sur un téléphone ; ce qui demande plus relève de la
  -- consultation. Une note vide ou faite d'espaces est refusée (null = pas de consigne).
  constraint prescriptions_missed_dose_note_len check (
    missed_dose_note is null or char_length(btrim(missed_dose_note)) between 1 and 500
  );

comment on column public.prescriptions.missed_dose_note is
  'Consigne du médecin si une prise est oubliée, affichée telle quelle au patient ; jamais générée (#202).';

grant update (missed_dose_note) on public.prescriptions to authenticated;
