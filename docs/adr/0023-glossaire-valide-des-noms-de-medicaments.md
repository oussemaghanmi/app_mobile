# ADR-0023 — Glossaire validé des noms de médicaments : jamais de traduction ni de recherche web par l'application

Statut : Accepté (provisoire, validation par l'équipe soignante à organiser) · Date : 2026-11-30 · Tâche #210,
plan #192 (suite d'ADR-0022)

## Contexte
« Mon traitement expliqué » (ADR-0022) peut expliquer en arabe une notice écrite en français (d'après Amal : **non
vérifié ici**). Un nom de médicament faux, ou écrit d'une façon que la personne ne reconnaît pas sur sa boîte, serait
dangereux. **L'écriture des noms de médicaments (lettres latines ou arabes) sur les boîtes tunisiennes n'est pas
vérifiée** : il n'est pas établi qu'un nom arabe existe pour chaque médicament. Options : (A) laisser le modèle traduire
ou chercher sur le web ; (B) toujours afficher le nom tel que dans la prescription ; (C) un glossaire préparé une fois,
validé par une personne, lu en base.

## Décision
**Option C, avec B comme repli.**
1. Table `drug_glossary` (migration 0029) : nom latin tel qu'écrit sur la boîte, ingrédient actif, nom français,
   **forme arabe facultative** avec son type (`transliteration` ou `recognized_use`, renseigné **seulement si la source le
   dit**), **source obligatoire**, statut (`candidate`, `validated`, `superseded`, `rejected`), validateur (**texte** : il
   n'existe pas de rôle « pharmacien » dans le RBAC) et date.
2. **Le modèle ne traduit jamais un nom.** Le nom affiché est celui du glossaire : nom latin toujours ; forme arabe
   **seulement si elle est validée**, **à côté** du nom latin et jamais à sa place. Sans ligne validée : nom latin seul,
   tel que le médecin l'a écrit. Le code de la fonction d'explication (#200) vérifie que tout nom cité est exactement
   celui du glossaire.
3. **Aucune recherche web à l'exécution** : résultats non validés, nom du médicament envoyé à un moteur de recherche
   (transfert de donnée de santé non encore autorisé, #69), résultat variable, délai. Une recherche web est permise
   **pour préparer** un candidat, qui reste un candidat jusqu'à validation humaine.
4. **Lecture** : lignes validées pour toute personne connectée ; un médecin lit en plus **ses propres** candidats.
   **Écriture** : aucun droit pour les utilisateurs ; validation, rejet et import par l'administration
   (`docs/glossaire-medicaments.md`). La création d'un candidat par un médecin est la fonction de #211.
5. **Une ligne validée ne change pas sur place** : un changement crée une nouvelle ligne ; l'ancienne devient
   `superseded` (remplacement en 3 temps, car deux lignes validées de même nom ne coexistent pas) ou `rejected`. Une ligne
   validée ne se supprime pas. Un déclencheur l'impose, même à l'administration.
6. `created_by` passe à `null` si le compte disparaît : la suppression d'un médecin n'est ni bloquée ni destructrice
   pour le glossaire.

## Conséquences
- Contenu de **référence, non personnel** : `export_my_data()` ne change pas (testé).
- Les vrais noms arrivent par la procédure, après validation ; **aucun vrai nom n'est écrit dans le code, les tests ou
  les données de démonstration** (noms inventés marqués « DÉMONSTRATION »).
- Tant que le glossaire est vide, la fonction d'explication affiche le nom latin seul : comportement sûr par défaut.
- Reste à faire : choisir la personne qui valide (#198), les suggestions du médecin (#211, #212), l'usage dans #200.

## Ce qui n'est pas décidé
- Qui valide (pharmacien ou médecin de l'équipe) et selon quelles sources.
- Si une forme arabe existe pour chaque médicament du périmètre : **non vérifié**.
