// Dossier utilisateur factice et faux programmes : les tests ne touchent ni à la vraie configuration ni au réseau.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, beforeEach } from "node:test";
import { fileURLToPath } from "node:url";

export const RACINE = dirname(dirname(fileURLToPath(import.meta.url)));
export const windows = process.platform === "win32";

export function bacASable() {
	const bacs = [];
	const t = {};

	beforeEach(() => {
		t.bac = realpathSync.native(mkdtempSync(join(tmpdir(), "optim test "))); // espaces volontaires
		bacs.push(t.bac);
		t.maison = join(t.bac, "ma maison");
		t.programmes = join(t.bac, "faux programmes");
		t.journal = join(t.bac, "journal.txt");
		mkdirSync(t.maison);
		mkdirSync(t.programmes);
		t.env = {};
	});
	after(() => bacs.forEach((d) => rmSync(d, { recursive: true, force: true })));

	/** Environnement sans rien de la machine : seuls les faux programmes sont dans le PATH. */
	t.environnement = () => {
		const env = { ...process.env };
		for (const v of Object.keys(env)) if (/^(path$|CLAUDE_|ANTHROPIC_|RTK_|FAUX_)/i.test(v)) delete env[v];
		return { ...env, HOME: t.maison, USERPROFILE: t.maison, PATH: t.programmes, FAUX_JOURNAL: t.journal, ...t.env };
	};
	const lancer = (script, args) => spawnSync(process.execPath, [join(RACINE, script), ...args], { env: t.environnement(), encoding: "utf8", input: "" });
	t.installer = (...args) => lancer("install.mjs", args);
	t.retirer = (...args) => lancer("uninstall.mjs", args);

	t.chemin = (...p) => join(t.maison, ...p);
	t.lire = (...p) => readFileSync(t.chemin(...p), "utf8");
	t.json = (...p) => JSON.parse(t.lire(...p));
	t.existe = (...p) => existsSync(t.chemin(...p));
	t.poser = (contenu, ...p) => {
		mkdirSync(dirname(t.chemin(...p)), { recursive: true });
		writeFileSync(t.chemin(...p), contenu);
	};
	/** Tous les fichiers sous `racine`, en octets (base64), par chemin. */
	t.contenu = (racine = t.maison) =>
		Object.fromEntries(
			readdirSync(racine, { recursive: true, withFileTypes: true })
				.filter((f) => f.isFile())
				.map((f) => join(f.parentPath ?? f.path, f.name))
				.sort()
				.map((f) => [f, readFileSync(f, "base64")]),
		);

	/** Faux claude, winget, curl ou rtk dans le PATH factice. */
	t.faux = (...noms) => {
		for (const nom of noms) creerFaux(t.programmes, nom);
		if (!windows && !existsSync(join(t.programmes, "sh"))) symlinkSync("/bin/sh", join(t.programmes, "sh"));
	};
	t.appels = () => (existsSync(t.journal) ? readFileSync(t.journal, "utf8").trim().split("\n") : []);
	return t;
}

/** Écrit un lanceur qui appelle faux.mjs sous le nom donné. */
export function creerFaux(dossier, nom) {
	const faux = join(RACINE, "tests", "faux.mjs");
	if (windows) writeFileSync(join(dossier, `${nom}.cmd`), `@"${process.execPath}" "${faux}" ${nom} %*\r\n`);
	else {
		const fichier = join(dossier, nom);
		writeFileSync(fichier, `#!/bin/sh\nexec "${process.execPath}" "${faux}" ${nom} "$@"\n`);
		chmodSync(fichier, 0o755);
	}
}
