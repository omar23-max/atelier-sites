// Atelier à deux (2026-12-23) : qui est connecté, à qui est chaque chose, avec
// quelles clés chacun travaille et combien il dépense.
//   comptes/reglages.json       personnes (courriels), services, plafonds, accès Cloudflare
//   comptes/cles.json           clés propres à une personne (jamais renvoyées en entier)
//   comptes/proprietaires.json  { proprietaires: { "projet:x": "reda" }, autorisations: { "projet:x": ["reda"] } }
// Ce dossier est hors de Git. Ce qui n'a pas de propriétaire noté est à Omar.
// Sans reglages.json (ou actif: false) : l'atelier marche comme avant, pour une seule personne.
//
// Le verrou est posé UNE fois, devant toute l'API (server/production.mjs). Pour
// Reda, une écriture dont la règle n'est pas écrite ici est refusée.
import { createPublicKey, randomBytes, timingSafeEqual, verify as verifier } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadEnv } from "vite";
import { json, readBody, root } from "./commun.mjs";

const DIR = join(root, "comptes");
const F = { reglages: join(DIR, "reglages.json"), cles: join(DIR, "cles.json"), registre: join(DIR, "proprietaires.json"), certs: join(DIR, "certs.json") };
export const ADMIN = "omar";
export const SERVICES = {
  openai: { nom: "OpenAI", choix: ["perso", "omar", "bloque"] },
  google: { nom: "Google", choix: ["perso", "omar", "bloque"] },
  winninghunter: { nom: "WinningHunter", choix: ["omar", "bloque"] },
  claude: { nom: "Claude", choix: ["perso", "bloque"] },
};
const DEFAUT = {
  actif: false,
  acces: { domaine: "", aud: "" },
  personnes: { omar: { nom: "Omar", courriels: [] }, reda: { nom: "Reda", courriels: [] } },
  services: { reda: { openai: "bloque", google: "bloque", winninghunter: "omar", claude: "bloque" } },
  plafonds: { omar: null, reda: 20 },
};

// Un fichier absent = valeur par défaut ; un fichier abîmé = erreur (rien n'est ouvert par accident).
const lire = (f, d) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : structuredClone(d));
function ecrire(f, o) {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(o, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, f);
  chmodSync(f, 0o600);
}
export function reglages() {
  const r = lire(F.reglages, DEFAUT);
  return { ...DEFAUT, ...r, acces: { ...DEFAUT.acces, ...r.acces }, personnes: { ...DEFAUT.personnes, ...r.personnes }, services: { reda: { ...DEFAUT.services.reda, ...r.services?.reda } }, plafonds: { ...DEFAUT.plafonds, ...r.plafonds } };
}
const registre = () => ({ proprietaires: {}, autorisations: {}, ...lire(F.registre, {}) });
const estActif = (r) => Boolean(r.actif && r.personnes[ADMIN]?.courriels?.length);
const nomDe = (r, id) => r.personnes[id]?.nom ?? id;

// ---- Qui est connecté ----
// Cloudflare Access signe chaque demande (Cf-Access-Jwt-Assertion). La signature
// est vérifiée ici : un simple en-tête avec un courriel ne suffit pas.
let certs = { le: 0, cles: [] };
async function cleDeSignature(r, kid) {
  const trouver = () => certs.cles.find((k) => k.kid === kid);
  if (trouver() && Date.now() - certs.le < 3600_000) return trouver();
  if (Date.now() - certs.le > 30_000) {
    try {
      // Essais (copie de l'atelier seulement) : clé de signature d'un fichier local.
      const essai = process.env.ATL_ACCES_ESSAI && Number(process.env.PORT ?? 5180) !== 5180 ? process.env.ATL_ACCES_ESSAI : null;
      const d = essai ? JSON.parse(readFileSync(essai, "utf8")) : await fetch(`https://${r.acces.domaine}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(8000) }).then((x) => (x.ok ? x.json() : Promise.reject(new Error(`certs ${x.status}`))));
      certs = { le: Date.now(), cles: d.keys ?? [] };
      if (!essai) ecrire(F.certs, d);
    } catch (e) {
      console.warn(`[comptes] clés Cloudflare : ${e.message}`);
      if (!certs.cles.length) certs = { le: 0, cles: lire(F.certs, { keys: [] }).keys };
    }
  }
  return trouver();
}
async function courrielDuJeton(r, jeton) {
  const [h, p, s] = String(jeton).split(".");
  if (!h || !p || !s) return null;
  const entete = JSON.parse(Buffer.from(h, "base64url"));
  if (entete.alg !== "RS256") return null;
  const jwk = await cleDeSignature(r, entete.kid);
  if (!jwk) return null;
  if (!verifier("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(s, "base64url"))) return null;
  const c = JSON.parse(Buffer.from(p, "base64url"));
  const t = Date.now() / 1000;
  if (!(c.exp > t - 30) || (c.nbf && c.nbf > t + 30)) return null;
  if (c.iss !== `https://${r.acces.domaine}` || !r.acces.aud || ![c.aud].flat().includes(r.acces.aud)) return null;
  return String(c.email ?? "").trim().toLowerCase() || null;
}
// Appels que l'atelier se fait à lui-même (validation par plusieurs agents) : la personne suit.
const SECRET = randomBytes(24).toString("hex");
export const entetesInternes = (qui) => ({ "x-atl-qui": qui, "x-atl-secret": SECRET });
const memeSecret = (s) => typeof s === "string" && s.length === SECRET.length && timingSafeEqual(Buffer.from(s), Buffer.from(SECRET));

// { id } : omar, reda, systeme (script lancé sur le serveur) ou null (refusé).
async function identifier(req, r) {
  const h = req.headers;
  const dehors = Object.keys(h).some((k) => k.startsWith("cf-") || k === "x-forwarded-for" || k === "cdn-loop");
  if (!dehors) return { id: memeSecret(h["x-atl-secret"]) && r.personnes[h["x-atl-qui"]] ? h["x-atl-qui"] : "systeme" };
  const courriel = await courrielDuJeton(r, h["cf-access-jwt-assertion"]).catch(() => null);
  const id = courriel && Object.keys(r.personnes).find((p) => r.personnes[p].courriels.includes(courriel));
  return { id: id || null, courriel };
}

// ---- À qui est chaque chose ----
const NOM = /^[a-z0-9][a-z0-9-]{0,90}$/;
const FICHE = /^[pms]-[a-z0-9-]{1,90}$/;
const lireDoux = (f, d) => {
  try {
    return JSON.parse(readFileSync(f, "utf8"));
  } catch {
    return d;
  }
};
const grille = () => lireDoux(join(root, "agents", "omar-winninghunter", "_candidats.json"), {});
// Une page suit son projet ; « projet-x » désigne le projet x (médias d'un projet).
function clesPage(nom) {
  nom = String(nom ?? "");
  if (!NOM.test(nom)) return ["interdit:page"];
  const f = join(root, "pages", `${nom}.json`);
  if (existsSync(f)) {
    const projet = lireDoux(f, {}).root?.props?.projet;
    return [NOM.test(projet ?? "") ? `projet:${projet}` : `page:${nom}`];
  }
  if (/^projet-/.test(nom) && existsSync(join(root, "projets", `${nom.slice(7)}.json`))) return [`projet:${nom.slice(7)}`];
  return [`page:${nom}`];
}
const cleProjet = (id) => (NOM.test(String(id ?? "")) ? [`projet:${id}`] : ["interdit:projet"]);
// Un produit de la grille (p-, m-) suit la fiche faite avec lui.
function clesFiche(id) {
  id = String(id ?? "");
  if (!FICHE.test(id)) return [];
  if (id.startsWith("s-")) return [`fiche:${id}`];
  const liees = (grille().sauvegardes ?? []).filter((x) => x.source?.candidat === id).map((x) => `fiche:${x.id}`);
  return liees.length ? liees : [`fiche:${id}`];
}
function clesMedia(url) {
  const m = /^\/?medias\/(?:projets\/([a-z0-9-]+)|croquis\/([a-z0-9-]+)|([a-z0-9-]+))\//.exec(String(url ?? ""));
  if (!m) return ["interdit:media"];
  return m[1] ? cleProjet(m[1]) : clesPage(m[2] ?? m[3]);
}
const proprio = (reg, cle) => reg.proprietaires[cle] ?? ADMIN;
const peut = (reg, qui, cle) => qui === "systeme" || (!cle.startsWith("interdit:") && (proprio(reg, cle) === qui || (reg.autorisations[cle] ?? []).includes(qui)));
export function noterProprio(cles, qui) {
  const reg = registre();
  let change = false;
  for (const c of cles) {
    if (qui === ADMIN || qui === "systeme" ? reg.proprietaires[c] !== undefined : reg.proprietaires[c] !== qui) change = true;
    if (qui === ADMIN || qui === "systeme") delete reg.proprietaires[c];
    else reg.proprietaires[c] = qui;
    if (reg.autorisations[c]) (change = true), delete reg.autorisations[c];
  }
  if (change) ecrire(F.registre, reg);
}

// ---- Règles : ce que chaque écriture touche ----
// { cles } à qui il faut avoir droit ; { cree } sortes d'éléments que la demande peut créer ;
// { neuf } éléments nommés qui n'existent pas encore ; { admin } réservé à Omar ; null : inconnu.
const LIBRE = { cles: [] };
const existe = { page: (n) => existsSync(join(root, "pages", `${n}.json`)), projet: (n) => existsSync(join(root, "projets", `${n}.json`)), design: (n) => existsSync(join(root, "designs", `${n}.md`)), section: (n) => existsSync(join(root, "sections", n)) };
const surNom = (sorte, n) => (!NOM.test(String(n ?? "")) ? { cles: [`interdit:${sorte}`] } : existe[sorte](n) ? { cles: [`${sorte}:${n}`] } : { cles: [], neuf: [`${sorte}:${n}`] });
const versProjet = (b) => (b.projet ? cleProjet(b.projet) : []);

function regleFiches(p, b) {
  if (p[1] === "pubs" || p[1] === "decortiquer") return { cles: clesFiche(p[2]).length ? clesFiche(p[2]) : ["interdit:fiche"] };
  const vises = [b.sid, b.cid, b.id, b.candidat, ...(Array.isArray(b.ids) ? b.ids : [])].filter((x) => typeof x === "string" && FICHE.test(x));
  const cles = [...new Set(vises.flatMap(clesFiche))];
  if (p[1] === "infos") return cles.length ? { cles: [...cles, ...(b.action === "envoyerProjet" ? cleProjet(b.projet) : [])] } : null;
  // /api/candidats/fiche et tout autre suffixe mènent aux mêmes actions que /api/candidats.
  const a = b.action;
  if (a === "ordonner") return { admin: "Seul Omar range l'ordre des produits." };
  if (a === "ajouter" || a === "ajouterProduits") return { cles: [], cree: ["fiches"] };
  // Prendre un produit trouvé par un agent (p-) est permis à tous les deux, tant que personne ne l'a pris.
  if (a === "sauver" || a === "lancer") {
    const id = String((a === "sauver" ? b.source?.candidat : b.id) ?? "");
    const c = clesFiche(id);
    return { cles: id.startsWith("p-") && c[0] === `fiche:${id}` ? [] : c, cree: ["fiches"] };
  }
  if (a === "extraire" && b.mode === "produits") return LIBRE;
  if (a === "reprendreFiche" || a === "suivreFiche" || a === "fichePrincipale") return { cles: cleProjet(b.projet) };
  if (a === "lancerSauve") return clesFiche(b.sid).length ? { cles: [...clesFiche(b.sid), ...versProjet(b)], cree: ["projets"] } : null;
  return cles.length ? { cles, cree: a === "renvoyerGrille" ? ["fiches"] : [] } : null;
}

function regle(methode, p, q, b) {
  const [a, x, y] = p;
  switch (a) {
    case "comptes": return LIBRE; // vérifié dans sa propre route
    case "couts": return { admin: "Les tarifs et les plafonds sont réglés par Omar." };
    case "requests": return x ? LIBRE /* vérifié dans sa route */ : { cles: [...[b.page, b.details?.page].filter(Boolean).flatMap(clesPage), ...(b.details?.projet ? cleProjet(b.details.projet) : [])] };
    case "verifier": return { admin: "Cette vérification est réservée à Omar." };
    case "anatomie": return { cles: [`template:${x}`] };
    case "pages": {
      if (methode !== "PUT") return y === "capture-mobile" ? LIBRE : { cles: clesPage(x) };
      const projet = b?.root?.props?.projet;
      const vers = projet ? cleProjet(projet) : [];
      return existe.page(x) ? { cles: [...clesPage(x), ...vers] } : { ...surNom("page", x), cles: vers };
    }
    case "projects": return y === "opened" ? LIBRE : methode === "PUT" ? surNom("projet", x) : { cles: cleProjet(x) };
    case "designs": return x === "recents" ? LIBRE : surNom("design", x);
    case "galerie": return LIBRE; // un exemplaire par personne
    case "origines": return { cles: [`template:${b.id}`] };
    case "suivi": return methode === "POST" ? { cles: cleProjet(b.projet) } : { admin: "Seul Omar efface une ligne de suivi." };
    case "corbeille": {
      if (x === "purge") return { admin: "Seul Omar vide la corbeille." };
      const id = String(y ?? "").split("__")[0];
      if (x === "pages") return { cles: existe.page(id) ? clesPage(id) : [`page:${id}`] };
      if (x === "projets") return { cles: cleProjet(id) };
      if (x === "designs" || x === "templates") return { cles: [`${x.slice(0, -1)}:${id}`] };
      return { admin: "Réservé à Omar." };
    }
    case "trash": return { cles: [`section:${String(x ?? "").split("__")[0]}`] };
    case "sections": return { cles: [`section:${x}`] };
    case "sections-save": return b.mode === "ecraser" ? { cles: [...new Set([b.from, b.target].filter(Boolean))].map((s) => `section:${s}`) } : { cles: [], cree: ["sections"] };
    case "sections-ia": return surNom("section", b.id);
    case "studio-lot": case "croquis": case "medias": case "canvas": case "mediatheque": return { cles: clesPage(x) };
    case "mirror": return { cles: clesPage(q.get("page")) };
    case "medias-corbeille": {
      const urls = x === "restaurer" ? Object.entries(lireDoux(join(root, "corbeille", "medias", "_index.json"), {})).filter(([e]) => (b.entrees ?? []).includes(e)).map(([, v]) => v.url) : (b.urls ?? []);
      return { cles: [...new Set((Array.isArray(urls) ? urls : []).flatMap(clesMedia))] };
    }
    case "ia": return { cles: [...(typeof b.page === "string" && b.page ? clesPage(b.page) : []), ...versProjet(b)] };
    case "publicites": case "preparer": case "coordinateur": case "brouillons": return { cles: cleProjet(x) };
    case "fondations-video": return b.projet ? { cles: cleProjet(b.projet) } : LIBRE;
    case "fondations-site": return { cles: versProjet(b) };
    case "recherche": return y === "adopter" ? { cles: b.nouveau ? [] : cleProjet(b.projet), cree: ["projets"] } : NOM.test(x ?? "") ? LIBRE : null;
    case "validation":
      return b.arreter ? { admin: "Seul Omar arrête toutes les validations." } : FICHE.test(String(b.candidat ?? "")) ? { cles: clesFiche(b.candidat) } : null;
    case "agents":
      if (x === "validation") return regle(methode, ["validation"], q, b);
      if (x === "adopter") return { cles: cleProjet(b.projet) };
      if (y === "chat") return b.projet ? { cles: cleProjet(b.projet) } : b.candidat ? { cles: clesFiche(b.candidat) } : LIBRE;
      return { admin: "Ce réglage des agents est réservé à Omar." };
    case "wh": return x === "importer" ? { cles: clesPage(b.page) } : { admin: "Cette clé est réglée par Omar." };
    case "candidats": return regleFiches(p, b);
    default: return null;
  }
}

const SORTES = {
  fiches: () => { const g = grille(); return [...(g.mes ?? []), ...(g.sauvegardes ?? [])].map((x) => `fiche:${x.id}`); },
  projets: () => fichiers("projets", ".json").map((x) => `projet:${x}`),
  sections: () => fichiers("sections", "").map((x) => `section:${x}`),
};
const fichiers = (d, ext) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).filter((f) => f.endsWith(ext) && !/^[_.]/.test(f)).map((f) => (ext ? f.slice(0, -ext.length) : f)) : []);
const inventaire = (sortes) => new Set(sortes.flatMap((s) => SORTES[s]()));

const QUOI = { projet: "Ce projet", page: "Cette page", fiche: "Cette fiche", section: "Cette section", design: "Ce design", template: "Ce template" };

// Devant toute l'API. Pose req.atlQui (server/couts.mjs s'en sert pour les clés et les plafonds).
export async function verrou(req, res, next) {
  const r = reglages();
  if (!estActif(r)) return (req.atlQui = ADMIN), (req.atlSolo = true), next();
  const { id: qui, courriel } = await identifier(req, r);
  if (!qui) return json(res, 403, { error: courriel ? "Ce compte n'a pas accès à l'atelier." : "Connexion non reconnue : recharge la page et reconnecte-toi." });
  req.atlQui = qui;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method) || qui === "systeme") return next();
  const u = new URL(req.url ?? "/", "http://x");
  let parts, b;
  try {
    parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    b = (await readBody(req)) ?? {};
  } catch {
    return json(res, 400, { error: "Demande illisible." });
  }
  if (typeof b !== "object") return json(res, 400, { error: "Demande illisible." });
  const g = regle(req.method, parts, u.searchParams, b);
  if (qui !== ADMIN && (!g || g.admin)) return json(res, 403, { error: g?.admin ?? "Cette action est réservée à Omar.", verrou: true });
  const reg = registre();
  const refus = (g?.cles ?? []).find((c) => !peut(reg, qui, c));
  if (refus) {
    const a = refus.startsWith("interdit:") ? null : proprio(reg, refus);
    return json(res, 403, { error: a ? `${QUOI[refus.split(":")[0]] ?? "Cet élément"} est à ${nomDe(r, a)} : tu peux regarder, pas modifier.` : "Élément non reconnu.", verrou: true, cle: refus, proprietaire: a });
  }
  // Ce qui est créé appartient à son créateur : noté juste avant que la réponse parte.
  if (g?.neuf?.length || (g?.cree?.length && qui !== ADMIN)) {
    const avant = inventaire(g.cree ?? []);
    const fin = res.end;
    res.end = function (...args) {
      res.end = fin;
      try {
        if (res.statusCode < 400) noterProprio([...(g.neuf ?? []), ...[...inventaire(g.cree ?? [])].filter((c) => !avant.has(c))], qui);
      } catch (e) {
        console.error("[comptes] propriétaire non noté :", e.message);
      }
      return fin.apply(this, args);
    };
  }
  next();
}

// ---- Clés et services par personne (appelé par server/couts.mjs avant chaque appel payant) ----
export class ServiceBloque extends Error {}
const deReda = (qui) => qui && qui !== ADMIN && qui !== "systeme";
const NOM_SERVICE = { openai: "openai", gemini: "google", winninghunter: "winninghunter", anthropic: "claude" };
export function etatService(qui, service) {
  return deReda(qui) ? (reglages().services[qui]?.[service] ?? "bloque") : ADMIN;
}
// Clé à utiliser : undefined = celle d'Omar (inchangée) ; une chaîne = celle de la personne.
export function clePour(qui, fournisseur) {
  const service = NOM_SERVICE[fournisseur] ?? fournisseur;
  const etat = etatService(qui, service);
  if (etat === ADMIN) return undefined;
  const nom = nomDe(reglages(), qui);
  // Claude passe par la connexion de chacun (server/claude-comptes.mjs), jamais par une clé.
  if (service === "claude") throw new ServiceBloque(`Ce choix utilise la clé Claude d'Omar : il n'est pas ouvert à ${nom}.`);
  if (etat !== "perso") throw new ServiceBloque(`${SERVICES[service].nom} est bloqué pour ${nom} (Catalogue › Comptes).`);
  const cle = lire(F.cles, {})[qui]?.[service];
  if (!cle) throw new ServiceBloque(`La clé ${SERVICES[service].nom} de ${nom} n'est pas encore ajoutée (Catalogue › Comptes).`);
  return cle;
}
export function appelPour(qui, fournisseur, url, init = {}) {
  if (!deReda(qui)) return { url, init };
  const cle = clePour(qui, fournisseur);
  // Un agent OpenAI qui se sert de WinningHunter : les deux services doivent être ouverts.
  if (fournisseur === "openai" && typeof init.body === "string" && /winninghunter\.com/.test(init.body)) clePour(qui, "winninghunter");
  if (cle === undefined) return { url, init };
  const headers = new Headers(init.headers ?? {});
  if (fournisseur === "openai") headers.set("Authorization", `Bearer ${cle}`);
  if (fournisseur === "gemini") {
    const u = new URL(url);
    if (u.searchParams.has("key")) u.searchParams.set("key", cle), (url = u.href);
    if (headers.has("authorization")) headers.set("Authorization", `Bearer ${cle}`);
    else headers.set("x-goog-api-key", cle);
  }
  return { url, init: { ...init, headers } };
}
export const plafondMois = (qui) => (deReda(qui) ? (reglages().plafonds[qui] ?? 0) : (reglages().plafonds[ADMIN] ?? null));
export const nomPersonne = (qui) => nomDe(reglages(), deReda(qui) ? qui : ADMIN);

// ---- /api/comptes ----
//   GET                                    qui je suis, à qui est quoi ; réglages pour Omar
//   POST /reglages { courriels, services, plafonds, actif }      Omar
//   POST /cle { personne, service, cle }   Omar ; vérifiée (gratuit) puis gardée
//   POST /autoriser { sorte, id, a, oui }  le propriétaire
//   POST /proprietaire { sorte, id, a }    Omar
const fin4 = (c) => (c ? `…${String(c).slice(-4)}` : "");
const COURRIEL = /^[^\s@]{1,80}@[^\s@]{1,120}\.[a-z]{2,24}$/;
const cleDe = (sorte, id) => (sorte === "page" ? clesPage(id) : sorte === "fiche" ? clesFiche(id) : ["projet", "section", "design", "template"].includes(sorte) && NOM.test(String(id ?? "")) ? [`${sorte}:${id}`] : []);
async function verifierCle(service, cle) {
  const r = service === "openai" ? await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${cle}` }, signal: AbortSignal.timeout(12000) }) : await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": cle }, signal: AbortSignal.timeout(12000) });
  if (r.status === 401 || r.status === 403 || r.status === 400) throw new Error(`${SERVICES[service].nom} refuse cette clé.`);
  if (!r.ok) throw new Error(`${SERVICES[service].nom} ne répond pas (${r.status}) : réessaie plus tard.`);
}
export async function comptesRoute(req, res) {
  const r = reglages();
  const reg = registre();
  const actif = estActif(r);
  const qui = req.atlQui;
  const admin = qui === ADMIN || qui === "systeme";
  const { depenseMois } = await import("./couts.mjs");
  const chemin = (req.url ?? "/").split("?")[0].replace(/^\/|\/$/g, "");
  if (req.method === "GET" && !chemin) {
    const moi = deReda(qui) ? qui : ADMIN;
    const vues = admin ? Object.keys(r.personnes) : [moi];
    const cles = admin ? lire(F.cles, {}) : {};
    const env = admin ? loadEnv("development", root, "") : {};
    const depenses = {};
    for (const p of vues) depenses[p] = await depenseMois(p);
    return json(res, 200, {
      actif,
      moi: { id: moi, nom: nomDe(r, moi), admin },
      personnes: Object.fromEntries(Object.entries(r.personnes).map(([k, v]) => [k, { nom: v.nom, ...(admin ? { courriels: v.courriels } : {}) }])),
      proprietaires: reg.proprietaires,
      autorisations: reg.autorisations,
      services: r.services,
      plafonds: Object.fromEntries(vues.map((p) => [p, r.plafonds[p] ?? null])),
      depenses,
      ...(admin ? { cles: { omar: { openai: fin4(env.OPENAI_API_KEY), google: fin4(env.GEMINI_API_KEY), winninghunter: fin4(env.WINNINGHUNTER_API_KEY) }, reda: { openai: fin4(cles.reda?.openai), google: fin4(cles.reda?.google) } }, acces: Boolean(r.acces.domaine && r.acces.aud) } : {}),
    });
  }
  // État de la connexion Claude de Reda (jamais son courriel) : Omar et Reda.
  if (req.method === "GET" && chemin === "claude") return json(res, 200, { reda: await (await import("./claude-comptes.mjs")).etatClaude("reda") });
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = (await readBody(req)) ?? {};
  if (chemin === "autoriser") {
    const cles = cleDe(b.sorte, b.id);
    if (!cles.length || !r.personnes[b.a]) return json(res, 400, { error: "Demande incomplète." });
    if (cles.some((c) => proprio(reg, c) !== qui)) return json(res, 403, { error: "Seul le propriétaire peut donner ou reprendre ce droit.", verrou: true });
    if (b.a === qui) return json(res, 400, { error: "C'est déjà à toi." });
    for (const c of cles) {
      const l = new Set(reg.autorisations[c] ?? []);
      b.oui === true ? l.add(b.a) : l.delete(b.a);
      if (l.size) reg.autorisations[c] = [...l];
      else delete reg.autorisations[c];
    }
    ecrire(F.registre, reg);
    return json(res, 200, { ok: true });
  }
  if (!admin) return json(res, 403, { error: "Ces réglages sont réservés à Omar.", verrou: true });
  if (chemin === "proprietaire") {
    const cles = cleDe(b.sorte, b.id);
    if (!cles.length || !r.personnes[b.a]) return json(res, 400, { error: "Demande incomplète." });
    noterProprio(cles, b.a);
    return json(res, 200, { ok: true });
  }
  if (chemin === "cle") {
    const cle = String(b.cle ?? "").trim();
    if (b.personne !== "reda" || !["openai", "google"].includes(b.service)) return json(res, 400, { error: "Service inconnu." });
    const cles = lire(F.cles, {});
    if (!cle) delete cles.reda?.[b.service];
    else {
      if (!/^[\x21-\x7e]{20,300}$/.test(cle)) return json(res, 400, { error: "Cette clé n'a pas la bonne forme." });
      try {
        await verifierCle(b.service, cle);
      } catch (e) {
        return json(res, 400, { error: e.message });
      }
      cles.reda = { ...cles.reda, [b.service]: cle };
    }
    ecrire(F.cles, cles);
    return json(res, 200, { ok: true, fin: fin4(cle) });
  }
  if (chemin === "reglages") {
    const n = structuredClone(r);
    for (const [p, l] of Object.entries(b.courriels ?? {})) {
      if (!n.personnes[p] || !Array.isArray(l)) continue;
      const c = [...new Set(l.map((x) => String(x).trim().toLowerCase()).filter(Boolean))].slice(0, 5);
      if (c.some((x) => !COURRIEL.test(x))) return json(res, 400, { error: `Un courriel de ${n.personnes[p].nom} n'est pas valide.` });
      n.personnes[p] = { ...n.personnes[p], courriels: c };
    }
    if (n.personnes.omar.courriels.some((c) => n.personnes.reda.courriels.includes(c))) return json(res, 400, { error: "Le même courriel ne peut pas servir à Omar et à Reda." });
    for (const [s, v] of Object.entries(b.services?.reda ?? {})) if (SERVICES[s]?.choix.includes(v)) n.services.reda[s] = v;
    for (const [p, v] of Object.entries(b.plafonds ?? {})) {
      if (!n.personnes[p]) continue;
      if (v === null && p === ADMIN) n.plafonds[p] = null;
      else if (typeof v === "number" && v >= 0 && v <= 5000) n.plafonds[p] = Math.round(v * 100) / 100;
      else return json(res, 400, { error: "Plafond invalide." });
    }
    if (typeof b.actif === "boolean") n.actif = b.actif;
    // Ne jamais s'enfermer dehors : Omar doit être reconnu avec les nouveaux réglages.
    if (n.actif) {
      if (!n.personnes.omar.courriels.length) return json(res, 400, { error: "Écris d'abord le courriel d'Omar." });
      if (!n.acces.domaine || !n.acces.aud) return json(res, 400, { error: "L'accès Cloudflare n'est pas encore réglé sur le serveur." });
      if ((await identifier(req, n)).id === null) return json(res, 400, { error: "Avec ces réglages, tu ne serais plus reconnu : vérifie le courriel avec lequel tu te connectes." });
      if (!["omar", "systeme"].includes((await identifier(req, n)).id)) return json(res, 400, { error: "Tu es connecté avec un autre courriel que celui d'Omar : rien n'a été changé." });
    }
    ecrire(F.reglages, n);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: "Route inconnue." });
}
