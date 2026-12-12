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
  ["eviter", /évit(er|erais)|pièges?|meta peut (punir|rejeter|bloquer)|meta safe|anxiog|promesses? .*(trop|de sommeil)|attention .*promesse|allégations|claims|^(ne )?pas copier|^ne (pas |lance pas une? )(copi|clone)/i],
  ["prompts", /prompts?|(?<!\p{L})ugc(?!\p{L})|(créas?|créatives?)( meta)? à (tester|produire)|test pub recommandé/iu],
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

export function passagesAgent(texte) {
  // Arbre des titres.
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
    out[k] = out[k]
      .map((m) => ({ titre: m.titre, sous: m.sous, texte: m.lignes.join("\n").replace(/(\n\s*---\s*)+$/, "").trim() }))
      .filter((m) => m.texte.split("\n").some((l) => l.trim() && !/^#{1,6}\s|^\s*---/.test(l))); // un titre seul ne dit rien
  return out;
}
