#!/usr/bin/env node
// Retire ce que install.mjs a installé, et rien d'autre, d'après le registre écrit à l'installation.
import { annulerExterne, COMPOSANTS } from "./src/composants.mjs";
import { desinstaller, fermer, lireRegistre } from "./src/registre.mjs";
import { arreter, choisir } from "./src/saisie.mjs";

const AIDE = `Usage : uninstall.ps1 | uninstall.sh [options]

Sans option : montre les composants installés et demande lesquels retirer.
  --all                retire tout, sans question
  --components a,b     retire ces composants
  --list               affiche ce qui serait retiré, sans rien modifier
  --help               affiche ce texte`;

const args = process.argv.slice(2);
const options = { all: false, list: false, components: null };
while (args.length) {
	const a = args.shift();
	if (a === "--help" || a === "-h") {
		console.log(AIDE);
		process.exit(0);
	} else if (a === "--components") options.components = (args.shift() ?? "").split(",").filter(Boolean);
	else if (a === "--all" || a === "--list") options[a.slice(2)] = true;
	else arreter(`Option inconnue : ${a}\n\n${AIDE}`);
}

let registre;
try {
	registre = lireRegistre().composants;
} catch (erreur) {
	arreter(erreur.message);
}
const installes = COMPOSANTS.filter((c) => registre[c.id]).map((c) => ({ id: c.id, nom: c.nom, detail: `${registre[c.id].length} opération(s)` }));
if (!installes.length) {
	console.log("Rien à retirer : aucune installation enregistrée.");
	process.exit(0);
}

const GESTES = { depot: "supprimer", bloc: "retirer notre bloc de", plugin: "désinstaller le plugin", programme: "laisser installé" };
if (options.list) {
	for (const { id, nom } of installes) {
		console.log(`\n${nom} (${id})`);
		for (const o of registre[id]) {
			const reglage = !GESTES[o.type];
			console.log(`  ${reglage ? `retirer ${o.type === "env" ? `env.${o.cle}` : o.cle} de` : GESTES[o.type]} ${o.fichier ?? o.cle}`);
		}
	}
	process.exit(0);
}

let choisis;
if (options.components) {
	const absents = options.components.filter((id) => !installes.some((c) => c.id === id));
	if (absents.length || !options.components.length) arreter(`Composant non installé : ${absents.join(", ") || "(vide)"}`);
	choisis = installes.filter((c) => options.components.includes(c.id));
} else if (options.all) choisis = installes;
else if (!process.stdin.isTTY) arreter("Pas de terminal interactif : utiliser --all ou --components.");
else choisis = await choisir("Composants installés", installes, "Désinstaller");
if (!choisis.length) process.exit(0);

console.log();
let echecs = 0;
for (const { id, nom } of [...choisis].reverse()) {
	console.log(`  ${nom}`);
	try {
		const messages = desinstaller(id, annulerExterne);
		for (const m of messages) console.log(`    ${m}`);
		console.log("    retiré");
	} catch (erreur) {
		echecs++;
		console.error(`  ${nom} : échec. ${erreur.message}`);
	}
}
for (const m of fermer()) console.log(`  ${m}`);
console.log("\nRedémarrer les sessions ouvertes.");
process.exit(echecs ? 1 : 0);
