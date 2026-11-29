# Intelligence artificielle et science des données : fiches des fonctions

Règles communes (ADR-0019) : jamais le journal privé ; aucune interprétation médicale, aucun conseil de traitement ;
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
| Affichage | Écran et interrupteur : #166 (au plus un signal par semaine, renvoi vers le médecin) |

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
| Affichage | Écran : #175 |

### Historique du réglage
Avec des seuils 0,9 et 0,1, le banc a trouvé **18 % de fausses conclusions** sur 300 expériences simulées sans effet
(9 % avec 0,95 et 0,05) ; les seuils 0,975 et 0,025 donnent environ **5 %**, sans perdre l'effet net simulé.
