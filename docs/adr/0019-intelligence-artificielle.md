# ADR-0019 — Intelligence artificielle : socle explicable sans envoi de données, transparence, puis fonctions génératives après avis (décision provisoire)

Statut : Accepté (provisoire, statut réglementaire et conformité à confirmer), **partiellement remplacé par l'ADR-0022** (voix, rappels de suivi, explication des notices et ordonnances) · Date : 2026-11-29 · Décision #143

## Contexte
L'équipe veut davantage d'intelligence artificielle et de science des données. #143 propose un catalogue en trois
niveaux et rappelle les contraintes : jamais le journal privé (règle 2), jamais de conseil clinique (règle 7), clé du
fournisseur dans les secrets Supabase (règle 3), envoi de données de santé hors de Tunisie soumis à la conformité
(#69, ADR-0013 et ADR-0014). Options : (A) socle explicable et transparence, pilote mesuré ; (B) prédiction de
poussée ; (C) rien de plus.

## Décision
**Option A, à titre provisoire**, en deux temps.
1. **Maintenant, sans envoyer de données à un fournisseur de modèle** (calcul en base ou sur le téléphone) :
   - **« Changement par rapport à votre habitude »** (catalogue n° 1) : base personnelle robuste (médiane et écart
     absolu médian) sur douleur, selles, humeur et observance, affichage des variables en cause, **sans
     interprétation médicale**, silencieuse tant que l'historique est trop court, au plus un message par semaine ;
   - **Transparence** (n° 9) : étiquette, écran « Pourquoi je vois ça ? », interrupteur par fonction, fiche de chaque
     fonction, banc d'évaluation en intégration continue ;
   - **« Mes mini-expériences »** (n° 3) : habitudes de vie seulement, **jamais de médicament ni de changement de
     traitement**, alimentation seulement avec l'accord du médecin, résultat présenté avec son incertitude.
2. **Après la réponse aux questions de conformité (#69, ADR-0014) et un avis sur le statut réglementaire** :
   - **Résumé avant consultation** (n° 2) : seulement des **agrégats chiffrés**, sans nom ni texte libre, avec le garde-fou
     « chaque nombre du texte existe dans les données » ;
   - **Rappels qui apprennent** (n° 4) en **pilote mesuré**, sur le téléphone, sans jamais déplacer l'heure prescrite ;
   - **« Explique-moi simplement »** (n° 5) et **assistant de modération** (n° 6) seulement après un jeu de test et un
     seuil de qualité mesurés en arabe et en darija.
3. **Écartés** : prédiction de poussée (n° 10, recherche), photos de selles ou de plaies, saisie vocale en darija.
4. **Règles communes** : consentement et désactivation par fonction ; jamais le journal privé ; aucune promesse de
   diagnostic ni de prédiction ; textes informatifs relus par l'équipe soignante (`TODO(validation-médicale)`) ;
   repli sans IA quand le modèle échoue. Fournisseur : celui de CrohnBot (ADR-0004), conditions de conservation à lire
   avant tout nouvel usage.

## Conséquences
- Les tâches du premier temps peuvent être créées et réalisées (base, fonctions, tests d'évaluation sur données
  simulées) ; celles du second temps restent bloquées par la conformité.
- Statut « information et suivi » : les textes ne disent jamais « risque » ni « prédiction ».
