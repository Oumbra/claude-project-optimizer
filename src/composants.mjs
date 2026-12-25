// Les cinq composants : ce que chacun pose. Le retrait est générique (voir registre.mjs).
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, lstatSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lireJson, lireTexte } from "./fichiers.mjs";
import { bloc, deposer, DESTINATION, emplacement, noter, reglages } from "./registre.mjs";

const SRC = dirname(fileURLToPath(import.meta.url));
const RACINE = dirname(SRC);
const windows = process.platform === "win32";
export const CLAUDE = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const REGLAGES = join(CLAUDE, "settings.json");

const AGENTS = ["Explore", "verificateur", "realisateur", "expert", "architecte"];
const SCRIPTS = ["statusline.mjs", "rendu.mjs", "progress.mjs"];
const PLUGIN = "caveman@caveman";
const SCRIPT_RTK = "https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh";
const REFUS = [
	"Read(./node_modules/**)",
	"Read(./dist/**)",
	"Read(./build/**)",
	"Read(./target/**)",
	"Read(./out/**)",
	"Read(./coverage/**)",
	"Read(./.angular/**)",
	"Read(./.gradle/**)",
	"Read(./.wrangler/**)",
	"Read(./**/package-lock.json)",
	"Read(./**/pnpm-lock.yaml)",
	"Read(./**/yarn.lock)",
	"Read(./**/*.min.js)",
	"Read(./**/*.map)",
];

// Toujours en LF dans le dépôt ; une copie de travail en CRLF ne doit pas changer ce qui est installé.
const source = (...chemin) => readFileSync(join(RACINE, ...chemin), "utf8").replaceAll("\r\n", "\n");

/** Chemin complet d'un programme du PATH, ou null. */
export function trouver(nom) {
	const extensions = windows ? [".exe", ".cmd", ".bat"] : [""];
	// Sous WSL, le PATH contient aussi les programmes de Windows, dont la configuration est ailleurs.
	const dossiers = (process.env.PATH ?? "").split(delimiter).filter((d) => d && (windows || !/^\/mnt\/[a-z]\//.test(d)));
	for (const dossier of dossiers)
		for (const e of extensions) {
			const fichier = join(dossier.replaceAll('"', ""), nom + e);
			try {
				if (!statSync(fichier).isFile()) continue;
				if (!windows) accessSync(fichier, constants.X_OK);
				return fichier;
			} catch (erreur) {
				// Les alias d'applications de Windows (winget) refusent stat, pas lstat.
				if (windows && erreur.code !== "ENOENT" && lstatSync(fichier, { throwIfNoEntry: false })) return fichier;
			}
		}
	return null;
}

/** Affiche puis lance une commande, sans shell ; un .cmd de Windows impose cmd.exe. Vrai si elle réussit. */
function lancer(programme, affichage, args) {
	console.log(`    > ${affichage} ${args.join(" ")}`);
	const res = /\.(cmd|bat)$/i.test(programme)
		? spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${[programme, ...args].map((a) => `"${a}"`).join(" ")}"`], { stdio: "inherit", windowsVerbatimArguments: true })
		: spawnSync(programme, args, { stdio: "inherit" });
	return !res.error && res.status === 0;
}

/** Installe RTK depuis sa source officielle. Renvoie la commande qui le retirerait. */
function installerRtk(messages) {
	const aLaMain = "installer RTK à la main (https://github.com/rtk-ai/rtk), puis relancer";
	if (windows) {
		const winget = trouver("winget");
		if (!winget) throw new Error(`rtk et winget introuvables : ${aLaMain}`);
		if (!lancer(winget, "winget", ["install", "--id", "rtk-ai.rtk", "-e"])) throw new Error(`l'installation de RTK a échoué : ${aLaMain}`);
		if (!trouver("rtk")) messages.push("rtk installé : il ne sera dans le PATH qu'après réouverture du terminal");
		return "winget uninstall --id rtk-ai.rtk -e";
	}
	const curl = trouver("curl");
	const sh = trouver("sh");
	if (!curl || !sh) throw new Error(`rtk et curl ou sh introuvables : ${aLaMain}`);
	console.log(`    > curl -fsSL ${SCRIPT_RTK} | RTK_EDITION=oss sh`);
	const script = spawnSync(curl, ["-fsSL", SCRIPT_RTK], { encoding: "utf8", maxBuffer: 1 << 24, stdio: ["ignore", "pipe", "inherit"] });
	if (script.status !== 0 || !script.stdout) throw new Error(`téléchargement du script de RTK impossible : ${aLaMain}`);
	const res = spawnSync(sh, [], { input: script.stdout, env: { ...process.env, RTK_EDITION: "oss" }, stdio: ["pipe", "inherit", "inherit"] });
	const dossier = process.env.RTK_INSTALL_DIR || join(homedir(), ".local", "bin");
	const binaire = join(dossier, "rtk");
	if (res.status !== 0 || !existsSync(binaire)) throw new Error(`l'installation de RTK a échoué : ${aLaMain}`);
	if (!trouver("rtk")) messages.push(`attention : ${dossier} n'est pas dans le PATH ; l'ajouter, sinon le hook échouera`);
	return `rm "${binaire}"`;
}

function pluginPresent() {
	const fichier = join(CLAUDE, "plugins", "installed_plugins.json");
	try {
		const installation = JSON.parse(lireTexte(fichier)).plugins?.[PLUGIN];
		return Array.isArray(installation) ? installation.length > 0 : Boolean(installation);
	} catch {
		return false;
	}
}

/** Pose le bloc dans `--dir`, sinon là où il est déjà, sinon dans les instructions globales. */
const instructions = (id, contenu, { dir }) => bloc(id, dir ? join(dir, "CLAUDE.md") : (emplacement(id) ?? join(CLAUDE, "CLAUDE.md")), contenu);

// `installer` reçoit { telecharger, dir, messages }.
export const COMPOSANTS = [
	{
		id: "workflow",
		nom: "Workflow",
		description: "cinq agents et répartition des modèles",
		installer(options) {
			options.messages.push(...reglages("workflow", REGLAGES, { env: { CLAUDE_CODE_SUBAGENT_MODEL: "sonnet" } }));
			for (const agent of AGENTS) {
				const message = deposer("workflow", join(CLAUDE, "agents", `${agent}.md`), source("agents", `${agent}.md`));
				if (message) options.messages.push(message);
			}
			instructions("workflow", source("instructions", "workflow.md"), options);
		},
	},
	{
		id: "statusline",
		nom: "Status line",
		description: "status line et barres de progression",
		installer(options) {
			// Barres obliques et guillemets doubles : même ligne valable dans sh, cmd et PowerShell.
			const moteur = (nom) => `node "${join(DESTINATION, nom).replaceAll("\\", "/")}"`;
			reglages("statusline", REGLAGES, { statusline: { type: "command", command: moteur("statusline.mjs"), refreshInterval: 2 } });
			for (const nom of SCRIPTS) deposer("statusline", join(DESTINATION, nom), readFileSync(join(SRC, nom)), { forcer: true });
			instructions("statusline", source("instructions", "progress.md").replaceAll("{{PROGRESS}}", () => moteur("progress.mjs")), options);
		},
	},
	{
		id: "rtk",
		nom: "RTK",
		description: "sorties de commandes condensées",
		etat: () => (trouver("rtk") ? "rtk présent" : "rtk absent"),
		installer(options) {
			lireJson(REGLAGES); // un fichier illisible doit se voir avant tout téléchargement
			let disponible = Boolean(trouver("rtk"));
			if (!disponible && options.telecharger) {
				const commande = installerRtk(options.messages);
				noter("rtk", { type: "programme", cle: "rtk", commande });
				disponible = true;
			}
			if (disponible) reglages("rtk", REGLAGES, { hook: true });
			else options.messages.push("rtk introuvable : hook non posé (relancer sans --no-download, ou installer RTK puis relancer)");
			instructions("rtk", source("instructions", "rtk.md"), options);
		},
	},
	{
		id: "caveman",
		nom: "Caveman",
		description: "réponses compressées",
		etat: () => (pluginPresent() ? "plugin présent" : "plugin absent"),
		installer(options) {
			if (!pluginPresent() && !options.telecharger) options.messages.push("plugin Caveman non installé (--no-download) : consignes posées seules");
			else if (!pluginPresent()) {
				const claude = trouver("claude");
				if (!claude) throw new Error("commande claude introuvable : installer Claude Code, ou relancer avec --no-download");
				// Échec toléré : la marketplace peut déjà être déclarée. L'installation tranche.
				lancer(claude, "claude", ["plugin", "marketplace", "add", "JuliusBrussee/caveman"]);
				if (!lancer(claude, "claude", ["plugin", "install", PLUGIN])) throw new Error("l'installation du plugin Caveman a échoué");
				noter("caveman", { type: "plugin", cle: PLUGIN });
			}
			instructions("caveman", source("instructions", "caveman.md"), options);
		},
	},
	{
		id: "contexte",
		nom: "Contexte",
		description: "règles et limites d'économie de contexte",
		installer(options) {
			const env = { BASH_MAX_OUTPUT_LENGTH: "20000", MAX_MCP_OUTPUT_TOKENS: "10000", CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS: "15000" };
			options.messages.push(...reglages("contexte", REGLAGES, { env, refus: REFUS }));
			instructions("contexte", source("instructions", "contexte.md"), options);
		},
	},
];

/** Annule ce qui n'est pas un fichier : plugin installé par nous, programme (jamais désinstallé). */
export function annulerExterne({ type, commande }) {
	if (type === "programme") return `RTK reste installé. Pour le retirer : ${commande}`;
	if (!pluginPresent()) return null;
	const claude = trouver("claude");
	if (!claude) return `commande claude introuvable. Pour retirer le plugin : claude plugin uninstall ${PLUGIN}`;
	if (!lancer(claude, "claude", ["plugin", "uninstall", PLUGIN])) throw new Error("la désinstallation du plugin Caveman a échoué");
	return null;
}
