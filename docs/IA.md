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
