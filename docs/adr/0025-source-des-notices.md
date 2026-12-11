# ADR-0025 — « Mon traitement expliqué » : notices fournies et validées par l'équipe soignante (décision provisoire)

Statut : Accepté (provisoire, questions ouvertes ci-dessous) · Date : 2026-11-30 · Décision #198 (Oussema), plan #192,
suite d'ADR-0022

## Contexte
La fonction explique un traitement en ne reprenant que ce que disent des documents (ADR-0022). Il faut une source
fiable et citable. Aucune base publique de notices de la DPM n'a été trouvée (#192 ; le site de la DPM n'a pas été
consulté par une personne) ; la base publique française (BDPM) décrit des produits français. Options de #198 : (A)
corpus fourni par l'équipe soignante ; (B) documents photographiés par le patient ; (C) base française en repli ; (D)
attendre une source tunisienne autorisée. Anciens traitements : (E) versions conservées par la base ; (F) interdire la
modification.

## Décision
1. **Source : option A.** Le médecin ou le pharmacien de l'équipe fournit la liste des médicaments du périmètre initial
   (maladie de Crohn) et les notices **telles que distribuées en Tunisie** ; chaque document est importé avec sa
   source, sa date, sa langue, sa version et le nom de la personne qui l'a validé (`scripts/ingest-notices.mjs`,
   `docs/ADMIN.md`). Corpus en **français** ; l'explication peut être donnée en arabe, avec la **citation française
   toujours affichée** à côté (ADR-0022).
2. **Option B plus tard**, seulement après une mesure de la qualité de lecture et une décision sur le stockage des
   documents personnels ; **option C exclue** pour l'instant (produits français, licence non lue) ; **pas l'option D**
   pour le développement.
3. **Anciens traitements : option E**, déjà réalisée : historique des prescriptions (#208) et notices versionnées avec
   `document_for(médicament, date)` (#199). L'« ancienne ordonnance » expliquée est celle enregistrée par le médecin
   dans l'application (y compris arrêtée et versions), pas un document apporté (B).
4. **Développement maintenant** : #200 et #201 se construisent avec les **notices de démonstration inventées**
   (`supabase/demo-notices/`) ; aucun vrai texte n'est ajouté avant validation par l'équipe soignante.
5. **Les explications données ne sont pas conservées** (texte de la question non stocké, comme pour CrohnBot).
6. **Mise en service pour de vraies personnes** : seulement après la réponse aux questions juridiques (#69, ADR-0014
   point 7), comme toute fonction qui envoie un texte de santé à un fournisseur de modèle.

## Questions ouvertes (à des personnes, pas au code)
1. Équipe soignante : quels médicaments pour le périmètre initial, et qui relit les textes ?
2. DPM ou laboratoires : la réutilisation des notices est-elle permise, et sous quelle forme (texte, PDF, lien) ? Les
   notices sont-elles toujours en français (indiqué par Amal, non vérifié), en existe-t-il en arabe ?

## Conséquences
- #200 (fonction d'explication) et #201 (écran) ne sont plus bloquées par la source : elles avancent sur le corpus de
  démonstration.
- Le format PDF reste hors périmètre de l'import tant que l'équipe n'a pas indiqué la forme des documents.
