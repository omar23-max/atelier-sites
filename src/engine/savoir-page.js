// Ce que l'IA apprend du produit avant de remplir une page (2026-12-16).
// Les faits validés (Fondations, offre, angles choisis) partent à part ; ici, la recherche :
// fiche produit, mots des clients, angles des pubs concurrentes, avis des agents. Sans appel IA.
// Rien n'est coupé au milieu d'un avis. Observations seulement : jamais des preuves du produit.
import { realText } from "./fondations-etat.js";
import { fichesDuProjet } from "./dossier-produit.js";
import { passagesPourOutil } from "./passages-fiche.js";

const t = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// Blocs entiers (séparés par une ligne vide), dans la place donnée, pris partout dans le texte
// et non seulement au début : les premiers avis ne sont pas plus utiles que les derniers.
export function blocsEntiers(texte, place) {
  const blocs = String(texte ?? "").split(/\n\s*\n/).map((b) => b.trim()).filter((b) => b.length > 15);
  const total = blocs.reduce((n, b) => n + b.length + 2, 0);
  if (total <= place) return blocs;
  const pas = Math.max(1, total / place);
  const pris = new Set();
  let reste = place;
  for (let depart = 0; depart < Math.ceil(pas) && reste > 100; depart++)
    for (let k = depart; k < blocs.length; k += pas) {
      const i = Math.floor(k);
      if (pris.has(i) || blocs[i].length + 2 > reste) continue;
      pris.add(i);
      reste -= blocs[i].length + 2;
    }
  return [...pris].sort((a, b) => a - b).map((i) => blocs[i]);
}

// Angles des pubs concurrentes (Meta et TikTok), sans doublon, à tour de rôle par type d'angle.
export function anglesConcurrents(p, max = 40) {
  const l = [];
  for (const d of fichesDuProjet(p?.dossier)) {
    l.push(...(d.anglesPubs ?? []));
    for (const y of d.complements?.pubsTiktok ?? []) if (y.angle) l.push(y.angle);
  }
  const vus = new Set();
  const par = new Map();
  for (const a of l) {
    const cle = t(a?.angle, 200).toLowerCase();
    if (!cle || vus.has(cle)) continue;
    vus.add(cle);
    const type = t(a.type, 60) || "Autre";
    par.set(type, [...(par.get(type) ?? []), { type, angle: t(a.angle, 240), hook: t(a.accroche, 200) || undefined }]);
  }
  const out = [];
  for (let i = 0; out.length < max && [...par.values()].some((x) => x.length > i); i++) for (const x of par.values()) if (x[i] && out.length < max) out.push(x[i]);
  return out;
}

const collectes = (p) => p?.fondations?.reponses ?? {};

// Recherche donnée à Claude (research.json). `place` : caractères en tout, environ.
export function savoirPage(p, { place = 46000 } = {}) {
  if (!p) return null;
  const r = collectes(p);
  const part = (x) => Math.round(place * x);
  const out = {};
  const fiche = passagesPourOutil(p.dossier, "page", part(0.45));
  if (fiche) out.product_sheet = fiche;
  // Projet d'avant le suivi de la fiche : sa note et sa recherche collée, au lieu de rien.
  else {
    const anciens = [...(r.notesAgents ?? []).map((n) => n.texte), r.collecteAutres].filter(realText).join("\n\n");
    if (anciens) out.product_sheet_text = blocsEntiers(anciens, part(0.45));
  }
  const avis = {};
  const sources = [["amazon", r.collecteAmazon], ["reddit", r.collecteReddit]].filter(([, v]) => realText(v));
  for (const [k, v] of sources) avis[k] = blocsEntiers(v, part(0.34 / sources.length));
  if (sources.length) out.customer_words = { rule: "Reviews and posts pasted by the owner, usually about SIMILAR products sold by others. Learn the buyer's vocabulary, pains, desires and objections. Never quote them on the page as reviews of the owner's product, never use their names, ratings or counts.", ...avis };
  if (realText(r.collecteAmazonContenu)) out.similar_product_listings = blocsEntiers(r.collecteAmazonContenu, part(0.06));
  const angles = anglesConcurrents(p);
  if (angles.length) out.competitor_ad_angles = { rule: "Angles read in competitors' ads: what the market already hears. Use them to choose or sharpen an angle, never copy their words or claims.", angles };
  const resumes = fichesDuProjet(p.dossier).flatMap((d) => d.complements?.resumesAgents ?? []).slice(0, 2);
  if (resumes.length) out.agents_review = resumes.map(({ verdict, avis: a, accord, reserves, conditions, verifier }) => ({ verdict, opinion: a, agree: accord, concerns: reserves, conditions, to_check: verifier }));
  return Object.keys(out).length ? out : null;
}

// « Ce que l'IA sait de ton produit » : la liste montrée avant d'écrire. essentiel : sans lui,
// la page sera vague ; l'écriture demande alors confirmation.
export function etatSavoir(p) {
  const fd = p?.fondations ?? {};
  const r = fd.reponses ?? {};
  const res = fd.resultats ?? {};
  const n = (v) => (Array.isArray(v) ? v.length : 0);
  const fiches = fichesDuProjet(p?.dossier);
  const infos = fiches.reduce((s, d) => s + (d.infosFiche ?? []).length, 0);
  const avisColles = ["collecteAmazon", "collecteReddit"].reduce((s, k) => s + (realText(r[k]) ? String(r[k]).length : 0), 0);
  const angles = n(p?.angles);
  const choisis = (p?.angles ?? []).filter((a) => a?.choisi).length;
  const anglesPubs = anglesConcurrents(p, 500).length;
  const meca = fd.mecanismeChoisi;
  const texteDe = (v) => (typeof v === "string" ? v : Object.values(v ?? {}).filter((x) => typeof x === "string").join(" "));
  const produitOk = infos > 0 || fiches.some((d) => d.resume?.produit) || realText(p?.description);
  const clientOk = (realText(r.qui) && realText(r.douleur)) || n(res.avatars) > 0;
  const motsOk = n(res.mots) > 0 || avisColles > 400;
  const packs = n(p?.offreFiche?.packs);
  const l = (id, nom, ok, detail, ou, essentiel = false) => ({ id, nom, ok: Boolean(ok), detail, ou, essentiel });
  return [
    l("produit", "Le produit", produitOk, infos ? `${infos} infos de la fiche` : produitOk ? "description seulement" : "rien sur le produit", "Fiche produit", true),
    l("client", "Le client et sa douleur", clientOk, clientOk ? (n(res.avatars) ? `${n(res.avatars)} profils, ${n(res.douleurs)} douleurs` : "écrit dans les Fondations") : "pas encore rempli", "Fondations", true),
    l("mots", "Les mots des clients", motsOk, n(res.mots) ? `${n(res.mots)} retenus` : avisColles > 400 ? "avis Amazon ou Reddit collés" : "aucun avis collé", "Fiche produit, « Amazon et Reddit »"),
    l("angles", "Les angles", angles, angles ? `${angles} angles, ${choisis} choisi${choisis > 1 ? "s" : ""}` : anglesPubs ? `aucun à toi (${anglesPubs} lus chez les concurrents)` : "aucun", "Projet, Angles", true),
    l("message", "Le message central", realText(texteDe(fd.message)), realText(texteDe(fd.message)) ? "rempli" : "pas encore rempli", "Fondations", true),
    l("mecanisme", "Le mécanisme", meca?.id || meca?.aucun, meca?.aucun ? "aucun, par choix" : meca?.id ? "choisi" : "pas encore choisi", "Fondations"),
    l("offre", "L'offre et les prix", packs || realText(texteDe(p?.offre)), packs ? `${packs} pack${packs > 1 ? "s" : ""}` : realText(texteDe(p?.offre)) ? "texte de l'offre" : "pas encore remplie", "Fondations, Offre", true),
    l("pubs", "Les pubs des concurrents", anglesPubs, anglesPubs ? `${anglesPubs} angles lus` : "aucun angle lu", "Fiche produit, Pubs"),
  ];
}
