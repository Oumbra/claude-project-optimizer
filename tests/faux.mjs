// Faux programmes externes : journalisent leurs arguments et imitent le seul effet que l'installeur observe.
// FAUX_ECHEC=nom : ce programme échoue (« claude:install » : seulement quand cet argument est présent).
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { creerFaux } from "./outils.mjs";

const [nom, ...args] = process.argv.slice(2);
appendFileSync(process.env.FAUX_JOURNAL, `${nom} ${args.join(" ")}\n`);

const [echec, argument] = (process.env.FAUX_ECHEC ?? "").split(":");
if (echec === nom && (!argument || args.includes(argument))) process.exit(1);

if (nom === "claude" && args[1] !== "marketplace") {
	const fichier = join(homedir(), ".claude", "plugins", "installed_plugins.json");
	mkdirSync(dirname(fichier), { recursive: true });
	writeFileSync(fichier, JSON.stringify({ version: 2, plugins: args[1] === "install" ? { "caveman@caveman": [{ scope: "user" }] } : {} }));
} else if (nom === "winget") creerFaux(process.env.PATH, "rtk");
else if (nom === "curl") {
	// Script « officiel » : note l'édition demandée et dépose rtk dans ~/.local/bin.
	console.log(`printf 'edition %s\\n' "$RTK_EDITION" >> "$FAUX_JOURNAL"
/bin/mkdir -p "$HOME/.local/bin"
printf '#!/bin/sh\\n' > "$HOME/.local/bin/rtk"
/bin/chmod +x "$HOME/.local/bin/rtk"`);
}
