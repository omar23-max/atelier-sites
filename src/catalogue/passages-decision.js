// Zone « Décision » de la fiche (2026-12-12) : conditions, alertes et données manquantes déjà
// écrites dans les comptes rendus, recopiées mot pour mot. Aucune IA, aucun résumé.
const SORTES = [
  ["conditions", /(?<!\p{L})conditions?(?!\p{L})|avant (de )?(le )?lanc|tu dois (valider|vérifier)/iu],
  ["alertes", /red flags?|signa(l|ux) d['’]alerte|points? de blocage/iu],
  ["inconnues", /données? manquantes?|inconnues?|(points?|éléments?) (à|de) v[ée]rifi|ce qu['’](on|il) ne sait|reste à vérifier/iu],
];
const sorteDe = (titre) => (/verdict|analyse/i.test(titre) ? null : SORTES.find(([, re]) => re.test(titre))?.[0] ?? null);

export function passagesDecision(texte) {
  const out = { conditions: [], alertes: [], inconnues: [] };
  let code = false;
  let cours = null; // { sorte, niveau, bloc, numerote }
  const corps = (b) => b.join("\n").replace(/(\n\s*---\s*)+$/, "").trim();
  const fermer = () => {
    const t = cours ? corps(cours.bloc) : "";
    if (t) out[cours.sorte].push(t);
    cours = null;
  };
  for (const l of String(texte ?? "").split("\n")) {
    if (/^```/.test(l)) code = !code;
    const h = code ? null : /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) {
      const n = h[1].length;
      const s = sorteDe(h[2]);
      // Titre de même niveau mais numéroté (« # 1. … ») sous un titre resté vide : c'est la suite.
      const suite = cours && n === cours.niveau && !s && /^\W*\d+[.)]/.test(h[2]) && (!corps(cours.bloc) || cours.numerote);
      if (suite) cours.numerote = true;
      else if (cours && n <= cours.niveau) fermer();
      if (!cours && s) {
        cours = { sorte: s, niveau: n, bloc: [], numerote: false };
        continue;
      }
    }
    if (cours) cours.bloc.push(l);
  }
  fermer();
  return out;
}

// Dernier avis de chaque agent, et ceux qui attendent encore une réponse.
// docs : comptes rendus gardés ; un avis sans verdict, sans note et sans compte rendu = en attente.
export function derniersAvis(analyses, docs = []) {
  const par = new Map();
  for (const a of analyses ?? []) {
    const cle = a.agent || a.slug || "Agent";
    const doc = docs.some((d) => d.agent === a.agent && Math.abs((Date.parse(d.le) || 0) - (Date.parse(a.le) || 0)) < 600000);
    const attente = !a.verdict && a.score == null && !doc;
    const g = par.get(cle) ?? { agent: cle, avis: null, attente: null };
    if (attente) {
      if (!g.attente || String(a.le) > String(g.attente.le)) g.attente = a;
    } else if (!g.avis || String(a.le) > String(g.avis.le)) g.avis = a;
    par.set(cle, g);
  }
  // Une demande restée sans réponse ne compte plus dès que le même agent a rendu un avis après.
  return [...par.values()]
    .map((g) => ({ ...g, attente: g.attente && (!g.avis || String(g.attente.le) > String(g.avis.le)) ? g.attente : null }))
    .sort((x, y) => (y.avis?.score ?? -1) - (x.avis?.score ?? -1));
}

export function titreDecision(avis, verdictFiche = "") {
  const v = avis.map((g) => g.avis?.verdict).filter(Boolean);
  const n = v.length;
  if (!n) return verdictFiche ? verdictFiche[0].toUpperCase() + verdictFiche.slice(1) : "Pas encore d'avis";
  if (new Set(v).size > 1) return "Les agents ne sont pas d'accord";
  const qui = n > 1 ? `des ${n} agents` : `de ${avis.find((g) => g.avis?.verdict).agent}`;
  if (v[0] === "feu vert") return `Feu vert ${qui}`;
  if (v[0] === "à surveiller") return `À surveiller, avis ${qui}`;
  if (v[0] === "écarté") return `Déconseillé, avis ${qui}`;
  return `${v[0]}, avis ${qui}`;
}
