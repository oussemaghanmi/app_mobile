# Architecture Decision Records

Format court : **Contexte / Décision / Conséquences**. Un ADR n'est jamais réécrit : on en ajoute un
nouveau qui le remplace (statut « Remplacé par ADR-XXXX »).

| # | Décision | Statut |
|---|---|---|
| [0001](0001-capacitor-plutot-que-react-native.md) | Capacitor plutôt que React Native | Accepté ; cible remplacée par ADR-0010 |
| [0002](0002-supabase-et-rls.md) | Supabase + sécurité par Row Level Security | Accepté |
| [0003](0003-separation-journal-symptomes-journal-prive.md) | Séparer le journal des symptômes et le journal privé | Accepté |
| [0004](0004-llm-derriere-une-edge-function.md) | Le LLM de CrohnBot est appelé uniquement via une Edge Function | Accepté |
| [0005](0005-organisation-par-fonctionnalite.md) | Code front organisé par fonctionnalité avec couche `api.ts` | Accepté |
| [0006](0006-projet-android-versionne.md) | Le projet natif `android/` est versionné | Accepté |
| [0007](0007-aucun-droit-pour-anon.md) | Aucun droit pour le visiteur non connecté (`anon`) | Accepté |
| [0008](0008-design-sans-export-figma.md) | Design défini dans le code, sans export Figma Make | Accepté |
| [0009](0009-lien-reinitialisation-vers-application.md) | Le lien « Mot de passe oublié » rouvre l'application Android | Accepté |
| [0010](0010-android-et-ios.md) | L'application cible Android et iOS | Accepté |
| [0011](0011-types-de-mesure-en-table.md) | Les types de mesure sont une table, pas une contrainte | Accepté |
| [0012](0012-compte-soignant-avec-historique.md) | Un soignant qui a écrit dans des dossiers ne supprime pas son compte (provisoire) | Accepté (provisoire) |
| [0013](0013-hebergement-donnees-de-demonstration.md) | Projet Supabase créé maintenant, données de démonstration uniquement (provisoire) | Accepté (provisoire) |
| [0020](0020-detection-sur-le-telephone-alerte-par-internet.md) | Sécurité du patient : détection sur le téléphone, alerte par Internet, position effacée à la fin de l'incident | Accepté |
