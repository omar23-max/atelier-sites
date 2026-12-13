// « Amazon et Reddit » (2026-12-12) : pages de sites qui résument Amazon, lues à la demande.
//   Trendosaur : volumes de recherche aux États-Unis (Google Ads), mois par mois.
//   Trevor's Reviews : meilleures ventes Amazon et ce que disent leurs acheteurs.
// Claude choisit dans la liste réelle des pages de chaque site : aucune adresse inventée.
// Un seul passage par clic, deux pages au plus par site.
const TREND = "https://www.trendosaur.co";
const TREVOR = "https://trevorsreviews.com";
const JOUR = 24 * 3600_000;

async function lire(url) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; lecture a la demande)" }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`réponse ${r.status}`);
  return r;
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
const decoder = (s) => String(s).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&([a-z]+);/g, (m, n) => ENT[n] ?? m);
export const texteDe = (html) =>
  decoder(String(html).replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|h\d|li|tr|div|dt|dd|section|figcaption)>|<br\s*\/?>/gi, "\n").replace(/<\/(td|th)>/gi, " ").replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

const listes = new Map(); // site → { le, pages }
async function liste(site) {
  const c = listes.get(site);
  if (c && Date.now() - c.le < JOUR) return c.pages;
  const pages =
    site === "trendosaur"
      ? [...new Set([...(await (await lire(`${TREND}/trends/`)).text()).matchAll(/\/trends\/([a-z0-9-]+)\//g)].map((m) => m[1]))].map((slug) => ({ slug }))
      : (await (await lire(`${TREVOR}/wp-json/wp/v2/posts?per_page=100&_fields=slug,title`)).json()).map((x) => ({ slug: x.slug, titre: texteDe(x.title?.rendered ?? "") }));
  if (!pages.length) throw new Error("liste vide");
  listes.set(site, { le: Date.now(), pages });
  return pages;
}

const MOIS = { January: "janvier", February: "février", March: "mars", April: "avril", May: "mai", June: "juin", July: "juillet", August: "août", September: "septembre", October: "octobre", November: "novembre", December: "décembre" };
const moisFr = (s) => String(s).replace(/[A-Z][a-z]+/g, (m) => MOIS[m] ?? m);
const de1 = (s) => `de ${s}`.replace(/^de (?=[aoA])/, "d'"); // d'octobre, d'août
const n = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, " ");
const pct = (a, b) => `${a >= b ? "+" : "-"}${Math.abs(Math.round((a / b - 1) * 100))} %`;

// Les calculs viennent de la table de la page : l'année entière, pas seulement les trois derniers mois.
export function lireTrendosaur(html) {
  const main = html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html;
  const serie = [...main.matchAll(/<table[\s\S]*?<\/table>/gi)].map((t) => [...texteDe(t[0]).matchAll(/([A-Z][a-z]+ 20\d\d)\s+([\d,]+)/g)].map((m) => [m[1], Number(m[2].replace(/,/g, ""))])).sort((a, b) => b.length - a.length)[0] ?? [];
  if (serie.length < 12) throw new Error("chiffres introuvables sur la page");
  const t = texteDe(main).split("\n");
  const titre = texteDe(main.match(/<h1[\s\S]*?<\/h1>/i)?.[0] ?? "").replace(/:.*/, "").trim();
  const apres = (l) => t[t.findIndex((x) => x.toLowerCase() === l.toLowerCase()) + 1] ?? "";
  const de = (a, b) => serie.slice(a, b).reduce((s, x) => s + x[1], 0);
  const L = serie.length;
  const an = de(L - 12);
  const l = [`Recherches aux États-Unis pour « ${titre} » sur douze mois, ${de1(moisFr(serie[L - 12][0]))} à ${moisFr(serie[L - 1][0])} : ${n(an)}.`];
  if (L >= 24) l.push(`Les douze mois d'avant : ${n(de(L - 24, L - 12))} recherches. Évolution sur l'année complète : ${pct(an, de(L - 24, L - 12))}.`);
  if (L >= 36) l.push(`Les douze premiers mois suivis, ${de1(moisFr(serie[0][0]))} à ${moisFr(serie[11][0])} : ${n(de(0, 12))} recherches. Évolution depuis cette période : ${pct(an, de(0, 12))}.`);
  if (L >= 15) l.push(`Les trois derniers mois seulement, comparés aux mêmes mois un an plus tôt : ${pct(de(L - 3), de(L - 15, L - 12))}.`);
  const i = t.findIndex((x) => /^searches we count$/i.test(x));
  const mots = [];
  for (const x of i < 0 ? [] : t.slice(i + 1, i + 8)) {
    if (/^more in|whole niche/i.test(x) || x !== x.toLowerCase()) break;
    mots.push(x);
  }
  if (mots.length) l.push(`Ce total additionne ${mots.length} recherches : ${mots.join(", ")}.${mots.length > 1 ? " Ce n'est donc pas le volume d'une seule expression." : ""}`);
  const parMois = {};
  for (const [m, v] of serie) (parMois[m.split(" ")[0]] ??= []).push(v);
  const fort = Object.entries(parMois).map(([m, v]) => [m, v.reduce((a, b) => a + b, 0) / v.length]).sort((a, b) => b[1] - a[1])[0][0];
  l.push(`Mois où les gens cherchent le plus en général : ${MOIS[fort] ?? fort}.`);
  const avant = apres("List by");
  if (MOIS[avant]) l.push(`Mois de mise en vente conseillé par le site : ${MOIS[avant]}.`);
  const prix = apres("Price band");
  if (/\$/.test(prix)) l.push(`Tranche de prix indiquée par le site : ${prix} (dollars américains).`);
  const qui = apres("Who buys it");
  if (qui.length > 20 && qui.length < 300) l.push(`Qui l'achète, selon le site : ${qui}`);
  l.push("Ces chiffres sont des estimations arrondies de Google Ads : ils mesurent l'intérêt, pas les ventes.");
  return { titre, texte: l.join("\n") };
}

async function lirePage(site, slug) {
  if (site === "trendosaur") {
    const url = `${TREND}/trends/${slug}/`;
    const r = lireTrendosaur(await (await lire(url)).text());
    return { site: "Trendosaur", url, ...r };
  }
  const [x] = await (await lire(`${TREVOR}/wp-json/wp/v2/posts?slug=${slug}&_fields=title,content,date`)).json();
  const texte = texteDe(x?.content?.rendered ?? "").slice(0, 30000);
  if (texte.length < 500) throw new Error("page vide");
  return { site: "Trevor's Reviews", url: `${TREVOR}/${slug}/`, titre: texteDe(x.title.rendered), publie: String(x.date ?? "").slice(0, 10), texte };
}

// → { pages, erreurs } ; pages vide : aucun des deux sites ne parle de ce produit.
export async function chercherSites(c) {
  const sites = ["trendosaur", "trevor"];
  const erreurs = [];
  const l = {};
  for (const s of sites) l[s] = await liste(s).catch((e) => (erreurs.push(`${s === "trevor" ? "Trevor's Reviews" : "Trendosaur"} : ${e.message}`), []));
  if (!l.trendosaur.length && !l.trevor.length) throw new Error("Les deux sites ne répondent pas. Réessaie plus tard.");
  const { lancer, enFile, jsonDe, dossierDeTravail } = await import("./claude-ecriture.mjs");
  const dossier = await dossierDeTravail({ "LISEZ-MOI.md": "Choix de pages : tout est dans la demande." });
  const demande = `Produit étudié : ${c.nom}${c.produitConcret ? ` (${String(c.produitConcret).slice(0, 300)})` : ""}
Voici les pages de deux sites. Pour chaque page, demande-toi : le produit étudié pourrait-il figurer dans cette page, comme un modèle parmi d'autres ? Si non, ne la prends pas. Un produit voisin, complémentaire ou du même thème est refusé : pour un arbre à chat, ni litière ni jouets ; pour un bandeau de sommeil, pas de machine à bruit blanc. Une page par site suffit presque toujours (deux au plus). Si rien ne convient, laisse la liste vide : c'est une bonne réponse.
Réponds seulement avec ce JSON, sans outil ni skill : {"trendosaur": ["..."], "trevor": ["..."]}, avec les identifiants recopiés tels quels.

trendosaur : ${l.trendosaur.map((x) => x.slug).join(", ")}

trevor :
${l.trevor.map((x) => `${x.slug} — ${x.titre}`).join("\n")}`;
  const signal = AbortSignal.timeout(85_000); // avant la coupure du navigateur
  const r = await Promise.race([
    enFile(() => lancer(dossier, demande, { modele: "sonnet", signal }), signal).then((o) => jsonDe(o.result)),
    new Promise((_, ko) => signal.addEventListener("abort", () => ko(new Error("Claude est occupé sur une autre tâche. Réessaie dans quelques minutes.")))),
  ]);
  const pages = [];
  for (const s of sites)
    for (const slug of [...new Set(Array.isArray(r?.[s]) ? r[s].map(String) : [])].filter((x) => l[s].some((y) => y.slug === x)).slice(0, 2))
      await lirePage(s, slug).then((p) => pages.push({ ...p, le: new Date().toISOString() }), (e) => erreurs.push(`${slug} : ${e.message}`));
  return { pages, erreurs };
}
