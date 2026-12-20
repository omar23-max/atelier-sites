// « Proposés par les agents » (2026-12-12, partie Angles) : les passages d'un compte rendu utiles
// pour écrire une pub, rangés en cinq volets d'après leur titre. Recopiés mot pour mot, sans IA.
export const VOLETS = [
  ["angles", "Angles et accroches"],
  ["avatar", "La personne visée et son problème"],
  ["prompts", "Prompts et créas à produire"],
  ["eviter", "À éviter"],
  ["offre", "Positionnement et offre"],
];
// Dans l'ordre : le premier qui correspond gagne.
const REGLES = [
  ["eviter", /évit(er|erais)|pièges?|meta peut (punir|rejeter|bloquer)|meta safe|anxiog|promesses? .*(trop|de sommeil)|attention .*promesse|allégations|claims|^(à )?(ne )?pas copier|^ne (pas |lance pas une? )(copi|clone)/i],
  ["prompts", /prompts?|^scripts? (gagnant|de pub|à tourner)|(?<!\p{L})ugc(?!\p{L})|(créas?|créatives?)( meta)? à (tester|produire)|test pub recommandé/iu],
  ["avatar", /avatars?|douleurs?|problème client|persona|client (cible|idéal)|bénéfice central|pourquoi la solution/i],
  ["offre", /^(positionnement|offre|bundles? (conseillé|obligatoire))|sous-catégorie|bénéfice secondaire|^ce que je lancerais|^option (recommandée|très intéressante|à garder)/i],
  ["angles", /(?<!\p{L})(angles?|accroches?|hooks?)(?!\p{L})|recette (dominante|qui revient|publicitaire à tester)|convergence créative|conclusion créative/iu],
];
// Jamais : notes sur 10, calendrier, coûts et marges (et tout ce qui est dessous pour ces derniers).
const NOTE = /\d\s*\/\s*\**\s*10/;
const HORS = /^(jours?|semaine|phase|étape)\s|^mauvais positionnement/i;
const ARGENT = /marges?|coûts?|économi(e|que)|unit economics|fournisseurs?/i;

const nu = (t) => t.replace(/[*_`#]/g, "").replace(/^[^\p{L}\p{N}“"«]+/u, "").replace(/^\d+(\.\d+)*[.)]?\s*/, "").trim();
const classer = (titre) => {
  const t = nu(titre);
  if (NOTE.test(titre) || HORS.test(t)) return null;
  return REGLES.find(([, r]) => r.test(t))?.[0] ?? null;
};

const propre = (lignes) => lignes.join("\n").replace(/(\n\s*---\s*)+$/, "").trim();
const parle = (t) => t.split("\n").some((l) => l.trim() && !/^#{1,6}\s|^\s*---/.test(l)); // un titre seul ne dit rien

// Arbre des titres d'un compte rendu.
function arbre(texte) {
  const racine = { n: 0, titre: "", lignes: [], enfants: [] };
  const pile = [racine];
  let code = false;
  for (const l of String(texte ?? "").split("\n")) {
    if (/^\s*```/.test(l)) code = !code;
    const h = code ? null : /^(#{1,6})\s+(.*)$/.exec(l);
    if (!h) {
      pile.at(-1).lignes.push(l);
      continue;
    }
    while (pile.length > 1 && pile.at(-1).n >= h[1].length) pile.pop();
    const noeud = { n: h[1].length, titre: h[2], ligne: l, lignes: [], enfants: [] };
    pile.at(-1).enfants.push(noeud);
    pile.push(noeud);
  }
  return racine;
}

export function passagesAgent(texte) {
  const racine = arbre(texte);
  const out = Object.fromEntries(VOLETS.map(([k]) => [k, []]));
  const visiter = (x, parent, morceau) => {
    if (!parent && ARGENT.test(nu(x.titre)) && !/^offre/i.test(nu(x.titre))) return;
    const propre = classer(x.titre);
    let volet = parent;
    // Sous un titre déjà rangé, un sous-titre ne part ailleurs que s'il est vraiment d'un autre sujet :
    // « Angle 3 : cadeau » ou « UGC 4 : bundle » restent avec leurs voisins.
    if (!parent) volet = propre;
    else if (propre && propre !== parent && parent !== "eviter" && (propre === "eviter" || (parent !== "angles" && parent !== "prompts") || /^positionnement/i.test(nu(x.titre)))) volet = propre;
    if (volet && (volet !== parent || !morceau)) out[volet].push((morceau = { titre: nu(x.titre), sous: [], lignes: [] }));
    else if (volet && x.n) morceau.sous.push(nu(x.titre));
    if (volet) morceau.lignes.push(x.ligne, ...x.lignes);
    for (const e of x.enfants) visiter(e, volet, volet ? morceau : null);
  };
  for (const e of racine.enfants) visiter(e, null, null);
  for (const [k] of VOLETS)
    out[k] = out[k].map((m) => ({ titre: m.titre, sous: m.sous, texte: propre(m.lignes) })).filter((m) => parle(m.texte));
  return out;
}

const toutes = (x) => [...(x.ligne ? [x.ligne] : []), ...x.lignes, ...x.enfants.flatMap(toutes)];

// Ce que les agents ont trouvé sur la concurrence (partie « Concurrents ») : sections entières.
export const VOLETS_CONCURRENCE = [
  ["concurrents", "Concurrents et prix"],
  ["boutiques", "Boutiques et annonceurs repérés"],
  ["saturation", "Saturation et place à prendre"],
];
const CONCURRENCE = [
  ["saturation", /saturation|moat|concurrence|(marché|produit) (est )?(déjà )?(satur|très crowded|facile à copier)/i],
  ["concurrents", /concurrents?|competitive landscape|carte de prix/i],
  ["boutiques", /boutiques?|annonceurs?|store level|qui gagne/i],
];
export function passagesConcurrence(texte) {
  const out = Object.fromEntries(VOLETS_CONCURRENCE.map(([k]) => [k, []]));
  const visiter = (x) => {
    const volet = /^pas copier|^ne pas/i.test(nu(x.titre)) ? null : CONCURRENCE.find(([, r]) => r.test(nu(x.titre)))?.[0];
    if (volet) out[volet].push({ texte: propre(toutes(x)) });
    else x.enfants.forEach(visiter);
  };
  arbre(texte).enfants.forEach(visiter);
  for (const [k] of VOLETS_CONCURRENCE) out[k] = out[k].filter((m) => parle(m.texte));
  return out;
}

// Ce que les agents ont trouvé sur Amazon et Reddit : les sections qui leur sont consacrées, les
// constats isolés ailleurs, et les discussions Reddit données en source (liens à ouvrir).
export const VOLETS_PLACES = [
  ["amazon", "Sur Amazon"],
  ["reddit", "Sur Reddit"],
  ["liens", "Discussions Reddit à ouvrir"],
];
// Conseils, notes et conclusions : ils parlent d'Amazon sans rien y avoir trouvé.
const CONSEILS = /verdict|scores?|avis final|mon avis|recommand|conditions|bundle|offre|prix conseillé|évit|takeaway|data gaps|données manquantes|positionnement|funnel|page shopify|ce qui est|prochaine étape|^go |phase \d|lancerais|pourquoi pas/i;
export function passagesPlaces(texte) {
  const out = { amazon: [], reddit: [], liens: [] };
  const visiter = (x, conseil) => {
    const t = nu(x.titre);
    const place = /reddit/i.test(t) ? "reddit" : /amazon|marketplace/i.test(t) ? "amazon" : null;
    const hors = conseil || (CONSEILS.test(t) && !/^\d.*\/\s*10/.test(t) && !NOTE.test(x.titre));
    if (place && !NOTE.test(x.titre) && !/pourquoi|phase/i.test(t)) return void out[place].push({ texte: propre(toutes(x)) });
    const source = /^(sources?|références)/i.test(t);
    for (let i = 0; i < x.lignes.length; i++) {
      const l = x.lignes[i];
      if (source) {
        const u = /https?:\/\/(?:www\.|old\.)?reddit\.com\/[^\s)\]]+/i.exec(l)?.[0];
        const titre = l.replace(/https?:\/\/\S+/g, "").replace(/^\s*(?:[-*]|\d+\.)\s*/, "").replace(/[[\]()]/g, "").replace(/\s*:?\s*$/, "").trim();
        if (u) out.liens.push({ texte: `- [${titre || u}](${u})` });
        continue;
      }
      // Assez long pour dire quelque chose ; ni un tableau, ni ce que l'utilisateur a collé lui-même.
      if (hors || l.trim().length < 45 || /^\s*\|/.test(l) || /\[amazon\]|tu as collé|(?<!\p{L})(si (tu|ta|ton|le client)|tu te (bats|feras|fais)|tu (ne )?dois|vs amazon|au-dessus d.amazon)(?!\p{L})/iu.test(l)) continue;
      const dit = /amazon|reddit/i.exec(l.replace(/\(?\[[^\]]*\]\([^)]*\)\)?/g, "")); // pas seulement dans l'adresse d'une source
      if (!dit) continue;
      const bloc = [l.trim()];
      if (/:\s*\**\s*$/.test(l)) for (let j = i + 1; j < x.lignes.length && (/^\s*([-*]|\d+\.)\s/.test(x.lignes[j]) || (!x.lignes[j].trim() && j === i + 1)); j++) bloc.push(x.lignes[j]);
      out[dit[0].toLowerCase()].push({ texte: bloc.join("\n").trim() });
    }
    for (const e of x.enfants) visiter(e, hors);
  };
  arbre(texte).enfants.forEach((e) => visiter(e, false));
  out.liens = out.liens.filter((m, i, l) => l.findIndex((y) => y.texte === m.texte) === i);
  return out;
}
