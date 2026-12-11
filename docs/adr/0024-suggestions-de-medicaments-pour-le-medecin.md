# ADR-0024 — Suggestions de médicaments pour le médecin : préfixe, tri par usage, candidats privés

Statut : Accepté (provisoire : limites à valider par l'équipe) · Date : 2026-11-30 · Tâche #211, plan #192 (suite
d'ADR-0023)

## Contexte
Le nom du médicament d'une prescription est un texte libre (`PrescriptionForm.tsx`, 120 caractères) : « Imurel »,
« imurel » et « Imurell » font trois médicaments. On ne peut ni retrouver la notice (#199, #200) ni compter l'usage.
Amal demande une liste qui propose les noms qui **commencent** par les lettres tapées, **les plus utilisés d'abord**, et
qui **apprend** un nouveau nom pour la fois suivante. Le glossaire validé existe (0030, ADR-0023).

## Décision
1. **Lien explicite** `prescriptions.glossary_id` (nullable, migration 0033). Choisir une suggestion renseigne le lien ;
   la base aligne alors `medication` sur le nom latin du glossaire (même clé `drug_name_key` exigée, sinon refus). Si
   le médecin change le nom sans changer le lien, le lien tombe. Les prescriptions antérieures restent à `null` : aucun
   rapprochement n'est deviné. Le lien est archivé dans `prescription_versions` (0029) et exporté.
2. **`suggest_medications(prefix, max)`**, médecins seulement : lignes validées et **candidats du médecin lui-même**
   dont la clé (minuscules, sans accents, espaces réduits ; `drug_name_key` de 0030, **sans** l'extension `unaccent`,
   dont la présence sur le projet Supabase n'est pas vérifiée) commence par celle des lettres tapées. Pas de recherche
   « contient » (facultative dans #211, écartée pour garder un ordre prévisible). Au plus 25 résultats (10 par défaut).
3. **Règle de tri**, testée dans `suggestions_medicaments.test.sql` :
   1. nombre de prescriptions de **ce médecin** liées à la ligne (décroissant) ;
   2. `usage_count`, compteur global de la ligne (décroissant) ;
   3. clé normalisée, puis nom latin (alphabétique).
   `usage_count` est un simple compteur (+1 à chaque prescription liée ou nouveau lien, jamais décrémenté) : ce n'est
   pas une donnée de patient. La fonction ne renvoie que des noms, un booléen « validé » et deux compteurs.
4. **Apprentissage limité au médecin** : `propose_medication(name)` crée (ou retrouve sur la clé) une ligne `candidate`
   visible de son seul auteur, suggérée ensuite avec « non validé ». Un nom déjà validé renvoie la ligne validée. Le
   médecin n'est **jamais bloqué** : le nom libre sans lien reste accepté. **Pas d'apprentissage global** : une faute
   de frappe, ou un texte qui n'est pas un nom de médicament (un nom de patient tapé par erreur), se propagerait à tous
   les médecins. Un candidat ne sert pas de notice et n'apparaît chez personne d'autre tant que l'administration ne l'a
   pas validé (`docs/glossaire-medicaments.md`). Un médecin ne peut pas lier une prescription au candidat d'un confrère.
5. **Garde-fous** (propositions à valider par l'équipe) :
   - nom de 2 à 120 caractères, lettres latines (accents compris), chiffres et `. , ' / ( ) + % -` seulement ;
   - **50 candidats en attente par médecin** : assez pour les noms absents du glossaire entre deux relectures, assez
     peu pour qu'un champ mal utilisé ne remplisse pas la table ;
   - `purge_stale_drug_candidates()` (`service_role`) supprime les candidats de **plus de 180 jours** qu'aucune
     prescription ni version archivée ne cite. Une prescription enregistrée n'est jamais modifiée par la purge.
6. La garde de 0030 (« une ligne validée ne change pas sur place ») admet une seule exception : la modification du
   seul `usage_count`.

## Conséquences
- #199 et #200 disposent d'une association médicament ↔ glossaire explicite. Ils ne doivent utiliser que les lignes
  **validées** (un patient ne lit pas le candidat cité par sa prescription : RLS de 0030).
- L'écran (liste sous le champ « Médicament ») est #212 ; il appelle `suggest_medications`, renseigne `glossary_id` et
  `medication`, et appelle `propose_medication` pour un nom absent.

## Ce qui n'est pas décidé
- Les valeurs 50 candidats et 180 jours ; la planification de la purge (aucune tâche planifiée n'est branchée).
- Le rattachement d'un candidat mal orthographié à un nom validé : aujourd'hui l'administration rejette le candidat ;
  les prescriptions qui le citent gardent leur lien. Reprendre ces liens est hors périmètre.
