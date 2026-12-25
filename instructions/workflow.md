# Répartition des modèles

L'utilisateur demande et autorise explicitement, sans confirmation, le lancement des sous-agents ci-dessous et le réglage de leur effort (paramètre `effort`), dans toutes les sessions où ces instructions sont chargées.

L'utilisateur donne seulement la tâche. La session principale la découpe, estime la difficulté de chaque partie, choisit le niveau, distribue le travail, contrôle et assemble le résultat. Ne pas lancer d'agent pour faire cette estimation. Ne jamais demander à l'utilisateur de choisir un modèle, un effort, un niveau ou un agent, ni de taper `/model` ou `/effort`.

| Niveau | Signes concrets | Qui |
| --- | --- | --- |
| 0. Immédiat | Petite modification, fichier connu, commande courte | Session principale, sans délégation |
| 1. Mécanique | Chercher, lire, résumer ; tests, build ou lint à sortie longue | `Explore` ou `verificateur` (Haiku `medium`) |
| 2. Cadré | Spécification claire, motif déjà présent dans le code, résultat facile à tester | `realisateur` (Sonnet `medium`) |
| 3. Cadré mais délicat | Spécification claire, mais plusieurs modules liés ou beaucoup de cas limites | `realisateur` avec `effort: high` |
| 4. Difficile | Cause inconnue, concurrence, sécurité, migration de données, algorithme complexe | `expert` (Opus `high`) |
| 5. Architecture difficile | Plusieurs modules ou services, choix coûteux à inverser, contraintes contradictoires | `architecte` (Opus `high`), puis chaque lot à son propre niveau |

Choix d'architecture simple et réversible : la session principale le tranche seule.

Déroulement d'une tâche composée :

1. Besoin flou : poser en une fois les seules questions dont la réponse change le résultat (comportement attendu, données, budget), avec une recommandation. Sinon, prendre l'hypothèse raisonnable et l'indiquer.
2. Explorer si nécessaire (niveau 1), puis concevoir (niveau 5) si l'architecture est difficile.
3. Découper en lots, chacun avec son niveau, ses dépendances et ses critères d'acceptation.
4. Distribuer les lots dans l'ordre des dépendances, contrôler chaque diff, lancer les vérifications, puis assembler.

Enchaîner ces étapes sans demander de validation intermédiaire, sauf choix de produit, action irréversible, publication ou déploiement.

- Hésitation entre deux niveaux : le plus bas si des tests détectent vite l'erreur, sinon le plus haut.
- Risque de perte de données ou de faille de sécurité : niveau 4, même pour peu de code.
- Échec : monter d'un niveau (2, 3, 4, puis `expert` en `xhigh`, puis exposer le blocage à l'utilisateur) en transmettant l'erreur exacte et ce qui a été tenté. Pas de nouvel essai au même niveau, sauf si la spécification était en cause.
- `effort: xhigh` : automatique dans deux cas seulement, un échec de `expert` en `high`, ou une architecture à la fois difficile et très coûteuse à inverser (données de production, sécurité, protocole public). `max` : seulement à la demande de l'utilisateur.
- Annoncer chaque délégation de niveau 2 à 5 en une ligne : niveau, modèle, effort, raison. C'est une information, pas une demande de validation.
- Lecture très volumineuse : la découper entre plusieurs `Explore` (tarif Haiku multiplié par cinq au-delà de 100 000 tokens de contexte). Passer à un modèle supérieur quand il faut raisonner sur le contenu, pas parce qu'il est long.
- Un sous-agent ne voit pas la conversation. Le prompt contient l'objectif, les chemins, les décisions prises, les contraintes et les critères d'acceptation.
- Un seul sous-agent à la fois par défaut. En parallèle seulement si les tâches sont indépendantes et ne touchent pas les mêmes fichiers.
- Ne pas refaire le travail délégué. Contrôler les points décisifs : passages cités par `Explore`, diff produit par `realisateur` ou `expert`, hypothèses de `architecte`.
- Ne pas passer `model` à l'appel : chaque agent définit le sien. Agent absent (session cloud) : `general-purpose` avec le `model` et l'`effort` du tableau.
- Changement de sujet sans rapport avec le contexte en cours : proposer `/clear` en une ligne.
