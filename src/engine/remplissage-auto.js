// Remplissage automatique des Fondations (refonte des projets, 2026-12-03).
// Après une passe « Préparer » (1 à 3 options par champ), la MEILLEURE option
// (la première) est écrite dans chaque case VIDE ; sa proposition passe à l'état
// « prérempli » (PAS « accepté » : avis ChatGPT, seule une action de
// l'utilisateur accepte ; « Retirer » enlève le texte s'il n'a pas été corrigé). Les autres options restent « proposées » :
// ce sont les alternatives. Sans dépendance du navigateur, sans appel IA.
//
// Règles : une case déjà écrite n'est jamais remplacée ; rien n'est inventé (le
// texte est celui de l'agent, [MANQUE] compris) ; le mécanisme et les angles ne
// sont jamais choisis à la place de l'utilisateur.

import { liensFournisseurs } from "./fournisseurs.js";
import { champCouvert } from "./offre-unique.js";

export const CHOIX_BRIEF_AUTO = { conscience: ["inconscient", "probleme", "solution", "produit", "pret"], trafic: ["pub-froide", "recherche", "retargeting", "email", "boutique", "influence"], typePage: ["advertorial", "listicle", "comparatif", "landing", "offre", "produit", "accueil"], langue: ["fr", "en"] };
const vide = (v) => v == null || String(v).trim() === "";
const LISTES = new Set(["avatars", "douleurs", "mots", "objections"]);

function message(m) {
  m = m ?? {};
  const objections = [...(m.objections ?? [])].map((o) => (typeof o === "string" ? { objection: o, reponse: "" } : { objection: o?.objection ?? "", reponse: o?.reponse ?? "" }));
  while (objections.length < 3) objections.push({ objection: "", reponse: "" });
  const preuves = [...(m.preuves ?? [])];
  while (preuves.length < 3) preuves.push("");
  return { ...m, promesse: m.promesse ?? "", mecanisme: m.mecanisme ?? "", preuves: preuves.slice(0, 3), objections: objections.slice(0, 3), variantes: Array.isArray(m.variantes) ? m.variantes : [] };
}
export const fusionVides = (cur, prop) => {
  if (cur == null) return prop;
  if (Array.isArray(cur)) return cur.length ? cur : prop;
  if (typeof cur === "object" && prop && typeof prop === "object") {
    const out = { ...cur };
    for (const [k, v] of Object.entries(prop)) out[k] = fusionVides(cur[k], v);
    return out;
  }
  return vide(cur) ? prop : cur;
};

// pj : le projet (muté en place). Retourne { rempli: [champs], alternatives: n }.
export function remplirAuto(pj, { le = new Date().toISOString() } = {}) {
  pj.fondations = pj.fondations ?? {};
  const f = pj.fondations;
  const rep = (f.reponses = f.reponses ?? {});
  const l = rep.brouillonsAgents ?? [];
  const rempli = [];
  // Propositions des préparations, par champ, dans leur ordre (la 1re = la meilleure).
  const parChamp = new Map();
  for (const b of l) {
    if (b.statut !== "proposé" || b.origine?.type !== "preparer") continue;
    if (!parChamp.has(b.champ)) parChamp.set(b.champ, []);
    parChamp.get(b.champ).push(b);
  }
  const accepte = (b, extra = {}) => Object.assign(b, { statut: "prérempli", ajoute: String(b.texte ?? "").trim(), auto: true, prerempliLe: le, ...extra });
  for (const [champ, options] of parChamp) {
    const [zone, k] = champ.includes(".") ? champ.split(".") : ["reponses", champ];
    const b = options[0];
    const texte = String(b.texte ?? "").trim();
    if (champ === "offreFiche") {
      if (!pj.offreFiche?.packs?.length && b.valeur && typeof b.valeur === "object") {
        accepte(b, { ajoute: undefined, ficheAvant: pj.offreFiche ?? null });
        pj.offreFiche = fusionVides(pj.offreFiche ?? null, b.valeur);
        rempli.push(champ);
      }
      continue;
    }
    if (!texte) continue;
    if (zone === "reponses") {
      if (vide(rep[k])) (rep[k] = texte), accepte(b), rempli.push(champ);
    } else if (zone === "offre") {
      pj.offre = pj.offre && typeof pj.offre === "object" ? pj.offre : {};
      if (vide(pj.offre[k])) (pj.offre[k] = texte), accepte(b), rempli.push(champ);
    } else if (zone === "brief") {
      f.brief = f.brief ?? {};
      const v = CHOIX_BRIEF_AUTO[k] ? CHOIX_BRIEF_AUTO[k].find((x) => texte.toLowerCase().includes(x)) : texte;
      if (v && vide(f.brief[k])) (f.brief[k] = v), accepte(b, { briefAvant: "" }), rempli.push(champ);
    } else if (zone === "message") {
      const m = message(f.message);
      if (k === "objection") {
        // Les cases d'objection vides reçoivent les options dans l'ordre.
        let n = 0;
        for (const o of options) {
          const i = m.objections.findIndex((x) => !String(x.objection).trim());
          if (i < 0) break;
          const [obj, r] = String(o.texte).replace(/^\s*objection\s*:\s*/i, "").split(/\s*(?:→|->|\bR[ée]ponse\s*:)\s*/i);
          m.objections[i] = { objection: (obj ?? o.texte).trim(), reponse: (r ?? "").trim() };
          accepte(o);
          n++;
        }
        if (n) (f.message = m), rempli.push(champ);
      } else if (k === "promesse") {
        // 1re option = promesse ; les autres deviennent des variantes à tester (jamais la promesse officielle).
        if (vide(m.promesse)) {
          m.promesse = texte;
          accepte(b);
          for (const o of options.slice(1)) if (String(o.texte).trim() && !m.variantes.includes(String(o.texte).trim())) m.variantes.push(String(o.texte).trim()), accepte(o);
          f.message = m;
          rempli.push(champ);
        }
      } else if (k === "mecanisme") {
        if (vide(m.mecanisme)) (m.mecanisme = texte), accepte(b), (f.message = m), rempli.push(champ);
      }
    } else if (zone === "resultats") {
      const r = (f.resultats = f.resultats ?? {});
      if (k === "promesse") {
        if (vide(r.promesse)) (r.promesse = texte), accepte(b), rempli.push(champ);
      } else if (LISTES.has(k)) {
        // Listes (avatars, douleurs, mots, objections) : chaque option est un élément.
        const cur = Array.isArray(r[k]) ? r[k] : [];
        if (!cur.length) {
          const vus = new Set();
          for (const o of options) {
            const t = String(o.texte).trim();
            if (!t || vus.has(t)) continue;
            vus.add(t);
            accepte(o);
          }
          r[k] = [...vus];
          rempli.push(champ);
        }
      }
    }
  }
  const alternatives = l.filter((b) => b.statut === "proposé" && b.origine?.type === "preparer").length;
  return { rempli, alternatives };
}

// Champs du projet remplis par l'IA et jamais validés. 2026-12-12.
// Avis ChatGPT (2026-12-17) : retoucher un texte n'est PAS le valider ; la case
// reste « à valider » jusqu'au bouton Valider (statut « accepté »).
export function nonValides(p) {
  const f = p?.fondations ?? {};
  const lieu = { reponses: f.reponses, offre: p?.offre, brief: f.brief, message: f.message, resultats: f.resultats };
  const out = new Set();
  for (const b of f.reponses?.brouillonsAgents ?? []) {
    if (b?.statut !== "prérempli" || !b.champ || champCouvert(p, b.champ)) continue;
    if (b.champ === "offreFiche") {
      if (p.offreFiche) out.add("offreFiche");
      continue;
    }
    const [zone, k] = b.champ.includes(".") ? b.champ.split(".") : ["reponses", b.champ];
    const v = zone === "message" && k === "objection" ? lieu.message?.objections : lieu[zone]?.[k];
    if (vide(v)) continue;
    out.add(b.champ);
    continue;
    const texte = String(b.ajoute ?? b.texte ?? "").trim();
    const actuel = typeof v === "string" ? v : JSON.stringify(v);
    const debut = (k === "objection" ? texte.replace(/^\s*objection\s*:\s*/i, "").split(/\s*(?:→|->)\s*/)[0] : texte).slice(0, 60);
    if (zone === "brief" && CHOIX_BRIEF_AUTO[k] ? texte.toLowerCase().includes(String(v).toLowerCase()) : actuel.includes(typeof v === "string" ? texte : JSON.stringify(debut).slice(1, -1))) out.add(b.champ);
  }
  return [...out];
}
// Cases préremplies par l'IA, pas encore validées par l'utilisateur.
// Avec le projet : sans les vieux textes d'offre déjà écrits ailleurs.
export const aValider = (brouillons, projet = null) => (brouillons ?? []).filter((b) => b.statut === "prérempli" && !(projet && champCouvert(projet, b.champ)));
// « Valider la sélection » : seules les propositions cochées deviennent « acceptées ».
export function validerSelection(brouillons, ids, le = new Date().toISOString()) {
  const sel = new Set(ids ?? []);
  return (brouillons ?? []).map((b) => (b.statut === "prérempli" && sel.has(b.id) ? { ...b, statut: "accepté", decideLe: le, valideLe: le } : b));
}

// « Prêt pour un projet ? » : ce que la fiche contient déjà, et ce qui manque.
//   x : produit sauvegardé ; c : son produit de la grille (ou null) ; v : sa validation.
export function pretPourProjet(x, c = null, v = null) {
  const l = [];
  const p = (cle, ok, texte, action = null) => l.push({ cle, ok: Boolean(ok), texte, action });
  const fourn = Object.keys(liensFournisseurs(x)).length;
  p("cout", x?.teemdropInfo || fourn, x?.teemdropInfo ? "Coût fournisseur connu" : fourn ? "Lien fournisseur présent, coût à relever" : "Aucun lien fournisseur (Teemdrop, CJ ou Alibaba)", "fournisseur");
  p("prix", x?.prix, x?.prix ? `Prix vu : ${x.prix}` : "Aucun prix vu chez un concurrent");
  const nbAvis = (c?.analyses ?? []).filter((a) => a.verdict).length;
  p("agents", nbAvis || v?.statut === "terminée", nbAvis ? `${nbAvis} avis d'agents` : "Pas encore validé par les agents", c ? "valider" : null);
  p("clients", (c?.collages ?? []).length, (c?.collages ?? []).length ? `${c.collages.length} collage(s) d'avis clients` : "Aucun avis client collé (Amazon et Reddit refusent l'IA : à coller toi-même)", c ? "coller" : null);
  p("recherche", x?.recherche && String(x.recherche).length > 400, x?.recherche && String(x.recherche).length > 400 ? "Recherche détaillée présente" : "Peu de recherche sur ce produit");
  const manque = l.filter((y) => !y.ok);
  return { points: l, manque: manque.length, pret: manque.length <= 1 };
}
