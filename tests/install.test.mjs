// Installation et retrait, dans un dossier utilisateur factice. Ni Claude Code, ni RTK, ni réseau requis.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { bacASable, RACINE, windows } from "./outils.mjs";

const t = bacASable();
const AGENTS = ["Explore", "architecte", "expert", "realisateur", "verificateur"];
const source = (...p) => readFileSync(join(RACINE, ...p), "utf8").replaceAll("\r\n", "\n");
const texteJson = (o) => `${JSON.stringify(o, null, 2)}\n`;
const reglages = () => t.json(".claude", "settings.json");
const memoire = () => t.lire(".claude", "CLAUDE.md");
const blocs = (texte) => [...texte.matchAll(/>>> claude-project-optimizer:(\w+) >>>/g)].map((m) => m[1]);
const commandes = () => (reglages().hooks?.PreToolUse ?? []).flatMap((g) => g.hooks.map((h) => h.command));
const sauvegardes = () => Object.keys(t.contenu()).filter((f) => f.includes(".avant-"));
const ok = (res) => {
	assert.equal(res.status, 0, res.stdout + res.stderr);
	return res.stdout;
};
const tout = () => ok(t.installer("--all", "--no-download"));
const rienRetirer = () => ok(t.retirer("--all"));

/** Configuration d'un utilisateur : tout ce qu'un composant peut toucher. */
function utilisateur() {
	t.poser(
		texteJson({
			model: "x",
			statusLine: { type: "command", command: "echo é" },
			env: { A: "1", MAX_MCP_OUTPUT_TOKENS: "10000" },
			permissions: { allow: ["Bash(ls:*)"], deny: ["Read(./secret)", "Read(./dist/**)"] },
			hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "le-mien" }] }], Stop: [] },
		}),
		".claude",
		"settings.json",
	);
	t.poser("# Mes règles\n\nSans fin de ligne", ".claude", "CLAUDE.md");
	t.poser("mon agent\n", ".claude", "agents", "expert.md");
	t.poser(source("agents", "Explore.md"), ".claude", "agents", "Explore.md");
}

/** Contenu comparable : les fichiers JSON à l'équivalence, les autres à l'octet près. */
const equivalent = () => Object.fromEntries(Object.entries(t.contenu()).map(([f, c]) => [f, f.endsWith(".json") ? JSON.parse(Buffer.from(c, "base64")) : c]));

test("installe les cinq composants, et réinstaller ne change rien", () => {
	t.faux("rtk");
	tout();
	const r = reglages();
	assert.equal(r.env.CLAUDE_CODE_SUBAGENT_MODEL, "sonnet");
	assert.equal(r.env.BASH_MAX_OUTPUT_LENGTH, "20000");
	assert.equal(r.permissions.deny.length, 14);
	assert.deepEqual(commandes(), ["rtk hook claude"]);
	assert.match(r.statusLine.command, /^node ".*\/\.claude-project-optimizer\/statusline\.mjs"$/);
	assert.deepEqual(readdirSync(t.chemin(".claude", "agents")).sort(), AGENTS.map((a) => `${a}.md`).sort());
	assert.deepEqual(blocs(memoire()), ["workflow", "statusline", "rtk", "caveman", "contexte"]);
	assert.match(memoire(), /node ".*progress\.mjs" start <id>/);
	assert.doesNotMatch(memoire(), /\{\{PROGRESS\}\}/);

	const avant = t.contenu();
	tout();
	ok(t.installer("--components", "rtk,workflow", "--no-download"));
	assert.deepEqual(t.contenu(), avant);
});

test("profil vierge : aucun fichier ni dossier ne subsiste", () => {
	t.faux("rtk");
	tout();
	mkdirSync(t.chemin(".claude-project-optimizer", "cache"));
	rienRetirer();
	assert.deepEqual(readdirSync(t.maison), []);
	assert.match(ok(t.retirer("--all")), /Rien à retirer/);
});

test("rend la configuration de l'utilisateur après --all puis retrait", () => {
	t.faux("rtk");
	utilisateur();
	const avant = equivalent();
	tout();
	tout();
	assert.equal(reglages().permissions.deny.length, 15);
	assert.deepEqual(commandes(), ["le-mien", "rtk hook claude"]);
	assert.equal(sauvegardes().length, 2);
	assert.match(ok(t.retirer("--list")), /env\.BASH_MAX_OUTPUT_LENGTH/);
	rienRetirer();
	assert.deepEqual(equivalent(), avant);
});

test("retirer un composant ne touche pas aux autres, et la sauvegarde reste", () => {
	t.faux("rtk");
	utilisateur();
	const avant = equivalent();
	tout();
	ok(t.retirer("--components", "contexte"));
	const r = reglages();
	assert.equal(r.env.BASH_MAX_OUTPUT_LENGTH, undefined);
	assert.equal(r.env.MAX_MCP_OUTPUT_TOKENS, "10000"); // déjà à l'utilisateur
	assert.equal(r.env.CLAUDE_CODE_SUBAGENT_MODEL, "sonnet");
	assert.deepEqual(r.permissions.deny, ["Read(./secret)", "Read(./dist/**)"]);
	assert.deepEqual(blocs(memoire()), ["workflow", "statusline", "rtk", "caveman"]);
	assert.equal(sauvegardes().length, 2);
	assert.equal(t.retirer("--components", "contexte").status, 1);
	for (const id of ["workflow", "statusline", "caveman", "rtk"]) ok(t.retirer("--components", id));
	assert.deepEqual(equivalent(), avant);
});

test("conteneurs partagés entre composants : retirés avec le dernier", () => {
	t.poser("{}\n", ".claude", "settings.json");
	ok(t.installer("--components", "workflow,contexte", "--no-download"));
	ok(t.retirer("--components", "workflow"));
	ok(t.retirer("--components", "contexte"));
	assert.equal(t.lire(".claude", "settings.json"), "{}\n");
});

test("valeurs env de l'utilisateur conservées et signalées", () => {
	t.poser(texteJson({ env: { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", BASH_MAX_OUTPUT_LENGTH: "999" } }), ".claude", "settings.json");
	const sortie = tout();
	assert.match(sortie, /conservé : env\.CLAUDE_CODE_SUBAGENT_MODEL = "haiku"/);
	assert.match(sortie, /conservé : env\.BASH_MAX_OUTPUT_LENGTH = "999"/);
	assert.equal(reglages().env.BASH_MAX_OUTPUT_LENGTH, "999");
	// Changée après l'installation : elle n'est plus à nous.
	const r = reglages();
	r.env.MAX_MCP_OUTPUT_TOKENS = "5";
	t.poser(texteJson(r), ".claude", "settings.json");
	rienRetirer();
	assert.deepEqual(reglages(), { env: { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", BASH_MAX_OUTPUT_LENGTH: "999", MAX_MCP_OUTPUT_TOKENS: "5" } });
});

test("agents : identique, différent, à nous intact, à nous modifié", () => {
	const agent = (nom) => [".claude", "agents", `${nom}.md`];
	t.poser(source("agents", "Explore.md"), ...agent("Explore"));
	t.poser("le mien\n", ...agent("expert"));
	const sortie = ok(t.installer("--components", "workflow"));
	assert.match(sortie, /conservé : .*expert\.md existe déjà/);
	assert.doesNotMatch(sortie, /Explore\.md/);
	assert.equal(t.lire(...agent("expert")), "le mien\n");
	assert.equal(t.lire(...agent("realisateur")), source("agents", "realisateur.md"));

	// « realisateur » : version précédente déposée par nous, donc mise à jour. « architecte » : retouché par l'utilisateur.
	const registre = t.json(".claude-project-optimizer", "installation.json");
	const operation = registre.composants.workflow.find((o) => o.fichier?.endsWith("realisateur.md"));
	operation.empreinte = createHash("sha256").update("ancienne version\n").digest("hex");
	t.poser(texteJson(registre), ".claude-project-optimizer", "installation.json");
	t.poser("ancienne version\n", ...agent("realisateur"));
	t.poser("retouché\n", ...agent("architecte"));

	assert.match(ok(t.installer("--components", "workflow")), /conservé : .*architecte\.md, modifié par vous/);
	assert.equal(t.lire(...agent("realisateur")), source("agents", "realisateur.md"));
	assert.equal(t.lire(...agent("architecte")), "retouché\n");

	assert.match(ok(t.retirer("--all")), /architecte\.md : modifié depuis l'installation/);
	assert.deepEqual(readdirSync(t.chemin(".claude", "agents")).sort(), ["Explore.md", "architecte.md", "expert.md"]);
});

test("hook RTK déjà présent sous une autre forme : non dupliqué", () => {
	t.faux("rtk");
	const mien = { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "sh -c 'exec rtk hook claude'" }] }] } };
	t.poser(texteJson(mien), ".claude", "settings.json");
	ok(t.installer("--components", "rtk", "--no-download"));
	assert.deepEqual(reglages(), mien);
	rienRetirer();
	assert.deepEqual(reglages(), mien);
});

test("hook ajouté par l'utilisateur dans notre groupe : conservé au retrait", () => {
	t.faux("rtk");
	ok(t.installer("--components", "rtk", "--no-download"));
	const r = reglages();
	r.hooks.PreToolUse[0].hooks.push({ type: "command", command: "le-mien" });
	t.poser(texteJson(r), ".claude", "settings.json");
	rienRetirer();
	assert.deepEqual(commandes(), ["le-mien"]);
});

test("JSON invalide ou de structure inattendue : intact, sans sauvegarde", () => {
	t.faux("rtk");
	for (const mauvais of ["// commentaire\n{}\n", "[1]\n", '{"env":3,"permissions":{"deny":{}},"hooks":[],"statusLine":1,}\n']) {
		t.poser(mauvais, ".claude", "settings.json");
		const res = t.installer("--all", "--no-download");
		assert.equal(res.status, 1);
		assert.match(res.stderr, /JSON/);
		assert.equal(t.lire(".claude", "settings.json"), mauvais);
		assert.deepEqual(sauvegardes(), []);
		t.retirer("--all");
	}
	const structure = texteJson({ env: {}, permissions: { deny: "x" }, hooks: { PreToolUse: {} } });
	t.poser(structure, ".claude", "settings.json");
	const res = t.installer("--components", "rtk,contexte", "--no-download");
	assert.match(res.stderr, /« hooks\.PreToolUse » n'est pas un tableau/);
	assert.match(res.stderr, /« permissions\.deny » n'est pas un tableau/);
	assert.equal(t.lire(".claude", "settings.json"), structure);
	assert.deepEqual(readdirSync(t.maison), [".claude"]);
});

test("balises abîmées ou CLAUDE.md non UTF-8 : fichier intact", () => {
	for (const mauvais of [Buffer.from("<!-- >>> claude-project-optimizer:contexte >>> -->\ntexte\n"), Buffer.from([0xe9, 0x0a])]) {
		t.poser(mauvais, ".claude", "CLAUDE.md");
		assert.equal(t.installer("--components", "contexte").status, 1);
		assert.deepEqual(readFileSync(t.chemin(".claude", "CLAUDE.md")), mauvais);
		rienRetirer();
		assert.deepEqual(readFileSync(t.chemin(".claude", "CLAUDE.md")), mauvais);
	}
});

test("CRLF, BOM et fin de ligne absente : rendus à l'octet près", () => {
	t.faux("rtk");
	for (const original of ["\uFEFF# Règles\r\n\r\n- une", "\uFEFF# Règles\r\n", "# Règles", "# Règles\n\n\n", "", "\uFEFF"]) {
		t.poser(original, ".claude", "CLAUDE.md");
		tout();
		const installe = memoire();
		if (original.includes("\r\n")) assert.doesNotMatch(installe, /[^\r]\n/);
		assert.ok(installe.startsWith(original));
		// Retrait dans le désordre : celui qui a ajouté la fin de ligne part en premier.
		for (const id of ["workflow", "rtk", "contexte", "statusline", "caveman"]) ok(t.retirer("--components", id));
		assert.equal(memoire(), original, JSON.stringify(original));
		assert.deepEqual(sauvegardes(), []);
	}
});

test("texte écrit après nos blocs : conservé", () => {
	t.poser("avant", ".claude", "CLAUDE.md");
	ok(t.installer("--components", "contexte"));
	t.poser(`${memoire()}après\n`, ".claude", "CLAUDE.md");
	ok(t.installer("--components", "contexte"));
	rienRetirer();
	assert.equal(memoire(), "avant\naprès\n");
});

test("--dir : instructions dans le dossier, puis déplacées", () => {
	const [un, deux] = ["projet un", "projet deux"].map((n) => join(t.bac, n));
	mkdirSync(un);
	mkdirSync(deux);
	writeFileSync(join(un, "CLAUDE.md"), "à moi");
	ok(t.installer("--components", "workflow,contexte", "--dir", un));
	assert.ok(!t.existe(".claude", "CLAUDE.md"));
	assert.ok(t.existe(".claude", "agents", "expert.md"));
	assert.deepEqual(blocs(readFileSync(join(un, "CLAUDE.md"), "utf8")), ["workflow", "contexte"]);

	// Sans --dir, une mise à jour laisse les blocs où ils sont.
	const avant = t.contenu(t.bac);
	ok(t.installer("--components", "workflow,contexte"));
	assert.deepEqual(t.contenu(t.bac), avant);

	ok(t.installer("--components", "workflow,contexte", "--dir", windows ? deux.toUpperCase() : deux));
	assert.equal(readFileSync(join(un, "CLAUDE.md"), "utf8"), "à moi");
	assert.deepEqual(readdirSync(un), ["CLAUDE.md"]);
	assert.deepEqual(blocs(readFileSync(join(deux, "CLAUDE.md"), "utf8")), ["workflow", "contexte"]);

	rienRetirer();
	assert.deepEqual(readdirSync(deux), []);
	assert.deepEqual(readdirSync(t.maison), []);
	assert.equal(t.installer("--all", "--dir", join(t.bac, "absent")).status, 1);
});

test("caveman : installé par la commande claude, puis retiré par elle", () => {
	t.faux("claude");
	const sortie = ok(t.installer("--components", "caveman"));
	assert.match(sortie, /> claude plugin install caveman@caveman/);
	assert.deepEqual(t.appels(), ["claude plugin marketplace add JuliusBrussee/caveman", "claude plugin install caveman@caveman"]);
	ok(t.installer("--components", "caveman")); // déjà présent : aucun appel
	assert.equal(t.appels().length, 2);

	t.env.FAUX_ECHEC = "claude";
	assert.equal(t.retirer("--all").status, 1); // le plugin reste noté, pour réessayer
	t.env.FAUX_ECHEC = "";
	ok(t.retirer("--all"));
	assert.equal(t.appels().at(-1), "claude plugin uninstall caveman@caveman");
});

test("caveman : présent avant nous, jamais désinstallé ; échec ou claude absent signalés", () => {
	t.poser('{"version":2,"plugins":{"caveman@caveman":[{}]}}', ".claude", "plugins", "installed_plugins.json");
	t.faux("claude");
	ok(t.installer("--components", "caveman"));
	rienRetirer();
	assert.deepEqual(t.appels(), []);
	rmSync(t.chemin(".claude"), { recursive: true });

	t.env.FAUX_ECHEC = "claude:install";
	assert.match(t.installer("--components", "caveman").stderr, /plugin Caveman a échoué/);
	rmSync(t.programmes, { recursive: true });
	mkdirSync(t.programmes);
	assert.match(t.installer("--components", "caveman").stderr, /commande claude introuvable/);
	assert.match(ok(t.installer("--components", "caveman", "--no-download")), /non installé \(--no-download\)/);
});

test("rtk absent : installé depuis sa source officielle, jamais désinstallé", () => {
	t.faux(windows ? "winget" : "curl");
	const sortie = ok(t.installer("--components", "rtk"));
	if (windows) assert.deepEqual(t.appels(), ["winget install --id rtk-ai.rtk -e"]);
	else {
		assert.deepEqual(t.appels(), ["curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/refs/heads/master/install.sh", "edition oss"]);
		assert.match(sortie, /\.local\/bin n'est pas dans le PATH/);
	}
	assert.deepEqual(commandes(), ["rtk hook claude"]);
	assert.match(ok(t.retirer("--all")), windows ? /winget uninstall --id rtk-ai\.rtk -e/ : /rm ".*\/\.local\/bin\/rtk"/);
	assert.equal(t.appels().length, windows ? 1 : 2);
});

test("rtk introuvable : échec sans hook, ou signalé avec --no-download", () => {
	const programme = windows ? "winget" : "curl";
	t.faux(programme);
	t.env.FAUX_ECHEC = programme;
	const res = t.installer("--components", "rtk");
	assert.equal(res.status, 1);
	assert.match(res.stderr, /RTK/);
	assert.deepEqual(readdirSync(t.maison), []);
	assert.match(ok(t.installer("--components", "rtk", "--no-download")), /hook non posé/);
	assert.ok(!t.existe(".claude", "settings.json"));
	assert.equal(t.appels().length, 1);
});

test("options : liste, composant inconnu, terminal absent", () => {
	assert.match(ok(t.installer("--list")), /workflow +non installé/);
	assert.match(ok(t.installer("--help")), /--components/);
	for (const args of [["--components", "x"], ["--components"], ["--oups"], []]) assert.equal(t.installer(...args).status, 1);
	assert.deepEqual(readdirSync(t.maison), []);
	ok(t.installer("--components", "contexte"));
	assert.match(ok(t.installer("--list")), /contexte +installé/);
});

test("aucune donnée personnelle ni reste d'un autre harnais dans ce qui est installé", () => {
	for (const f of ["agents", "instructions"].flatMap((d) => readdirSync(join(RACINE, d)).map((n) => [d, n]))) {
		const texte = source(...f);
		assert.doesNotMatch(texte, /[A-Z]:\\|Oumbra|@[a-z]+\.(fr|com)|Réponds en français|sous-répertoires/, f.join("/"));
	}
});
