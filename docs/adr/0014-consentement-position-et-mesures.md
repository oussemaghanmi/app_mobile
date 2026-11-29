# ADR-0014 — Position et mesures de santé : consentement explicite par fonction, minimum de données (décision provisoire)

Statut : Accepté (provisoire, mise en service après l'avis juridique) · Date : 2026-11-29 · Décision #106

## Contexte
Le lot 7 (#105) ajoute la **position** (pendant un incident) et des **mesures de santé** venant d'appareils. Google
Play exige une déclaration et une information visible avant la permission de position en arrière-plan, et une
déclaration par type de donnée Health Connect. La loi organique tunisienne n° 2004-63 et l'INPDP encadrent les données
de santé et leur transfert hors de Tunisie ; aucun avis juridique n'a été obtenu (#69, ADR-0013). Options de #106 :
(A) consentement explicite et minimum de données, (B) historique continu de la position, (C) renoncer.

## Décision
**Option A, à titre provisoire.**
1. **Consentement par fonction**, activé par la personne elle-même (interrupteur explicite, désactivé par défaut),
   révocable à tout moment avec effet immédiat, et horodaté en base. Pas de consentement global.
2. **Personnes qui ne peuvent pas consentir** (mineur, tutelle) : hors périmètre de cette version ; l'application ne
   propose ces fonctions qu'à un compte adulte qui consent lui-même. La question reste ouverte (`docs/QUESTIONS.md`).
3. **Position** : partagée **seulement pendant un incident** (alerte SOS, sortie de zone, vérification sans réponse),
   avec les membres du cercle désignés pour les alertes (ADR-0015) ; **jamais d'historique**. Les positions en direct
   sont **effacées à la clôture de l'incident** ; l'événement d'alerte reste (heure, type, statut) **sans coordonnées**.
4. **Mesures de santé** : lues par la personne et ses soignants affectés, comme les symptômes ; **jamais par les
   proches**. Conservées jusqu'à ce que la personne les supprime ou supprime son compte ; incluses dans l'export.
5. **Aucun seuil ni interprétation** des mesures sans validation soignante (règle 7).
6. **Statut** : aide à l'information et au suivi, **ni dispositif médical ni service d'urgence**. Chaque écran
   concerné l'affiche ; aucun texte ne promet une détection ou une intervention.
7. **Mise en service** (vraies personnes, déclarations Google Play et App Store) : seulement après la réponse aux
   questions juridiques (#69, et ces points : déclaration à l'INPDP, transfert hors de Tunisie, textes d'information
   relus par un juriste). D'ici là : **développement et essais avec des données de démonstration**.

## Conséquences
- Les tâches de base de données et d'infrastructure (#114, #115, #116, #124, #137…) peuvent avancer ; chaque table
  sensible porte son consentement, son RLS, son export et son effacement.
- Une personne qui n'active pas une fonction n'en bénéficie pas : choix assumé.
- L'option B est écartée : surveillance permanente et risque de refus par Google Play.
