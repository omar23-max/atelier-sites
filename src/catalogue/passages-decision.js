// Zone « Décision » de la fiche (2026-12-12) : conditions, alertes et données manquantes déjà
// écrites dans les comptes rendus, recopiées mot pour mot. Aucune IA, aucun résumé.
const SORTES = [
  ["conditions", /(?<!\p{L})conditions?(?!\p{L})|avant (de )?(le )?lanc|tu dois (valider|vérifier)/iu],
  ["alertes", /red flags?|signa(l|ux) d['’]alerte|points? de (blocage|vigilance)|(?<!\p{L})risques(?!\p{L})/iu],
  ["inconnues", /données? manquantes?|inconnues?|(points?|éléments?) (à|de) v[ée]rifi|ce qu['’](on|il) ne sait|reste à vérifier|^\W*(\d+\W+)?à vérifier/iu],
];
// « Verdict : GO WITH CONDITIONS », « verdict sous conditions » : c'est la conclusion, pas la liste des conditions.
const CONCLUSION = /(with|sous|avec) conditions/giu;
const sorteDe = (titre) => {
  if (/analyse/i.test(titre)) return null;
  if (/verdict/i.test(titre)) return /(?<!\p{L})conditions(?!\p{L})/iu.test(titre.replace(CONCLUSION, "")) ? "conditions" : null;
  return SORTES.find(([, re]) => re.test(titre))?.[0] ?? null;
};

export function passagesDecision(texte) {
  const out = { conditions: [], alertes: [], inconnues: [] };
  let code = false;
  const pile = []; // rubriques ouvertes, la dernière reçoit les lignes : { sorte, niveau, bloc, numerote }
  const corps = (b) => b.join("\n").replace(/(\n\s*---\s*)+$/, "").trim();
  const vider = (c) => {
    const t = corps(c.bloc);
    if (t) out[c.sorte].push(t);
    c.bloc = [];
  };
  for (const l of String(texte ?? "").split("\n")) {
    if (/^```/.test(l)) code = !code;
    const h = code ? null : /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) {
      const n = h[1].length;
      const s = sorteDe(h[2]);
      const c = pile.at(-1);
      // Titre numéroté (« # 1. … ») sous un titre resté vide : c'est la suite, même s'il est d'un niveau plus haut.
      const vide = c && !corps(c.bloc);
      const suite = c && !s && /^\W*\d+[.)]/.test(h[2]) && ((vide && n <= c.niveau) || (c.numerote && n === c.niveau));
      if (suite) Object.assign(c, { numerote: true, niveau: n });
      else while (pile.length && n <= pile.at(-1).niveau) vider(pile.pop());
      const haut = pile.at(-1);
      // Une rubrique d'une autre sorte à l'intérieur (« Données manquantes » sous « Conditions ») est rangée à part.
      if (s && s !== haut?.sorte) {
        if (haut) vider(haut);
        pile.push({ sorte: s, niveau: n, bloc: [], numerote: false });
        continue;
      }
    }
    pile.at(-1)?.bloc.push(l);
  }
  while (pile.length) vider(pile.pop());
  return out;
}

const proches = (a, b) => Math.abs((Date.parse(a) || 0) - (Date.parse(b) || 0)) < 600000;
// Compte rendu d'un avis : même agent, gardé au même moment.
export const docDeAvis = (a, docs = []) => docs.find((d) => d.agent === a.agent && proches(d.le, a.le)) ?? null;

// L'agent dit « oui, mais » : écrit dans son résumé, son verdict, ou une liste de conditions.
export function sousConditions(avis, docs = []) {
  const d = docDeAvis(avis, docs);
  return /condition|seulement (avec|si)(?!\p{L})/iu.test(avis.resume ?? "") || /GO\W{1,6}(WITH|SOUS|AVEC) CONDITIONS/i.test(d?.texte ?? "") || (d ? passagesDecision(d.texte).conditions.length > 0 : false);
}

// Dernier avis de chaque agent, et ceux qui attendent encore une réponse.
// docs : comptes rendus gardés ; un avis sans verdict, sans note et sans compte rendu = en attente.
export function derniersAvis(analyses, docs = []) {
  const par = new Map();
  for (const a of analyses ?? []) {
    const cle = a.agent || a.slug || "Agent";
    const attente = !a.verdict && a.score == null && !docDeAvis(a, docs);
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

export function titreDecision(avis, verdictFiche = "", docs = []) {
  const rendus = avis.filter((g) => g.avis?.verdict);
  const n = rendus.length;
  if (!n) return verdictFiche ? verdictFiche[0].toUpperCase() + verdictFiche.slice(1) : "Pas encore d'avis";
  if (new Set(rendus.map((g) => g.avis.verdict)).size > 1) return "Les agents ne sont pas d'accord";
  const v = rendus[0].avis.verdict;
  const qui = n > 1 ? `des ${n} agents` : `de ${rendus[0].agent}`;
  if (v === "feu vert") {
    const k = rendus.filter((g) => sousConditions(g.avis, docs)).length;
    return `Feu vert ${qui}${!k ? "" : k === n ? ", sous conditions" : `, dont ${k} sous conditions`}`;
  }
  if (v === "à surveiller") return `À surveiller, avis ${qui}`;
  if (v === "écarté") return `Déconseillé, avis ${qui}`;
  return `${v}, avis ${qui}`;
}
