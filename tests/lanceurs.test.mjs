// Lanceurs : options et code de sortie transmis, message clair sans Node.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { describe, test } from "node:test";
import { bacASable, RACINE, windows } from "./outils.mjs";

const t = bacASable();
const dansLePath = (nom) => (process.env.PATH ?? "").split(delimiter).map((d) => join(d, nom)).find(existsSync);
const powershell = windows ? join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : dansLePath("pwsh");
const bash = windows ? null : dansLePath("bash"); // sous Windows, « bash » peut désigner celui de WSL

/** `lancer(programme, avant)` : exécute un lanceur avec ou sans node dans le PATH. */
// Les scripts .sh ont besoin de « dirname », le reste du PATH de la machine est écarté.
const NODE = [dirname(process.execPath), ...(windows ? [] : ["/usr/bin", "/bin"])].join(delimiter);
const essayer = (programme, avant) => (script, args, path = NODE) =>
	spawnSync(programme, [...avant, join(RACINE, script), ...args], { env: { ...t.environnement(), PATH: path }, encoding: "utf8", input: "" });

function verifier(lancer, extension) {
	for (const nom of ["install", "uninstall"]) {
		const script = `${nom}.${extension}`;
		const aide = lancer(script, ["--help"]);
		assert.equal(aide.status, 0, aide.stderr);
		assert.match(aide.stdout, /--components/);
		assert.equal(lancer(script, ["--option inconnue"]).status, 1);
		const sansNode = lancer(script, ["--help"], t.programmes);
		assert.equal(sansNode.status, 1);
		assert.match(sansNode.stderr, /https:\/\/nodejs\.org/);
	}
}

describe("lanceurs", () => {
	test(".ps1", { skip: !powershell && "PowerShell absent" }, () => {
		const lancer = essayer(powershell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]);
		verifier(lancer, "ps1");
		// Depuis une session PowerShell, « a,b » est un tableau.
		const commande = `& '${join(RACINE, "install.ps1").replaceAll("'", "''")}' --components contexte,workflow; exit $LASTEXITCODE`;
		const res = spawnSync(powershell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", commande], {
			env: { ...t.environnement(), PATH: dirname(process.execPath) },
			encoding: "utf8",
			input: "",
		});
		assert.equal(res.status, 0, res.stdout + res.stderr);
		assert.ok(t.existe(".claude", "agents", "expert.md"));
		assert.match(t.lire(".claude", "CLAUDE.md"), /optimizer:contexte/);
	});

	test(".sh", { skip: !bash && "bash absent" }, () => verifier(essayer(bash, []), "sh"));
});
