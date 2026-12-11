# Étude : lecture de l'écran d'un appareil par la caméra (#136)

Statut : **protocole prêt, mesures à faire**. Aucun chiffre ci-dessous n'est inventé : les cases vides attendent les
photos réelles. Tant que la mesure n'est pas faite **et** que l'équipe soignante n'a pas fixé le taux acceptable de
valeurs fausses acceptées, la fonction reste **désactivée** (critère de fin de #136).

## Ce qui est en place
- `src/features/appareils/screen-reader.ts` (logique pure, testée dans `screen-reader.test.ts`) :
  - corrige les confusions classiques des chiffres à sept segments (O→0, I/l/|→1, S→5, B→8, Z→2) **seulement** au
    contact d'un chiffre ; virgule décimale → point ;
  - retire l'heure et la date affichées ;
  - tension : « 120/80 », étiquettes SYS/DIA, ou deux nombres empilés (le troisième étant le pouls), systolique
    supérieure à la diastolique ;
  - une valeur : plages **techniques** d'affichage par type et unité (pas des seuils médicaux) pour écarter une lecture
    aberrante ; **plusieurs candidats → « ambigu », reprendre la photo** ; aucun → « illisible » ;
  - `buildScreenMeasurement()` refuse toute valeur **non confirmée** : jamais d'enregistrement automatique.
- Aucune image n'est envoyée ni conservée : seul le texte reconnu sur le téléphone est lu.

## Protocole de mesure
1. **Jeu de test** : au moins 40 photos d'écrans (tensiomètres, glucomètres, thermomètres, oxymètres ; plusieurs
   marques ; lumière variée, reflets, chiffres à sept segments), **sans personne ni donnée personnelle**, stockées
   **hors du dépôt**. Pour chaque photo, la valeur correcte notée à la main dans un tableau (fichier, type, valeurs).
2. **Lecture** : reconnaissance de texte sur le téléphone (`@capacitor-mlkit/text-recognition`, à installer et vérifier
   pour Capacitor 7 sur Android et iOS), puis `readScreen()`.
3. **Indicateurs** (sur l'ensemble et par type d'appareil) :
   | Indicateur | Définition | Résultat |
   |---|---|---|
   | Lecture correcte | `ok` et valeurs égales à la vérité | _à mesurer_ |
   | **Valeur fausse proposée** (le plus dangereux) | `ok` mais valeurs différentes de la vérité | _à mesurer_ |
   | Échec détecté | `ambiguous` ou `unreadable` (la personne reprend ou saisit) | _à mesurer_ |
4. **Décision** : seuil maximal de « valeur fausse proposée » fixé **par l'équipe soignante** ; au-dessus, la fonction
   reste désactivée. Même en dessous, la confirmation reste obligatoire et la valeur proposée s'affiche en grand à
   côté de la photo.

## Reste à faire
- Les 40 photos et le tableau de vérité (équipe, avec de vrais appareils).
- Le plugin de reconnaissance de texte, l'écran de capture et de confirmation, l'essai sur deux modèles d'appareils.
