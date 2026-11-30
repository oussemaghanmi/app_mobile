# Glossaire des noms de médicaments : procédure de remplissage et de validation

Décision : [ADR-0023](adr/0023-glossaire-valide-des-noms-de-medicaments.md). Table : `public.drug_glossary`
(migration `0030_glossaire_medicaments.sql`). **Le modèle ne traduit jamais un nom** ; le nom affiché vient d'une ligne
**validée** de ce glossaire. **Aucun vrai nom n'est écrit par un agent** : les noms viennent de sources écrites et sont
validés par une personne.

## Qui, avec quoi
1. **Préparer** : une personne de l'équipe (ou un agent, sous sa relecture) rassemble des **candidats** à partir de
   sources écrites (notice, ouvrage, base officielle). Une recherche web est permise à ce stade, **mais le résultat reste
   un candidat**. Chaque nom porte **sa source** (texte, et lien si possible).
2. **Valider** : le **pharmacien ou le médecin de l'équipe** relit chaque ligne et écrit son nom dans `validated_by`.
   Une forme arabe n'est renseignée **que si la source dit ce qu'elle est** : `transliteration` (le nom latin écrit en
   lettres arabes) ou `recognized_use` (forme d'usage reconnue). **Dans le doute, ne pas la renseigner** : l'application
   affichera le nom latin seul.
3. **Importer** : l'administration lance le SQL généré (étape suivante) dans le **SQL Editor de Supabase**.

## Fichier à préparer (JSON)
```json
[
  {
    "latin_name": "Exemplium (DÉMONSTRATION)",
    "active_ingredient": "exemplicine",
    "arabic_name": "اكسمبليوم",
    "arabic_kind": "transliteration",
    "source": "Démonstration : nom inventé",
    "source_url": "https://exemple.test/notice",
    "validated_by": "Nom de la personne qui a validé"
  }
]
```
Champs facultatifs : `active_ingredient`, `french_name`, `arabic_name` + `arabic_kind` (ensemble), `source_url`.
**Obligatoires** : `latin_name`, `source`, `validated_by`.

## Générer le SQL
```bash
node scripts/import-glossaire.mjs glossaire.json > import.sql
```
Le script **refuse** une entrée sans source ou sans validateur, une forme arabe sans son type, un champ inconnu, un lien
qui n'est pas http(s), un doublon (accents et casse ignorés). En cas d'erreur, **aucun SQL n'est écrit**. Il ne se
connecte à rien et n'utilise aucune clé. **Relire `import.sql`**, puis le lancer. Un nom déjà validé est **ignoré**, jamais
écrasé.

## Corriger ou remplacer une ligne validée
Une ligne validée **ne se modifie pas** (un déclencheur l'interdit) et **ne se supprime pas**. Pour changer un nom ou
ajouter une forme arabe, remplacer en 3 temps (deux lignes validées de même nom ne coexistent pas) :
```sql
-- 1. l'ancienne ligne devient « remplacée »
update public.drug_glossary set status = 'superseded' where id = '<id de l''ancienne ligne>';
-- 2. la nouvelle ligne validée (importée par le script, ou insérée à la main avec source et validateur)
-- 3. lien de l'ancienne vers la nouvelle (une seule fois)
update public.drug_glossary set replaced_by = '<id de la nouvelle ligne>' where id = '<id de l''ancienne ligne>';
```
Pour retirer un nom : `update public.drug_glossary set status = 'rejected' where id = '<id>';`.

## Valider ou rejeter un candidat d'un médecin
Un médecin crée un candidat en écrivant un nom absent du glossaire (`propose_medication()`, #211, ADR-0024) ; il est
visible de lui seul, 50 en attente au plus par médecin. Pour en valider un (contenu relu) :
```sql
update public.drug_glossary
   set status = 'validated', validated_by = '<nom de la personne qui a validé>', validated_at = now()
 where id = '<id du candidat>' and status = 'candidate';
```
Pour le rejeter : `... set status = 'rejected' ...`. Une faute de frappe se règle en rejetant le candidat (les
prescriptions qui le citent gardent leur lien). Candidats de plus de 180 jours qu'aucune prescription ne cite (valeur à
valider) : `select public.purge_stale_drug_candidates();` (service_role ou SQL Editor).

## Ce que voient les personnes
Les lignes `validated` (toutes les personnes connectées) ; un médecin voit en plus **ses** candidats. Personne ne peut
écrire dans cette table depuis l'application.
