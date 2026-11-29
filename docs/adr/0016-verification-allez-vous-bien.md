# ADR-0016 — « Allez-vous bien ? » : vérification programmée d'abord, immobilité en option (décision provisoire)

Statut : Accepté (provisoire, paramètres à revoir avec l'équipe soignante) · Date : 2026-11-29 · Décision #108

## Contexte
Un téléphone immobile ne prouve rien (téléphone posé, en charge, porté par un autre) ; aucune application ne détecte
de façon fiable qu'une personne est en danger. Options de #108 : (A) vérification quotidienne programmée, immobilité
en option ; (B) immobilité seule ; (C) détection de chute.

## Décision
**Option A, à titre provisoire.**
1. **Déclencheur principal** : une vérification **quotidienne à l'heure choisie par la personne** (notification
   locale « Allez-vous bien ? », boutons « Oui, tout va bien » et « Non, appeler les urgences »).
2. **Immobilité prolongée** : déclencheur **facultatif, désactivé par défaut**, seulement après l'étude #121 ; aucune
   durée N n'est codée tant que l'équipe soignante ne l'a pas fixée.
3. **Plages de silence** (nuit, sieste) choisies par la personne : aucune vérification n'y commence.
4. **Délai de réponse** : réglable par la personne parmi 15, 30 ou 60 minutes, **30 par défaut**, avec un rappel
   sonore à mi-délai. Valeur d'ergonomie, pas un seuil médical ; à revoir avec l'équipe soignante.
5. **Escalade sans réponse** : notification aux membres du cercle « reçoit les alertes » (ADR-0015) et, si le patient
   l'a activé, à ses soignants affectés. Message **sans donnée de santé** : « <prénom> n'a pas répondu à la
   vérification de <heure> ».
6. **Bouton « Non »** : ouvre le numéroteur prérempli avec le **190** (aucun appel automatique, pas de permission
   `CALL_PHONE`) **et** alerte immédiatement le cercle.
7. **Texte d'information** obligatoire : « Cette fonction ne remplace pas un service d'urgence et peut se tromper. »

## Conséquences
- #120 peut être construite sans capteur ni position en arrière-plan ; #121 reste une étude.
- La détection de chute (C) est hors périmètre : promesse impossible à tenir sans validation clinique.
