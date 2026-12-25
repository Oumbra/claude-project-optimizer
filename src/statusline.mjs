// Status line de Claude Code : node statusline.mjs
// Claude Code envoie l'état de la session en JSON sur l'entrée standard et affiche la sortie.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { barres } from "./progress.mjs";
import { ansi, brancheGit, elements, estLocal, joindre, quotas } from "./rendu.mjs";

const ICI = dirname(fileURLToPath(import.meta.url));
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const USAGE = join(ICI, "cache", "usage.json");
const IDENTIFIANTS = join(CLAUDE, ".credentials.json");

/** Claude Code passe-t-il par l'API d'Anthropic avec un abonnement ? Sinon, les quotas du compte ne le concernent pas. */
function abonnementClaude(env) {
	if (["CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY"].some((v) => env[v] && env[v] !== "0")) return false;
	if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return false;
	if (!env.ANTHROPIC_BASE_URL) return true;
	try {
		return /(^|\.)anthropic\.com$/.test(new URL(env.ANTHROPIC_BASE_URL).hostname);
	} catch {
		return false;
	}
}

/**
 * Quota hebdomadaire Fable : absent de l'entrée de Claude Code, lu par l'API d'usage (même source que /usage).
 * Rafraîchi en arrière-plan toutes les 60 s : cet affichage lit l'ancienne valeur, le suivant aura la nouvelle.
 */
function quotaFable() {
	try {
		const age = existsSync(USAGE) ? Date.now() - statSync(USAGE).mtimeMs : Infinity;
		if (age >= 60_000 && (existsSync(IDENTIFIANTS) || process.platform === "darwin")) {
			mkdirSync(dirname(USAGE), { recursive: true });
			if (age === Infinity) writeFileSync(USAGE, "{}");
			utimesSync(USAGE, new Date(), new Date()); // même en échec : pas de nouvel appel avant 60 s
			spawn(process.execPath, [fileURLToPath(import.meta.url), "_usage"], { detached: true, stdio: "ignore", windowsHide: true })
				.on("error", () => {})
				.unref();
		}
		const usage = JSON.parse(readFileSync(USAGE, "utf8"));
		const recent = usage.limits?.find((l) => l.kind === "weekly_scoped" && /fable/i.test(JSON.stringify(l)));
		return recent?.percent ?? usage.model_scoped?.find((l) => /fable/i.test(l.display_name))?.utilization;
	} catch {
		return null;
	}
}

async function actualiserUsage() {
	const texte = existsSync(IDENTIFIANTS)
		? readFileSync(IDENTIFIANTS, "utf8")
		: spawnSync("security", ["find-generic-password", "-s", "Claude Code-credentials", "-w"], { encoding: "utf8" }).stdout;
	const jeton = JSON.parse(texte).claudeAiOauth?.accessToken;
	if (!jeton) return;
	const reponse = await fetch("https://api.anthropic.com/api/oauth/usage", {
		headers: { Authorization: `Bearer ${jeton}`, "anthropic-beta": "oauth-2025-04-20" },
		signal: AbortSignal.timeout(3000),
	});
	if (!reponse.ok) return;
	const recu = JSON.stringify(await reponse.json());
	writeFileSync(`${USAGE}.tmp`, recu);
	renameSync(`${USAGE}.tmp`, USAGE);
}

/** Mode du plugin Caveman : celui de la session, sinon le mode global. Liens symboliques et valeurs inconnues refusés. */
function modeCaveman(session) {
	const deSession = /^[A-Za-z0-9_-]{1,128}$/.test(session ?? "") ? join(CLAUDE, ".caveman-sessions", `${session}.mode`) : null;
	const fichier = deSession && existsSync(deSession) ? deSession : join(CLAUDE, ".caveman-active");
	try {
		if (lstatSync(fichier).isSymbolicLink()) return null;
		const mode = readFileSync(fichier, "utf8").split(/\r?\n/)[0].toLowerCase().replace(/[^a-z0-9-]/g, "");
		return /^(lite|full|ultra|wenyan(-lite|-full|-ultra)?|commit|review|compress)$/.test(mode) ? mode : null;
	} catch {
		return null;
	}
}

/** Entrée de Claude Code vers l'état attendu par `elements`. */
function etat(e, dossier) {
	const limites = e.rate_limits ?? {};
	return {
		branche: brancheGit(dossier),
		modele: e.model?.display_name,
		effort: e.effort?.level,
		contexte: e.context_window?.used_percentage,
		...quotas(
			[
				{ utilise: limites.five_hour?.used_percentage, minutes: 300, reset: limites.five_hour?.resets_at },
				{ utilise: limites.seven_day?.used_percentage, minutes: 10080 },
			],
			estLocal(process.env.ANTHROPIC_BASE_URL),
		),
		fable: abonnementClaude(process.env) ? quotaFable() : null,
		caveman: modeCaveman(e.session_id),
	};
}

function afficher() {
	let entree = {};
	try {
		entree = JSON.parse(readFileSync(0, "utf8").replace(/^\uFEFF/, "")) ?? {};
	} catch {} // entrée vide ou illisible : afficher ce qui n'en dépend pas
	const dossier = entree.workspace?.current_dir ?? entree.cwd;
	const lignes = [joindre(elements(etat(entree, dossier))), ...barres(dossier || process.cwd())].filter((l) => l.length);
	process.stdout.write(lignes.map((l) => ansi(l)).join("\n"));
}

if (process.argv[2] === "_usage") await actualiserUsage().catch(() => {});
else afficher();
