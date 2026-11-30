# ADR-0022 — Lot 8 : saisie par la voix, « Mon traitement expliqué » et rappels de suivi (reprise partielle de l'ADR-0019)

Statut : Accepté (provisoire, conformité et statut réglementaire à confirmer) · Date : 2026-11-30 · Tâche #193,
plan #192

## Contexte
Trois besoins du patient, choisis par Amal (#192) parmi les idées de #143 :
- **saisir est trop lourd** quand on est fatigué, en douleur ou âgé : sans saisies, rien d'autre dans l'application n'a
  de données (catalogue n° 8) ;
- **les ordonnances et les notices sont peu compréhensibles** (n° 5) ;
- **les prises s'oublient** (n° 4).

L'ADR-0019 (#143) écarte la saisie vocale en darija et renvoie les n° 4 et n° 5 après la conformité (#69, ADR-0014)
et des mesures de qualité. Amal demande de les reprendre (#192). Un ADR se remplace, il ne se réécrit pas : celui-ci
dit ce qu'il remplace et ce qui reste valable.

## Ce que cet ADR remplace dans l'ADR-0019
- Point 3, « Écartés : … **saisie vocale en darija** » → remplacé par la décision 1 ci-dessous. La voix est autorisée
  en **arabe, français et anglais** ; le darija reste **sans promesse** (l'ADR-0019 reste valable sur ce point : aucune
  qualité annoncée).
- Point 2, « **Rappels qui apprennent** (n° 4) en pilote mesuré » → remplacé par la décision 3 (deux temps : délai
  fixe, puis délai adapté, mesuré).
- Point 2, « **Explique-moi simplement** (n° 5) … seulement après un jeu de test et un seuil de qualité mesurés en arabe
  et en darija » → remplacé par la décision 2 pour les **notices et ordonnances** : jeu de test et seuil mesurés en
  arabe, français et anglais. L'assistant de modération (n° 6) **n'est pas concerné** et reste régi par l'ADR-0019.

## Ce qui reste valable de l'ADR-0019 (et s'applique aux trois fonctions)
Jamais le journal privé (règle 2) ; aucune interprétation médicale, aucune posologie ni conseil clinique inventés
(règle 7, `TODO(validation-médicale)`) ; consentement et désactivation **par fonction**, désactivés par défaut ;
étiquette « généré par une IA » et « Pourquoi je vois ça ? » (#166) ; **repli sans IA** ; fournisseur de CrohnBot
(ADR-0004), clé dans les secrets Supabase ; **mise en service pour de vraies personnes seulement après la conformité**.

## Décisions

### 1. « Dites votre journée » (voix → saisie proposée)
- **Autorisé** : la personne dicte ou tape une phrase ; une Edge Function (#196) en tire une **proposition** de saisie
  (douleur, selles, humeur, prises du jour transmises par l'application), chaque valeur avec l'extrait exact qui la
  justifie. La personne **confirme toujours** ; rien n'est enregistré sans elle. Garde-fous **déterministes** dans le
  code (preuve = sous-chaîne de la phrase, plages, prises appartenant à la liste reçue, aucun texte libre en sortie).
- **Langues** : arabe, français, anglais **garantis seulement après mesure** (banc #194, essai réel #195). Darija : ni
  promis ni annoncé, mesuré « au mieux » sans bloquer la fonction.
- **Exclu** : enregistrement automatique, conseil, envoi de l'audio au modèle.
- **Activation** : seuils de qualité **posés avant** la mesure dans #194 ; tant qu'ils ne sont pas atteints dans une
  langue, la fonction n'y est pas proposée.
- **Repli** : saisie manuelle habituelle, toujours disponible.

### 2. « Mon traitement expliqué »
- **Autorisé** : explication en langage simple d'un médicament, d'une notice ou d'une ancienne ordonnance, **qui ne
  reprend que les passages des documents du corpus**, avec la **citation vérifiée** du passage source (#199, #200).
- **Exclu** : toute affirmation sans passage source ; tout conseil de dose, d'arrêt ou de changement ; les documents
  hors corpus validé.
- **Si les documents ne répondent pas** : le dire et renvoyer vers le médecin ou le pharmacien.
- **Activation** : la source des notices et la validation du corpus sont une décision (#198) : **aucune base publique
  tunisienne de notices n'a été trouvée** (#192) ; la base publique française n'est pas tunisienne. Jeu de test et seuil
  (citations exactes, refus quand il faut refuser) mesurés en arabe, français et anglais.
- **Repli** : la fiche du médicament telle que saisie par le médecin, sans explication.

### 3. Rappels de suivi de prise
- **Premier temps (#204), sans IA** : une seconde notification « Avez-vous pris … ? » à **heure prescrite + délai
  fixe** choisi par la personne, annulée dès que la prise est cochée ; au plus un nouveau suivi. Aucune donnée ne quitte
  le téléphone. **L'heure prescrite ne change jamais.** La notification ne contient ni note du médecin ni consigne de
  rattrapage.
- **Second temps (#205)** : le délai peut s'adapter à la routine réelle de la personne, **calculé sur le téléphone**,
  en pilote mesuré, toujours borné et désactivable.
- **Note du médecin « si prise oubliée »** (#202, #203) : écrite par le médecin, affichée **telle quelle** au patient,
  jamais générée.

## Données
| | Peut partir vers le modèle | Ne part **jamais** |
|---|---|---|
| Voix | le **texte** de la phrase (identifiants retirés quand c'est possible), la liste des prises du jour (nom du médicament, heure, identifiant opaque) | l'**audio**, `private_journal`, nom, prénom, téléphone, identifiants du compte |
| Traitement expliqué | la question, le nom du médicament, des **extraits de documents publics** du corpus | `private_journal`, identité, autres données de santé |
| Rappels de suivi | rien (calcul sur le téléphone) | tout |

- Le texte dicté n'est **pas conservé** et **pas journalisé** par défaut ; seules les valeurs confirmées sont
  enregistrées, dans les tables habituelles.
- `symptom_logs.notes` **est lisible par l'équipe soignante** : une phrase dictée n'y est jamais copiée sans que la
  personne le choisisse, en sachant qui la lira.
- **Reconnaissance vocale** : faite par le système du téléphone (Android, iOS). **Non vérifié** : si l'audio quitte le
  téléphone vers le service de Google ou d'Apple ; le texte de consentement le dira selon le résultat de #195.

## Quotas et coût
- Chaque fonction qui appelle un modèle a **son propre compteur quotidien** (table sur le modèle de `chatbot_usage`,
  avec RLS) : elle ne consomme pas les 30 messages par jour de CrohnBot. Le plafond de chaque fonction est fixé dans sa
  tâche et écrit dans `docs/IA.md` (réglage de coût, pas une valeur médicale).
- Modèle léger (comme `CROHNBOT_MODEL`, secret propre à chaque fonction), `max_tokens` bas, entrée limitée en taille.

## Mise en service
- Développement et essais **avec des données de démonstration seulement** (ADR-0013).
- **Activation pour de vraies personnes uniquement après la réponse aux questions juridiques** (#69, ADR-0014 point 7)
  : un texte de santé envoyé à un fournisseur de modèle est un transfert hors de Tunisie.
- Conditions de conservation du fournisseur : **à lire dans ses conditions actuelles avant tout envoi** (non vérifiées
  ici).

## Conséquences
- Les tâches #194, #196, #199, #202 et #204 peuvent commencer ; #197, #200, #201, #203 et #205 suivent leurs
  dépendances.
- `docs/IA.md` reçoit une fiche par fonction, remplie par chaque tâche avec des chiffres **mesurés**, y compris
  mauvais.

## Ce qui n'est pas décidé
- La source des notices et qui valide le corpus (#198).
- Les seuils de qualité exacts de la voix et de l'explication (posés dans #194 et la tâche d'explication, avant mesure).
- Les plafonds quotidiens de chaque fonction, et le délai par défaut du suivi (60 minutes proposé par Amal, à
  confirmer dans #204).
- Le comportement de la plage de silence pour les suivis (reporter ou supprimer, #204).
- Si la reconnaissance vocale du système envoie l'audio hors du téléphone (#195).
- Le statut réglementaire de ces fonctions (dispositif médical ou non) : non étudié ici.
