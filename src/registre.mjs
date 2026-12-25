// Écriture des fichiers et registre de ce qui a été installé (~/.claude-project-optimizer/installation.json).
// La désinstallation ne touche qu'à ce qui y figure : ni détection, ni recherche de fichiers.
//   composants : opérations de chaque composant, repérées par fichier, type et clé ;
//   fichiers   : état des fichiers de l'utilisateur, partagés entre composants (créé par nous, sauvegarde…) ;
//   dossiers   : dossiers créés.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ajouterReglages, avecBloc, canonique, copieDe, elaguer, empreinte, lireJson, lireTexte, MARQUE, retirerReglage, sansBloc, texteJson } from "./fichiers.mjs";

export const DESTINATION = join(homedir(), `.${MARQUE}`);
const REGISTRE = join(DESTINATION, "installation.json");

export function lireRegistre() {
	if (!existsSync(REGISTRE)) return { composants: {}, fichiers: {}, dossiers: [] };
	try {
		return JSON.parse(readFileSync(REGISTRE, "utf8"));
	} catch {
		throw new Error(`${REGISTRE} est illisible : à corriger à la main`);
	}
}

let memoire;
const registre = () => (memoire ??= lireRegistre());
function enregistrer() {
	if (existsSync(DESTINATION)) writeFileSync(REGISTRE, `${JSON.stringify(registre(), null, 2)}\n`);
}

export const installes = () => Object.keys(registre().composants);
const operationsDe = (id) => registre().composants[id] ?? [];
const identite = (o) => [o.type, o.fichier, o.cle].join("|");

/** Ajoute une opération à un composant ; une réinstallation complète la précédente. */
export function noter(id, operation) {
	const liste = (registre().composants[id] ??= []);
	const i = liste.findIndex((o) => identite(o) === identite(operation));
	if (i < 0) liste.push(operation);
	else {
		const valeurs = operation.valeurs && [...new Set([...liste[i].valeurs, ...operation.valeurs])];
		liste[i] = { ...liste[i], ...operation, ...(valeurs && { valeurs }) };
	}
	enregistrer();
}

function creerDossier(dossier) {
	if (existsSync(dossier)) return;
	creerDossier(dirname(dossier));
	mkdirSync(dossier);
	registre().dossiers.push(dossier);
}

export function ouvrir() {
	creerDossier(DESTINATION);
	enregistrer();
}

/** Modifie un fichier de l'utilisateur, avec une copie de l'original avant la première modification. */
function modifier(fichier, contenu) {
	const etat = (registre().fichiers[fichier] ??= {});
	if (!existsSync(fichier)) {
		creerDossier(dirname(fichier));
		etat.cree = true;
	} else if (readFileSync(fichier, "utf8") === contenu) return;
	else if (!etat.cree && !etat.copie && !existsSync(copieDe(fichier))) {
		copyFileSync(fichier, copieDe(fichier));
		etat.copie = true;
	}
	enregistrer();
	writeFileSync(fichier, contenu);
}

/** Applique des réglages à settings.json, en une seule écriture. Renvoie ce qui est à signaler. */
export function reglages(id, fichier, demande) {
	fichier = canonique(fichier);
	const { donnees, format } = lireJson(fichier);
	const avant = JSON.stringify(donnees);
	const { operations, conteneurs, messages } = ajouterReglages(donnees, demande, fichier);
	if (JSON.stringify(donnees) !== avant) modifier(fichier, texteJson(donnees, format));
	if (conteneurs.length) {
		const etat = (registre().fichiers[fichier] ??= {});
		etat.conteneurs = [...new Set([...(etat.conteneurs ?? []), ...conteneurs])];
	}
	for (const o of operations) noter(id, { ...o, fichier });
	return messages;
}

/** Bloc d'instructions du composant dans `dossier`/CLAUDE.md ; l'ancien emplacement est nettoyé. */
export function bloc(id, fichier, contenu) {
	fichier = canonique(fichier);
	const { texte, saut } = avecBloc(lireTexte(fichier), id, contenu, fichier);
	modifier(fichier, texte);
	if (saut !== null) registre().fichiers[fichier].saut = saut;
	noter(id, { type: "bloc", fichier, cle: id });
	for (const o of operationsDe(id).filter((o) => o.type === "bloc" && o.fichier !== fichier)) retirerOperation(id, o);
}

/** Fichier où se trouve déjà le bloc du composant, s'il est installé. */
export const emplacement = (id) => operationsDe(id).find((o) => o.type === "bloc")?.fichier;

/**
 * Dépose un fichier. Un fichier présent et différent n'est remplacé que s'il est à nous et intact
 * (`forcer` : fichier de notre propre dossier). Renvoie ce qui est à signaler.
 */
export function deposer(id, fichier, contenu, { forcer = false } = {}) {
	const connu = operationsDe(id).find((o) => o.type === "depot" && o.fichier === fichier);
	const voulu = empreinte(contenu);
	if (!forcer && existsSync(fichier)) {
		const actuel = empreinte(readFileSync(fichier));
		if (actuel === voulu) {
			if (connu) noter(id, { type: "depot", fichier, empreinte: voulu });
			return null;
		}
		if (!connu) return `conservé : ${fichier} existe déjà avec un autre contenu`;
		if (actuel !== connu.empreinte) return `conservé : ${fichier}, modifié par vous`;
	}
	creerDossier(dirname(fichier));
	noter(id, { type: "depot", fichier, empreinte: voulu });
	writeFileSync(fichier, contenu);
	return null;
}

/** Annule une opération sur un fichier. Renvoie un message si quelque chose est laissé en place. */
function annuler(id, { fichier, ...operation }) {
	if (!existsSync(fichier)) return null;
	if (operation.type === "depot") {
		if (empreinte(readFileSync(fichier)) !== operation.empreinte) return `${fichier} : modifié depuis l'installation, laissé en place`;
		rmSync(fichier);
		return null;
	}
	const etat = registre().fichiers[fichier] ?? {};
	const texte = lireTexte(fichier);
	let reste;
	if (operation.type === "bloc") reste = sansBloc(texte, id, etat.saut, fichier);
	else {
		const { donnees, format } = lireJson(fichier);
		const avant = JSON.stringify(donnees);
		retirerReglage(donnees, operation);
		elaguer(donnees, etat.conteneurs ?? []);
		reste = JSON.stringify(donnees) === avant ? texte : texteJson(donnees, format);
	}
	if (reste !== texte) writeFileSync(fichier, reste);
	return null;
}

/** Une fois le dernier composant parti d'un fichier : supprimer ce qu'on a créé et la sauvegarde. */
function liberer(fichier) {
	const etat = registre().fichiers[fichier];
	if (!etat || Object.values(registre().composants).some((liste) => liste.some((o) => o.fichier === fichier))) return;
	if (etat.cree && existsSync(fichier) && ["", "{}"].includes(readFileSync(fichier, "utf8").replace(/^\uFEFF/, "").trim())) rmSync(fichier);
	if (etat.copie) rmSync(copieDe(fichier), { force: true });
	delete registre().fichiers[fichier];
}

/** Annule une opération puis l'oublie. En cas d'erreur, elle reste notée. */
function retirerOperation(id, operation, externe) {
	const message = operation.fichier ? annuler(id, operation) : externe(operation);
	registre().composants[id] = operationsDe(id).filter((o) => o !== operation);
	if (operation.fichier) liberer(operation.fichier);
	enregistrer();
	return message;
}

/** Supprime les dossiers créés par l'installation, s'ils sont vides. */
function supprimerDossiers() {
	registre().dossiers = [...new Set(registre().dossiers)]
		.sort((a, b) => b.length - a.length)
		.filter((d) => {
			if (!existsSync(d)) return false;
			if (readdirSync(d).length) return true;
			rmdirSync(d);
			return false;
		});
}

/** Retire un composant. `externe` annule les opérations qui ne portent pas sur un fichier. */
export function desinstaller(id, externe) {
	const messages = [];
	const erreurs = [];
	for (const operation of [...operationsDe(id)].reverse()) {
		try {
			messages.push(retirerOperation(id, operation, externe));
		} catch (erreur) {
			erreurs.push(erreur.message);
		}
	}
	if (!operationsDe(id).length) {
		delete registre().composants[id];
		// Barres en cours et cache écrits par la status line.
		if (id === "statusline") for (const d of ["jobs", "cache"]) rmSync(join(DESTINATION, d), { recursive: true, force: true });
	}
	supprimerDossiers();
	enregistrer();
	if (erreurs.length) throw new Error(erreurs.join(" ; "));
	return messages.filter(Boolean);
}

/** S'il ne reste aucun composant, retire le registre et notre dossier. */
export function fermer() {
	if (installes().length) return [];
	rmSync(REGISTRE, { force: true });
	supprimerDossiers();
	return existsSync(DESTINATION) ? [`${DESTINATION} : contient des fichiers ajoutés ou modifiés, laissé en place`] : [];
}
