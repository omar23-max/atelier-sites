// Classement des médias d'un projet (2026-12-12) : une seule règle pour l'étape « Médias » du
// projet (catalogue/Mediatheque.jsx) et pour la médiathèque du Canvas (canvas-ui.jsx).
// Références = par source (Meta, TikTok, sites, Mirror, images d'origine), puis par marque.
export const SOUS = { "site-produit": "Site du produit", template: "Template", produit: "Photo produit", marque: "Marque", "a-classer": "À classer", ajoutee: "Ajoutée", origine: "Site d'origine", wh: "Pub Meta", tiktok: "Pub TikTok", site: "Image d'un site", concurrent: "Pub analysée (Mirror)", ia: "IA directe", agent: "Agent", studio: "Studio", mirror: "Mirror", montage: "Montage" };
// Choix proposés dans la fiche d'une référence.
export const SOUS_REFERENCE = ["wh", "tiktok", "site", "concurrent", "origine"];

const SOURCES = {
  wh: ["1", "Pubs Meta", "Téléchargées depuis WinningHunter"],
  tiktok: ["2", "Pubs TikTok", "Téléchargées depuis WinningHunter"],
  site: ["3", "Images des sites", "Photos d'autres boutiques : à regarder comme modèles, pas comme photos de ton produit"],
  concurrent: ["4", "Pubs analysées dans Mirror", ""],
  origine: ["8", "Photos du site d'origine", "Encore affichées dans une page"],
  template: ["9", "Images du template", "Images venues avec le template de la page (page importée ou section du catalogue) : en général peu utiles"],
};

// Marque ou boutique d'une référence, ou "" si on ne la connaît pas.
export function marqueDe(x) {
  const o = x.origine ?? {};
  if (o.marque) return String(o.marque).trim();
  return /^Site(?: du produit)? · (.+)$/.exec(o.source ?? "")?.[1]?.trim() ?? "";
}

// Groupe d'un média dans son onglet : { k: clé de tri, titre, aide, source, marque }.
export function groupeMedia(x) {
  if (x.provenance === "reference") {
    const [n, titre, aide] = SOURCES[x.sous] ?? SOURCES.site;
    const parMarque = n <= "4";
    const marque = parMarque ? marqueDe(x) : "";
    return { k: parMarque ? `${n}-${marque.toLowerCase() || "~"}` : n, titre, aide, source: n, marque, parMarque };
  }
  if (x.provenance === "projet") {
    const ordre = { "site-produit": "1", produit: "2", marque: "3", ajoutee: "4", "a-classer": "5" };
    return { k: ordre[x.sous] ?? "6", titre: SOUS[x.sous] ?? x.sous, aide: x.sous === "site-produit" ? x.origine?.source || "" : "" };
  }
  return { k: x.sous ?? "", titre: SOUS[x.sous] ?? x.sous ?? "Autres", aide: "" };
}

// Références rangées : [{ k, titre, aide, n, marques: [{ marque, l }] }]. Marques les plus fournies
// d'abord, « marque non indiquée » toujours en dernier.
export function rangerReferences(list) {
  const g = {};
  for (const x of list) {
    const { source, titre, aide, marque, parMarque } = groupeMedia(x);
    const s = (g[source] ??= { k: source, titre, aide, n: 0, parMarque, m: {} });
    s.n++;
    (s.m[marque.toLowerCase()] ??= { marque, l: [] }).l.push(x);
  }
  return Object.values(g)
    .sort((a, b) => a.k.localeCompare(b.k))
    .map(({ m, ...s }) => ({ ...s, marques: Object.values(m).sort((a, b) => !a.marque - !b.marque || b.l.length - a.l.length || a.marque.localeCompare(b.marque)) }));
}

// Marques présentes dans une liste de références : [[valeur, libellé]] ; "~" = non indiquée.
export function marquesDe(list) {
  const n = {};
  let sans = 0;
  for (const x of list) {
    const g = groupeMedia(x);
    if (!g.parMarque) continue;
    if (g.marque) (n[g.marque.toLowerCase()] ??= [g.marque, 0])[1]++;
    else sans++;
  }
  const l = Object.entries(n).sort((a, b) => a[1][0].localeCompare(b[1][0])).map(([k, [nom, c]]) => [k, `${nom} (${c})`]);
  return sans ? [...l, ["~", `Marque non indiquée (${sans})`]] : l;
}
export const deLaMarque = (x, v) => {
  if (!v) return true;
  const g = groupeMedia(x);
  return Boolean(g.parMarque) && (g.marque.toLowerCase() || "~") === v;
};

// Ce que dit la vignette sur sa provenance, en quelques mots.
export function provenanceCourte(x) {
  const o = x.origine ?? {};
  if (x.sous === "wh" || x.sous === "tiktok") return [marqueDe(x), o.jours != null ? `${o.jours} j` : "", o.actif === false ? "arrêtée" : ""].filter(Boolean).join(" · ") || SOUS[x.sous];
  if (x.sous === "template") return o.section || o.page || "Template";
  if (x.sous === "site" || x.sous === "site-produit" || x.sous === "concurrent") return marqueDe(x) || SOUS[x.sous];
  return o.agent || o.modele || SOUS[x.sous] || x.sous || "";
}
