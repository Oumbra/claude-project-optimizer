# Shell : toujours via `rtk`

- Commande filtrable → `rtk <cmd>` : git, grep/rg/ast-grep, find/ls/tree/wc, read, npm/npx/tsc/lint/prettier/playwright/pip, gh/curl/json/diff. Jamais la forme native, même dans un pipe ou après `cd ... &&`.
- Sans filtre dédié : `rtk err|test|summary <cmd>`.
- Sortie condensée = résultat complet. Tronquée → `rtk recall <hash>`. `rtk proxy` seulement si sortie vide, contradictoire ou illisible ; `rtk run` seulement si le filtre casse (le dire).
- Enchaîner les commandes liées dans un seul appel.
- Outils dédiés (`Read`, `Grep`, `Glob`, `Edit`, `LSP`) avant le shell quand ils suffisent.
- `rtk` absent (`command -v rtk` échoue) → le signaler une fois, commandes natives ensuite, ne pas l'installer.
