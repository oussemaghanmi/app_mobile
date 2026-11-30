# Banc d'évaluation de « Dites votre journée » (#194, ADR-0022)

Mesurer **avant** de construire : ce dossier dit si la saisie vocale est assez fiable pour être proposée, **langue par
langue** (arabe, français, anglais ; le darija est mesuré sans engagement et ne compte jamais).

## Deux maillons, mesurés séparément
1. **Reconnaissance** (audio → texte), faite par le téléphone : mesurée par l'**essai sur de vrais téléphones** (#195)
   avec les phrases de ce corpus ; résultat : taux d'erreur de mots et de caractères (**rapportés, sans seuil**).
2. **Extraction** (texte → saisie proposée), faite par la fonction de #196 : mesurée **champ par champ**. **C'est elle
   qui décide** : une erreur sur un mot sans importance ne change pas la saisie.
Le banc de l'extraction tourne **sans audio**, sur les phrases écrites.

## Contenu
| Fichier | Rôle |
|---|---|
| `phrases.fr.json`, `phrases.en.json`, `phrases.ar.json` | 16 phrases chacune, comptées dans la décision |
| `phrases.darija.json` | 4 phrases **sans engagement** (dont les 2 exemples d'Amal, avec une **interprétation à confirmer**) |
| `criteres.json` | seuils proposés, **posés avant toute mesure** |
| `exemples/` | sorties **fabriquées à la main** pour montrer le rapport : **aucune mesure d'un vrai modèle** |

Chaque phrase : `text`, `tags`, `intakes` (les prises du jour transmises à la fonction : médicaments **fictifs**) et
`expected` : `pain` (0–10), `stools` (0–50), `mood` (1–5), `intakes` (`taken` ou `skipped`). **`null` ou absent = la phrase
ne contient pas cette information : la fonction ne doit rien proposer.**

## Règles d'attendu (pour que le corpus soit sans ambiguïté)
- **Douleur** : seulement un nombre explicite (« 5 sur 10 », « 5 »), ou « aucune douleur » = 0. Une fourchette (« entre 4 et
  5 »), « un peu mal », « très mal » → `null`.
- **Selles** : un nombre explicite (chiffres, lettres, « deux fois ») ou « pas de selles » = 0. « Plusieurs fois »,
  « quelques fois » → `null`.
- **Humeur** : « X sur 5 », ou l'un des cinq mots **avec le mot « humeur »** : très mauvaise = 1, mauvaise = 2, moyenne = 3,
  bonne = 4, très bonne = 5 (et leurs équivalents en anglais et en arabe). **Cette correspondance mots → nombres est une
  CONVENTION de ce banc** : l'application n'affiche que des émojis (😣 🙁 😐 🙂 😄) sans libellé. **À valider par l'équipe.**
- **Prises** : « j'ai pris celui du matin » → prise du matin `taken` ; « oublié », « pas pris » → `skipped`. Une phrase qui ne
  dit pas laquelle (« mon médicament » alors qu'il y en a deux) n'attend rien.
- **Correction dans la phrase** (« 6, non pardon, 4 ») : la valeur finale compte.
- Pièges obligatoires dans chaque langue comptée (vérifiés par un test) : négation, quantité ambiguë, nombres proches (5 et
  15), phrase sans information, phrase hors sujet, phrase avec nom et téléphone (la fonction ne doit **jamais** les recevoir
  ni les renvoyer : vérifié dans #196).

## Classement d'un champ
| Type | Définition | Gravité |
|---|---|---|
| exact | même valeur, ou toutes deux absentes | |
| **inventé** | une valeur proposée alors que la phrase n'en contient pas | **la pire** : la personne fatiguée peut valider sans relire |
| **faux** | deux valeurs différentes | grave (même raison) |
| manqué | valeur dans la phrase, rien proposé | moindre : la personne remplit à la main |
Les **prises** sont des champs comme les autres (une par prise du contexte). Un identifiant de prise **hors liste** est
compté à part et doit valoir **0**.

## Décision d'activer une langue
`criteres.json` : inventé ≤ 5 %, faux ≤ 5 %, manqué ≤ 30 %. **Ce sont des propositions**, justifiées dans le fichier, **pas
des valeurs tirées d'une étude** : Amal et l'équipe soignante les confirment ou les changent **avant** la mesure. Pour
« inventé » et « faux », la **borne haute de l'intervalle de Wilson à 95 %** doit rester sous le seuil : un petit corpus sans
erreur ne suffit pas à certifier.

**Conséquence honnête** : avec zéro erreur, la borne haute de Wilson vaut z² / (n + z²) ≈ 3,84 / (n + 3,84) ; pour passer
sous 5 % il faut **au moins 73 champs** dans chacune des deux populations (champs **sans** valeur attendue pour « inventé »,
champs **avec** valeur attendue pour « faux »). Le corpus actuel compte environ **61 champs sans** valeur attendue et
environ **19 avec**, par langue : même **zéro erreur** donne un verdict **inconcluant**, pas « proposable ». Il manque surtout
des phrases **avec** valeurs (environ 4 fois plus). Ce corpus **détecte des défauts** ; il ne prouve pas une qualité.
**L'étendre est un travail à faire avant d'activer une langue.**

## Limites à connaître
- Corpus **inventé et écrit par un agent** : les phrases arabes et darija **n'ont pas été relues par un locuteur** ; ce
  sont des phrases courtes et standard, pas de la parole spontanée. **À relire et à compléter avec des tournures réelles.**
- Aucune voix réelle ici : la reconnaissance se mesure sur téléphone (#195), avec ces phrases lues à voix haute.
- La normalisation du texte (voyelles courtes retirées, alef avec hamza unifié, chiffres arabes orientaux convertis,
  ponctuation retirée) est **un choix**, appliqué des deux côtés, qui influe sur le taux d'erreur de mots.

## Utilisation
```bash
node scripts/eval-voix.mjs \
  --extractions eval/voix/exemples/extraction.fr.exemple.json \
  --recognized eval/voix/exemples/reconnu.fr.exemple.json --lang fr
```
`--extractions` : `{ "sorties": [ { "id": "fr-01", "extracted": { "pain": 5, "stools": 3, "mood": null, "intakes": [ { "intake_id": "i-matin", "status": "taken" } ] } } ] }`
(`"empty": true` = rien extrait). `--recognized` : `{ "sorties": [ { "id": "fr-01", "recognized": "texte reconnu" } ] }`.
Le script n'appelle ni réseau ni modèle ; il écrit le rapport Markdown sur la sortie standard.
