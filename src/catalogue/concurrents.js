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

export function regrouperConcurrents(liste, soi = "") {
  const out = [];
  for (const c of liste) {
    const site = String(c.site || "").toLowerCase();
    if (!(c.nom || site) || (soi && (site === soi || String(c.nom).toLowerCase() === soi))) continue;
    const g = out.find((o) => memeMarque(o.nom || o.site, c.nom || c.site) || (site && !PLACES.test(site) && o.avis.some((v) => v.site === site)));
    const avis = { ...c, site };
    if (g) {
      if (!g.avis.some((v) => v.source === avis.source && (v.note || "") === (avis.note || ""))) g.avis.push(avis);
    } else out.push({ nom: c.nom || c.site, avis: [avis] });
  }
  return out.map((g) => {
    // Nom le plus court ; lien vers le site de la marque s'il est connu, sinon la page citée.
    const nom = g.avis.map((v) => v.nom).filter((n) => n && memeMarque(n, g.nom)).sort((a, b) => a.length - b.length)[0] ?? g.nom;
    const avecSite = g.avis.filter((v) => v.site);
    const ref = avecSite.find((v) => v.site.replace(/[^a-z0-9]/g, "").includes(mots(nom).join(""))) ?? avecSite[0];
    const autres = [...new Set(g.avis.map((v) => v.nom).filter((n) => n && !memeMarque(n, nom)))];
    return { nom, site: ref?.site ?? "", lien: ref?.lien ?? "", autres, avis: g.avis };
  });
}
