// Compteur de coûts (lot 1 du plan, 2026-11-25).
// Chaque appel du serveur vers un service payant (OpenAI, Gemini, Anthropic,
// WinningHunter) est noté avec sa consommation (tokens, appels) et imputé au
// projet, au produit de la grille ou à la recherche qui l'a déclenché.
// Le contexte (projet, page, produit) suit la requête de l'atelier, y compris
// dans les tâches de fond qu'elle lance (AsyncLocalStorage).
//   couts/<clé>.jsonl  (une ligne par appel)
//   couts/prix.json    { "<modèle>": { entree, sortie } } en $ par million de tokens (saisis par l'utilisateur)
//   couts/budgets.json { "<clé>": dollars }
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { ServiceBloque, appelPour, entetesInternes, nomPersonne, plafondMois } from "./comptes.mjs";

export const ctxCout = new AsyncLocalStorage();
const ID = /^[a-z0-9][a-z0-9-]{0,90}$/;
const CAND = /^[pms]-[a-z0-9-]{1,90}$/; // grille (p-, m-) ou fiche sauvegardée (s-, 2026-12-12)

// Début d'une requête de l'atelier : ce que l'adresse dit déjà.
export function debutCout(req, parts) {
  const u = new URL(req.url ?? "/", "http://x");
  const st = { route: parts.slice(0, 2).join("/"), qui: req.atlQui === "reda" ? "reda" : "omar" };
  for (const k of ["projet", "page", "candidat"]) {
    const v = u.searchParams.get(k);
    if (v && (k === "candidat" ? CAND : ID).test(v)) st[k] = v;
  }
  if (["validation", "publicites", "brouillons", "fondations-video", "preparer", "coordinateur"].includes(parts[0]) && ID.test(parts[1] ?? "")) st.projet = st.projet ?? parts[1];
  // Relevés de pubs, angles (Gemini), « Décortiquer avec Claude » : le produit est dans l'adresse.
  if (parts[0] === "candidats" && ["pubs", "decortiquer"].includes(parts[1]) && CAND.test(parts[2] ?? "")) st.candidat = st.candidat ?? parts[2];
  if (parts[0] === "recherche" && ID.test(parts[1] ?? "")) st.recherche = parts[1];
  return st;
}
// Précise le contexte en cours (premier renseigné gardé).
export function attribuer(p = {}) {
  const s = ctxCout.getStore();
  if (!s) return;
  for (const [k, v] of Object.entries(p)) if (v && typeof v === "string" && !s[k] && (k === "candidat" ? CAND : ID).test(v)) s[k] = v;
}
// Corps d'une requête (readBody) : projet, page, produit suivi.
export function attribuerCorps(b) {
  if (!b || typeof b !== "object") return;
  attribuer({ projet: b.projet, page: b.page, candidat: b.candidat || b.suivi || (CAND.test(String(b.id ?? "")) ? b.id : undefined) || b.cid || b.sid });
}

const FOURNISSEURS = [
  [/(^|\.)api\.openai\.com$/, "openai"],
  [/(^|\.)generativelanguage\.googleapis\.com$/, "gemini"],
  [/(^|\.)api\.anthropic\.com$/, "anthropic"],
  [/(^|\.)app\.winninghunter\.com$/, "winninghunter"],
];
let racine = null;
let installe = false;
export function installerCompteur(root) {
  racine = root;
  if (installe) return;
  installe = true;
  const vrai = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url ?? String(input);
    let host = "";
    try {
      host = new URL(url).hostname;
    } catch {}
    const f = FOURNISSEURS.find(([re]) => re.test(host))?.[1];
    const quiAppelle = ctxCout.getStore()?.qui ?? "omar";
    // L'atelier s'appelle lui-même (validation) : la personne suit la demande.
    if (!f && quiAppelle !== "omar" && /^http:\/\/127\.0\.0\.1:/.test(url) && Number(new URL(url).port) === Number(process.env.PORT ?? 5180)) {
      const headers = new Headers(init.headers ?? {});
      for (const [k, v] of Object.entries(entetesInternes(quiAppelle))) headers.set(k, v);
      return vrai(input, { ...init, headers });
    }
    if (!f) return vrai(input, init);
    // Atelier à deux (2026-12-23) : la clé de la personne connectée, ou refus si le service est bloqué pour elle.
    if (quiAppelle !== "omar") {
      const appel = appelPour(quiAppelle, f, url, init);
      input = appel.url;
      init = appel.init;
    }
    // Plafond (2026-11-26) : contrôle AVANT l'appel, côté serveur. Les appels en
    // cours de la même clé sont réservés (montant prudent par appel).
    const st = { ...(ctxCout.getStore() ?? {}) };
    const cleAppel = await cleDe(st).catch(() => "general");
    // Audit F02 (2026-11-30) : la réserve est posée AVANT le contrôle (deux
    // appels simultanés se voient l'un l'autre) et gardée jusqu'à ce que le
    // coût réel soit écrit dans le journal (avant : rendue dès les en-têtes).
    const reserve = reserveDe(f, url, init?.body);
    engages.set(cleAppel, (engages.get(cleAppel) ?? 0) + reserve);
    engages.set(`qui:${quiAppelle}`, (engages.get(`qui:${quiAppelle}`) ?? 0) + reserve);
    let libere = false;
    const liberer = () => {
      if (libere) return;
      libere = true;
      engages.set(cleAppel, Math.max(0, (engages.get(cleAppel) ?? 0) - reserve));
      engages.set(`qui:${quiAppelle}`, Math.max(0, (engages.get(`qui:${quiAppelle}`) ?? 0) - reserve));
    };
    let res;
    try {
      await garde(cleAppel, reserve);
      if (f !== "winninghunter") await gardePersonne(quiAppelle);
      res = await vrai(input, init);
    } catch (e) {
      liberer();
      throw e;
    }
    // Audit Gemini 1.2 (2026-11-30) : images OpenAI envoyées en FormData → le
    // modèle est lu dans le formulaire (avant : retombait sur « openai »).
    let corps = typeof init?.body === "string" ? init.body : "";
    if (!corps && typeof FormData !== "undefined" && init?.body instanceof FormData) corps = JSON.stringify({ model: String(init.body.get("model") ?? "") || undefined, formulaire: true });
    if (f === "winninghunter") {
      noter(st, f, url, corps, res.status, "")
        .catch(() => {})
        .finally(liberer);
      return res;
    }
    // Lecture de la réponse en arrière-plan, sur une copie (la vraie reste intacte).
    res
      .clone()
      .text()
      .then((t) => noter(st, f, url, corps, res.status, t))
      .catch(() => {})
      .finally(liberer);
    return res;
  };
}

// ---- Plafond de dépense par projet / produit (couts/budgets.json) ----
// Montant réservé pendant un appel (on ne connaît son coût qu'après) : prudent
// pour GPT-5.5 avec recherche web, plus petit pour les images.
const RESERVE = { openai: 0.5, anthropic: 0.5, gemini: 0.15, winninghunter: 0 };
// Vidéo Gemini Omni (2026-12-24) : facturée à la seconde, selon la qualité
// (jetons par seconde et 12 $ le million : page de tarifs de Google).
const OMNI_JETONS = { "360p": 1931, "720p": 5792, "1080p": 8688, "4k": 17376 };
function jetonsOmni(url, corps) {
  if (!/\/interactions(\?|$)/.test(url) || typeof corps !== "string") return 0;
  const f = corps.slice(corps.lastIndexOf('"response_format"')); // à la fin : le début peut porter des images
  const s = Number(/"duration":"(\d+)s"/.exec(f)?.[1] ?? 10);
  return s * (OMNI_JETONS[/"resolution":"(\w+)"/.exec(f)?.[1]] ?? OMNI_JETONS["720p"]);
}
const reserveDe = (f, url, corps) => (f === "gemini" && (jetonsOmni(url, corps) * 12) / 1e6) || (RESERVE[f] ?? 0);
const engages = new Map(); // clé → dollars réservés par les appels en cours
const depenses = new Map(); // clé → { dollars, sansPrix, le } (cache court)
export class BudgetAtteint extends Error {}
async function depenseDe(cle) {
  const c = depenses.get(cle);
  if (c && Date.now() - c.le < 15000) return c;
  const r = await resumeCouts(racine, cle);
  const v = { dollars: r.total.dollars, estime: r.total.estime, appelsInconnus: r.total.appelsInconnus, sansPrix: r.total.sansPrix, le: Date.now() };
  depenses.set(cle, v);
  return v;
}
// Plafond par défaut des projets (2026-11-26, choix de l'utilisateur : 5 $),
// réglable dans couts/budgets.json (« _defautProjet »). Un plafond propre au projet passe avant.
const DEFAUT_PROJET = 5;
const plafondDe = (budgets, cle) => budgets[cle] ?? (cle.startsWith("projet-") ? budgets._defautProjet ?? DEFAUT_PROJET : null);
async function garde(cle, reserve) {
  if (!racine) return;
  const budgets = await lireJson(join(racine, "couts", "budgets.json"), {});
  const plafond = plafondDe(budgets, cle);
  if (plafond == null) return;
  const { dollars, estime = 0, appelsInconnus = 0 } = await depenseDe(cle);
  // La réserve de CET appel est déjà comprise dans « engages » (posée avant).
  const engage = engages.get(cle) ?? 0;
  if (dollars + estime + engage > plafond) {
    const qui = cle.startsWith("projet-") ? "ce projet" : cle.startsWith("produit-") ? "ce produit" : "cette partie de l'atelier";
    const autre = engage - reserve;
    throw new BudgetAtteint(`Plafond de dépense atteint pour ${qui} : ≈ ${dollars.toFixed(2)} $ dépensés${estime ? ` + ≈ ${estime.toFixed(2)} $ estimés pour ${appelsInconnus} appel(s) sans tarif connu` : ""}${autre > 0.001 ? ` + ${autre.toFixed(2)} $ en cours` : ""} sur ${plafond} $. Rien n'a été facturé pour cette demande. Pour continuer, augmente le plafond ou saisis les tarifs manquants (panneau « Dépense IA »).`);
  }
}
// ---- Dépense du mois par personne (2026-12-23) ----
// Lignes sans « qui » (avant l'atelier à deux) = Omar. Un appel sans tarif
// connu compte pour le montant prudent réservé (RESERVE), comme pour les projets.
let mois = { cle: "", par: null };
const moisActuel = () => new Date().toISOString().slice(0, 7);
function dollarsLigne(l, prix) {
  if (l.fournisseur === "winninghunter" || ((l.statut ?? 200) >= 400 && !l.entree && !l.sortie)) return 0;
  const p = prix[l.modele] ?? {};
  if ((l.entree || l.sortie) && (!l.entree || p.entree != null) && (!l.sortie || p.sortie != null)) return ((l.entree ?? 0) * (p.entree ?? 0) + (l.sortie ?? 0) * (p.sortie ?? 0)) / 1e6;
  return l.entree || l.sortie || l.inconnu ? (RESERVE[l.fournisseur] ?? 0) : 0;
}
function lireMois() {
  const cle = moisActuel();
  if (mois.cle === cle && mois.par) return mois.par;
  const par = (async () => {
    const t = {};
    const prix = await lireJson(join(racine, "couts", "prix.json"), {});
    const dir = join(racine, "couts");
    for (const f of existsSync(dir) ? (await readdir(dir)).filter((x) => x.endsWith(".jsonl")) : [])
      for (const l of await lignes(racine, f.slice(0, -6))) if (String(l.le).startsWith(cle)) cumuler(t, l, prix);
    return t;
  })();
  mois = { cle, par };
  par.catch(() => (mois = { cle: "", par: null }));
  return par;
}
function cumuler(t, l, prix) {
  const p = (t[l.qui ?? "omar"] ??= { dollars: 0, appels: 0, wh: 0 });
  p.dollars += dollarsLigne(l, prix);
  p.appels++;
  p.wh += l.fournisseur === "winninghunter" || l.appelsWh ? (l.appelsWh ?? 0) : 0;
}
// La ligne vient d'être écrite : relue avec le reste si le mois n'était pas encore chargé.
async function ajouterAuMois(l) {
  if (mois.cle !== moisActuel() || !mois.par) return;
  cumuler(await mois.par, l, await lireJson(join(racine, "couts", "prix.json"), {}));
}
export async function depenseMois(qui) {
  if (!racine) return { dollars: 0, appels: 0, wh: 0 };
  const t = (await lireMois())[qui] ?? { dollars: 0, appels: 0, wh: 0 };
  return { ...t, dollars: Math.round(t.dollars * 100) / 100 };
}
async function gardePersonne(qui) {
  const plafond = plafondMois(qui);
  if (plafond == null) return;
  const { dollars } = await depenseMois(qui);
  if (dollars + (engages.get(`qui:${qui}`) ?? 0) > plafond) throw new BudgetAtteint(`Plafond du mois atteint pour ${nomPersonne(qui)} : ≈ ${dollars.toFixed(2)} $ dépensés sur ${plafond} $. Omar peut le changer dans Catalogue › Comptes.`);
}
// Appel fait par un programme à part (analyse vidéo) : contrôlé avant, noté comme coût estimé.
export async function noterProgramme(fournisseur, modele) {
  const st = { ...(ctxCout.getStore() ?? {}) };
  await gardePersonne(st.qui ?? "omar");
  await noter(st, fournisseur, `https://programme/models/${modele}`, JSON.stringify({ model: modele }), 200, "");
}
// Recherches WinningHunter faites par un agent Claude (hors de fetch) : comptées, sans dollars.
export async function noterAppelsWh(n) {
  if (!racine || !(n > 0)) return;
  const st = { ...(ctxCout.getStore() ?? {}) };
  const ligne = { le: new Date().toISOString(), qui: st.qui ?? "omar", fournisseur: "winninghunter", modele: "winninghunter", route: st.route ?? "", statut: 200, entree: 0, sortie: 0, appelsWh: n };
  const cle = await cleDe(st);
  if (cle !== "general") ligne.cle = cle;
  await mkdir(join(racine, "couts"), { recursive: true });
  await appendFile(join(racine, "couts", `${cle}.jsonl`), JSON.stringify(ligne) + "\n");
  await ajouterAuMois(ligne);
  depenses.clear();
}
export { ServiceBloque };

// Pour le chef de projet et les écrans : dépense qui compte dans le plafond
// (connue + estimation prudente des appels sans tarif).
export async function depensePlafond(root, cle) {
  const r = await resumeCouts(root, cle);
  return { ...r, compte: Math.round((r.total.dollars + r.total.estime) * 100) / 100 };
}

function nombre(t, cle) {
  let n = 0;
  for (const m of String(t).matchAll(new RegExp(`"${cle}"\\s*:\\s*(\\d+)`, "g"))) n = Math.max(n, Number(m[1]));
  return n;
}
async function noter(st, fournisseur, url, corps, statut, texte) {
  if (!racine) return;
  let modele = "";
  try {
    modele = JSON.parse(corps).model ?? "";
  } catch {}
  if (!modele) modele = /models\/([^:/?]+)/.exec(url)?.[1] ?? fournisseur;
  const ligne = { le: new Date().toISOString(), qui: st.qui ?? "omar", fournisseur, modele, route: st.route ?? "", statut, entree: 0, sortie: 0, appelsWh: 0 };
  if (fournisseur === "openai") {
    let b = null;
    try {
      b = JSON.parse(texte);
    } catch {}
    if (b?.usage) {
      // Champs officiels : usage.input_tokens / output_tokens (responses) ou prompt / completion (chat).
      ligne.entree = b.usage.input_tokens ?? b.usage.prompt_tokens ?? 0;
      ligne.sortie = b.usage.output_tokens ?? b.usage.completion_tokens ?? 0;
      // Appels d'outils WinningHunter : un par identifiant.
      ligne.appelsWh = new Set((b.output ?? []).filter((o) => o.type === "mcp_call" && (!o.server_label || o.server_label === "winninghunter")).map((o, i) => o.id ?? i)).size;
    } else {
      ligne.entree = nombre(texte, "input_tokens") || nombre(texte, "prompt_tokens");
      ligne.sortie = nombre(texte, "output_tokens") || nombre(texte, "completion_tokens");
      ligne.inconnu = !ligne.entree && !ligne.sortie;
    }
  } else if (fournisseur === "gemini") {
    ligne.entree = nombre(texte, "promptTokenCount") || nombre(texte, "total_input_tokens");
    // La réflexion est facturée avec la sortie (sauf images : tarif du texte, bien plus bas, négligé).
    ligne.sortie = nombre(texte, "candidatesTokenCount") + (/image/.test(modele) ? 0 : nombre(texte, "thoughtsTokenCount")) || nombre(texte, "total_output_tokens") + nombre(texte, "total_thought_tokens");
    // Vidéo rendue sans consommation lisible : calculée avec sa durée et sa qualité.
    if (!ligne.sortie && statut < 400 && /"type"\s*:\s*"video"/.test(texte)) ligne.sortie = jetonsOmni(url, corps);
  } else if (fournisseur === "anthropic") {
    ligne.entree = nombre(texte, "input_tokens");
    ligne.sortie = nombre(texte, "output_tokens");
  } else if (fournisseur === "winninghunter") {
    // MCP : seuls les appels d'outils comptent ; API REST : chaque appel.
    if (/\/mcp/.test(url) && !/"tools\/call"/.test(corps)) return;
    ligne.appelsWh = 1;
  }
  if (statut >= 400 && !ligne.entree && !ligne.sortie && !ligne.appelsWh) return;
  // Audit F01 (2026-11-30) : un lancement (requête avec un corps) qui ne dit
  // pas ce qu'il a consommé (vidéo, image…) = coût inconnu, jamais zéro. Les
  // simples vérifications d'avancement (sans corps) ne coûtent rien.
  if (fournisseur !== "winninghunter" && !ligne.entree && !ligne.sortie && corps) ligne.inconnu = true;
  const cle = await cleDe(st);
  if (cle !== "general") ligne.cle = cle;
  const dir = join(racine, "couts");
  await mkdir(dir, { recursive: true });
  await appendFile(join(dir, `${cle}.jsonl`), JSON.stringify(ligne) + "\n");
  await ajouterAuMois(ligne);
  depenses.delete(cle);
  // Un produit lancé compte aussi dans son projet : on vide tout le cache (petit).
  if (cle.startsWith("produit-")) depenses.clear();
}
// À qui imputer : projet (ou projet de la page), sinon produit de la grille, sinon recherche.
async function cleDe(st) {
  if (st.projet) return `projet-${st.projet}`;
  if (st.page) {
    try {
      const p = JSON.parse(await readFile(join(racine, "pages", `${st.page}.json`), "utf8")).root?.props?.projet;
      if (p && ID.test(p)) return `projet-${p}`;
    } catch {}
    if (/^projet-/.test(st.page)) return st.page;
  }
  if (st.candidat) return `produit-${st.candidat}`;
  if (st.recherche) return "recherche";
  return "general";
}

// ---- Lecture : totaux pour un projet (avec les produits lancés dedans), un produit, la recherche ----
async function lignes(root, cle) {
  const f = join(root, "couts", `${cle}.jsonl`);
  if (!existsSync(f)) return [];
  return (await readFile(f, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
const lireJson = async (f, d) => {
  try {
    return JSON.parse(await readFile(f, "utf8"));
  } catch {
    return d;
  }
};
// Audit Gemini 1.4 (2026-11-30) : quels produits de la grille sont lancés dans
// quel projet. Avant, chaque contrôle de plafond relisait toute la grille
// (jusqu'à 15 fichiers d'agents). Gardé 60 s, et oublié dès qu'un produit est
// lancé (candidats.mjs appelle oublierLances).
let lances = { le: 0, root: null, par: new Map() };
export function oublierLances() {
  lances = { le: 0, root: null, par: new Map() };
  depenses.clear();
}
async function produitsLances(root, projet) {
  if (lances.root !== root || Date.now() - lances.le > 60000) {
    const { listerCandidats } = await import("./candidats.mjs");
    const par = new Map();
    for (const c of await listerCandidats(root).catch(() => [])) if (c.lance) par.set(c.lance, [...(par.get(c.lance) ?? []), c.id]);
    lances = { le: Date.now(), root, par };
  }
  return lances.par.get(projet) ?? [];
}
// Fiche sauvegardée et produit de la grille reliés : leurs dépenses se lisent ensemble.
async function fichesDe(root, garder) {
  const e = await lireJson(join(root, "agents", "omar-winninghunter", "_candidats.json"), {});
  return (e.sauvegardes ?? []).filter((s) => CAND.test(s?.id ?? "") && garder(s)).map((s) => `produit-${s.id}`);
}
export async function resumeCouts(root, cle) {
  const prix = await lireJson(join(root, "couts", "prix.json"), {});
  const budgets = await lireJson(join(root, "couts", "budgets.json"), {});
  const cles = [cle];
  // Projet : les coûts de la recherche du produit lancé dedans comptent aussi.
  if (cle.startsWith("projet-")) for (const id of await produitsLances(root, cle.slice(7))) cles.push(`produit-${id}`);
  const projet = cle.startsWith("projet-") ? cle.slice(7) : null;
  if (projet || /^produit-[pm]-/.test(cle)) for (const k of await fichesDe(root, (s) => (projet && s.projet === projet) || cles.includes(`produit-${s.source?.candidat}`))) if (!cles.includes(k)) cles.push(k);
  const toutes = (await Promise.all(cles.map((k) => lignes(root, k)))).flat().sort((a, b) => String(b.le).localeCompare(String(a.le)));
  const parModele = {};
  const total = { entree: 0, sortie: 0, appelsWh: 0, appels: 0, dollars: 0, sansPrix: 0, estime: 0, appelsInconnus: 0 };
  // Audit F01 (2026-11-30) : coût inconnu d'un appel = modèle sans tarif
  // complet, ou lancement sans consommation lisible (vidéo…). Il compte dans le
  // plafond pour le montant prudent déjà réservé pendant l'appel (RESERVE),
  // affiché à part (« estimé ») : ce n'est pas un tarif, juste une prudence.
  const tarifComplet = (l) => {
    const p = prix[l.modele] ?? {};
    return (!l.entree || p.entree != null) && (!l.sortie || p.sortie != null);
  };
  const inconnu = (l) => {
    if (l.fournisseur === "winninghunter" || (l.statut ?? 200) >= 400) return false;
    if (l.entree || l.sortie) return !tarifComplet(l);
    // Anciennes lignes sans le drapeau : un modèle lisible = un lancement.
    return Boolean(l.inconnu || (l.modele && l.modele !== l.fournisseur));
  };
  for (const l of toutes) {
    const m = (parModele[l.modele] ??= { modele: l.modele, fournisseur: l.fournisseur, entree: 0, sortie: 0, appelsWh: 0, appels: 0, inconnus: 0 });
    for (const k of ["entree", "sortie", "appelsWh"]) (m[k] += l[k] ?? 0), (total[k] += l[k] ?? 0);
    m.appels++;
    total.appels++;
    if (inconnu(l)) {
      m.inconnus++;
      total.appelsInconnus++;
      total.estime += RESERVE[l.fournisseur] ?? 0;
    }
  }
  total.estime = Math.round(total.estime * 100) / 100;
  for (const m of Object.values(parModele)) {
    const p = prix[m.modele] ?? {};
    // Un tarif manquant pour une partie consommée = coût inconnu (jamais compté zéro).
    const complet = (!m.entree || p.entree != null) && (!m.sortie || p.sortie != null);
    if ((m.entree || m.sortie) && complet) {
      const brut = (m.entree * (p.entree ?? 0) + m.sortie * (p.sortie ?? 0)) / 1e6;
      total.dollars += brut;
      m.dollars = Math.round(brut * 100) / 100;
    } else if (m.entree || m.sortie) total.sansPrix += m.entree + m.sortie;
  }
  total.dollars = Math.round(total.dollars * 100) / 100;
  return { cle, total, parModele: Object.values(parModele).sort((a, b) => b.entree + b.sortie - (a.entree + a.sortie)), derniers: toutes.slice(0, 15), prix, budget: plafondDe(budgets, cle), budgetDefaut: budgets[cle] == null && cle.startsWith("projet-"), depuis: toutes.at(-1)?.le ?? null };
}

export async function coutsRoute(req, res, parts, { root, readBody, json }) {
  const { writeAtomic, lockFile } = await import("./commun.mjs");
  // POST /api/couts/prix { modele, entree, sortie } ($ par million de tokens)
  if (req.method === "POST" && parts[1] === "prix") {
    const b = (await readBody(req).catch(() => ({}))) || {};
    const modele = String(b.modele ?? "").slice(0, 80);
    if (!modele) return json(res, 400, { error: "Modèle manquant." });
    const f = join(root, "couts", "prix.json");
    const n = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
    const e = n(b.entree);
    const s = n(b.sortie);
    if ((e != null && !(Number.isFinite(e) && e >= 0)) || (s != null && !(Number.isFinite(s) && s >= 0))) return json(res, 400, { error: "Prix invalide." });
    await lockFile(f, async () => {
      const p = await lireJson(f, {});
      p[modele] = { entree: e, sortie: s };
      await mkdir(join(root, "couts"), { recursive: true });
      await writeAtomic(f, JSON.stringify(p, null, 1) + "\n");
    });
    return json(res, 200, { ok: true });
  }
  const cle = parts[1] ?? "";
  if (!/^(projet|produit)-[a-z0-9-]{1,95}$|^recherche$|^general$/.test(cle)) return json(res, 400, { error: "Clé invalide." });
  // POST /api/couts/<clé>/budget { dollars }
  if (req.method === "POST" && parts[2] === "budget") {
    const b = (await readBody(req).catch(() => ({}))) || {};
    const v = b.dollars === "" || b.dollars == null ? null : Number(String(b.dollars).replace(",", "."));
    if (v != null && !(Number.isFinite(v) && v >= 0)) return json(res, 400, { error: "Budget invalide." });
    const f = join(root, "couts", "budgets.json");
    await lockFile(f, async () => {
      const bu = await lireJson(f, {});
      depenses.delete(cle);
      if (v == null) delete bu[cle];
      else bu[cle] = v;
      await mkdir(join(root, "couts"), { recursive: true });
      await writeAtomic(f, JSON.stringify(bu, null, 1) + "\n");
    });
    return json(res, 200, { ok: true });
  }
  if (req.method === "GET") return json(res, 200, await resumeCouts(root, cle));
  return json(res, 405, { error: "Méthode refusée." });
}
