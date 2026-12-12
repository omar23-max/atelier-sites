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
