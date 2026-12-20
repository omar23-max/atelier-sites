// Tous les angles trouvés dans la recherche d'un projet (2026-12-20) : idées tirées des avis et des
// sites, angles proposés par les agents, angles des pubs concurrentes. Une seule lecture du dossier
// produit, pour l'écran « Angles » du projet et pour l'IA qui prépare les angles. Sans appel IA.
// Des idées et des observations : jamais des preuves du produit.
import { fichesDuProjet } from "./dossier-produit.js";
import { passagesTexte } from "./recherche-lieux.js";

const SOUS = "Angles proposés";
const simple = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim();
const deRapport = (i) => (i.docs ?? []).some((s) => String(s.doc ?? "").startsWith("rapport:"));

// « Angle « panne de courant » : être prêt… » → titre « panne de courant », promesse « être prêt… ».
export function titrePromesse(texte) {
  const t = String(texte ?? "").trim();
  const m = /^angle\s*«\s*([^»]+?)\s*»\s*:?\s*(.*)$/i.exec(t);
  if (m) return { titre: m[1][0].toUpperCase() + m[1].slice(1), promesse: m[2] };
  const s = t.replace(/^angle( possible| proposé)?\s*:\s*/i, "");
  const court = s.split(/[:,.;]\s/)[0].slice(0, 80).trim();
  return { titre: court ? court[0].toUpperCase() + court.slice(1) : "Angle", promesse: s };
}

export function anglesRecherche(projet) {
  const avis = [];
  const agents = [];
  const isoles = []; // relevés par l'IA dans les comptes rendus ; couvert : le passage entier est déjà là
  const pubs = new Map();
  for (const d of fichesDuProjet(projet?.dossier)) {
    const passages = (d.complements?.passages ?? []).filter((p) => p.angles).map((p) => ({ agent: p.agent, le: p.le, fichier: p.fichier, ancien: p.ancien, texte: p.angles }));
    agents.push(...passages);
    const couverts = new Set(passages.map((p) => p.fichier));
    for (const i of d.infosFiche ?? []) {
      if (i.sous !== SOUS || i.autreProduit) continue;
      const x = { texte: i.texte, extrait: i.extrait ?? "", source: i.docs?.[0]?.titre || i.origine || "" };
      if (!deRapport(i)) avis.push(x);
      else isoles.push({ ...x, couvert: i.docs.some((s) => couverts.has(String(s.doc).split("/").pop())) });
    }
    const jours = new Map();
    for (const r of d.pubsReleves ?? []) for (const p of r.pubs ?? []) jours.set(String(p.cle), Math.max(jours.get(String(p.cle)) ?? 0, Number(p.jours) || 0));
    const lire = (a, tiktok, j) => {
      const cle = simple(a?.accroche) || simple(a?.angle);
      if (!cle) return;
      const type = a.type || "Autre";
      const g = pubs.get(type) ?? pubs.set(type, new Map()).get(type);
      const y = g.get(cle);
      if (y) (y.n++, (y.jours = Math.max(y.jours, j)));
      else g.set(cle, { angle: a.angle, accroche: a.accroche ?? "", tiktok, n: 1, jours: j });
    };
    for (const a of d.anglesPubs ?? []) lire(a, false, jours.get(String(a.cle)) ?? 0);
    for (const p of d.complements?.pubsTiktok ?? []) if (p.angle) lire(p.angle, true, Number(p.jours) || 0);
  }
  const types = [...pubs].map(([type, g]) => ({ type, l: [...g.values()].sort((a, b) => b.jours - a.jours || b.n - a.n) })).sort((a, b) => b.l.length - a.l.length);
  return { avis, agents, isoles, pubs: types, nbPubs: types.reduce((s, t) => s + t.l.reduce((n, p) => n + p.n, 0), 0) };
}

// Pour l'IA : toutes les idées des avis et des sites, puis les passages des agents, la place partagée
// entre eux. Les pubs lui arrivent déjà à part (anglesPubsTexte).
export function anglesRechercheTexte(projet, place = 16000) {
  const { avis, isoles: tous } = anglesRecherche(projet);
  const isoles = tous.filter((x) => !x.couvert);
  const l = [];
  if (avis.length) l.push("Tirés des avis de clients et des sites (produits semblables) :", ...avis.map((x) => `- ${x.texte}${x.extrait ? ` (phrase d'origine : « ${x.extrait} »)` : ""}`));
  if (isoles.length) l.push("Relevés dans des comptes rendus d'agents :", ...isoles.map((x) => `- ${x.texte}`));
  l.push(passagesTexte(projet, ["angles", "eviter"], place - l.join("\n").length));
  return l.filter(Boolean).join("\n");
}
