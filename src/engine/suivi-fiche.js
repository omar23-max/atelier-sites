// Suivi fiche produit → projet (lot 2, 2026-12-12).
// Le projet garde une copie de la fiche (projet.dossier). Quand la fiche avance :
//   - ce qui est NOUVEAU (avis, informations, produits cités, pubs…) rejoint le
//     dossier tout seul : c'est de la recherche, aucune réponse n'est touchée ;
//   - ce qui a CHANGÉ ou a été RETIRÉ, et les cases que la fiche peut remplir,
//     attendent l'accord de l'utilisateur (« La fiche a changé ») ;
//   - « Garder comme avant » est retenu : on n'en reparle que si la fiche rechange.
// Sans appel IA, sans dépendance du navigateur ni du serveur.
import { blocRecherche, preRemplissage } from "./dossier-produit.js";

const norm = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
export const hacher = (t) => {
  let h = 5381;
  const s = String(t ?? "");
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
  return `${s.length.toString(36)}${(h >>> 0).toString(36)}`;
};
const valeur = (i) => (i?.valeur && typeof i.valeur === "object" ? i.valeur.texte : String(i?.valeur ?? ""));
const unite = (i) => (i.cle === "coutFournisseur" || i.cle === "coutLivre" ? " $" : i.cle === "margeEstimee" ? " %" : "");
const avis = (a) => `${a.verdict}${a.score != null ? ` ${a.score}/10` : ""}${a.resume ? `, ${a.resume}` : ""}`;

// cles : façons de reconnaître la même ligne, de la plus sûre à la moins sûre.
// sens : ce dont un changement demande l'accord (le reste, comme un classement, suit).
const LISTES = {
  infos: {
    cles: [(i) => (/^prixV/.test(i.cle) ? "prix" : i.cle === "chiffre" ? `chiffre|${norm(i.libelle)}` : i.cle)],
    // Tes réponses du fournisseur suivent toutes seules : c'est toi qui les écris dans la fiche.
    sens: (i) => (/^fourn-/.test(i.cle) ? i.cle : `${i.cle}|${norm(valeur(i))}`),
    nom: (i) => i.libelle,
    texte: (i) => `${valeur(i)}${unite(i)}`,
    seul: true,
    mots: ["chiffre ou repère", "chiffres ou repères"],
  },
  verdicts: {
    cles: [(a) => `${norm(a.agent)}|${a.marche ?? ""}|${a.le ?? ""}`, (a) => `${norm(a.agent)}|${a.marche ?? ""}`],
    sens: (a) => norm(avis(a)),
    nom: (a) => `Avis de ${a.agent}`,
    texte: avis,
    seul: true,
    mots: ["avis d'agent", "avis d'agents"],
  },
  ajouts: { cles: [(a) => `${norm(a.rubrique)}|${norm(a.texte)}`], sens: () => "", nom: () => "", texte: (a) => a.texte, mots: ["information rangée", "informations rangées"] },
  variantes: { cles: [(a) => `${norm(a.nom)}|${norm(a.agent)}`, (a) => norm(a.nom)], sens: (a) => norm(a.notes), nom: (a) => a.nom, texte: (a) => `${a.nom}${a.notes ? ` : ${a.notes}` : ""}`, mots: ["produit cité", "produits cités"] },
  infosFiche: { cles: [(i) => norm(i.texte), (i) => (i.iid ? `id:${i.iid}` : null)], sens: (i) => norm(i.texte), nom: () => "", texte: (i) => i.texte, mots: ["information classée", "informations classées"] },
  anglesPubs: { cles: [(a) => (a.cle ? String(a.cle) : norm(a.angle))], sens: (a) => norm(`${a.angle}|${a.accroche}`), nom: () => "", texte: (a) => a.angle, mots: ["angle de pub", "angles de pubs"] },
  sources: { cles: [(s) => s.url], sens: () => "", sansRetrait: true, nom: () => "", texte: (s) => s.url, mots: ["source", "sources"] },
};
const MOTS = { ...Object.fromEntries(Object.entries(LISTES).map(([k, v]) => [k, v.mots])), pubs: ["pub relevée", "pubs relevées"], rapports: ["rapport d'agent", "rapports d'agents"], fichiers: ["fichier joint", "fichiers joints"], collages: ["collage", "collages"], medias: ["image ou vidéo", "images et vidéos"], resume: ["résumé du produit", "résumé du produit"], marche: ["marché visé", "marché visé"] };
export const compter = (cat, n) => `${n} ${(MOTS[cat] ?? [cat, cat])[n > 1 ? 1 : 0]}`;
export const phraseAjouts = (ajouts = {}) => Object.entries(ajouts).filter(([, n]) => n > 0).map(([k, n]) => compter(k, n)).join(", ");

function apparier(avant, apres, cles) {
  const a = [...avant];
  const b = [...apres];
  const paires = [];
  for (const cle of cles) {
    const parCle = new Map();
    for (const x of a) if (x) {
      const k = cle(x);
      if (k) parCle.set(k, [...(parCle.get(k) ?? []), x]);
    }
    b.forEach((y, i) => {
      const x = y && parCle.get(cle(y))?.shift();
      if (!x) return;
      paires.push([x, y]);
      a[a.indexOf(x)] = null;
      b[i] = null;
    });
  }
  return { paires, retires: a.filter(Boolean), nouveaux: b.filter(Boolean) };
}
const sensResume = (r) => JSON.stringify([norm(r?.produit), norm(r?.usage), (r?.caracteristiques ?? []).map(norm), (r?.concurrents ?? []).map((c) => norm(`${c.nom}|${c.site}`)), ...(r?.avatars?.length ? [r.avatars.map((a) => norm(`${a.nom}|${a.detail}`))] : [])]);
// Seulement ce qui diffère : le changement se voit tout de suite.
const texteResume = (r, autre) => {
  const out = [];
  for (const k of ["produit", "usage"]) if (norm(r?.[k]) !== norm(autre?.[k])) out.push(r?.[k] || "(rien)");
  const avatar = (a) => `${a.nom}${a.detail ? ` (${a.detail})` : ""}`;
  const concurrent = (c) => `${c.nom}${c.site ? ` (${c.site})` : ""}`;
  for (const [nom, l, l2] of [["Caractéristiques", r?.caracteristiques ?? [], autre?.caracteristiques ?? []], ["Avatars", (r?.avatars ?? []).map(avatar), (autre?.avatars ?? []).map(avatar)], ["Concurrents", (r?.concurrents ?? []).map(concurrent), (autre?.concurrents ?? []).map(concurrent)]]) {
    const la = new Set(l2.map(norm));
    const seuls = l.filter((y) => !la.has(norm(y)));
    if (seuls.length) out.push(`${nom} : ${seuls.join(" · ")}`);
  }
  return out.join(". ") || "(sans ces lignes)";
};

// Compare la copie du projet (avant) avec la fiche d'aujourd'hui (apres).
//   complet : false si une partie de la fiche n'a pas pu être lue → aucun retrait
//   n'est signalé ; retirees : pubs écartées par l'utilisateur dans la fiche ;
//   presents : fichiers encore dans la fiche (« s-…/nom.md »), liens : ceux du projet.
export function comparerFiche(avant, apres, { complet = true, retirees = new Set(), presents = null, liens = [] } = {}) {
  const ignores = new Set(avant.ignores ?? []);
  const fusion = { ...avant };
  const ajouts = {};
  const elements = [];
  const propose = (cat, type, signe, { libelle = "", avant: av = "", apres: ap = "", seul = false, appliquer }) => {
    const sig = hacher(`${cat}|${type}|${signe}`);
    if (!ignores.has(sig)) elements.push({ sig, cat, type, libelle, avant: av, apres: ap, seul, appliquer });
  };
  for (const [cat, c] of Object.entries(LISTES)) {
    const { paires, retires, nouveaux } = apparier(avant[cat] ?? [], apres[cat] ?? [], c.cles);
    // Même sens : la version de la fiche (classement, sujet, date à jour). Sinon l'ancienne reste.
    const garde = new Map(paires.map(([x, y]) => [x, c.sens(x) === c.sens(y) ? y : x]));
    fusion[cat] = [...(avant[cat] ?? []).map((x) => garde.get(x) ?? x), ...nouveaux];
    if (nouveaux.length) ajouts[cat] = nouveaux.length;
    const remplacer = (x, y) => (d) => (d[cat] = d[cat].flatMap((z) => (z === x ? (y ? [y] : []) : [z])));
    for (const [x, y] of paires)
      if (c.sens(x) !== c.sens(y)) propose(cat, "change", `${c.cles[0](x)}|${c.sens(y)}`, { libelle: c.nom(y), avant: c.texte(x), apres: c.texte(y), seul: c.seul, appliquer: remplacer(x, y) });
    if (complet && !c.sansRetrait) for (const x of retires) propose(cat, "retrait", `${c.cles[0](x)}|${c.sens(x)}`, { libelle: c.nom(x), avant: c.texte(x), seul: c.seul, appliquer: remplacer(x, null) });
  }
  // Pubs relevées : un nouveau relevé complète l'ancien ; seules tes pubs écartées sont des retraits.
  const cleReleve = (r) => `${r.mode}|${r.motCle || r.domaine}`;
  const releves = (avant.pubsReleves ?? []).map((r) => ({ ...r }));
  let nbPubs = 0;
  for (const r0 of apres.pubsReleves ?? []) {
    const r = { ...r0, pubs: r0.pubs.filter((p) => !retirees.has(String(p.cle))) };
    const la = releves.find((y) => cleReleve(y) === cleReleve(r));
    if (!la) {
      releves.push(r);
      nbPubs += r.pubs.length;
      continue;
    }
    const jour = new Map(r.pubs.map((p) => [p.cle, p]));
    const vus = new Set(la.pubs.map((p) => p.cle));
    const neuves = r.pubs.filter((p) => !vus.has(p.cle));
    nbPubs += neuves.length;
    Object.assign(la, r, { pubs: [...la.pubs.map((p) => jour.get(p.cle) ?? p), ...neuves] });
  }
  fusion.pubsReleves = releves;
  if (nbPubs) ajouts.pubs = nbPubs;
  for (const r of releves) for (const p of r.pubs) if (retirees.has(String(p.cle))) propose("pubs", "retrait", p.cle, { avant: p.titre || p.texte || p.cle, appliquer: (d) => d.pubsReleves.forEach((y) => (y.pubs = y.pubs.filter((q) => q.cle !== p.cle))) });
  // Résumé, marché, nom : pris tout seuls s'il n'y avait rien.
  for (const [cat, libelle, sens, texte] of [["resume", "Résumé du produit", sensResume, texteResume], ["marche", "Marché visé", norm, (m) => String(m)]]) {
    // Résumé effacé dans la fiche : le projet garde le sien, sauf accord.
    if (!apres[cat] && avant[cat] && cat === "resume" && complet) propose(cat, "retrait", sens(avant[cat]), { libelle, avant: texte(avant[cat], null), seul: true, appliquer: (d) => (d[cat] = null) });
    if (!apres[cat]) continue;
    if (!avant[cat]) (fusion[cat] = apres[cat]), (ajouts[cat] = 1);
    else if (sens(avant[cat]) === sens(apres[cat])) fusion[cat] = apres[cat];
    else propose(cat, "change", sens(apres[cat]), { libelle, avant: texte(avant[cat], apres[cat]), apres: texte(apres[cat], avant[cat]), seul: true, appliquer: (d) => (d[cat] = apres[cat]) });
  }
  const p0 = avant.produit ?? {};
  fusion.produit = { ...p0, image: apres.produit.image || p0.image || "", candidat: apres.produit.candidat ?? p0.candidat ?? null };
  if (norm(p0.nom) !== norm(apres.produit.nom)) propose("produit", "change", norm(apres.produit.nom), { libelle: "Nom du produit dans la fiche", avant: p0.nom, apres: apres.produit.nom, seul: true, appliquer: (d) => (d.produit = { ...d.produit, nom: apres.produit.nom }) });
  for (const k of ["rapports", "collages", "fichiers"]) fusion[k] = apres[k] ?? avant[k] ?? 0;
  // Avis collés retirés de la fiche (mauvais produit…) : proposé ici aussi. Leur texte n'est enlevé
  // du projet que s'il y est resté tel quel (tes retouches restent).
  if (Array.isArray(apres.collagesTextes)) {
    const la = new Set(apres.collagesTextes.map((c) => c.cle));
    const anciens = (avant.collagesTextes ?? []).filter((c) => !la.has(c.cle));
    fusion.collagesTextes = complet ? [...apres.collagesTextes, ...anciens] : avant.collagesTextes ?? apres.collagesTextes;
    if (complet) for (const c of anciens) propose("collages", "retrait", c.cle, { avant: `${c.source} : ${c.texte.slice(0, 220)}`, appliquer: (d, rep = {}) => {
      d.collagesTextes = d.collagesTextes.filter((y) => y.cle !== c.cle);
      for (const k of ["collecteAmazon", "collecteReddit", "collecteAmazonContenu", "collecteAutres"]) {
        const cur = String(rep[k] ?? "");
        for (const t of [`Descriptif produit (${c.source}) :\n${c.texte}`, c.texte]) if (cur.includes(t)) {
          rep[k] = cur.replace(t, () => "").replace(/\n{3,}/g, "\n\n").trim();
          break;
        }
      }
    } });
  }
  // Rapports effacés de la fiche : leur lien dans le projet ne mène plus à rien.
  if (complet && presents) for (const l of liens) if (!presents.has(`${l.candidat}/${l.fichier}`)) propose("rapports", "retrait", `${l.candidat}/${l.fichier}`, { avant: l.agent === "Fichier joint" ? l.fichier : `${l.agent} (${String(l.le ?? "").slice(0, 10)})`, appliquer: (d, rep) => (rep.rapportsAgents = (rep.rapportsAgents ?? []).filter((y) => !(y.candidat === l.candidat && y.fichier === l.fichier))) });
  return { fusion, ajouts, elements };
}

// Cases des Fondations que la fiche peut remplir ou compléter : proposées, jamais écrites toutes seules.
const NOMS_CASES = { lien: "Lien du fournisseur", sites: "Concurrents", pays: "Où vivent les clients" };
export function casesDeLaFiche(apres, rep = {}, deposes = [], ignores = []) {
  const pr = preRemplissage(apres, rep, deposes);
  const vus = new Set(ignores);
  const lignes = (t) => String(t ?? "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return Object.keys(NOMS_CASES).filter((k) => pr.patch[k] !== undefined).map((k) => {
    const neuf = k === "sites" ? lignes(pr.patch.sites).filter((u) => !lignes(rep.sites).includes(u)).join(" · ") : [pr.patch[k]].flat().join(", ");
    const marques = pr.deposes.filter((y) => y.startsWith(`${k}|`));
    return { sig: hacher(`case|${k}|${neuf}`), cat: "case", type: "case", libelle: `Case « ${NOMS_CASES[k]} »`, avant: "", apres: neuf, seul: true, appliquer: (d, r, pj) => ((r[k] = pr.patch[k]), (pj.dossier.deposes = [...new Set([...(pj.dossier.deposes ?? []), ...marques])])) };
  }).filter((e) => !vus.has(e.sig));
}

// Ce que l'écran montre : un point par chiffre ou avis, un seul point pour un lot d'informations.
export function regrouper(elements) {
  const out = [];
  const lots = new Map();
  for (const e of elements) {
    if (e.seul) out.push({ ...e, elements: [e] });
    else lots.set(`${e.cat}|${e.type}`, [...(lots.get(`${e.cat}|${e.type}`) ?? []), e]);
  }
  for (const l of lots.values()) {
    const { cat, type } = l[0];
    const s = l.length > 1 ? "s" : "";
    const fem = /^(infosFiche|ajouts|pubs)$/.test(cat) ? "e" : "";
    out.push({ cat, type, libelle: `${compter(cat, l.length)} ${type === "retrait" ? `retiré${fem}${s}` : `modifié${fem}${s}`} ${type === "retrait" ? "de" : "dans"} la fiche`, elements: l });
  }
  return out.map((g) => ({ ...g, id: hacher(g.elements.map((e) => e.sig).sort().join("|")) }));
}
export const pourEcran = (g) => ({ id: g.id, cat: g.cat, type: g.type, libelle: g.libelle, avant: g.elements.length === 1 ? g.elements[0].avant : "", apres: g.elements.length === 1 ? g.elements[0].apres : "", details: g.elements.length > 1 ? g.elements.slice(0, 60).map((e) => ({ avant: e.avant, apres: e.apres })) : [] });

// Bloc « Recherche : chiffres et avis » de la case Autres : remplacé seulement s'il est
// resté tel que l'atelier l'a écrit (tes retouches restent).
export function rafraichirBloc(d, rep) {
  const ancien = d.bloc ?? "";
  const neuf = blocRecherche(d);
  const cur = String(rep.collecteAutres ?? "");
  if (!ancien || ancien === neuf || !cur.includes(ancien)) return false;
  rep.collecteAutres = cur.replace(ancien, () => neuf);
  d.bloc = neuf;
  return true;
}
