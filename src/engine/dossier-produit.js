// Dossier produit commun (refonte des projets, lot 1, 2026-12-03).
// La fiche d'un produit (Produits à lancer + son produit de la grille + ses
// validations) devient un DOSSIER rangé dans le projet (projet.dossier), au lieu
// d'un seul bloc de texte. Sans dépendance du navigateur ni appel IA.
//
// Règles (l'IA propose, l'utilisateur valide ; rien d'inventé) :
//   - chaque information garde sa source, sa date et sa nature :
//       observation (relevé chez un concurrent ou par WinningHunter/Whitelabeler),
//       estimation (ventes, marge calculée par l'outil), suggestion (avis d'agent),
//       decision (choix fait par l'utilisateur : marché, notes), inconnu ;
//   - tout ce qui vient de la fiche arrive à l'état « relevé », jamais « validé » ;
//   - un prix vu chez un concurrent ne devient jamais le prix de vente du projet ;
//   - le pré-remplissage ne touche que les cases VIDES, une seule fois par valeur
//     (ce que l'utilisateur a effacé ou corrigé n'est jamais remis).

import { FOURNISSEURS, liensFournisseurs, texteInfos } from "./fournisseurs.js";
import { estReponse, lireReponses } from "./questions-fournisseur.js";
import { estRetire } from "../catalogue/concurrents.js";

const txt = (v, n = 600) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const nombre = (s) => {
  const n = Number(String(s ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

// « Memory foam knee pillow with strap : 3.84 $ l'unité, 14.91 $ livré aux États-Unis, marge 57 % »
export function lireTeemdrop(info) {
  const t = String(info ?? "");
  if (!t.trim()) return null;
  const unite = /([\d.,]+)\s*\$\s*l['’]unit/i.exec(t);
  const livre = /([\d.,]+)\s*\$\s*livr/i.exec(t);
  const marge = /marge\s*([\d.,]+)\s*%/i.exec(t);
  const article = t.includes(" : ") ? t.split(" : ")[0].trim() : "";
  return { article: txt(article, 160), coutUnite: unite ? nombre(unite[1]) : null, coutLivre: livre ? nombre(livre[1]) : null, marge: marge ? nombre(marge[1]) : null };
}
// « $34.95 », « 39,95 $ », « 31,99 à 89 £ » → premier montant + devise devinée (ou null).
export function lirePrix(p) {
  const t = String(p ?? "");
  const m = /\d[\d\s.,]*/.exec(t);
  if (!m) return null;
  // Séparateurs : le DERNIER « . » ou « , » suivi de 1-2 chiffres est la décimale ; les autres sont des milliers.
  let brut = m[0].replace(/\s/g, "").replace(/[.,]$/, "");
  const dec = /[.,](\d{1,2})$/.exec(brut);
  brut = dec ? `${brut.slice(0, dec.index).replace(/[.,]/g, "")}.${dec[1]}` : brut.replace(/[.,]/g, "");
  // « $ » seul est ambigu ($ US ou $ CA) : devise inconnue plutôt que devinée.
  const devise = /€|eur/i.test(t) ? "EUR" : /£|gbp/i.test(t) ? "GBP" : /cad|\$\s*ca|ca\s*\$/i.test(t) ? "CAD" : /usd|us\s*\$|\$\s*us/i.test(t) ? "USD" : null;
  const max = /\d\s*[$€£]?\s*(?:à|a|-|–|to)\s*[$€£]?\s*(\d+(?:[.,]\d{1,2})?)/i.exec(t);
  return { montant: nombre(brut), ...(max ? { montantMax: nombre(max[1]) } : {}), devise, texte: txt(t, 60) };
}
export const prixEstVise = (p) => /vis[ée]|cibl|conseill|recommand|souhait|target/i.test(String(p ?? ""));
const PAYS_MARCHE = { CA: "Canada", US: "États-Unis", QC: "Québec", FR: "France", EU: "Europe" };
export const paysDuMarche = (marche) => [...new Set(String(marche ?? "").toUpperCase().split(/[^A-Z]+/).map((c) => PAYS_MARCHE[c]).filter(Boolean))];
const domaine = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

// Construit le dossier à partir de ce que l'atelier sait du produit.
//   sauvegarde : l'entrée de « Produits à lancer » ; candidat : son produit de la
//   grille (peut manquer) ; validation : agents/validations/<candidat>.json ;
//   rapports : fichiers joints [{ fichier, agent, le }].
export function dossierDepuisFiche({ sauvegarde: x, candidat: c = null, validation: v = null, rapports = [] } = {}) {
  if (!x) return null;
  const le = x.le || null;
  const origine = txt(x.source?.agent || x.source?.type || "fiche", 90);
  const infos = [];
  const ajoute = (cle, libelle, valeur, nature, source = origine, date = le) => {
    if (valeur == null || (typeof valeur === "string" && !valeur.trim())) return;
    infos.push({ cle, libelle, valeur, nature, etat: "relevé", source, le: date });
  };
  const prix = lirePrix(x.prix);
  // « 39 à 49 $ visés » (2026-12-12) : un objectif, pas un prix relevé chez le concurrent.
  if (prix && prixEstVise(x.prix)) ajoute("prixVise", "Prix visé (idée de départ, à décider)", prix, "suggestion");
  else if (prix) ajoute("prixVu", `Prix vu chez ${x.boutique || "le concurrent"}`, prix, "observation");
  const td = lireTeemdrop(x.teemdropInfo);
  if (td) {
    ajoute("coutFournisseur", "Coût fournisseur (Teemdrop, l'unité)", td.coutUnite, "observation", "Teemdrop");
    ajoute("coutLivre", "Coût livré (Teemdrop)", td.coutLivre, "observation", "Teemdrop");
    ajoute("margeEstimee", "Marge estimée par Teemdrop", td.marge, "estimation", "Teemdrop");
    ajoute("articleFournisseur", "Article chez le fournisseur", td.article, "observation", "Teemdrop");
  }
  // Ton coût d'achat, écrit dans la fiche (2026-12-16) : passe avant les estimations des agents.
  const coutSaisi = txt(x.cout || c?.cout, 60);
  if (coutSaisi) ajoute("coutAchat", "Ton coût d'achat (écrit par toi)", coutSaisi, "decision", "Moi");
  const liens = liensFournisseurs(x);
  for (const f of FOURNISSEURS) if (liens[f.cle]) ajoute(f.info, f.cle === "teemdrop" ? "Lien fournisseur" : `Lien ${f.nom}`, liens[f.cle], "observation", f.nom);
  if (x.lien) ajoute("pageConcurrent", "Page du produit repéré", x.lien, "observation");
  if (x.boutique) ajoute("boutique", "Boutique repérée", x.boutique, "observation");
  const notes = [x.notes, c?.notes].map((n) => String(n ?? "").trim()).filter(Boolean).filter((n, i, l) => !l.some((m, j) => j !== i && m.includes(n) && (m !== n || j < i)));
  if (notes.length) ajoute("notes", "Tes notes", txt(notes.join("\n"), 3000), "decision", "Moi");
  if (x.infosAgents?.length) ajoute("infosAjoutees", "Infos ajoutées par toi", txt(texteInfos(x), 4000), "decision", "Moi");
  for (const r of lireReponses(x)) ajoute(`fourn-${r.cle}`, r.nom, r.texte, "observation", r.qui === "toi" ? "Ton essai" : "Fournisseur, écrit par toi", r.le);
  // Chiffres relevés (le prix et Teemdrop sont déjà rangés au-dessus).
  for (const m of x.mesures ?? []) {
    if (!Array.isArray(m) || !m[0]) continue;
    const [k, val] = m;
    if (/^prix$/i.test(k) || /^teemdrop$/i.test(k)) continue;
    ajoute("chiffre", txt(k, 80), txt(val, 160), /estim|ventes|score|march/i.test(k) ? "estimation" : "observation");
  }
  // Avis des agents (verdicts) : des suggestions, jamais des décisions.
  const verdicts = [];
  for (const a of c?.analyses ?? []) if (a?.agent || a?.verdict) verdicts.push({ agent: txt(a.agent, 90), verdict: txt(a.verdict, 40), score: a.score ?? null, resume: txt(a.resume, 500), le: a.le || null, marche: a.marche || null });
  if (!verdicts.length && x.verdict) verdicts.push({ agent: origine, verdict: txt(x.verdict, 40), score: x.score ?? null, resume: "", le, marche: null });
  // Infos rangées dans la grille (rubrique + source) : observations d'agents.
  const ajouts = (c?.ajouts ?? []).filter((a) => a?.texte).map((a) => ({ rubrique: txt(a.rubrique || "Autre", 60), texte: txt(a.texte, 600), source: txt(a.source, 20), agent: txt(a.agent, 90), le: a.le || null }));
  const retires = x.concurrentsRetires ?? []; // concurrents que tu as retirés de la fiche
  // Variantes suggérées par les agents (2026-12-10) : elles se perdaient au transfert.
  const analysesRetirees = new Set((c?.avisRetires ?? []).map((a) => `${a.agent}|${a.le}`));
  const variantes = (c?.variantes ?? []).filter((a) => a?.nom && !analysesRetirees.has(`${a.agent}|${a.le}`) && !(a.type === "concurrent" && estRetire(retires, { nom: a.nom }))).map((a) => ({ nom: txt(a.nom, 160), type: txt(a.type, 30), notes: txt(a.notes, 600), lien: a.lien || "", agent: txt(a.agent, 90), le: a.le || null, marche: a.marche || null }));
  const marche = v?.marche || verdicts.find((a) => a.marche)?.marche || null;
  // Résumé de la fiche (2026-12-12) : décrit le produit REPÉRÉ, pas encore le tien.
  const r = x.resume ?? c?.resume ?? null;
  const resume = r && (r.produit || r.usage || r.caracteristiques?.length || r.concurrents?.length)
    ? { produit: txt(r.produit, 600), usage: txt(r.usage, 600), caracteristiques: (r.caracteristiques ?? []).map((y) => txt(y, 200)).filter(Boolean), avatars: (r.avatars ?? []).filter((y) => y?.nom).map((y) => ({ nom: txt(y.nom, 160), detail: txt(y.detail, 500), source: txt(y.source, 60) })), concurrents: (r.concurrents ?? []).filter((y) => y?.nom && !estRetire(retires, y)).map((y) => ({ nom: txt(y.nom, 120), site: txt(y.site, 200), source: txt(y.source, 60) })), sources: r.sources ?? [], le: r.le || null, valide: Boolean(r.valide) }
    : null;
  return {
    version: 2,
    resume,
    produit: { nom: txt(x.nom, 140), lien: x.lien || "", boutique: x.boutique || domaine(x.lien), image: x.image || c?.image || "", sauvegarde: x.id, candidat: x.source?.candidat || null },
    origine: { agent: origine, sauvegardeLe: le },
    marche,
    infos,
    verdicts,
    ajouts,
    variantes,
    sources: (x.sources ?? []).filter((s) => s?.url).map((s) => ({ titre: txt(s.titre, 120), url: s.url })),
    rapports: rapports.length,
    collages: (c?.collages ?? []).length,
  };
}

// Conflits entre deux relevés (ex. deux coûts fournisseur différents) : signalés, jamais tranchés.
function conflitsInternes(x, d) {
  const out = [];
  const mesure = (re) => (x?.mesures ?? []).find((m) => Array.isArray(m) && re.test(m[0]))?.[1];
  const prixM = lirePrix(mesure(/^prix$/i));
  const prixF = d.infos.find((i) => i.cle === "prixVu")?.valeur;
  if (prixM && prixF && prixM.montant !== prixF.montant) out.push({ cle: "prixVu", texte: `Deux prix différents dans la fiche : ${prixF.texte} et ${prixM.texte}.` });
  const tdM = lireTeemdrop(mesure(/^teemdrop$/i));
  const tdF = lireTeemdrop(x?.teemdropInfo);
  if (tdM && tdF && tdM.coutUnite != null && tdF.coutUnite != null && tdM.coutUnite !== tdF.coutUnite) out.push({ cle: "coutFournisseur", texte: `Deux coûts fournisseur différents : ${tdF.coutUnite} $ et ${tdM.coutUnite} $.` });
  return out;
}

// Bloc de recherche (champ « Autres » des Fondations) : chiffres et avis d'agents,
// avec leurs réserves. C'est de la recherche : ça ne compte pas comme preuve.
const TYPES_CITES = { variante: "Variante suggérée", offre: "Offre suggérée", concurrent: "Concurrent cité", substitut: "Substitut cité" };
export function blocRecherche(d) {
  if (!d) return "";
  const l = [`Fiche produit « ${d.produit.nom} » (${d.origine.agent}, relevés du ${String(d.origine.sauvegardeLe ?? "").slice(0, 10)} : observations et estimations, pas des preuves de ton produit)`];
  for (const i of d.infos) {
    if (["notes", "lienFournisseur", "lienCj", "lienAlibaba", "pageConcurrent"].includes(i.cle) || estReponse(i)) continue;
    const val = typeof i.valeur === "object" ? i.valeur.texte : i.valeur;
    l.push(`- ${i.libelle} : ${val}${i.cle === "coutFournisseur" || i.cle === "coutLivre" ? " $" : i.cle === "margeEstimee" ? " %" : ""} [${i.nature}]`);
  }
  for (const a of d.verdicts) l.push(`- Avis de ${a.agent} : ${a.verdict}${a.score != null ? ` (${a.score}/10)` : ""}${a.resume ? ` — ${a.resume}` : ""} [suggestion]`);
  for (const a of d.ajouts) l.push(`- [${a.rubrique}] ${a.texte}${a.source ? ` [${a.source}]` : ""}${a.agent ? ` · ${a.agent}` : ""}`);
  for (const a of d.variantes ?? []) l.push(`- ${TYPES_CITES[a.type] ?? "Produit cité"} par ${a.agent || "un agent"} : ${a.nom}${a.notes ? ` — ${a.notes}` : ""} [suggestion]`);
  return l.join("\n");
}

const lignes = (t) => String(t ?? "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
const vide = (v) => v == null || (Array.isArray(v) ? !v.length : typeof v === "object" ? !Object.keys(v).length : !String(v).trim());

// Pré-remplissage des Fondations (cases vides seulement). Retourne ce qu'il faut
// écrire et le bilan. `deposes` = clés « champ|valeur » déjà déposées par un
// transfert précédent : jamais redéposées (l'utilisateur a pu les effacer).
export function preRemplissage(d, reponses = {}, deposes = []) {
  const deja = new Set(deposes);
  // Un champ déjà rempli une fois par un transfert, puis vidé par toi, reste vide.
  const champsTouches = new Set(deposes.map((k) => k.split("|")[0]));
  const patch = {};
  const rempli = [];
  const complete = [];
  const conflits = [];
  const nouveaux = [];
  const depose = (champ, valeur) => {
    const k = `${champ}|${String(valeur).slice(0, 300)}`;
    if (deja.has(k)) return false;
    deja.add(k);
    nouveaux.push(k);
    return true;
  };
  if (!d) return { patch, rempli, complete, conflits, deposes: nouveaux };
  // Lien de TON produit ou du fournisseur (pas un concurrent) : Teemdrop, sinon CJ, sinon Alibaba.
  const duFournisseur = FOURNISSEURS.map((f) => d.infos.find((i) => i.cle === f.info)?.valeur).filter(Boolean);
  const fournisseur = duFournisseur[0];
  if (fournisseur) {
    if (vide(reponses.lien) && !champsTouches.has("lien")) {
      if (depose("lien", fournisseur)) (patch.lien = fournisseur), rempli.push("lien");
    } else if (!duFournisseur.includes(String(reponses.lien).trim()) && !deja.has(`lien|${fournisseur.slice(0, 300)}`)) conflits.push({ cle: "lien", texte: `Le lien de ton produit (${txt(reponses.lien, 80)}) n'est pas celui d'un fournisseur de la fiche : rien n'a été changé.` });
  }
  // Concurrents : la page repérée (un lien par ligne, ajouté s'il manque).
  const conc = d.infos.find((i) => i.cle === "pageConcurrent")?.valeur;
  if (conc) {
    const actuels = lignes(reponses.sites);
    if (!actuels.includes(conc) && !(actuels.length === 0 && champsTouches.has("sites")) && depose("sites", conc)) {
      patch.sites = [...actuels, conc].join("\n");
      (actuels.length ? complete : rempli).push("sites");
    }
  }
  // Autres concurrents du résumé dont le site est connu (2026-12-12).
  const vus = new Set(lignes(patch.sites ?? reponses.sites).map((u) => domaine(u) || u));
  for (const y of (d.resume?.concurrents ?? []).filter((k) => /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(String(k.site).replace(/^https?:\/\//, ""))).slice(0, 12)) {
    const url = /^https?:\/\//.test(y.site) ? y.site : `https://${y.site}`;
    if (vus.has(domaine(url)) || (vide(reponses.sites) && champsTouches.has("sites")) || !depose("sites", url)) continue;
    vus.add(domaine(url));
    patch.sites = [...lignes(patch.sites ?? reponses.sites), url].join("\n");
    if (!rempli.includes("sites") && !complete.includes("sites")) complete.push("sites");
  }
  // Où vivent les clients : le marché choisi pour la validation.
  const pays = paysDuMarche(d.marche);
  if (pays.length && vide(reponses.pays) && !champsTouches.has("pays") && depose("pays", pays.join(","))) (patch.pays = pays), rempli.push("pays");
  // Chiffres et avis d'agents : dans « Autres » (recherche), une seule fois.
  const bloc = blocRecherche(d);
  const cleBloc = `collecteAutres|fiche:${d.produit.sauvegarde}`;
  if (bloc && !deja.has(cleBloc)) {
    deja.add(cleBloc);
    nouveaux.push(cleBloc);
    const cur = String(reponses.collecteAutres ?? "").replace(/\s+$/, "");
    patch.collecteAutres = cur ? `${cur}\n\n${bloc}` : bloc;
    (cur ? complete : rempli).push("collecteAutres");
  }
  return { patch, rempli, complete, conflits, deposes: nouveaux };
}

// Fusionne un transfert dans le projet (mutation en place, appelée dans muterProjet).
// Retourne le bilan. Idempotent : relancer ne crée aucun doublon.
export function appliquerTransfert(pj, d, { sauvegarde = null, rattache = {}, echecs = [], le = new Date().toISOString() } = {}) {
  pj.fondations = pj.fondations ?? {};
  const rep = (pj.fondations.reponses = pj.fondations.reponses ?? {});
  const avant = pj.dossier ?? {};
  // Cette fiche, si elle a déjà été envoyée ici : son ancien bloc « Autres » est mis à
  // jour sur place, sauf si tu l'as retouché (2026-12-12).
  const moi = fichesDuProjet(pj.dossier).find((y) => y.produit?.sauvegarde === d.produit.sauvegarde) ?? null;
  const ancienBloc = moi ? moi.bloc ?? blocRecherche(moi) : "";
  const bloc = blocRecherche(d);
  const blocMaj = Boolean(ancienBloc && ancienBloc !== bloc && String(rep.collecteAutres ?? "").includes(ancienBloc));
  if (blocMaj) rep.collecteAutres = String(rep.collecteAutres).replace(ancienBloc, () => bloc);
  const pr = preRemplissage(d, rep, avant.deposes ?? []);
  Object.assign(rep, pr.patch);
  if (blocMaj) pr.complete.push("collecteAutres");
  // Ancien transfert : les infos de la grille attendaient en propositions une par
  // une. Maintenant rangées dans « Autres », celles encore en attente passent en
  // « ajoutées » (avec la ligne exacte : « Annuler » la retire du champ et remet
  // la proposition à trier). Rien n'est effacé.
  let rangees = 0;
  const cleBloc = `collecteAutres|fiche:${d.produit.sauvegarde}`;
  if ([...(avant.deposes ?? []), ...pr.deposes].includes(cleBloc)) {
    const norm = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
    for (const b of rep.brouillonsAgents ?? []) {
      if (b.statut !== "proposé" || b.champ !== "collecteAutres" || b.origine?.type !== "cellule" || (d.produit.candidat && b.origine?.candidat !== d.produit.candidat)) continue;
      const a = d.ajouts.find((y) => norm(`${y.rubrique} : ${y.texte}`) === norm(b.texte).slice(0, norm(`${y.rubrique} : ${y.texte}`).length));
      if (!a) continue;
      const ligne = `- [${a.rubrique}] ${a.texte}${a.source ? ` [${a.source}]` : ""}${a.agent ? ` · ${a.agent}` : ""}`;
      if (!String(rep.collecteAutres ?? "").includes(ligne)) continue;
      // Signalé seulement : c'est à toi de la rejeter (doublon) ou de la garder.
      b.dejaDansRecherche = true;
      rangees++;
    }
  }
  const conflits = [...conflitsInternes(sauvegarde, d), ...pr.conflits];
  const bilan = {
    le,
    sauvegarde: d.produit.sauvegarde,
    rattache: { infos: d.infos.length, verdicts: d.verdicts.length, ajouts: d.ajouts.length, variantes: (d.variantes ?? []).length, ...rattache },
    rempli: pr.rempli,
    complete: pr.complete,
    rangees,
    conflits,
    echecs,
  };
  // Deux fiches envoyées au même projet (2026-12-12) : la première reste la principale,
  // les autres sont gardées à côté (dossier.autres), aucune n'écrase l'autre.
  const fiche = { ...d, bloc: String(rep.collecteAutres ?? "").includes(bloc) ? bloc : ancienBloc || bloc, suiviLe: le, ignores: moi?.ignores ?? [], copies: d.copies ?? moi?.copies ?? [], suivis: moi?.suivis ?? [] };
  const commun = { deposes: [...(avant.deposes ?? []), ...pr.deposes], transferts: [...(avant.transferts ?? []), bilan].slice(-10) };
  const principale = !avant.produit?.sauvegarde || avant.produit.sauvegarde === d.produit.sauvegarde;
  const autres = (avant.autres ?? []).filter((y) => y.produit?.sauvegarde !== d.produit.sauvegarde);
  pj.dossier = principale ? { ...fiche, ...commun, ...(autres.length ? { autres } : {}) } : { ...avant, ...commun, autres: [...autres, fiche] };
  return bilan;
}
// La description du projet vient-elle telle quelle de la fiche (produit repéré, pas encore le tien) ?
export function descriptionDeFiche(p) {
  const n = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const d = n(p?.description);
  if (!d) return false;
  return fichesDuProjet(p.dossier).some((f) => [[f.resume?.produit, f.resume?.usage].filter(Boolean).join(" "), f.resume?.produit, f.infos?.find((i) => i.cle === "notes")?.valeur].some((t) => n(t).length > 10 && (n(t) === d || n(t).startsWith(d) || d.startsWith(n(t)))));
}
// Toutes les fiches envoyées à un projet, la principale d'abord.
export const fichesDuProjet = (dossier) => (dossier ? [dossier, ...(dossier.autres ?? [])] : []);
// Échange la fiche principale avec une autre du même projet.
export function changerPrincipale(dossier, sid) {
  const autre = (dossier?.autres ?? []).find((y) => y.produit?.sauvegarde === sid);
  if (!autre) return null;
  const { autres, deposes, transferts, ...ancienne } = dossier;
  return { ...autre, deposes, transferts, autres: [ancienne, ...autres.filter((y) => y !== autre)] };
}

// Ce qu'il manque : seulement les vrais trous et les contradictions, rangés par
// étape des Fondations (0 Produit, 1 Clients et preuves, 2 Offre et message, 3 Angles).
const NOMS = { role: "Ce que fait le produit, en une phrase", douleur: "Le problème principal qu'il règle", qui: "Qui achète (en quelques mots, ou le genre)", usage: "Comment on l'utilise", echec: "Pourquoi ce qu'ils ont essayé n'a pas marché", pays: "Où vivent les clients", lien: "Lien de ton produit ou du fournisseur" };
const plein = (v) => !vide(v) && !/^\s*\[(MANQUE|À VALIDER|A VALIDER)[^\]]*\]\s*$/i.test(String(v));
export function ceQuilManque(p) {
  const rep = p?.fondations?.reponses ?? {};
  const f = p?.fondations ?? {};
  const d = p?.dossier ?? null;
  const trous = [];
  const t = (etape, cle, texte, niveau = "obligatoire", repere = "") => trous.push({ etape, cle, texte, niveau, repere });
  if (!plein(rep.role)) t(0, "role", NOMS.role);
  if (!plein(rep.douleur)) t(1, "douleur", NOMS.douleur);
  if (!plein(rep.qui) && vide(rep.genre)) t(1, "qui", NOMS.qui);
  for (const k of ["usage", "echec", "pays", "lien"]) if (!plein(rep[k])) t(k === "echec" || k === "pays" ? 1 : 0, k, NOMS[k], "utile");
  const preuves = Object.values(rep.preuves ?? {}).filter((x) => x?.oui).length;
  if (!preuves) t(1, "preuves", "Au moins une preuve réelle (avis, photos, tests…) — ou rien : l'atelier n'en inventera pas", "utile");
  const packs = (p?.offreFiche?.packs ?? []).filter((k) => Number(String(k?.prix ?? "").replace(",", ".")) > 0).length;
  if (!packs) {
    const vu = d?.infos?.find((i) => i.cle === "prixVu")?.valeur;
    const livre = d?.infos?.find((i) => i.cle === "coutLivre")?.valeur;
    const vise = d?.infos?.find((i) => i.cle === "prixVise")?.valeur;
    const repere = [vise ? `prix visé dans ta fiche : ${vise.texte}` : "", vu ? `prix vu chez le concurrent : ${vu.texte}` : "", livre != null ? `coût livré : ${livre} $` : ""].filter(Boolean).join(" · ");
    t(2, "prix", "Ton prix de vente (à décider : le prix d'un concurrent n'est pas le tien)", "obligatoire", repere);
  }
  if (!plein(f.message?.promesse)) t(2, "promesse", "La promesse centrale", "obligatoire");
  if (!f.brief?.typePage && !f.brief?.promessePub) t(3, "brief", "Le brief de campagne (type de page, promesse de la pub)", "utile");
  const dernier = d?.transferts?.[d.transferts.length - 1] ?? null;
  return {
    dossier: Boolean(d),
    connu: d ? d.infos.length + d.verdicts.length + d.ajouts.length : 0,
    trous,
    obligatoires: trous.filter((x) => x.niveau === "obligatoire").length,
    conflits: dernier?.conflits ?? [],
    dernier,
    enAttente: (rep.brouillonsAgents ?? []).filter((b) => b.statut === "proposé").length,
  };
}

// Version courte du dossier pour le contexte des agents (contexte-projet.js).
export function dossierPourContexte(d, max = 2500) {
  if (!d) return undefined;
  const infos = d.infos.filter((i) => i.cle !== "notes" && !estReponse(i)).map((i) => `${i.libelle} : ${typeof i.valeur === "object" ? i.valeur.texte : i.valeur} [${i.nature}, ${i.source}, ${String(i.le ?? "").slice(0, 10)}]`);
  const verdicts = d.verdicts.map((a) => `${a.agent} : ${a.verdict}${a.score != null ? ` ${a.score}/10` : ""}${a.resume ? ` — ${a.resume}` : ""}`);
  const out = { produitRepere: d.produit.nom, marche: d.marche || undefined, infos, avisAgents: verdicts.length ? verdicts : undefined, regle: "Dossier produit transféré depuis la Recherche : relevés et estimations à leur date, avis d'agents = suggestions. Aucun n'est validé par l'utilisateur ; un prix vu chez un concurrent n'est PAS le prix de vente du projet. Ne les présente jamais comme des preuves." };
  if (d.autres?.length) out.autresFiches = d.autres.slice(0, 4).map((y) => ({ produitRepere: y.produit?.nom, infos: (y.infos ?? []).filter((i) => /^(prixV|cout)/.test(i.cle)).map((i) => `${i.libelle} : ${typeof i.valeur === "object" ? i.valeur.texte : i.valeur}`) }));
  let s = JSON.stringify(out);
  while (s.length > max && out.infos.length > 4) {
    out.infos.pop();
    s = JSON.stringify(out);
  }
  return out;
}
