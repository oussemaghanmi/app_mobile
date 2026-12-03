# ADR-0026 — Carte pour placer une zone de sécurité (OpenStreetMap, à la demande)

Statut : Accepté · Date : 2026-12-03 · Demande d'Oussema (essai de la mise en ligne de démonstration), suite de #118

## Contexte
Une zone se définissait seulement avec « Utiliser ma position actuelle » : il fallait être sur place, et le centre
n'était jamais montré. Deux limites sont apparues à l'essai :
- la personne ne voit pas où se trouve le cercle ;
- un soignant ou un proche qui **propose** une zone à distance donne **sa propre** position, pas celle du domicile
  du patient.

## Décision
1. Le formulaire de zone propose **« Choisir sur une carte »**. Un toucher sur la carte place le centre ; un cercle
   montre la zone avec le rayon choisi. « Utiliser ma position actuelle » reste disponible, et c'est la seule
   méthode sans Internet.
2. Carte **Leaflet 1.9.4** (version figée) avec les tuiles **OpenStreetMap** (`tile.openstreetmap.org`). L'iframe
   d'intégration déjà utilisée pour les magasins ne permet pas de lire l'endroit touché.
3. **Vie privée** :
   - la carte ne s'ouvre **qu'à la demande**, et l'écran dit qu'OpenStreetMap reçoit la région affichée ;
   - le centre est arrondi (6 décimales, comme la position actuelle), gardé en mémoire et jamais journalisé ;
   - les coordonnées ne sont pas écrites en chiffres ;
   - les zones **déjà enregistrées** ne sont toujours pas affichées sur une carte : le client ne relit pas leur centre.
4. La bibliothèque est **chargée à la demande** : elle n'alourdit pas le reste de l'application.
5. La base, les règles d'accès (migration 0019) et la surveillance des zones (#119, ADR-0021) ne changent pas.

## Conséquences
- Ce qu'il faut vérifier sur un vrai téléphone Android (WebView) : affichage des tuiles, toucher, cercle.
- La politique d'usage des tuiles OpenStreetMap convient à un usage faible (démonstration, essai). Pour une mise en
  service plus large, il faudra choisir un fournisseur de tuiles et le noter dans un nouvel ADR.
- Accessibilité : la carte ne se lit pas au lecteur d'écran. La position actuelle reste l'alternative accessible.
