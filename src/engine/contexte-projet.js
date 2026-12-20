// Contexte unique d'un projet (refonte guidée, lot 2, 2026-11-23 — audit AR01).
// Un seul module, sans dépendance du navigateur : agents (server/agents.mjs),
// Mirror (server/mirror.mjs), Studio (/api/ia/studio) et scripts.
//
// Règles :
//   - rien n'est coupé au milieu : on retire des rubriques entières, des moins
//     utiles aux plus utiles, et on raccourcit les textes trop longs ;
//   - les marqueurs [MANQUE], [À VÉRIFIER]… ne deviennent jamais des faits :
//     ils vont dans « aVerifier » ;
//   - la recherche (vidéos concurrentes, collages, sites) est rangée à part,
//     signalée comme ne prouvant rien pour notre produit.
import { MARQUEUR, realText, withoutResearch } from "./fondations-etat.js";
import { faitsDeFiche, packsCalcules } from "./offre-fiche.js";
import { blocRecherche, descriptionDeFiche, dossierPourContexte, fichesDuProjet } from "./dossier-produit.js";
import { passagesPourOutil } from "./passages-fiche.js";
import { avisEntiers, blocsEntiers, morceauxDescriptif } from "./savoir-page.js";
import { produitConfirme } from "./questions-fournisseur.js";
import { offreUtile } from "./offre-unique.js";
import { nonValides } from "./remplissage-auto.js";
import { avatarsDecides, avatarsPourAgents, avatarResolu } from "./avatars-projet.js";

const court = (v, n = 1200) => {
  const s = typeof v === "string" ? v : v == null ? "" : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
const propre = (v) => String(v ?? "").replace(MARQUEUR, " ").replace(/\s{2,}/g, " ").trim();
const marqueurs = (v) => String(v ?? "").match(new RegExp(MARQUEUR.source, "gi")) ?? [];

// Preuves cochées : le détail réel d'un côté, ce qui reste à vérifier de l'autre.
function preuvesDe(preuves = {}) {
  const ok = [];
  const manque = [];
  for (const [k, v] of Object.entries(preuves ?? {})) {
    if (!v || (typeof v === "object" && !v.oui)) continue;
    const detail = typeof v === "object" ? v.detail : v;
    // Les marqueurs restent dans le texte : l IA voit ce qui est à valider.
    if (realText(detail)) ok.push(`${k} : ${court(String(detail), 700)}`);
    for (const m of marqueurs(detail)) manque.push(`${k} ${m}`);
    if (!realText(detail) && !marqueurs(detail).length) manque.push(`${k} : coché sans détail`);
  }
  return { ok, manque };
}

// Audit F01 (2026-11-25) : le contexte porte aussi l'offre COMMERCIALE
// structurée (prix, devise, packs, garantie…), les faits approuvés avec leur
// source, le mécanisme choisi en entier (avec son statut d'hypothèse) et le
// brief de campagne. Priorité en cas de contradiction : offre commerciale et
// faits approuvés > texte de l'offre ; le conflit est signalé, jamais tranché.
function offreCommerciale(fiche) {
  if (!fiche || typeof fiche !== "object") return undefined;
  let packs = [];
  try {
    packs = packsCalcules(fiche);
  } catch {
    packs = fiche.packs ?? [];
  }
  const o = {
    devise: fiche.devise || undefined,
    unite: fiche.unite || undefined,
    packs: (packs ?? []).slice(0, 8).map((k) => ({ nom: k.nom, quantite: k.quantite, offertes: k.offertes || undefined, prix: k.prix, prixBarre: k.prixBarre || undefined, prixUnite: k.prixUnite ?? k.parUnite ?? undefined, remise: k.remise ?? undefined, abonnement: k.abonnement || undefined, cadence: k.cadence || undefined, populaire: k.populaire || undefined })),
    garantie: fiche.garantie?.duree ? fiche.garantie : undefined,
    retours: fiche.retours?.duree ? fiche.retours : undefined,
    livraison: fiche.livraison?.texte || fiche.livraison?.seuilGratuit ? fiche.livraison : undefined,
    bonusLivres: (fiche.bonus ?? []).filter((b) => b?.livre).map((b) => ({ nom: b.nom, valeur: b.valeur })),
    optionsPayantes: (fiche.options ?? []).filter((o) => o?.nom && String(o.prix ?? "").trim()).slice(0, 6).map((o) => ({ nom: o.nom, prix: o.prix, moment: o.moment || undefined })),
    rarete: fiche.rarete?.active ? fiche.rarete.condition : undefined,
  };
  if (!o.bonusLivres.length) delete o.bonusLivres;
  if (!o.optionsPayantes.length) delete o.optionsPayantes;
  return Object.values(o).some((v) => v !== undefined && !(Array.isArray(v) && !v.length)) ? o : undefined;
}
const montants = (t) => [...String(t ?? "").matchAll(/(\d+(?:[.,]\d{1,2})?)\s*(?:\$|€|usd|cad|eur)/gi)].map((m) => Number(m[1].replace(",", ".")));

// `outil` (2026-12-12) : produit, recherche, offre, mecanisme, message, angles, brief, pub,
// marque, general → passages de la fiche choisis pour lui, dans la place qui RESTE seulement.
export function contexteProjet(p, { campagne = null, limite = 16000, outil = "general", ficheAPart = false, sansCollages = false } = {}) {
  if (!p) return { data: null, texte: "" };
  const f = p.fondations ?? {};
  const rep = f.reponses ?? {};
  const prod = p.produit && typeof p.produit === "object" ? p.produit.nom : p.produit;
  const { preuves, interdits, ...questions } = withoutResearch(rep);
  const pr = preuvesDe(preuves);
  const proposes = nonValides(p);
  const aVerifier = [...(proposes.length ? [`cases écrites par l'IA, pas encore validées par l'utilisateur : ${proposes.join(", ")}`] : []), ...pr.manque];
  const client = {};
  for (const [k, v] of Object.entries(questions)) {
    if (realText(v)) client[k] = court(v, 700);
    for (const m of marqueurs(typeof v === "string" ? v : JSON.stringify(v))) aVerifier.push(`${k} ${m}`);
  }
  const anglesChoisis = (p.angles ?? []).filter((a) => a.choisi).map((a) => ({ titre: a.titre, avatar: a.avatar ? avatarResolu(p, a.avatar) : a.avatar, douleur: a.douleur, promesse: a.promesse, page: a.pageType, mere: a.mere || undefined }));
  const recherche = (rep.videosConcurrents ?? []).map((v) => ({ nom: v.nom, analyse: court(v.analyse, 900) }));
  // Mots des clients collés par l'utilisateur (Amazon, Reddit, avis…) : précieux
  // pour la demande et les objections, mais ce sont des observations, pas des preuves.
  // 2026-11-25 : 6 000 caractères pour Amazon et Reddit (les avis collés s'ajoutent à la fin).
  // Des avis entiers, jamais coupés ; sansCollages : ceux de la fiche sont donnés ailleurs (2026-12-20).
  const deLaFiche = sansCollages ? fichesDuProjet(p.dossier).flatMap((d) => d.collagesTextes ?? []).map((c) => c.texte).filter(Boolean) : [];
  const collecte = (k, v, n) => {
    let s = String(v);
    for (const c of deLaFiche) s = s.replace(c, "");
    s = s.replace(/Descriptif produit \([^)\n]*\) :\s*(?=\n\s*\n|$)/g, "").trim();
    if (!s) return "";
    if (k === "collecteAmazonContenu") return blocsEntiers(morceauxDescriptif(s), n / 3).join("\n\n");
    return /^collecte(Amazon|Reddit)$/.test(k) ? blocsEntiers(avisEntiers(s), n).join("\n\n") : court(s, 2500);
  };
  const collectes = Object.fromEntries(Object.entries(rep).filter(([k, v]) => /^collecte/.test(k) && realText(v)).map(([k, v]) => [k, collecte(k, v, 6000)]).filter(([, v]) => v));
  // La fiche envoyée est donnée plus bas, choisie pour l'outil : pas de deuxième copie ici.
  const surFiche = p.dossier?.version >= 2;
  if (surFiche && collectes.collecteAutres) {
    let sans = String(rep.collecteAutres);
    for (const d of fichesDuProjet(p.dossier)) for (const b of [d.bloc, blocRecherche(d)]) if (b) sans = sans.replace(b, "");
    sans = sans.trim();
    if (sans) collectes.collecteAutres = court(sans, 2500);
    else delete collectes.collecteAutres;
  }
  const envoyees = new Set(fichesDuProjet(p.dossier).map((d) => d.produit?.sauvegarde));
  const notes = (rep.notesAgents ?? []).filter((n) => !(surFiche && n.origine?.sauvegarde && envoyees.has(n.origine.sauvegarde))).map((n) => court(n.texte, 700));
  // Audit F03 (2026-11-30) : la recherche retenue (avatars, douleurs,
  // objections, mots des clients triés dans les Fondations) suit vers les
  // agents suivants. Observations de marché, pas des preuves du produit.
  const res = f.resultats && typeof f.resultats === "object" ? f.resultats : {};
  const liste = (v, n, max) => (Array.isArray(v) ? v : realText(v) ? [v] : []).map((x) => (typeof x === "string" ? x : x?.texte ?? JSON.stringify(x))).filter((x) => realText(x)).slice(0, n).map((x) => court(x, max));
  const retenue = { avatars: liste(res.avatars, 6, 500), douleurs: liste(res.douleurs, 8, 400), objections: liste(res.objections, 8, 400), motsDesClients: liste(res.mots, 10, 300) };
  // Liste unique des avatars décidée (2026-12-17) : elle remplace les avatars de la recherche.
  if (avatarsDecides(p)) retenue.avatars = [];
  for (const k of Object.keys(retenue)) if (!retenue[k].length) delete retenue[k];
  const commerciale = offreCommerciale(p.offreFiche);
  const faitsApprouves = (f.faits ?? []).filter((x) => x && x.etat === "valide").slice(0, 30).map((x) => ({ nature: x.nature, valeur: x.valeur, unite: x.unite || undefined, source: court(x.source, 200) }));
  const choix = f.mecanismeChoisi;
  const idMeca = typeof choix === "object" ? choix?.id : choix;
  const meca = (f.mecanismes ?? []).find((m) => m?.id === idMeca);
  const mecanisme = choix?.aucun
    ? { aucun: true, consigne: "Pas de mécanisme pour ce produit : il se vend par son usage, son design ou son offre. N'invente aucune explication scientifique ni « secret » technique.", raison: choix.raison ? court(choix.raison, 300) : undefined }
    : meca
    ? { nom: meca.nom, probleme: court(meca.ump, 600), solution: court(meca.ums, 600), croyance: meca.croyance ? court(meca.croyance, 400) : undefined, statut: meca.statut === "etaye" || meca.statut === "etayee" ? "étayé par des preuves" : "hypothèse (ne pas présenter comme prouvé)", limites: meca.limites ? court(meca.limites, 400) : undefined, interdits: meca.interdits ? court(meca.interdits, 400) : undefined, raisonDuChoix: typeof choix === "object" && choix.raison ? court(choix.raison, 300) : undefined }
    : idMeca || undefined;
  const brief = f.brief && typeof f.brief === "object" ? Object.fromEntries(Object.entries(f.brief).filter(([, v]) => realText(typeof v === "string" ? v : JSON.stringify(v))).map(([k, v]) => [k, court(v, 500)])) : undefined;
  // Prix du texte d'offre absents de l'offre commerciale : conflit signalé.
  // 2026-12-18 : comparé à l'ancien texte BRUT (avant masquage), sinon un vieux prix
  // caché n'était jamais signalé ; prix unitaires, économies et seuils de la fiche admis.
  if (commerciale?.packs?.length && p.offre) {
    const prix = new Set([...commerciale.packs.flatMap((k) => [k.prix, k.prixBarre]), ...faitsDeFiche(p.offreFiche).filter((x) => x.nature === "argent").map((x) => x.valeur)].filter((x) => x != null && x !== "").map((x) => Number(String(x).replace(",", "."))));
    const etrangers = [...new Set(montants(typeof p.offre === "string" ? p.offre : JSON.stringify(p.offre)).filter((n) => !prix.has(n)))];
    if (etrangers.length) aVerifier.push(`conflit de prix : le texte de l'offre cite ${etrangers.join(", ")} absent(s) de l'offre commerciale (la fiche fait foi)`);
  }

  // Sources uniques (2026-11-26) : le texte de l'offre ne répète pas ce qui fait
  // foi ailleurs (prix et packs : offreCommerciale ; promesse : message central).
  let offreTexte = offreUtile(p);
  if (offreTexte && typeof offreTexte === "object") {
    offreTexte = { ...offreTexte };
    if (commerciale?.packs?.length) delete offreTexte.prix, delete offreTexte.packs;
    if (realText(f.message?.promesse)) delete offreTexte.promesse;
  }
  // Rubriques par ordre d'importance (les dernières partent d'abord si c'est trop long).
  const rubriques = [
    // Audit F12 (2026-11-25) : décisions verrouillées (jamais retirées faute de place).
    ["identite", { projet: p.nom, produit: prod, marque: p.marque?.nom || undefined, description: court(p.description, 900), descriptionStatut: descriptionDeFiche(p) ? "produit REPÉRÉ pendant la recherche, pas encore confirmé chez le fournisseur : dit ce que c'est et à quoi ça sert ; ses chiffres, prix et caractéristiques précises ne sont pas des faits" : undefined, statutFondations: f.statut, verrouille: p.marque?.nom ? "Le nom de marque et le produit sont déjà décidés : ne les renomme pas et ne propose pas d'autre nom, sauf si on te le demande." : undefined }],
    ["campagne", campagne || undefined],
    ["offreCommerciale", commerciale ? { ...commerciale, regle: "Prix, devise, packs, garantie, retours et bonus de référence : à reprendre tels quels. En cas de contradiction avec le texte de l'offre, CETTE fiche fait foi ; signale le conflit." } : undefined],
    ["decide", { promesseRetenue: realText(f.message?.promesse) ? court(f.message.promesse, 400) : undefined, variantesPromesse: Array.isArray(f.message?.variantes) && f.message.variantes.some((v) => String(v).trim()) ? { liste: f.message.variantes.filter((v) => String(v).trim()).slice(0, 8).map((v) => court(v, 200)), note: "Variantes à tester (accroches de pubs, tests) : jamais présentées comme la promesse officielle du projet." } : undefined, offre: offreTexte ? court(offreTexte, 3000) : undefined, messageCentral: f.message ? court((({ variantes, ...reste }) => reste)(typeof f.message === "object" ? f.message : { texte: f.message }), 1800) : undefined, avatars: avatarsPourAgents(p), mecanismeChoisi: mecanisme, anglesChoisis: anglesChoisis.length ? anglesChoisis.slice(0, 6) : undefined }],
    ["vraiProduit", (() => { const l = produitConfirme(fichesDuProjet(p.dossier)); return l.length ? { reponses: l, regle: "Réponses du fournisseur ou essai de l'échantillon, écrites par l'utilisateur : elles décrivent le VRAI produit vendu et passent avant la recherche sur les concurrents. À reprendre telles quelles, sans les étendre. Ce qui est marqué interne sert à calculer, jamais à écrire au client." } : undefined; })()],
    ["faitsAutorises", { preuves: pr.ok, faitsApprouves: faitsApprouves.length ? faitsApprouves : undefined, interdits: interdits ? court(interdits, 800) : undefined, regle: "N'utilise que ces preuves et ces faits approuvés (avec leur valeur exacte). Aucun chiffre, avis, étude, certification ou résultat inventé." }],
    // Refonte lot 1 (2026-12-03) : le dossier produit transféré depuis la Recherche
    // (chiffres, coût fournisseur, avis d'agents), en entier au lieu de 700 caractères de note.
    ["dossierProduit", dossierPourContexte(p.dossier)],
    ["brief", brief && Object.keys(brief).length ? { ...brief, note: "Brief de campagne enregistré : cadre par défaut, qu'une campagne précise peut spécialiser." } : undefined],
    ["marque", p.marque ? { nom: p.marque.nom, couleurs: p.marque.couleurs, polices: p.marque.polices, ton: p.marque.ton ?? rep.ton, logos: (p.marque.logos ?? []).length || undefined } : rep.ton ? { ton: rep.ton } : undefined],
    ["client", Object.keys(client).length ? client : undefined],
    ["rechercheRetenue", Object.keys(retenue).length ? { ...retenue, note: "Recherche client triée et retenue dans les Fondations : public prioritaire, douleurs, objections et mots des clients à utiliser. Ce sont des observations de marché, pas des preuves pour ce produit (aucun avis, chiffre ou résultat à en tirer)." } : undefined],
    ["aVerifier", aVerifier.length ? aVerifier.slice(0, 40) : undefined],
    ["recherche", recherche.length || Object.keys(collectes).length || notes.length ? { avertissement: "Recherche : vidéos concurrentes, mots des clients collés (Amazon, Reddit, avis), notes d'agents. Observations et inspiration ; ne prouvent RIEN pour notre produit.", videos: recherche.length ? recherche : undefined, motsDesClients: Object.keys(collectes).length ? collectes : undefined, notesAgents: notes.length ? notes : undefined } : undefined],
  ].filter(([, v]) => v !== undefined);

  const data = Object.fromEntries(rubriques);
  let json = JSON.stringify(data, null, 1);
  const retirees = [];
  // La recherche classée pour cette étape passe avant les textes bruts (2026-12-20).
  const suivie = p.dossier?.version >= 2 && !ficheAPart;
  const bruts = data.recherche?.motsDesClients;
  if (suivie && bruts && json.length + 5400 > limite) {
    for (const k of ["collecteAmazonContenu", "collecteAmazon", "collecteReddit"]) if (bruts[k]) bruts[k] = collecte(k, rep[k], 1800);
    json = JSON.stringify(data, null, 1);
  }
  // Correctif 2026-12-03 : la cible client (qui, usage, douleur…) n'est plus la
  // 2e rubrique retirée. Elle est d'abord raccourcie (250 caractères par réponse),
  // et retirée en tout dernier : un agent qui écrit doit savoir à qui il parle.
  const reduites = [];
  for (const nom of ["recherche", "client:court", "rechercheRetenue", "dossierProduit", "marque", "brief", "aVerifier:court", "client"]) {
    if (json.length <= limite) break;
    if (nom === "aVerifier:court") {
      // Les valeurs restent : leurs réserves aussi, en plus court (2026-12-16).
      if (!data.aVerifier) continue;
      data.aVerifier = data.aVerifier.map((x) => court(x, 160)).slice(0, 15);
      reduites.push("aVerifier");
    } else if (nom === "client:court") {
      if (!data.client) continue;
      data.client = Object.fromEntries(Object.entries(data.client).map(([k, v]) => [k, court(v, 250)]));
      reduites.push("client");
    } else {
      if (data[nom] === undefined) continue;
      delete data[nom];
      retirees.push(nom);
    }
    json = JSON.stringify(data, null, 1);
  }
  const place = Math.min(7000, limite - json.length - 400);
  const fiche = !ficheAPart && retirees.every((x) => x === "recherche") && place > 1200 ? passagesPourOutil(p.dossier, outil, place, { sansAvatars: avatarsDecides(p) }) : undefined;
  if (fiche) {
    data.ficheRecherche = fiche;
    json = JSON.stringify(data, null, 1);
  }
  const entete = "PROJET DE L'UTILISATEUR (contexte de l'atelier : sers-t'en au lieu de redemander ; « aVerifier » = encore inconnu, ne pas le présenter comme un fait ; « recherche » = concurrents, ne prouve rien pour ce produit)";
  const notesPlace = [retirees.length ? `rubriques omises faute de place : ${retirees.join(", ")}` : "", reduites.length && !retirees.includes("client") ? `rubriques raccourcies faute de place : ${reduites.join(", ")}` : ""].filter(Boolean);
  return { data, texte: `${entete}${notesPlace.length ? `\n(${notesPlace.join(" ; ")})` : ""}\n${json}`, retirees, reduites };
}
