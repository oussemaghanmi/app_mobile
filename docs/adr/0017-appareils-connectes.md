# ADR-0017 — Appareils connectés : saisie et caméra d'abord, puis Health Connect et HealthKit, puis Bluetooth standard (décision provisoire)

Statut : Accepté (provisoire, liste d'appareils réels à fournir) · Date : 2026-11-29 · Décision #109

## Contexte
Il n'existe pas de moyen universel de connecter un appareil de mesure. #109 compare huit moyens (saisie, Health
Connect, Bluetooth standard, Bluetooth propriétaire, cloud du fabricant, caméra, fichier, code QR). La base accueille
déjà des types de mesure extensibles et un registre d'appareils (migration 0016, ADR-0011). Aucune liste d'appareils
réels n'a été fournie.

## Décision
**Option A, à titre provisoire.** Ordre de réalisation :
1. **Saisie manuelle** (#122) et **lecture de l'écran par la caméra** avec reconnaissance de texte sur le téléphone et
   **confirmation obligatoire** de la valeur (#136).
2. **Health Connect** (Android, #124) et **Apple Santé** (iOS, #148), derrière une interface commune d'adaptateurs.
3. **Bluetooth basse consommation, profils standard** du Bluetooth SIG (fréquence cardiaque, tension, glycémie,
   oxymètre, thermomètre, balance) (#125).
4. **Codes QR** (#137) : code d'inscription CronCare à **jeton aléatoire à usage unique** pour un appareil prêté par la
   clinique, et lecture du QR du fabricant **seulement pour identifier le modèle** (aucun format supposé).
5. **Import de fichier** (#138) : seulement quand un fichier d'export réel est fourni.
6. **Écartés pour l'instant** : protocoles propriétaires et cloud des fabricants (accords, secrets, transfert de
   données par le fabricant) ; à rouvrir pour un modèle précis désigné par l'équipe.

Types de départ : fréquence cardiaque, tension, glycémie, saturation en oxygène, température, poids, plus des **types
personnalisés** (nom et unité choisis par le patient). Lecture : patient et soignants affectés, **jamais les proches**
(ADR-0014). **Aucune alerte sur seuil** (règle 7).

## Conséquences
- #124, #136 et #137 sont débloquées ; #125 avance avec les profils standard, un modèle réel restant à désigner ;
  #138 reste bloquée faute de fichier réel.
- La liste des modèles réels utilisés par la clinique est ajoutée aux questions ouvertes.
