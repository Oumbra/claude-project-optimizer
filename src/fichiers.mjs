// Lecture et transformation des fichiers de l'utilisateur : jamais d'écrasement de ce qui lui appartient.
// Rien n'est écrit ici : voir registre.mjs, qui écrit, note chaque modification et la rejoue à l'envers.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";

export const MARQUE = "claude-project-optimizer";
export const COMMANDE_RTK = "rtk hook claude";
const HOOK_RTK = { matcher: "Bash", hooks: [{ type: "command", command: COMMANDE_RTK }] };
const BOM = "\uFEFF";

export const empreinte = (contenu) => createHash("sha256").update(contenu).digest("hex");
export const copieDe = (fichier) => `${fichier}.avant-${MARQUE}`;
export const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Même fichier, même écriture : casse et noms courts de Windows résolus quand le dossier existe. */
export function canonique(fichier) {
	const dossier = dirname(fichier);
	return existsSync(dossier) ? join(realpathSync.native(dossier), basename(fichier)) : fichier;
}

/** Contenu d'un fichier, "" s'il n'existe pas. Un fichier qui n'est pas en UTF-8 serait abîmé : refusé. */
export function lireTexte(fichier) {
	if (!existsSync(fichier)) return "";
	const octets = readFileSync(fichier);
	const texte = octets.toString("utf8");
	if (!Buffer.from(texte, "utf8").equals(octets)) throw new Error(`${fichier} n'est pas encodé en UTF-8 : laissé intact`);
	return texte;
}

/** Objet d'un fichier JSON, avec sa mise en forme (BOM, fins de ligne, retrait) pour la conserver. */
export function lireJson(fichier) {
	const brut = lireTexte(fichier);
	const texte = brut.startsWith(BOM) ? brut.slice(1) : brut;
	const format = {
		bom: brut.startsWith(BOM),
		crlf: texte.includes("\r\n"),
		fin: !texte || texte.endsWith("\n"),
		retrait: texte.match(/^([ \t]+)"/m)?.[1] ?? 2,
	};
	if (!texte.trim()) return { donnees: {}, format };
	let donnees;
	try {
		donnees = JSON.parse(texte);
	} catch {
		throw new Error(`${fichier} n'est pas du JSON strict (commentaires ?) : laissé intact, à corriger à la main`);
	}
	if (!estObjet(donnees)) throw new Error(`${fichier} ne contient pas un objet JSON : laissé intact`);
	return { donnees, format };
}

export function texteJson(donnees, { bom, crlf, fin, retrait }) {
	let texte = JSON.stringify(donnees, null, retrait) + (fin ? "\n" : "");
	if (crlf) texte = texte.replaceAll("\n", "\r\n");
	return (bom ? BOM : "") + texte;
}

/** Objet ou tableau au bout du chemin « a.b », créé au besoin ; `crees` reçoit les chemins créés. */
function conteneur(donnees, chemin, tableau, fichier, crees) {
	const noms = chemin.split(".");
	let cible = donnees;
	for (const [i, nom] of noms.entries()) {
		const attenduTableau = tableau && i === noms.length - 1;
		const ici = noms.slice(0, i + 1).join(".");
		if (cible[nom] === undefined) {
			cible[nom] = attenduTableau ? [] : {};
			crees.push(ici);
		} else if (attenduTableau ? !Array.isArray(cible[nom]) : !estObjet(cible[nom]))
			throw new Error(`${fichier} : « ${ici} » n'est pas ${attenduTableau ? "un tableau" : "un objet"} : laissé intact`);
		cible = cible[nom];
	}
	return cible;
}

const contientRtk = (groupe) => Array.isArray(groupe?.hooks) && groupe.hooks.some((h) => typeof h?.command === "string" && h.command.includes(COMMANDE_RTK));
const statuslineANous = (v) => typeof v?.command === "string" && v.command.includes(MARQUE);

/**
 * Ajoute à des réglages ce qui y manque. `demande` : { env: { nom: valeur }, refus: [règle], hook: bool, statusline }.
 * Un réglage de l'utilisateur est conservé et signalé. Seule la status line est remplacée, sa valeur étant notée.
 */
export function ajouterReglages(donnees, { env, refus, hook, statusline }, fichier) {
	const operations = [];
	const conteneurs = [];
	const messages = [];
	if (env) {
		const cible = conteneur(donnees, "env", false, fichier, conteneurs);
		for (const [cle, valeur] of Object.entries(env)) {
			if (!Object.hasOwn(cible, cle)) {
				cible[cle] = valeur;
				operations.push({ type: "env", cle, valeur });
			} else if (cible[cle] !== valeur) messages.push(`conservé : env.${cle} = ${JSON.stringify(cible[cle])} (proposé : "${valeur}")`);
		}
	}
	if (refus) {
		const liste = conteneur(donnees, "permissions.deny", true, fichier, conteneurs);
		const valeurs = refus.filter((r) => !liste.includes(r));
		if (valeurs.length) {
			liste.push(...valeurs);
			operations.push({ type: "liste", cle: "permissions.deny", valeurs });
		}
	}
	if (hook) {
		const groupes = conteneur(donnees, "hooks.PreToolUse", true, fichier, conteneurs);
		if (!groupes.some(contientRtk)) {
			groupes.push(structuredClone(HOOK_RTK));
			operations.push({ type: "hook", cle: "hooks.PreToolUse" });
		}
	}
	if (statusline) {
		const precedent = statuslineANous(donnees.statusLine) ? {} : { precedent: donnees.statusLine ?? null };
		donnees.statusLine = statusline;
		operations.push({ type: "statusline", cle: "statusLine", ...precedent });
	}
	return { operations, conteneurs, messages };
}

/** Retire une opération notée par `ajouterReglages`. Ce que l'utilisateur a changé depuis est laissé. */
export function retirerReglage(donnees, { type, cle, valeur, valeurs, precedent }) {
	if (type === "env") {
		if (donnees.env?.[cle] === valeur) delete donnees.env[cle];
	} else if (type === "liste") {
		const liste = donnees.permissions?.deny;
		if (!Array.isArray(liste)) return;
		for (const v of valeurs) if (liste.includes(v)) liste.splice(liste.indexOf(v), 1);
	} else if (type === "hook") {
		const groupes = donnees.hooks?.PreToolUse;
		if (!Array.isArray(groupes)) return;
		const exact = groupes.findIndex((g) => isDeepStrictEqual(g, HOOK_RTK));
		if (exact >= 0) return void groupes.splice(exact, 1);
		// Notre groupe a reçu d'autres hooks depuis : n'enlever que le nôtre.
		for (const [i, groupe] of groupes.entries()) {
			const j = groupe?.matcher === "Bash" && Array.isArray(groupe.hooks) ? groupe.hooks.findIndex((h) => h?.command === COMMANDE_RTK) : -1;
			if (j < 0) continue;
			groupe.hooks.splice(j, 1);
			if (!groupe.hooks.length) groupes.splice(i, 1);
			return;
		}
	} else if (type === "statusline" && statuslineANous(donnees.statusLine)) {
		if (precedent) donnees.statusLine = precedent;
		else delete donnees.statusLine;
	}
}

/** Supprime les objets et tableaux créés par nous et devenus vides, les plus profonds d'abord. */
export function elaguer(donnees, conteneurs) {
	for (const chemin of [...conteneurs].sort((a, b) => b.split(".").length - a.split(".").length)) {
		const noms = chemin.split(".");
		const nom = noms.pop();
		const parent = noms.reduce((o, n) => o?.[n], donnees);
		const v = parent?.[nom];
		if ((Array.isArray(v) || estObjet(v)) && !Object.keys(v).length) delete parent[nom];
	}
}

const balises = (id) => [`<!-- >>> ${MARQUE}:${id} >>> -->`, `<!-- <<< ${MARQUE}:${id} <<< -->`];
const UN_BLOC = `<!-- >>> ${MARQUE}:`;

/** Bornes du bloc `id`, fin de ligne finale comprise ; null s'il est absent. */
function bornes(texte, id, fichier) {
	const [ouvre, ferme] = balises(id);
	const debut = texte.indexOf(ouvre);
	let fin = texte.indexOf(ferme);
	if (debut < 0 && fin < 0) return null;
	if (debut < 0 || fin < debut || texte.indexOf(ouvre, debut + 1) >= 0)
		throw new Error(`${fichier} : balises « ${MARQUE}:${id} » abîmées : laissé intact, à corriger à la main`);
	fin += ferme.length;
	return [debut, fin + (texte.startsWith("\r\n", fin) ? 2 : texte.startsWith("\n", fin) ? 1 : 0)];
}

/**
 * Pose ou remplace sur place le bloc `id`. `saut` : une fin de ligne a été ajoutée devant le premier de nos blocs
 * (null : sans changement).
 */
export function avecBloc(texte, id, contenu, fichier) {
	const eol = texte.includes("\r\n") ? "\r\n" : "\n";
	const [ouvre, ferme] = balises(id);
	const bloc = [ouvre, ...contenu.trim().split(/\r?\n/), ferme, ""].join(eol);
	const place = bornes(texte, id, fichier);
	if (place) return { texte: texte.slice(0, place[0]) + bloc + texte.slice(place[1]), saut: null };
	const sep = texte.replace(BOM, "") && !texte.endsWith("\n") ? eol : "";
	return { texte: texte + sep + bloc, saut: texte.includes(UN_BLOC) ? null : sep !== "" };
}

export function sansBloc(texte, id, saut, fichier) {
	const place = bornes(texte, id, fichier);
	if (!place) return texte;
	let avant = texte.slice(0, place[0]);
	const apres = texte.slice(place[1]);
	// Dernier de nos blocs, en fin de fichier : la fin de ligne ajoutée devant lui repart avec lui.
	if (saut && !apres && !avant.includes(UN_BLOC)) avant = avant.replace(/\r?\n$/, "");
	return avant + apres;
}
