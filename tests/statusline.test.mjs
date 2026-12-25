// Rendu et barres de progression. Aucun appel réseau : le cache d'usage est toujours assez récent, ou inutile.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { ansi, estLocal, quotas } from "../src/rendu.mjs";
import { bacASable } from "./outils.mjs";

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), "src");
let racine, outils, claude, projet, maison, usage;

before(() => {
	racine = realpathSync.native(mkdtempSync(join(tmpdir(), "optim rendu ")));
	outils = join(racine, "outils");
	claude = join(racine, "claude");
	projet = join(racine, "Projet é");
	maison = join(racine, "maison");
	usage = join(outils, "cache", "usage.json");
	for (const d of [join(outils, "cache"), claude, maison, join(projet, ".git")]) mkdirSync(d, { recursive: true });
	for (const f of ["statusline.mjs", "rendu.mjs", "progress.mjs"]) cpSync(join(SRC, f), join(outils, f));
	writeFileSync(join(projet, ".git", "HEAD"), "ref: refs/heads/feat/x\n");
});
after(() => rmSync(racine, { recursive: true, force: true }));

const sansCouleur = (t) => t.replace(/\x1b\[[\d;]*m/g, "");
function lancer(script, args, { entree, env, cwd = projet } = {}) {
	const base = { ...process.env, HOME: maison, USERPROFILE: maison, CLAUDE_CONFIG_DIR: claude };
	for (const v of Object.keys(base)) if (/^(ANTHROPIC_|CLAUDE_CODE_USE_|TERM_PROGRAM|COLORTERM)/.test(v)) delete base[v];
	const input = typeof entree === "string" ? entree : JSON.stringify(entree ?? {});
	const res = spawnSync(process.execPath, [join(outils, script), ...args], { cwd, env: { ...base, ...env }, encoding: "utf8", input });
	assert.equal(res.stderr, "");
	return res.stdout;
}
const afficher = (entree, env) => sansCouleur(lancer("statusline.mjs", [], { entree, env }));
const dans = (secondes) => Math.floor(Date.now() / 1000) + secondes;
const fable = (percent) => writeFileSync(usage, JSON.stringify({ limits: [{ kind: "weekly_scoped", percent, scope: { model: "Fable" } }] }));

const entreeClaude = () => ({
	session_id: "abc",
	model: { display_name: "Opus" },
	effort: { level: "high" },
	workspace: { current_dir: projet },
	context_window: { used_percentage: 12.7 },
	rate_limits: { five_hour: { used_percentage: 75, resets_at: dans(7990) }, seven_day: { used_percentage: 3 } },
});
const MODELE = "feat/x · Opus (high) · Context: 12%";

test("ligne complète, puis modèle local ou clé d'API sans aucun quota", () => {
	fable(95);
	writeFileSync(join(claude, ".caveman-active"), "full");
	const complet = `${MODELE} · Session: 75% - 2 h 13 min · Week: 3% · Fable: 95% · Caveman: Full`;
	assert.equal(afficher(entreeClaude()), complet);
	assert.equal(afficher(entreeClaude(), { ANTHROPIC_BASE_URL: "https://api.anthropic.com" }), complet);
	assert.equal(afficher(entreeClaude(), { ANTHROPIC_BASE_URL: "http://localhost:8080" }), `${MODELE} · Caveman: Full`);
	const { rate_limits, ...sansQuota } = entreeClaude();
	assert.equal(afficher(sansQuota, { ANTHROPIC_API_KEY: "x" }), `${MODELE} · Caveman: Full`);
	fable(0);
	assert.equal(afficher(""), "Caveman: Full");
	rmSync(join(claude, ".caveman-active"));
	assert.equal(afficher("{oups"), "");
});

test("couleurs : seuils et repli pour Terminal.app", () => {
	const env = { ANTHROPIC_API_KEY: "x" };
	const couleur = (p) => lancer("statusline.mjs", [], { entree: { context_window: { used_percentage: p } }, env }).match(/\[([\d;]+)m[\d]+%/)[1];
	const [vert, jaune, rouge] = ["38;2;19;161;14", "38;2;193;156;0", "38;2;231;72;86"];
	assert.deepEqual([0, 69, 70, 89, 90, 100].map(couleur), [vert, vert, jaune, jaune, rouge, rouge]);
	const fragment = [{ texte: "x", couleur: "vert" }];
	assert.equal(ansi(fragment, { TERM_PROGRAM: "Apple_Terminal" }), "\x1b[38;5;34mx\x1b[0m");
	assert.equal(ansi(fragment, { TERM_PROGRAM: "Apple_Terminal", COLORTERM: "truecolor" }), "\x1b[38;2;19;161;14mx\x1b[0m");
});

test("adresses locales et répartition des quotas", () => {
	for (const u of ["http://localhost:1", "http://127.0.0.1", "http://[::1]:8", "http://192.168.1.2", "http://172.20.0.1", "http://nas:11434", "http://pc.local"]) assert.ok(estLocal(u), u);
	for (const u of ["https://api.anthropic.com", "https://172.40.0.1", "https://localhost.exemple.com", "https://10.exemple.com.fr", undefined, ""]) assert.ok(!estLocal(u), u);
	const semaine = [{ utilise: 9, minutes: 10080 }];
	assert.deepEqual(quotas(semaine), { semaine: 9 });
	assert.deepEqual(quotas(semaine, true), {});
	assert.deepEqual(quotas([{ utilise: 9, minutes: 43200 }]), {}); // quota mensuel
});

const API = { ANTHROPIC_API_KEY: "x" };
const lignes = () => afficher({ cwd: projet }, API).split("\n").slice(1);
const barre = "██████████░░░░░░░░░░";

test("barres de progression", () => {
	const progress = (...args) => lancer("progress.mjs", args);
	const jobs = join(outils, "jobs");

	progress("start", "t", "10", "--label", "Test");
	progress("tick", "t");
	progress("tick", "t", "4");
	assert.deepEqual(lignes(), [`Test ${barre} 5/10 50% remaining: calculating…`]);
	progress("set", "t", "3");
	assert.match(lignes()[0], / 3\/10 30% /);
	progress("start", "u", "2", "--label", "Autre");
	assert.equal(lignes().length, 2);
	assert.match(progress("list"), /^t +3\/10 +Test/);
	assert.equal(sansCouleur(lancer("statusline.mjs", [], { cwd: racine, env: API })), ""); // autre dossier
	progress("rm", "u");

	writeFileSync(join(projet, "j.log"), "[1/4] a [2/4] b\nfini\n");
	progress("start", "t", "4", "--log", "j.log");
	assert.match(lignes()[0], / 2\/4 50% /);
	progress("start", "t", "2", "--log", "j.log", "--pattern", "^fini$");
	assert.match(lignes()[0], / 1\/2 50% /);

	mkdirSync(join(projet, "out", "sous"), { recursive: true });
	for (const f of ["1.ogg", "2.ogg", "3.txt", join("sous", "4.ogg")]) writeFileSync(join(projet, "out", f), "");
	for (const [motif, n] of [["out/*.ogg", 2], ["out/**/*.ogg", 3], ["out/[13].*", 2], ["out/?.txt", 1], ["rien/*", 0]]) {
		progress("start", "t", "9", "--glob", motif);
		assert.match(lignes()[0], new RegExp(` ${n}/9 `), motif);
	}
	progress("start", "t", "4", "--glob", "out/*.ogg");
	writeFileSync(join(jobs, "t.hist"), `${dans(-300)} 0\n`);
	assert.match(lignes()[0], /50% remaining: 5 min$/);
	writeFileSync(join(jobs, "t.hist"), `${dans(-2400)} 2\n`);
	assert.match(lignes()[0], /no progress for 40 min$/);
	writeFileSync(join(jobs, "t.hist"), `${dans(-8000)} 2\n`);
	assert.deepEqual(lignes(), []);
	progress("done", "t");
	assert.deepEqual(lignes(), []);
	assert.deepEqual(readdirSync(jobs), []);
});

test("traitement déclaré par la commande progress de harness-statusline", () => {
	const voisins = join(maison, ".harness-statusline", "jobs");
	mkdirSync(voisins, { recursive: true });
	writeFileSync(join(voisins, "v.job"), `total=4\ncwd=${projet}\nstarted=1\ndone=2\nlabel=Voisin\n`);
	assert.match(afficher({ cwd: projet }, API), /\nVoisin ██████████░+ 2\/4 50%/);
	writeFileSync(join(voisins, "v.job"), `total=4\ncwd=${projet}\ndone=4\n`);
	afficher({ cwd: projet }, API);
	assert.ok(!existsSync(join(voisins, "v.job")));
});

const t = bacASable();
test("la status line installée s'exécute avec la commande écrite dans les réglages", () => {
	assert.equal(t.installer("--components", "statusline").status, 0);
	const { command } = t.json(".claude", "settings.json").statusLine;
	// Lancée comme le fait Claude Code : par le shell, avec node dans le PATH.
	const env = { ...t.environnement(), PATH: dirname(process.execPath), ANTHROPIC_API_KEY: "x" };
	const res = spawnSync(command, { shell: true, env, encoding: "utf8", input: JSON.stringify({ model: { display_name: "Opus" } }) });
	assert.equal(sansCouleur(res.stdout), "Opus", res.stderr);
});
