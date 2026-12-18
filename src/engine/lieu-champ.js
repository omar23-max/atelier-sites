// Où vit chaque case du projet (2026-12-16) : page du menu de gauche, onglet de
// la page, et numéro d'étape des Fondations. Une seule table pour le menu, les
// onglets, Décisions IA et les compteurs « à valider ».
import { aValider } from "./remplissage-auto.js";
import { candidatsAvatars } from "./avatars-projet.js";

const ETAPE = { produit: 0, recherche: 1, message: 2, angles: 3 };
export function lieuDuChamp(champ = "") {
  const c = String(champ ?? "");
  const [zone, k] = c.includes(".") ? c.split(".") : ["reponses", c];
  const l = (page, onglet) => ({ page, onglet, etape: ETAPE[page] });
  if (zone === "brief") return l("angles", "brief");
  if (c === "offreFiche") return l("message", "offre");
  if (zone === "offre") return l("message", "offre");
  if (zone === "message") return l("message", "message");
  if (zone === "resultats") return l("recherche", "resultats");
  if (/^(qui|genre|ages|pays)$/.test(k)) return l("recherche", "client");
  if (/^(douleur|echec|essaye|curiosite|aggravation)$/.test(k)) return l("recherche", "probleme");
  if (/^(collecte|liensRecherche)/.test(k)) return l("recherche", "avis");
  if (/^(preuves|interdits)/.test(k)) return l("recherche", "preuves");
  if (k === "sites") return l("produit", "concurrents");
  return l("produit", "produit");
}
// Textes écrits par l'IA et pas encore validés : { page: n } et { "page/onglet": n }.
export function comptesAValider(project) {
  const out = { total: 0 };
  for (const b of aValider(project?.fondations?.reponses?.brouillonsAgents, project)) {
    const { page, onglet } = lieuDuChamp(b.champ);
    out.total++;
    out[page] = (out[page] ?? 0) + 1;
    out[`${page}/${onglet}`] = (out[`${page}/${onglet}`] ?? 0) + 1;
  }
  // Avatars encore à trier (2026-12-17) : comptés sur Clients & preuves → Ce que l'IA a trouvé.
  const av = project ? candidatsAvatars(project).filter((a) => a.statut === "a-trier").length : 0;
  if (av) {
    out.avatars = av;
    out.recherche = (out.recherche ?? 0) + av;
    out["recherche/resultats"] = (out["recherche/resultats"] ?? 0) + av;
  }
  return out;
}
