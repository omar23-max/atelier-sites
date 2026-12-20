// Où va chaque information de la fiche dans le projet (2026-12-20) : UNE page et UN onglet par sorte,
// en lecture depuis le dossier produit (rien n'est recopié). Clé « page/onglet » de onglets-fd.js.
// « recherche/avatars » est dessiné dans la liste des avatars ; « angles/angles » par AnglesRecherche.
import { fichesDuProjet } from "./dossier-produit.js";
import { estReponse, questionDe } from "./questions-fournisseur.js";

export const LIEUX = {
  "produit/produit": { sous: ["Caractéristiques", "Fonctionnement", "Limites et compatibilité", "Vraies variantes", "Autres infos retenues", "Conditions", "Infos manquantes", "Verdicts des agents", "Risques"], volets: [] },
  "produit/concurrents": { sous: ["Concurrents directs", "Substituts", "Chiffres de la boutique", "Demande et tendance", "Pays", "Produits cités à trier"], volets: ["concurrents", "boutiques", "saturation"] },
  "produit/marge": { sous: ["Marge et coûts", "Fournisseur et coût", "CPA et AOV"], volets: [] },
  "recherche/avatars": { sous: ["Avatars"], volets: ["avatar"] },
  "recherche/resultats": { sous: ["Frustrations", "Résultat recherché", "Objections", "Verbatims clients"], volets: [] },
  "recherche/avis": { sous: ["Avis rapportés"], volets: ["amazon", "reddit", "liens"] },
  "message/offre": { sous: ["Offre proposée et bundle", "Offres observées", "Accessoires et consommables", "Prix conseillé", "Prix observés", "Livraison, retours, SAV"], volets: ["offre"] },
  "message/message": { sous: ["Positionnement", "Affirmations à éviter", "Conformité (Meta, Canada/US)"], volets: [] },
  "angles/angles": { sous: ["Angles proposés", "Angles observés (pubs)", "Angles à éviter", "Prompts prêts"], volets: ["angles", "prompts", "eviter"] },
  "angles/brief": { sous: ["Première pub", "Structure de page / funnel", "Plan de lancement", "KPI et règles d'arrêt"], volets: [] },
};
export const NOMS_VOLETS = { angles: "Angles et accroches", avatar: "La personne visée et son problème", prompts: "Prompts et créas à produire", eviter: "À éviter", offre: "Positionnement et offre", concurrents: "Concurrents et prix", boutiques: "Boutiques et annonceurs repérés", saturation: "Saturation et place à prendre", amazon: "Sur Amazon", reddit: "Sur Reddit", liens: "Discussions Reddit à ouvrir" };

// Sorte inconnue (nouveau classement) : par rubrique, jamais perdue.
const PAR_RUBRIQUE = { "Clients et problème": "recherche/resultats", "Marché et alternatives": "produit/concurrents", "Offre et message": "message/offre", "Économie et risques": "produit/marge", "Angles et brief créatif": "angles/brief", "Pages et lancement": "angles/brief" };
const PLACE = new Map(Object.entries(LIEUX).flatMap(([k, l]) => l.sous.map((s) => [s, k])));
export const lieuInfo = (i) => PLACE.get(i.sous) ?? PAR_RUBRIQUE[i.rubrique] ?? "produit/produit";

const ligne = (i) => ({ texte: i.texte, extrait: i.extrait ?? "", aVerifier: Boolean(i.aVerifier), source: [i.docs?.[0]?.titre || i.origine, i.sujet && `sur : ${i.sujet}`].filter(Boolean).join(" · ") });
// { infos: [{ sous, l }], volets: [{ cle, nom, l: [{ agent, le, fichier, ancien, texte }] }], nb }
export function trouveIci(projet, lieu) {
  const infos = new Map();
  const volets = new Map(LIEUX[lieu].volets.map((v) => [v, []]));
  const REPONSES = "Réponses du fournisseur et ton essai";
  for (const d of fichesDuProjet(projet?.dossier)) {
    for (const i of d.infos ?? []) if (estReponse(i) && questionDe(i)?.lieu === lieu) infos.set(REPONSES, [...(infos.get(REPONSES) ?? []), { texte: `${i.libelle} : ${i.valeur}`, extrait: "", aVerifier: false, source: i.source }]);
    for (const i of d.infosFiche ?? []) {
      if (!i.texte || i.autreProduit || lieuInfo(i) !== lieu) continue;
      infos.set(i.sous, [...(infos.get(i.sous) ?? []), ligne(i)]);
    }
    for (const p of d.complements?.passages ?? []) for (const v of volets.keys()) if (p[v]) volets.get(v).push({ agent: p.agent, le: p.le, fichier: p.fichier, ancien: p.ancien, texte: p[v] });
  }
  const rang = (s) => s === REPONSES ? -1 : (LIEUX[lieu].sous.indexOf(s) + 100) % 100;
  const li = [...infos].map(([sous, l]) => ({ sous, l })).sort((a, b) => rang(a.sous) - rang(b.sous));
  const lv = [...volets].filter(([, l]) => l.length).map(([cle, l]) => ({ cle, nom: NOMS_VOLETS[cle], l: l.sort((a, b) => (a.ancien ? 1 : 0) - (b.ancien ? 1 : 0)) }));
  return { infos: li, volets: lv, nb: li.reduce((n, x) => n + x.l.length, 0) + lv.reduce((n, x) => n + x.l.length, 0) };
}

// Passages des agents pour l'IA : la place partagée entre les plus récents, paragraphes entiers.
export function passagesTexte(projet, volets, place) {
  const l = fichesDuProjet(projet?.dossier).flatMap((d) => d.complements?.passages ?? []).filter((p) => !p.ancien).map((p) => ({ p, t: volets.map((v) => p[v]).filter(Boolean).join("\n\n") })).filter((x) => x.t).sort((a, b) => a.t.length - b.t.length);
  let reste = place;
  const out = [];
  l.forEach(({ p, t }, n) => {
    const part = Math.floor(reste / (l.length - n));
    const pris = [];
    let taille = 0;
    for (const b of t.split(/\n\s*\n/)) {
      if (taille + b.length + 2 > part) break;
      pris.push(b);
      taille += b.length + 2;
    }
    if (!pris.length) return;
    out.push(`Proposés par ${p.agent} (${String(p.le ?? "").slice(0, 10)}) :\n${pris.join("\n\n")}`);
    reste -= taille;
  });
  return out.join("\n\n");
}
