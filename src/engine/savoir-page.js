// Ce que l'IA apprend du produit avant de remplir une page (2026-12-16).
// Les faits validés (Fondations, offre, angles choisis) partent à part ; ici, la recherche :
// fiche produit, mots des clients, angles des pubs concurrentes, avis des agents. Sans appel IA.
// Rien n'est coupé au milieu d'un avis. Observations seulement : jamais des preuves du produit.
import { realText } from "./fondations-etat.js";
import { fichesDuProjet } from "./dossier-produit.js";
import { passagesPourOutil } from "./passages-fiche.js";
import { nonValides } from "./remplissage-auto.js";
import { avatarsDecides } from "./avatars-projet.js";

const t = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// Blocs entiers (séparés par une ligne vide), dans la place donnée, pris partout dans le texte
// et non seulement au début : les premiers avis ne sont pas plus utiles que les derniers.
export function blocsEntiers(texte, place) {
  const blocs = (Array.isArray(texte) ? texte : String(texte ?? "").split(/\n\s*\n/)).map((b) => b.trim()).filter((b) => b.length > 15);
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

// Avis collés d'Amazon → un avis entier par élément (titre, date, tous ses paragraphes), sans les
// mots de l'écran (« Report », « Verified Purchase »…). Un autre texte (Reddit…) : ses paragraphes.
const BRUIT = /^(verified purchase|achat vérifié|report|signaler.*|helpful|utile|translate review to .*|traduit de .*|afficher l.article original|read more|lire la suite|(one person|\d+ people) found this helpful|.* ont? trouvé cela utile|amazon vine customer review.*)$/i;
export const DATE_AVIS = /^(reviewed in |évalué (au|aux|en|dans) |commenté (au|aux|en) )/i;
export function avisEntiers(texte) {
  // Fichier importé : un avis par ligne « #12 5/5 … », sans ligne vide entre eux.
  // Avis collés à la suite (2026-12-20) : une 2e date dans le même bloc ouvre un nouvel avis, avec son titre.
  const separes = String(texte ?? "").replace(/^(Report|Signaler)[ \t]{3,}(?=\S)/gm, "$1\n ").split(/(\n\s*\n)/).map((b) => {
    const l = b.split("\n");
    const dates = l.map((x, i) => (DATE_AVIS.test(x.trim()) ? i : -1)).filter((i) => i >= 0);
    for (const i of dates.slice(1).reverse()) l.splice(/^\s+\S/.test(l[i - 1]) ? i - 1 : i, 0, "");
    return l.join("\n");
  }).join("");
  const paras = separes.replace(/\n(?=#\d+ )/g, "\n\n").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out = [];
  for (const p of paras) {
    const debut = /^#\d+ /.test(p) || p.split("\n").slice(0, 4).some((l) => DATE_AVIS.test(l.trim()));
    if (debut || !out.length || !out.some((x) => x.avis)) out.push({ avis: debut, t: p });
    else out[out.length - 1].t += `\n${p}`;
  }
  return out.map((x) => x.t.split("\n").map((l) => l.trim()).filter((l) => l && !BRUIT.test(l)).join("\n")).filter((x) => x.length > 15);
}
// Descriptifs de pages de vente : sans les lignes de prix et de livraison, en morceaux de 900 au plus (lignes entières).
const LIGNE_PRIX = /^(?=.*(\$|€))[^a-z]*(\$|€|with|avec|per |was|prix|ancien|save|économ)|^(free (delivery|returns?)|livraison|retours? gratuit|two-day|tomorrow|demain|limited-time|offre à durée|terms|coupon|\[\d+-pairs?\]|get \$)/i;
export function morceauxDescriptif(texte) {
  const out = [""];
  for (const l of String(texte ?? "").split("\n").map((x) => x.trim())) {
    if (!l || LIGNE_PRIX.test(l)) continue;
    if (out[out.length - 1].length + l.length > 900) out.push("");
    out[out.length - 1] += `${out[out.length - 1] ? "\n" : ""}${l}`;
  }
  return out;
}

// Pubs d'un autre produit (2026-12-18) : une recherche par mot-clé ramène aussi des
// pubs sans rapport (pêche, fleurs, nettoyeur de pinceaux sur Tiltfold). Une pub de la
// boutique relevée est gardée ; les autres seulement si elles parlent du même produit
// (un mot du produit en commun avec la fiche, le projet ou les angles de la boutique).
const MOTS_VIDES = "avec sans pour dans votre notre leurs cette celui celle comme plus moins tres tout tous toute toutes facilement simple simplement rapide rapidement quelques secondes minutes instant instantanement grace enfin fini finie jamais toujours obtenir pouvoir profiter faire avoir etre offre offert offerts reduction remise cadeau cadeaux livraison gratuite stock commande commandez derniere dernieres chance lancement nouveau nouvelle nouvelles nouveaux pret prete maison innovant innovante utiliser utilisation installation besoin chaque partout entier entiere".split(" ");
function motsUtiles(v) {
  return String(v ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .map((w) => w.replace(/(es|s)$/, ""))
    .filter((w) => w.length >= 4 && !VIDES.has(w) && !/^\d+$/.test(w));
}
const VIDES = new Set(MOTS_VIDES.map((w) => w.replace(/(es|s)$/, "")));
// Ce que dit le projet du produit, en français comme les angles lus par l'IA :
// fiche, réponses, angles choisis et angles des pubs de la boutique relevée.
function vocabulaireProduit(p) {
  const r = p?.fondations?.reponses ?? {};
  const textes = [p?.produit, p?.nom, p?.description, r.role, r.usage];
  for (const d of fichesDuProjet(p?.dossier)) {
    textes.push(d.produit?.nom, d.resume?.produit, d.resume?.usage, ...(d.resume?.caracteristiques ?? []));
    const boutique = new Set((d.pubsReleves ?? []).filter((rel) => rel?.mode === "boutique").flatMap((rel) => (rel.pubs ?? []).map((x) => String(x.cle))));
    for (const a of d.anglesPubs ?? []) if (boutique.has(String(a.cle))) textes.push(a.angle);
  }
  for (const a of p?.angles ?? []) if (a?.choisi) textes.push(a.titre);
  return new Set(textes.flatMap(motsUtiles));
}
export function pubsHorsSujet(p) {
  const vocab = vocabulaireProduit(p);
  const horsSujet = new Set();
  if (vocab.size < 5) return horsSujet;
  const parle = (...t) => t.flatMap(motsUtiles).some((w) => vocab.has(w));
  for (const d of fichesDuProjet(p?.dossier)) {
    const pubs = new Map();
    for (const rel of d.pubsReleves ?? []) for (const x of rel?.pubs ?? []) pubs.set(String(x.cle), { ...x, boutique: rel.mode === "boutique" });
    for (const a of d.anglesPubs ?? []) {
      const x = pubs.get(String(a.cle));
      if (x?.boutique) continue;
      if (!parle(a.angle)) horsSujet.add(String(a.cle));
    }
    for (const y of d.complements?.pubsTiktok ?? []) if (y.angle && !parle(y.angle?.angle ?? y.angle)) horsSujet.add(`tiktok:${y.cle}`);
  }
  return horsSujet;
}

// Angles des pubs concurrentes (Meta et TikTok), sans doublon, à tour de rôle par type d'angle.
export function anglesConcurrents(p, max = 40) {
  const l = [];
  const horsSujet = pubsHorsSujet(p);
  for (const d of fichesDuProjet(p?.dossier)) {
    l.push(...(d.anglesPubs ?? []).filter((a) => !horsSujet.has(String(a.cle))));
    for (const y of d.complements?.pubsTiktok ?? []) if (y.angle && !horsSujet.has(`tiktok:${y.cle}`)) l.push(y.angle);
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
  const fiche = passagesPourOutil(p.dossier, "page", part(0.45), { sansAvatars: avatarsDecides(p) });
  if (fiche) out.product_sheet = fiche;
  // Projet d'avant le suivi de la fiche : sa note et sa recherche collée, au lieu de rien.
  else {
    const anciens = [...(r.notesAgents ?? []).map((n) => n.texte), r.collecteAutres].filter(realText).join("\n\n");
    if (anciens.length) out.product_sheet_text = blocsEntiers(anciens, part(0.45));
  }
  const avis = {};
  const sources = [["amazon", r.collecteAmazon], ["reddit", r.collecteReddit]].filter(([, v]) => realText(v));
  for (const [k, v] of sources) avis[k] = blocsEntiers(avisEntiers(v), part(0.34 / sources.length));
  if (sources.length) out.customer_words = { rule: "Reviews and posts pasted by the owner, usually about SIMILAR products sold by others. Learn the buyer's vocabulary, pains, desires and objections. Never quote them on the page as reviews of the owner's product, never use their names, ratings or counts. Negative reviews describe faults of those OTHER products: never quote them and never present such a fault as one of the owner's product.", ...avis };
  if (realText(r.collecteAmazonContenu)) out.similar_product_listings = blocsEntiers(morceauxDescriptif(r.collecteAmazonContenu), part(0.08));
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
  const produitOk = infos > 0 || fiches.some((d) => d.resume?.produit) || realText(p?.description) || (r.notesAgents ?? []).some((x) => realText(x.texte));
  const clientOk = (realText(r.qui) && realText(r.douleur)) || n(res.avatars) > 0;
  const motsOk = n(res.mots) > 0 || avisColles > 400;
  const packs = (p?.offreFiche?.packs ?? []).filter((k) => Number(String(k?.prix ?? "").replace(",", ".")) > 0).length;
  // Écrit par l'IA et pas encore accepté par toi : présent, mais dit clairement.
  const attente = nonValides(p ?? {});
  const av = (re) => (attente.some((c) => re.test(c)) ? ", à valider par toi" : "");
  const ancienne = !infos && ((r.notesAgents ?? []).some((x) => realText(x.texte)) || realText(r.collecteAutres));
  const l = (id, nom, ok, detail, ou, essentiel = false) => ({ id, nom, ok: Boolean(ok), detail, ou, essentiel });
  return [
    l("produit", "Le produit", produitOk, infos ? `${infos} infos de recherche sur le produit repéré` : ancienne ? "ancienne note de la fiche : reprends la fiche dans le projet" : produitOk ? "description seulement" : "rien sur le produit", "Fiche produit", true),
    l("client", "Le client et sa douleur", clientOk, clientOk ? (n(res.avatars) ? `${n(res.avatars)} profils, ${n(res.douleurs)} douleurs` : "écrit dans les Fondations") + av(/^(qui|douleur|usage|resultats\.(avatars|douleurs))/) : "pas encore rempli", "Fondations", true),
    l("mots", "Les mots des clients", motsOk, n(res.mots) ? `${n(res.mots)} retenus` : avisColles > 400 ? "avis Amazon ou Reddit collés" : "aucun avis collé", "Fiche produit, « Amazon et Reddit »"),
    l("angles", "Les angles", choisis, angles ? (choisis ? `${angles} angles, ${choisis} choisi${choisis > 1 ? "s" : ""}` : `${angles} angles, aucun choisi par toi`) : anglesPubs ? `aucun à toi (${anglesPubs} lus chez les concurrents)` : "aucun", "Projet, Angles", true),
    l("message", "Le message central", realText(texteDe(fd.message)), realText(texteDe(fd.message)) ? `rempli${av(/^message/)}` : "pas encore rempli", "Fondations", true),
    l("mecanisme", "Le mécanisme", meca?.id || meca?.aucun, meca?.aucun ? "aucun, par choix" : meca?.id ? "choisi" : "pas encore choisi", "Fondations"),
    l("offre", "L'offre et les prix", packs || realText(texteDe(p?.offre)), packs ? `${packs} pack${packs > 1 ? "s" : ""} avec prix${av(/^offre/)}` : realText(texteDe(p?.offre)) ? "texte de l'offre" : "pas encore remplie", "Fondations, Offre", true),
    l("pubs", "Les pubs des concurrents", anglesPubs, anglesPubs ? `${anglesPubs} angles lus` : "aucun angle lu", "Fiche produit, Pubs"),
  ];
}
