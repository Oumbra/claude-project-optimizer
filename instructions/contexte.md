# Économie de contexte

- Localiser avant de lire : `LSP` (définition, références) ou `Grep`, puis `Read` avec `offset`/`limit`. Pas de lecture intégrale d'un gros fichier sans raison.
- Ne pas relire un fichier déjà lu et non modifié depuis.
- Modifier un fichier existant avec `Edit` ciblé, jamais `Write` complet.
- Tests et builds ciblés (un fichier, un test, un module). Suite complète seulement sur demande ou avant commit.
- Opérations verbeuses (logs, grosses suites de tests, doc web, exploration large) → sous-agent ; ne remonter que la conclusion.
- Fin de tâche : 1 à 3 lignes (ce qui a changé, ce qu'il reste à vérifier). Pas de récapitulatif des étapes, pas de diff recopié.
- Étape évidente et réversible : la faire, sans demander confirmation.

# Compact instructions

Garder : objectif en cours, décisions prises, chemins des fichiers modifiés, erreurs non résolues, prochaine étape.
Jeter : sorties d'outils, contenus de fichiers relus, pistes abandonnées.
