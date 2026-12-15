# ADR-0030 — Un second fournisseur de modèle (Groq), en option, pour la démonstration

Statut : Accepté (provisoire, démonstration) · Date : 2026-12-15 · Demande d'Amal (#270)

## Contexte
Les trois fonctions d'IA (`crohnbot`, `extract-day`, `explain-treatment`) appelaient toutes le SDK Anthropic. Amal ne
veut rien acheter pour la démonstration ; une clé **Groq** (offre gratuite) est disponible. Une clé Groq ne marche pas avec
le SDK Anthropic : il fallait un module commun, pas un simple changement de secret.

## Décision
1. **Module `supabase/functions/_shared/llm.ts`** : une seule fonction `complete()` (texte ou appel d'outil **forcé**),
   des erreurs réduites à `busy` / `auth` / `upstream`, et deux fournisseurs. **Anthropic reste le défaut** et son code
   d'appel est inchangé (les tests existants n'ont pas été modifiés).
2. **Choix par secret** : `LLM_PROVIDER=groq` active Groq ; toute autre valeur ou l'absence du secret = Anthropic. La clé
   lue est **celle du fournisseur choisi** (`GROQ_API_KEY` ou `ANTHROPIC_API_KEY`) : Groq choisi sans sa clé = « non
   configuré », même si la clé Anthropic existe (aucun appel, aucun quota consommé).
3. **Modèle** : le secret propre à la fonction (`CROHNBOT_MODEL`, `DAY_EXTRACTION_MODEL`, `EXPLAIN_TREATMENT_MODEL`) passe
   en premier ; sinon `claude-haiku-5-5` (Anthropic) ou `qwen/qwen3.8-27b` (Groq).
4. **Aucun garde-fou ne bouge** : citation prouvée par le texte, nombres, nom du médicament remplacé depuis le glossaire,
   aucune sortie de texte libre, consentement, quotas, identifiants retirés. Ils s'appliquent à la sortie du modèle, quel que
   soit le fournisseur. Rien n'est journalisé (ni message du fournisseur, ni contenu).
5. **Reprises** : jusqu'à 2 reprises sur 429, 5xx ou coupure, attente plafonnée à 2 s (`retry-after` respecté dans ce
   plafond). Un 429 persistant devient `busy` (503) côté application.

## Conséquences et limites (mesurées le 2026-12-15, avec la clé fournie)
- **Offre gratuite très étroite** : pour `qwen/qwen3.8-27b`, l'API annonçait **100 requêtes par jour** et **8 000 jetons par
  minute**. Les quotas par personne de l'application (30 messages CrohnBot, 20 extractions, 20 explications par jour)
  dépassent ce plafond **partagé** dès quelques testeurs. Une requête d'extraction pèse environ 1 000 jetons : environ 7 par
  minute. Une notice de la taille maximale (24 000 caractères, environ 6 000 jetons) est acceptée mais laisse environ 2 000
  jetons dans la minute : la requête suivante est probablement refusée (« occupé »). Ces plafonds viennent des en-têtes de
  réponse du jour, pas d'une page de conditions lue ; **ils peuvent changer**.
- **Démonstration seulement** : les conditions d'usage et de conservation des données de l'offre gratuite n'ont **pas été
  lues** ici. Aucune vraie donnée de santé tant que la question juridique 16 (#252) n'est pas tranchée.
- **Qualité** : un seul modèle mesuré, sur le corpus **inventé** de `eval/voix` (voir `docs/IA.md`). `openai/gpt-oss-120b`
  a manqué des valeurs en arabe et en darija sur 4 phrases d'essai : il n'est pas le défaut. Les identifiants de modèles Groq
  peuvent être retirés ou renommés sans préavis.
- **`explain-treatment` mesuré en français et en arabe seulement** (notice inventée, une exécution, décision « inconcluant ») : 1 refus à tort en arabe, 0 réponse à tort, 0 citation non conforme. **Pas de mesure** de CrohnBot au-delà d'un essai manuel, ni de l'anglais (#248).
