# Intelligence artificielle et science des données : fiches des fonctions

Règles communes (ADR-0019, partiellement remplacé par l'ADR-0022 pour le lot 8) : jamais le journal privé ; aucune interprétation médicale, aucun conseil de traitement ;
consentement et désactivation par fonction ; repli sans calcul quand les données manquent. Une fonction qui
enverrait des données à un fournisseur de modèle attend la réponse aux questions de conformité (#69, ADR-0014).

## « Changement par rapport à votre habitude » (#165)

| | |
|---|---|
| Où | Base de données : `public.my_habit_changes(p_today, p_threshold)` (migration `0021_changement_habitude.sql`) |
| Données utilisées | Douleur et selles (`symptom_logs`), humeur (`mood_logs`), observance (`medication_intakes` déjà passées), **de la personne connectée seulement** |
| Données envoyées hors de la base | **Aucune** |
| Jamais utilisé | `private_journal`, texte libre, données d'autres personnes |
| Méthode | Par variable quotidienne : médiane et écart absolu médian (MAD) des **28 jours** de référence ; médiane des **5 derniers jours** ; score robuste = (médiane récente − médiane de référence) / max(1,4826 × MAD, plancher). Plancher = résolution de l'échelle : 1 point (douleur, selles), 0,75 (humeur), 5 % (observance) |
| Signal | \|score\| ≥ 2,5 : seuil **statistique**, réglable, sans valeur médicale |
| Silence | Moins de 14 jours renseignés dans la référence ou moins de 3 dans les 5 derniers jours : la variable n'apparaît pas |
| Sortie | Variable, sens (`higher`, `lower`), score, médianes récente et de référence, nombre de jours : de quoi afficher « Pourquoi je vois ça ? » |
| Évaluation | `supabase/tests/changement_habitude.test.sql`, sur données simulées : série stable bruitée sur **8 semaines glissantes → 0 fausse alerte** ; hausse nette de la douleur et baisse de l'observance → signal sur ces variables seulement ; historique court → rien |
| Limites | Détecte un écart par rapport à **sa propre** habitude, pas un état de santé ; dépend de la régularité des saisies ; 5 jours d'écart sont nécessaires avant un signal ; ne dit rien des causes. Le banc n'utilise que des données simulées : à mesurer sur des données réelles consenties avant toute conclusion |
| Affichage (#166) | Carte « Vos 5 derniers jours » en tête de « Mon suivi » : variables en cause et sens (« au-dessus » / « en dessous de votre habitude »), étiquette « calcul automatique », « Pourquoi je vois ça ? » (données, méthode, nombres, limites), renvoi vers le médecin ou l'infirmier (`TODO(validation-médicale)` sur le texte), **aucun mot de risque, de diagnostic ni de cause**. **Au plus un signal par semaine** : le jour où il est montré est mémorisé sur l'appareil ; il reste visible ce jour-là, puis caché 6 jours. Rien quand la base ne signale rien, ou si le calcul échoue. **Interrupteur** dans Paramètres, activé par défaut, **enregistré sur l'appareil et par compte** (pas en base : il ne suit pas la personne sur un autre téléphone) ; éteint, le calcul n'est même pas demandé |

### Historique du réglage
Le premier banc a trouvé **3 fausses alertes sur 168 calculs** : sur une note entière, l'écart absolu médian tombe à 0
dès que la majorité des jours de référence ont la même valeur, et un écart de 2 points dû au hasard paraissait anormal.
Le plancher égal à la résolution de l'échelle a ramené ce nombre à **0**, sans perdre la hausse réelle simulée.

## « Mes mini-expériences » (#174)

| | |
|---|---|
| Où | Base de données : `create_n1_experiment()`, `n1_experiment_result()` (migration `0024_mini_experiences.sql`) |
| Habitudes possibles | Liste fermée : routine de sommeil, marche quotidienne, respiration, hydratation, arrêt du tabac ou de la chicha. **Jamais de médicament ni de changement de traitement** ; l'alimentation n'est pas proposée (accord du médecin nécessaire) |
| Critère suivi | Douleur, selles ou humeur, saisis par la personne |
| Données envoyées hors de la base | **Aucune** ; laboratoire personnel, invisible des soignants |
| Méthode | Calendrier « avec » / « sans » tiré au hasard par blocs équilibrés (AB ou BA), périodes de 3 à 14 jours, premier jour de chaque période écarté (lavage). Différence des moyennes orientée « mieux avec l'habitude », a priori plat, approximation normale ; erreur type gonflée par (1 + ρ) / (1 − ρ), ρ = autocorrélation d'un jour au suivant (bornée entre 0 et 0,9) |
| Sortie | Nombre de jours et moyenne par condition, **probabilité que les périodes avec l'habitude aient été meilleures**, autocorrélation, verdict |
| Verdict | `insufficient` (moins de 5 jours d'un côté : aucune probabilité affichée), `likely_better` (≥ 0,975), `likely_worse` (≤ 0,025), sinon `little_difference`, dit honnêtement. Seuils **statistiques**, sans valeur médicale |
| Évaluation | `supabase/tests/mini_experiences.test.sql`, données simulées : effet net (douleur 2 contre 6) → `likely_better` avec p ≥ 0,99 ; aucun effet → `little_difference` ; banc de **200 expériences sans effet → au plus 8 % de fausses conclusions** |
| Limites | Une expérience courte et des symptômes qui fluctuent donnent souvent « peu de différence » ; un effet qui dure au-delà de la période suivante (pas de vrai lavage) brouille la comparaison ; aucun lien de cause n'est affirmé au-delà de l'expérience elle-même |
| Affichage (#175) | `/patient/experiments` (lien dans « Mon suivi ») : liste, création (habitude de la **liste fermée**, critère, début, durée de 3 à 14 jours, 1 à 4 séries), détail avec calendrier « avec / sans », consigne du jour (dont le jour de transition non compté) et résultat de `n1_experiment_result()` : verdict en toutes lettres, moyennes avec leur nombre de jours, **probabilité jamais affichée comme 100 % ni 0 %** (« plus de 99 % », « moins de 1 % »), « pas assez de saisies » sans aucune probabilité, « peu de différence » dit honnêtement. Texte permanent « Il ne s'agit pas d'un avis médical ; parlez de tout changement à votre médecin » (`TODO(validation-médicale)`), étiquette « calcul automatique », « Pourquoi je vois ça ? ». Arrêt, fin et suppression avec confirmation |

### Historique du réglage
Avec des seuils 0,9 et 0,1, le banc a trouvé **18 % de fausses conclusions** sur 300 expériences simulées sans effet
(9 % avec 0,95 et 0,05) ; les seuils 0,975 et 0,025 donnent environ **5 %**, sans perdre l'effet net simulé.

## Lot 8 (ADR-0022) : fiches à compléter

> Fiches **vides** : chaque tâche remplit la sienne avec ce qu'elle a construit et **mesuré**, y compris des résultats
> mauvais. Aucun chiffre n'est écrit ici avant d'avoir été mesuré.

### « Dites votre journée » (voix → saisie proposée, #194 à #197)

| | |
|---|---|
| Où | Edge Function `extract-day` (`supabase/functions/extract-day/`, #196), compteur `day_extraction_usage` (migration `0031_compteur_extraction_journee.sql`). **La fonction n'enregistre rien** : elle renvoie une proposition, l'application enregistre après confirmation (#197) |
| Données utilisées | Le **texte** de la phrase (dicté ou tapé), nettoyé, et la liste des prises du jour transmise par l'application (identifiant opaque, nom du médicament, heure) |
| Données envoyées hors de la base | Au fournisseur du modèle (ADR-0004) : le texte nettoyé et la liste des prises, rien d'autre. **Retirés avant l'envoi** : numéros de téléphone, e-mails, prénom et nom **du compte**, chevrons. **Non détectés** : le nom d'une *autre* personne cité dans la phrase (limite). L'**audio ne part jamais** vers le modèle ; reconnaissance vocale du système : **non vérifié** si l'audio quitte le téléphone (#195). Conservation chez le fournisseur : **à lire dans ses conditions actuelles avant tout envoi** (non vérifiée). **Développement et essais avec des données de démonstration seulement** (ADR-0022, #69) |
| Jamais utilisé | `private_journal`, audio, nom, prénom, téléphone, identifiants du compte |
| Méthode | JWT vérifié → corps validé (langue, texte de 1 à 2 000 caractères, 12 prises au plus) → service configuré ? → identifiants retirés → quota → **appel d'outil forcé** (`record_day`) à un modèle léger (`DAY_EXTRACTION_MODEL`, `claude-haiku-5-5` par défaut, 600 jetons au plus) → **validation par le code** → réponse. Phrase réduite à des identifiants : réponse vide, **ni modèle ni quota** |
| Garde-fous | Dans le **code**, pas dans le prompt (`guards.ts`) : **preuve** = extrait présent dans la phrase envoyée (comparaison sans casse, chiffres arabes orientaux convertis) ; **plages** de la base (douleur 0–10, selles 0–50, humeur 1–5), entiers ; **si la preuve contient des chiffres, la valeur est l'un d'eux** (5 ≠ 15) ; **prises** : seulement celles de la liste reçue, statut `taken` ou `skipped`, une prise annoncée avec deux statuts contraires est écartée ; **aucun texte libre en sortie** (tout champ ajouté par le modèle est ignoré) ; **rien n'est journalisé** (ni phrase, ni valeurs, ni message du fournisseur). Un test en mutation vérifie que chacun de ces garde-fous échoue quand on le supprime (texte brut envoyé, sortie non validée, phrase journalisée) |
| Langues | arabe, français, anglais si les seuils sont atteints ; darija sans promesse |
| Quota | **20 appels par jour** et par personne (fuseau de Tunis), compteur **propre** à la fonction (ne consomme pas les 30 messages de CrohnBot). **Valeur proposée** : un réglage de coût, pas une valeur médicale, à confirmer ; la base accepte de 1 à 50. Le compteur ne contient que la date et un nombre (exporté, effacé avec le compte) |
| Évaluation | **Banc livré (#194)** : `eval/voix/` (corpus de 16 phrases en arabe, français et anglais + 4 en darija sans engagement, seuils proposés **avant** toute mesure, script `scripts/eval-voix.mjs`). **Aucune mesure d'un vrai modèle ni d'un vrai téléphone à ce jour** (#195, #196). Les seuils (inventé ≤ 5 %, faux ≤ 5 %, manqué ≤ 30 %) sont des **propositions à valider** ; le corpus actuel est **trop petit pour certifier** une langue (voir `eval/voix/README.md`) |
| Limites | **Aucune mesure d'un vrai modèle à ce jour** : pas de clé du fournisseur dans cet environnement ; les 54 tests de la fonction utilisent de **faux serveurs** (ils vérifient les garde-fous, pas la qualité de l'extraction). Pour mesurer : `scripts/eval-voix-run.mjs` lance le corpus de `eval/voix/` sur la vraie fonction, puis `scripts/eval-voix.mjs` rapporte (inventé, faux, manqué) ; **une langue à la fois** (16 phrases, plafond de 20 appels par jour). Le preuve-dans-la-phrase n'empêche pas une valeur **présente dans la phrase mais mal comprise** (par exemple « 15 » lu pour « cinq ») ; la **confirmation humaine** reste la barrière. Une preuve en lettres (sans chiffre) ne peut pas être contrôlée par le code. Le darija n'est ni promis ni mesuré comme exigence |

### « Mon traitement expliqué » (#198 à #201)

| | |
|---|---|
| Où | Base documentaire : migration `0028_notices_medicaments.sql` (#199) ; explication : *à compléter (#200)* |
| Corpus | **Notices fournies et validées par l'équipe soignante** (ADR-0025, décision #198) ; base française exclue pour l'instant. Aujourd'hui : **documents de démonstration inventés** seulement (`supabase/demo-notices/`), en attendant la liste et les textes de l'équipe |
| Données utilisées | Documents de **référence** (notices), non personnels ; pour l'explication (#200) : question, nom du médicament, extraits du document |
| Données envoyées hors de la base | Base documentaire : **aucune**. Explication : *à compléter (#200)* |
| Noms de médicaments | **jamais traduits par le modèle** : ils viennent du glossaire validé par une personne (`docs/glossaire-medicaments.md`, ADR-0023, #210) ; nom latin toujours, forme arabe seulement si elle est validée |
| Jamais utilisé | `private_journal`, identité, autres données de santé ; aucune ligne de la base documentaire n'est liée à un patient (`export_my_data()` inchangé) |
| Versions | Une nouvelle version **ne remplace pas** l'ancienne (`superseded`, lisible) ; passages publiés immuables ; `document_for(nom, date)` donne la version valable à la date d'une ordonnance (avant la première version : la plus ancienne, signalée `is_exact = false`) |
| Médicament ↔ document | Correspondance **explicite** (`medication_aliases`, validée par une personne) ; **aucun rapprochement approximatif** : sans correspondance, aucun document, et l'explication dit qu'elle ne sait pas |
| Méthode de recherche | **Notice entière du médicament identifié** (méthode 1), voir l'évaluation ; recherche plein texte `search_passages()` disponible ; pas de vecteurs |
| Évaluation (#199) | Banc de 12 questions de démonstration en français sur une notice de 5 rubriques (`notices_medicaments.test.sql`) : **plein texte (configuration `french`), 3 premiers passages : 9/12** ; manquées : « mal de tête » (le texte dit « maux de tête » dans la version du banc), « j'ai oublié une prise » (`websearch_to_tsquery` exige tous les mots, « prise » absent du passage), « à quoi sert ce médicament » (paraphrase de « dans quel cas est-il utilisé »). **Notice entière : 12/12 par construction**, pour 5 passages courts. Choix : fournir la notice entière (méthode 1) ; les vecteurs ne sont pas introduits, la méthode 1 ne manquant rien sur ce banc. À refaire sur le vrai corpus (notices plus longues) |
| Quota | *à compléter (#200)* |
| Limites | Banc minuscule et inventé ; notices réelles plus longues (la méthode 1 peut devenir coûteuse : mesurer alors la méthode 2 ou une variante en OU) ; format PDF hors périmètre tant que #198 n'a pas choisi |

### Rappels de suivi de prise (#202 à #205)

| | |
|---|---|
| Où | *à compléter (#204, #205)* |
| Premier temps (#204) | **pas de l'IA** : règle fixe, heure prescrite + délai choisi par la personne, sur le téléphone |
| Second temps (#205) | « Adapter à ma routine » (désactivé par défaut, sous le réglage du suivi) : `src/features/rappels/routine.ts`. Par créneau (prescription × heure) : délai entre l'heure prescrite et l'heure de **cochage** des 28 derniers jours ; cochages très tardifs (> 3 h) et groupés (≥ 2 dans la même minute) écartés ; démarrage à froid sous **7** cochages retenus → délai fixe ; délai = médiane + 2 × 1,4826 × MAD, arrondi aux 5 min, **borné entre 30 et 120 min**. Toutes ces valeurs sont des **propositions à valider** par l'équipe soignante (`TODO(validation-médicale)`) |
| Données utilisées (#205) | Heures prescrites et heures de cochage des prises déjà téléchargées, **sur le téléphone** |
| Jamais utilisé (#205) | Toute autre donnée ; rien n'est envoyé à un serveur ni à un modèle |
| Ce que la donnée dit | `taken_at` est l'heure où la personne **coche**, pas celle où elle prend le médicament : on apprend quand elle a l'habitude de cocher, rien de plus |
| Compteurs locaux | Suivis envoyés et prises cochées dans les 30 min, calculés sur le téléphone à partir de l'heure des suivis programmés (« Pourquoi ce délai ? ») |
| Données envoyées hors du téléphone | **aucune** (prévu) |
| Ce qui ne change jamais | l'heure prescrite ; aucune consigne de rattrapage ; la note du médecin (#202, #203) affichée telle quelle, jamais générée |
| Évaluation (#205) | Routines **simulées**, 28 jours d'apprentissage puis 28 jours mesurés (`routine.test.ts`). Critères posés **avant** : (A) régulière et dérive : pas plus de suivis inutiles (prise cochée dans les 10 min après le suivi) qu'avec le délai fixe de 30 min ; (B) oublis tous couverts ; (C) cochage le soir → délai fixe ; (D) bornes. **Les quatre sont tenus.** Chiffres (part des jours) : **régulière** (cochage à +40 ± 8 min) — fixe 30 : suivis 96 %, inutiles 29 % ; fixe 60 : 4 %, 4 % ; adapté (60–65 min) : 4 %, 4 %. **Dérive** (+20 → +35 min en 8 semaines) — fixe 30 : 68 %, 57 % ; fixe 60 : 0 %, 0 % ; adapté (40–50 min) : 7 %, 7 %. **Coche le soir** les prises du matin — tous : 100 %, 0 % ; adapté = fixe (60). **Oublie** 30 % des prises — tous : 21 %, 0 %, oublis couverts 100 % ; adapté : suivi **plus tôt** (30 min). Lecture honnête : l'adaptation évite surtout les suivis d'un délai trop court ; face au délai par défaut de 60 min, elle n'est pas meilleure pour la routine qui dérive (7 % contre 0 %) et rapproche le suivi pour qui coche vite. La personne simulée **ne réagit pas** aux suivis : l'effet sur la prise effective n'est **pas mesuré** ni démontré (la preuve publiée trouvée concerne l'activité physique, pas les médicaments, #143) |
| Limites | *à compléter* — limite de 64 notifications programmées sur iOS (réponse d'un ingénieur Apple sur les forums ; page de documentation **non trouvée**) |

