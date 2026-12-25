#!/usr/bin/env node
// Installe les composants choisis pour Claude Code. Aucune dépendance. Retrait : uninstall.mjs.
import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { COMPOSANTS } from "./src/composants.mjs";
import { fermer, installes, ouvrir } from "./src/registre.mjs";
import { arreter, choisir } from "./src/saisie.mjs";

const IDS = COMPOSANTS.map((c) => c.id);
const AIDE = `Usage : install.ps1 | install.sh [options]

Sans option : montre les composants et demande lesquels installer.
  --all                installe tous les composants, sans question
  --components a,b     installe ces composants
  --dir <dossier>      pose les instructions dans <dossier>/CLAUDE.md au lieu des instructions globales
  --no-download        n'installe aucun programme externe (RTK, plugin Caveman), pose seulement la configuration
  --list               affiche les composants et leur état
  --help               affiche ce texte

Pour retirer : uninstall.ps1 | uninstall.sh

Composants : ${IDS.join(", ")}`;

const args = process.argv.slice(2);
const options = { all: false, list: false, components: null, dir: null, telecharger: true };
while (args.length) {
	const a = args.shift();
	if (a === "--help" || a === "-h") {
		console.log(AIDE);
		process.exit(0);
	} else if (a === "--components") options.components = (args.shift() ?? "").split(",").filter(Boolean);
	else if (a === "--dir") {
		const dir = args.shift();
		if (!dir || !statSync(resolve(dir), { throwIfNoEntry: false })?.isDirectory()) arreter(`--dir attend un dossier existant : ${dir ?? "(vide)"}`);
		options.dir = realpathSync.native(resolve(dir));
	} else if (a === "--no-download") options.telecharger = false;
	else if (a === "--all" || a === "--list") options[a.slice(2)] = true;
	else arreter(`Option inconnue : ${a}\n\n${AIDE}`);
}

let dejaInstalles;
try {
	dejaInstalles = installes();
} catch (erreur) {
	arreter(erreur.message);
}
const etats = COMPOSANTS.map((c) => ({ ...c, detail: [dejaInstalles.includes(c.id) ? "installé" : "non installé", c.etat?.()].filter(Boolean).join(", ") }));
if (options.list) {
	for (const c of etats) console.log(`${c.id.padEnd(12)} ${c.detail.padEnd(32)} ${c.description}`);
	process.exit(0);
}

let choisis;
if (options.components) {
	const inconnus = options.components.filter((id) => !IDS.includes(id));
	if (inconnus.length || !options.components.length) arreter(`Composant inconnu : ${inconnus.join(", ") || "(vide)"}\n\n${AIDE}`);
	choisis = etats.filter((c) => options.components.includes(c.id));
} else if (options.all) choisis = etats;
else if (!process.stdin.isTTY) arreter("Pas de terminal interactif : utiliser --all ou --components.");
else choisis = await choisir("Composants", etats.map((c) => ({ ...c, detail: `${c.detail} ; ${c.description}` })), "Installer");
if (!choisis.length) process.exit(0);

ouvrir();
console.log();
let echecs = 0;
for (const c of choisis) {
	const messages = [];
	console.log(`  ${c.nom}`);
	try {
		c.installer({ telecharger: options.telecharger, dir: options.dir, messages });
		for (const m of messages) console.log(`    ${m}`);
		console.log("    installé");
	} catch (erreur) {
		echecs++;
		for (const m of messages) console.log(`    ${m}`);
		console.error(`  ${c.nom} : échec. ${erreur.message}`);
	}
}
for (const m of fermer()) console.log(`  ${m}`);
console.log("\nRedémarrer les sessions ouvertes.");
process.exit(echecs ? 1 : 0);
