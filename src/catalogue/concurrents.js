// Concurrents du résumé (2026-12-12) : une ligne par marque. Deux agents écrivent souvent la
// même marque différemment (« MUSICOZY », « MUSICOZY Sleep Headphones ») : on regroupe à
// l'affichage, en gardant la remarque et la source de chacun. Les données ne changent pas.
const mots = (n) => String(n ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const PLACES = /(^|\.)(amazon|walmart|ebay|etsy|aliexpress|alibaba|temu|tiktok|reddit|youtube|facebook|instagram)\./;

// Même nom, ou un nom qui commence par l'autre en entier (5 lettres au moins, mots complets).
export function memeMarque(a, b) {
  const [x, y] = [mots(a), mots(b)].sort((m, n) => m.join("").length - n.join("").length);
  const court = x.join("");
  if (!court) return false;
  if (court === y.join("")) return true;
  return court.length >= 5 && y.some((_, i) => y.slice(0, i + 1).join("") === court);
}

// « shop.ekster.com » → « ekster » ; « thesnughugs.com.au » → « thesnughugs ».
const racine = (site) => {
  const l = String(site ?? "").toLowerCase().split(".");
  const fin = l.length > 2 && /^(co|com|net|org)$/.test(l.at(-2)) ? -3 : -2;
  return (l.at(fin) ?? l[0] ?? "").replace(/[^a-z0-9]/g, "");
};
// Est-ce vraiment la boutique de la marque (2026-12-12) ? Un agent donne parfois la page d'un
// comparatif ou d'un revendeur (trackpin.co pour Ridge, Ekster et Secrid). Sûre : relevée par
// WinningHunter, écrite comme site de la marque dans le résumé, ou qui porte son nom.
export function boutiqueSure(c) {
  const r = racine(c.site);
  if (!r || PLACES.test(c.site)) return false;
  if (c.source === "WinningHunter" || !c.lien) return true;
  return mots(c.nom).some((m) => m.length >= 4 && (r.includes(m) || (r.length >= 4 && m.includes(r)))) || mots(c.nom).join("").includes(r);
}

export function regrouperConcurrents(liste, soi = "") {
  const out = [];
  // Les boutiques sûres d'abord : les autres citations de la marque les rejoignent.
  for (const c of [...liste.filter(boutiqueSure), ...liste.filter((c) => !boutiqueSure(c))]) {
    const site = String(c.site || "").toLowerCase();
    if (!(c.nom || site) || (soi && (site === soi || String(c.nom).toLowerCase() === soi))) continue;
    const sur = boutiqueSure({ ...c, site });
    const g = out.find((o) => memeMarque(o.nom || o.site, c.nom || c.site) || o.avis.some((v) => v.sur && ((sur && v.site === site) || (racine(v.site).length >= 4 && mots(c.nom).includes(racine(v.site))))));
    const avis = { ...c, site, sur };
    if (g) {
      const meme = g.avis.find((v) => v.source === avis.source && (v.note || "") === (avis.note || ""));
      if (!meme) g.avis.push(avis);
      else if ((avis.pubs ?? 0) > (meme.pubs ?? 0)) meme.pubs = avis.pubs; // même marque dans deux relevés
    } else out.push({ nom: c.nom || c.site, avis: [avis] });
  }
  return out.map((g) => {
    // Nom le plus court ; lien vers le site de la marque s'il est connu, sinon la page citée.
    const nom = g.avis.map((v) => v.nom).filter((n) => n && memeMarque(n, g.nom)).sort((a, b) => a.length - b.length)[0] ?? g.nom;
    const tous = g.avis.filter((v) => v.site);
    const avecSite = tous.some((v) => v.sur) ? tous.filter((v) => v.sur) : tous;
    const ref = avecSite.find((v) => v.site.replace(/[^a-z0-9]/g, "").includes(mots(nom).join(""))) ?? avecSite[0];
    const autres = [...new Set(g.avis.map((v) => v.nom).filter((n) => n && !memeMarque(n, nom)))];
    return { nom, site: ref?.site ?? "", lien: ref?.lien ?? "", sur: Boolean(ref?.sur), autres, avis: g.avis };
  });
}

// Retiré par l'utilisateur (2026-12-12) ? retires : [{ noms, site }] ; même boutique, ou même marque.
export function estRetire(retires, c) {
  const site = String(c.site || "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  return (retires ?? []).some((r) => (r.site && r.site === site) || (c.nom && (r.noms ?? []).some((n) => memeMarque(n, c.nom))));
}

// Marques vues sur Amazon (2026-12-13), tirées des informations déjà classées de la fiche, sans IA :
// contenus copiés d'Amazon, pages qui résument Amazon, et rapports qui le disent en toutes lettres.
const VAGUE = /amazon|aliexpress|temu|walmart|reddit|tiktok|shopify|trendosaur|trevor|étudié|non[ -]|avis|client|achet|concurren|génériq|generic|alternativ|clone|vendeur|marque|catégorie|marché|divers|plusieurs|autres|comparatif|testé|similaire|anonyme|inconnu|^(le|la|les|des|un|une|ce|ces|produits?|modèles?|versions?)\b/i;
const PAS_SUR = /(pas|non|absente?s?|jamais|aucune?)\b[^.;]{0,40}\bamazon|hors[ -]d?'?amazon|(contrairement|rapport) (à|aux) [^.;]{0,30}amazon/i;
export function marquesAmazon(infos = [], documents = [], produit = "") {
  const docs = new Map(documents.map((d) => [d.cle, d]));
  const communs = new Set(mots(produit));
  const out = [];
  for (const i of infos) {
    if (!i.entite || PAS_SUR.test(i.texte ?? "")) continue;
    const ds = (i.sources ?? []).map((s) => docs.get(s.doc)).filter(Boolean);
    const copie = ds.find((d) => d.type === "collage" && / Amazon collé/.test(d.titre ?? ""));
    const dit = /\bamazon\b/i.test(i.texte ?? "") && /Concurrents directs|Prix observés|Avis rapportés/.test(i.sous ?? "");
    if (!copie && !dit) continue;
    for (const nom of String(i.entite).replace(/\([^)]*\)/g, " ").split(/\s*[,/;]\s*|\s+(?:et|and|vs)\s+/).map((n) => n.replace(/[™®©]/g, "").trim())) {
      const m = mots(nom);
      if (m.join("").length < 3 || m.length > 12 || VAGUE.test(nom) || m.every((x) => communs.has(x))) continue;
      // Note et nombre d avis d abord, puis les prix, puis le reste.
      const chiffre = /\d/.test(i.texte) ? (/étoiles?|évaluations|\d\s*(avis|ratings)/i.test(i.texte) ? 3 : i.sous === "Prix observés" ? 2 : i.sous === "Concurrents directs" ? 1 : 0) : 0;
      out.push({ nom, texte: i.texte, chiffre, source: copie ? "contenu copié d'Amazon" : ds[0]?.genre === "site" ? ds[0].titre.split(" · ")[0] : ds[0]?.titre ?? "rapport" });
    }
  }
  // Deux modèles de la même marque (« rabbitgoo No-Pull », « rabbitgoo grande taille ») : le nom de la marque.
  const tete = (n) => n.split(/\s+/)[0];
  const cle = (n) => mots(tete(n)).join("");
  return out.map((x) => {
    const k = cle(x.nom);
    return k.length >= 5 && !communs.has(k) && out.some((y) => y.nom !== x.nom && cle(y.nom) === k) ? { ...x, nom: tete(x.nom) } : x;
  });
}
export const vuSurAmazon = (c) => c.avis.some((v) => v.amazon || (/\bamazon\b/i.test(v.note ?? "") && !PAS_SUR.test(v.note)));
// Une remarque par marque et par source : celle qui donne des chiffres d'abord.
export function concurrentsAmazon(infos, documents, produit) {
  const out = [];
  for (const m of marquesAmazon(infos, documents, produit).sort((a, b) => b.chiffre - a.chiffre))
    if (!out.some((o) => memeMarque(o.nom, m.nom) && o.source === `Amazon · ${m.source}`)) out.push({ nom: m.nom, site: "", note: m.texte, source: `Amazon · ${m.source}`, amazon: true });
  return out;
}
