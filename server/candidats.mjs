// Grille des résultats de la Recherche produits (2026-11-25).
// Une cellule = une piste trouvée par un agent Omar_winninghunter (les 3
// derniers résultats de chaque agent, une même piste vue par deux agents
// n'apparaît qu'une fois) OU un produit proposé par l'utilisateur, ou retenu
// depuis le chat d'un agent. État (écartée, ajouts du chat, projet lancé) dans
// agents/omar-winninghunter/_candidats.json.
//   GET  /api/candidats                       → { candidats, enCours }
//   POST /api/candidats { action, … }         → ajouter | modifier | retirer |
//        statut | ajouts | ajouterProduits | extraire | lancer
import { aValider as aValiderDe } from "../src/engine/remplissage-auto.js";
import { avisEntiers, blocsEntiers } from "../src/engine/savoir-page.js";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { memeProduit } from "../src/catalogue/doublon.js";
import { poserReponse, texteReponses } from "../src/engine/questions-fournisseur.js";
import { lireLien, liensFournisseurs, poserFournisseurs, texteFournisseurs, texteInfos } from "../src/engine/fournisseurs.js";

// ---- Miniatures des cellules sans image (2026-11-26) ----
// Cache : agents/omar-winninghunter/_miniatures.json { adresse: "/medias/…" | "" }.
// "" = déjà cherché, rien trouvé (on ne réessaie pas).
const miniEnCours = new Set();
async function lireMiniatures(root) {
  try {
    return JSON.parse(await readFile(join(root, "agents", "omar-winninghunter", "_miniatures.json"), "utf8"));
  } catch {
    return {};
  }
}
let fileMini = Promise.resolve();
function noterMiniature(root, cle, url) {
  // Une écriture à la fois (plusieurs recherches tournent ensemble).
  fileMini = fileMini
    .then(async () => {
      const f = join(root, "agents", "omar-winninghunter", "_miniatures.json");
      const c = await lireMiniatures(root);
      c[cle] = url;
      await writeFile(f, JSON.stringify(c, null, 1) + "\n", "utf8");
    })
    .catch(() => {});
  return fileMini;
}
function chercherMiniature(root, cle) {
  if (miniEnCours.has(cle) || miniEnCours.size > 6) return;
  miniEnCours.add(cle);
  let adresse = cle;
  (async () => {
    let url = "";
    try {
      const ua = { "User-Agent": "Mozilla/5.0 (atelier)", Accept: "text/html,*/*" };
      const { fetchPublic } = await import("./commun.mjs"); // anti-SSRF (audit Gemini 3.2)
      // Shopify d'abord (2026-12-02) : /products/<h>.json ou /collections/<h>/products.json
      // donnent la vraie photo du produit (les pages bloquent parfois le HTML).
      let img = null;
      try {
        const u0 = new URL(adresse);
        const mp = u0.pathname.match(/\/products\/([^/?#]+)/);
        const mc = u0.pathname.match(/\/collections\/([^/?#]+)/);
        const api = mp ? `${u0.origin}/products/${mp[1]}.json` : mc ? `${u0.origin}/collections/${mc[1]}/products.json?limit=1` : null;
        if (api) {
          const j = await fetchPublic(api, { headers: { ...ua, Accept: "application/json" }, signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
          const p = j?.product ?? j?.products?.[0];
          img = p?.image?.src ?? p?.images?.[0]?.src ?? null;
        }
      } catch {}
      // La page produit d'abord ; si elle a disparu, l'accueil de la boutique.
      let html = "";
      let base = adresse;
      for (const u of img ? [] : [adresse, new URL(adresse).origin]) {
        html = await fetchPublic(u, { headers: ua, signal: AbortSignal.timeout(10000) }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
        base = u;
        if (html) break;
      }
      const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*>/i);
      if (!img) img = m ? (m[0].match(/content=["']([^"']+)["']/i) ?? [])[1] : null;
      // Repli : première image produit Shopify de la page (pas le logo ni l'icône).
      if (!img) img = (html.match(/\/\/[a-z0-9.-]+\/cdn\/shop\/(?:files|products)\/[^"' )?]+\.(?:jpe?g|png|webp)/gi) ?? []).find((u) => !/favicon|logo|icon|badge|payment|flag/i.test(u)) ?? null;
      if (img && img.startsWith("//")) img = "https:" + img;
      if (img) {
        adresse = base;
        img = new URL(img.replace(/&amp;/g, "&"), base).href;
        // Photos Shopify parfois énormes (4 Mo et plus) : le CDN en sert une version de 800 px.
        if (/cdn\.shopify\.com|\/cdn\/shop\//.test(img)) { const u = new URL(img); u.searchParams.set("width", "800"); img = u.href; }
        const r = await fetchPublic(img, { headers: ua, signal: AbortSignal.timeout(10000) });
        const type = r.headers.get("content-type") ?? "";
        const buf = Buffer.from(await r.arrayBuffer());
        if (r.ok && /^image\//.test(type) && buf.length > 2000 && buf.length < 4_000_000) {
          const ext = /png/.test(type) ? "png" : /webp/.test(type) ? "webp" : /gif/.test(type) ? "gif" : "jpg";
          const nom = `${createHash("sha1").update(cle).digest("hex").slice(0, 16)}.${ext}`;
          const dir = join(root, "medias", "recherche", "miniatures");
          await mkdir(dir, { recursive: true });
          await writeFile(join(dir, nom), buf);
          url = `/medias/recherche/miniatures/${nom}`;
        }
      }
    } catch {}
    await noterMiniature(root, cle, url).catch(() => {});
    miniEnCours.delete(cle);
  })();
}

// Bilan du dernier envoi vers un projet (correctif 2026-12-03), affiché dans
// « Produits à lancer » : ce qui a été repris, les conflits, les cases préremplies
// par l'IA encore à valider. Lecture seule, cache selon la date du fichier.
const cacheEnvoi = new Map();
async function resumeEnvoi(root, projet) {
  if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet ?? "")) return null;
  const f = join(root, "projets", `${projet}.json`);
  try {
    const { mtimeMs } = await (await import("node:fs/promises")).stat(f);
    const c = cacheEnvoi.get(f);
    if (c && c.mtimeMs === mtimeMs) return c.fn;
    const pj = JSON.parse(await readFile(f, "utf8"));
    const transferts = pj.dossier?.transferts ?? [];
    const aValider = aValiderDe(pj.fondations?.reponses?.brouillonsAgents, pj).length;
    const fn = (sid) => {
      const t = [...transferts].reverse().find((x) => x.sauvegarde === sid);
      if (!t) return aValider ? { aValider } : null;
      return { le: t.le, rempli: (t.rempli ?? []).length, complete: (t.complete ?? []).length, conflits: (t.conflits ?? []).length, echecs: (t.echecs ?? []).length, rattache: t.rattache ?? {}, aValider };
    };
    cacheEnvoi.set(f, { mtimeMs, fn });
    return fn;
  } catch {
    return null;
  }
}

// Une image sur chaque carte des produits sauvegardés (2026-12-02) : celle du
// produit de la grille, sinon la photo de sa boutique (même cache que la grille).
async function avecImages(root, sauvegardes, candidats) {
  const cache = await lireMiniatures(root);
  const parId = new Map(candidats.map((c) => [c.id, c.image]));
  const cand = new Map(candidats.map((c) => [c.id, c]));
  // « Prêt pour un projet ? » (refonte, 2026-12-03) : ce qui manque, dès la fiche.
  const { pretPourProjet } = await import("../src/engine/remplissage-auto.js");
  const envois = new Map();
  for (const s of sauvegardes) if (s.projet && !envois.has(s.projet)) envois.set(s.projet, await resumeEnvoi(root, s.projet));
  return sauvegardes.map((s0) => {
    const envoi = s0.projet ? envois.get(s0.projet)?.(s0.id) : null;
    const s = envoi ? { ...s0, envoi } : s0;
    const pret = pretPourProjet(s, cand.get(s.source?.candidat) ?? null);
    if (s.image) return { ...s, pret };
    const image = parId.get(s.source?.candidat) || (s.lien && cache[s.lien]) || null;
    if (!image && s.lien && !(s.lien in cache)) chercherMiniature(root, s.lien);
    return image ? { ...s, image, pret } : { ...s, pret };
  });
}

// Image téléversée par l'utilisateur pour la miniature d'un de ses produits (2026-12-02).
// data:image/… réduite par le navigateur → medias/recherche/mes/<id>-<date>.<ext>.
async function imageTeleversee(root, id, dataUrl) {
  const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec(String(dataUrl ?? ""));
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  if (buf.length < 200 || buf.length > 6_000_000) return null;
  const ext = m[1] === "jpeg" ? "jpg" : m[1];
  const dir = join(root, "medias", "recherche", "mes");
  await mkdir(dir, { recursive: true });
  const nom = `${id}-${Date.now().toString(36)}.${ext}`;
  await writeFile(join(dir, nom), buf);
  return `/medias/recherche/mes/${nom}`;
}

const RUBRIQUES = ["Concurrents", "Marché", "Prix du marché", "Mots des clients", "Angles et accroches", "Risques", "Conditions et inconnues", "Autre"];
const court = (t, n = 200) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export const norm = (t) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

const dossier = (root) => join(root, "agents", "omar-winninghunter");
const fichierEtat = (root) => join(dossier(root), "_candidats.json");
// Avis ChatGPT (2026-11-25) : « fichier absent » = grille vide, mais un
// fichier illisible ou abîmé bloque tout (jamais d'écriture par-dessus).
async function lireBrut(root) {
  try {
    return await readFile(fichierEtat(root), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw new Error(`Fichier de la grille illisible (${e.code ?? e.message}) : rien n'a été enregistré.`);
  }
}
function analyser(brut) {
  if (brut == null) return { mes: [], etats: {}, sauvegardes: [] };
  try {
    const e = JSON.parse(brut);
    return { mes: e.mes ?? [], etats: e.etats ?? {}, sauvegardes: e.sauvegardes ?? [] };
  } catch {
    throw new Error("Fichier de la grille abîmé (agents/omar-winninghunter/_candidats.json) : rien n'a été enregistré. Une copie de la version précédente est dans _candidats.json.bak.");
  }
}
// Projets supprimés (2026-12-10) : un produit envoyé dans un projet qui n'existe plus
// redevient « à lancer » (on peut le renvoyer) ; le nom est gardé dans projetSupprime
// et le lien revient tout seul si le projet est restauré de la corbeille.
const projetExiste = (root, id) => typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,120}$/.test(id) && existsSync(join(root, "projets", `${id}.json`));
function sansProjetsSupprimes(root, e) {
  for (const x of e.sauvegardes ?? []) {
    if (x.projet && !projetExiste(root, x.projet)) { x.projetSupprime = x.projet; delete x.projet; delete x.dossier; } // toujours dans « Produits à lancer », même envoyé depuis « en attente » (2026-12-16)
    else if (!x.projet && x.projetSupprime && projetExiste(root, x.projetSupprime)) { x.projet = x.projetSupprime; delete x.projetSupprime; }
  }
  for (const m of [...(e.mes ?? []), ...Object.values(e.etats ?? {})]) {
    if (!m || typeof m !== "object") continue;
    if (m.lance && !projetExiste(root, m.lance)) { m.lanceSupprime = m.lance; delete m.lance; }
    else if (!m.lance && m.lanceSupprime && projetExiste(root, m.lanceSupprime)) { m.lance = m.lanceSupprime; delete m.lanceSupprime; }
  }
  return e;
}
const lireEtat = async (root) => sansProjetsSupprimes(root, analyser(await lireBrut(root)));
export const etatGrille = (root) => lireEtat(root);
// Écritures en série (un seul processus Node) + écriture atomique + copie
// de la version précédente (_candidats.json.bak).
let file = Promise.resolve();
// Ordre choisi à la main dans chaque dossier de produits (2026-12-14) : fichier à part.
const fichierOrdres = (root) => join(root, "agents", "omar-winninghunter", "_ordres.json");
const lireOrdres = (root) => readFile(fichierOrdres(root), "utf8").then(JSON.parse).catch(() => ({}));
let fileOrdres = Promise.resolve();
async function muter(root, fn) {
  const { writeAtomic } = await import("./commun.mjs");
  const run = file.then(async () => {
    const brut = await lireBrut(root);
    const e = sansProjetsSupprimes(root, analyser(brut));
    const r = await fn(e);
    if (brut != null) await writeAtomic(`${fichierEtat(root)}.bak`, brut);
    await writeAtomic(fichierEtat(root), JSON.stringify(e, null, 1) + "\n");
    return r;
  });
  file = run.catch(() => {});
  return run;
}

const fmt = (v) => (typeof v === "number" ? Math.round(v).toLocaleString("fr-FR") : v);
function mesuresDe(r, p, ligne) {
  if (ligne && r.colonnes) {
    return r.colonnes
      .filter((c) => !["images", "verdict", "nom", "lien"].includes(c.type) && ligne[c.cle] != null && ligne[c.cle] !== "" && ligne[c.cle] !== "—")
      .map((c) => [c.label || c.cle, `${fmt(ligne[c.cle])}${c.suffixe ?? ""}`]);
  }
  return [
    ["Recherches / mois", p.volume != null ? fmt(p.volume) : null],
    [`Croissance ${r.reglages?.periode ?? "?"} mois`, p.croissance != null ? `+${fmt(p.croissance)} %` : null],
    ["Courbe", p.courbe === "exponentielle" ? "accélère" : p.courbe],
    ["Annonceurs vus", p.concurrents?.nombre],
  ].filter(([, v]) => v != null && v !== "");
}

async function titresAgents(root) {
  const od = dossier(root);
  const esp = existsSync(join(od, "espace.json")) ? JSON.parse(await readFile(join(od, "espace.json"), "utf8")) : { omar: [] };
  const t = {};
  for (const s of esp.omar ?? []) {
    try {
      t[s] = JSON.parse(await readFile(join(od, s, "agent.json"), "utf8")).titre.replace(/^Omar_winninghunter_/, "");
    } catch {
      t[s] = s;
    }
  }
  return t;
}

// Un produit, un seul endroit (2026-12-14) : le même produit (lien ou nom) déjà rangé quelque part ?
// Ordre : écarté par toi, passé en projet, à lancer, en attente. Rien n'est jamais fusionné ni supprimé.
const ecarteC = (c) => c.statut === "écarté" || (!c.dernierAvis && c.verdict === "écarté");
async function chercherDeja(root, p, sauf = "") {
  const sauves = (await lireEtat(root)).sauvegardes;
  const rang = (x) => (x.projet ? 0 : x.dossier ? 2 : 1);
  const x = [...sauves].sort((a, b) => rang(a) - rang(b)).find((y) => !(sauf && y.source?.candidat === sauf) && memeProduit(p, y));
  if (x) {
    const [ou, page] = x.ecarte ? ["Produits écartés", "__ecartes"] : x.projet ? ["Produits passés en projet", "__sauves"] : x.dossier ? ["Produits en attente de validation", "__grille"] : ["Produits à lancer", "__sauves"];
    return { deja: true, id: x.id, nom: x.nom, ou, url: `/recherche.html?agent=${page}&fiche=${encodeURIComponent(x.id)}` };
  }
  const pris = new Set(sauves.map((y) => y.source?.candidat).filter(Boolean));
  const c = (await listerCandidats(root)).find((y) => y.id !== sauf && !pris.has(y.id) && memeProduit(p, y));
  if (!c) return null;
  const [ou, page] = c.statut === "écarté" ? ["Produits écartés", "__ecartes"] : c.lance ? ["Produits passés en projet", "__grille"] : ecarteC(c) ? ["Produits écartés", "__ecartes"] : ["Produits en attente de validation", "__grille"];
  return { deja: true, id: c.id, nom: c.nom, ou, url: `/recherche.html?agent=${page}&produit=${encodeURIComponent(c.id)}`, aTrier: !c.lance && c.statut !== "écarté" };
}
// Une piste d'agent jamais travaillée, dont le produit a déjà sa fiche ailleurs, ne se montre pas une 2e fois.
function sansRepetes(candidats, sauvegardes) {
  const lies = new Set(sauvegardes.map((x) => x.source?.candidat).filter(Boolean));
  const fiches = [...sauvegardes, ...candidats.filter((c) => !c.id.startsWith("p-"))];
  return candidats.filter((c) => !c.id.startsWith("p-") || lies.has(c.id) || c.statut || c.lance || c.nbRapports || c.analyses?.length || c.ajouts?.length || !fiches.some((f) => memeProduit(c, f)));
}

export async function listerCandidats(root) {
  const titres = await titresAgents(root);
  const etat = await lireEtat(root);
  const par = new Map();
  // Tous les résultats (3 derniers par agent), du plus récent au plus ancien :
  // une piste vue plusieurs fois garde le relevé le plus récent (avis ChatGPT).
  const resultats = [];
  for (const slug of Object.keys(titres)) {
    const dir = join(dossier(root), slug, "resultats");
    if (!existsSync(dir)) continue;
    const fichiers = (await readdir(dir)).filter((f) => /^[0-9TZ-]+\.json$/.test(f)).sort().reverse().slice(0, 3);
    for (const f of fichiers) {
      try {
        resultats.push({ slug, f, r: JSON.parse(await readFile(join(dir, f), "utf8")) });
      } catch {}
    }
  }
  resultats.sort((a, b) => String(b.r.le ?? "").localeCompare(String(a.r.le ?? "")));
  {
    for (const { slug, f, r } of resultats) {
      for (const p of r.pistes ?? []) {
        if (!p.sujet || !norm(p.sujet)) continue;
        const id = `p-${norm(p.sujet)}`;
        const ligne = (r.lignes ?? []).find((l) => String(l.id) === String(p.id)) ?? (r.lignes ?? []).find((l) => l.boutique && String(p.id ?? "").includes(l.boutique));
        const source = { agent: slug, titre: titres[slug], fichier: f, le: r.le, pid: p.id ?? null, verdict: p.verdict ?? null };
        const c = par.get(id);
        if (c) {
          // Même piste vue ailleurs ou plus tôt : une source de plus.
          if (!c.sources.some((s) => s.agent === slug && s.fichier === f)) c.sources.push(source);
          continue;
        }
        par.set(id, {
          id,
          nom: court(p.sujet, 90),
          image: ligne?.images?.[0] ?? p.images?.[0] ?? null,
          verdict: p.verdict ?? "à surveiller",
          sources: [source],
          mesures: mesuresDe(r, p, ligne),
          // Radar (2026-12-17) : sans ligne, la boutique de l annonceur qui dépense le plus.
          boutique: ligne?.boutique ?? (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(String(p.id ?? "")) ? String(p.id) : p.concurrents?.sites?.[0]?.domaine ?? null),
          lien: ligne?.lien ?? p.concurrents?.sites?.[0]?.lien ?? null,
          pourquoi: p.pourquoi ?? "",
          produitConcret: p.produitConcret ?? "",
          angle: p.angle ?? "",
          risques: p.risques ?? [],
          prochaineEtape: p.prochaineEtape ?? "",
          le: r.le,
        });
      }
    }
  }
  // Désaccord : les agents (ou deux passages du même) ont rendu des verdicts différents.
  for (const c of par.values()) {
    const v = [...new Set(c.sources.map((s) => s.verdict).filter(Boolean))];
    if (v.length > 1) c.desaccord = c.sources.filter((s) => s.verdict).map((s) => ({ titre: s.titre, le: s.le, verdict: s.verdict }));
  }
  // Pistes travaillées (écartées, enrichies, lancées) sorties des 3 derniers
  // résultats : reprises de leur copie, pour ne jamais disparaître.
  for (const [id, e] of Object.entries(etat.etats)) if (id.startsWith("p-") && !par.has(id) && e.copie) par.set(id, { ...e.copie, id, ancien: true });
  // Miniatures manquantes (2026-11-26) : WinningHunter n'en donne pas toujours.
  // a) une autre ligne de la même boutique (n'importe quel résultat) ;
  // b) l'image d'aperçu (og:image) de la page produit ou du site, téléchargée
  //    une fois en tâche de fond, sans crédit WinningHunter.
  const imgBoutique = new Map();
  for (const { r } of resultats) for (const l of r.lignes ?? []) if (l.boutique && l.images?.[0] && !imgBoutique.has(l.boutique)) imgBoutique.set(l.boutique, l.images[0]);
  const cacheMin = await lireMiniatures(root);
  for (const c of par.values()) {
    // Adresses http:// bloquées sur le site en https : on demande la version sécurisée.
    if (typeof c.image === "string" && c.image.startsWith("http://")) c.image = "https://" + c.image.slice(7);
    if (c.image) continue;
    if (c.boutique && imgBoutique.has(c.boutique)) {
      c.image = imgBoutique.get(c.boutique);
      continue;
    }
    const cle = c.lien || (c.boutique ? `https://${c.boutique}` : null);
    if (!cle) continue;
    if (cacheMin[cle]) c.image = cacheMin[cle];
    else if (!(cle in cacheMin)) chercherMiniature(root, cle);
  }
  const agents = [...par.values()];
  const mes = etat.mes.map((m) => ({ ...m, moi: !m.agent, verdict: "à analyser", sources: m.agent ? [{ agent: m.agent, titre: m.agentTitre ?? m.agent, le: m.le }] : [], mesures: [m.prix && ["Prix visé", m.prix], m.cout && ["Coût d'achat", m.cout]].filter(Boolean) }));
  for (const m of mes) {
    if (m.image || !m.lien) continue;
    if (cacheMin[m.lien]) m.image = cacheMin[m.lien];
    else if (!(m.lien in cacheMin)) chercherMiniature(root, m.lien);
  }
  const nbRapports = {};
  const dr = join(root, "agents", "rapports");
  if (existsSync(dr)) for (const d of await readdir(dr)) nbRapports[d] = (await readdir(join(dr, d)).catch(() => [])).filter((x) => FICHIER_RAPPORT.test(x)).length;
  const tous = [...mes, ...agents].filter((c) => !etat.etats[c.id]?.supprime).map((c) => {
    const e = etat.etats[c.id] ?? {};
    const out = { ...c, resume: c.resume ?? e.resume, concurrentsRetires: c.concurrentsRetires ?? e.concurrentsRetires, statut: e.statut ?? null, ajouts: [...(c.ajouts ?? []), ...(e.ajouts ?? [])], lance: c.lance ?? e.lance ?? null, avisRetires: [...(c.avisRetires ?? []), ...(e.avisRetires ?? [])], variantes: [...(c.variantes ?? []), ...(e.variantes ?? [])], collages: [...(c.collages ?? []), ...(e.collages ?? [])], imagesAmazon: [...(c.imagesAmazon ?? []), ...(e.imagesAmazon ?? [])], pagesSites: [...(c.pagesSites ?? []), ...(e.pagesSites ?? [])] };
    if (!out.image && e.image) out.image = e.image;
    // Liens fournisseurs (2026-12-20) : ceux de la fiche sauvegardée, sinon ceux de la case.
    const fiche = etat.sauvegardes.find((y) => y.source?.candidat === c.id);
    out.fournisseurs = liensFournisseurs(fiche ?? e);
    out.infosAgents = (fiche ?? e).infosAgents ?? [];
    out.reponsesFournisseur = (fiche ?? e).reponsesFournisseur ?? null;
    out.plusTard = (fiche ?? e).plusTard ?? [];
    out.notesFiche = fiche?.notes && !String(c.notes ?? "").includes(fiche.notes) ? fiche.notes : ""; // notes écrites après la création de la case
    // Pas d'image (tes produits) : la première image Amazon sert de vignette.
    if (!out.image && out.imagesAmazon.length) out.image = out.imagesAmazon[0].url;
    out.nbRapports = nbRapports[c.id] ?? 0;
    // Avis des agents en conversation (2026-11-25) : le plus récent donne le verdict affiché.
    const analyses = [...(c.analyses ?? []), ...(e.analyses ?? [])];
    if (analyses.length) {
      out.analyses = analyses;
      const der = [...analyses].reverse().find((a) => a.verdict);
      if (der) {
        out.verdictTrouve = c.verdict;
        out.verdict = der.verdict;
        out.dernierAvis = { agent: der.agent, le: der.le };
      }
      const tous = [...(c.id.startsWith("p-") ? c.sources.filter((s) => s.verdict).map((s) => ({ titre: s.titre, le: s.le, verdict: s.verdict })) : []), ...analyses.filter((a) => a.verdict).map((a) => ({ titre: a.agent, le: a.le, verdict: a.verdict }))];
      out.desaccord = new Set(tous.map((x) => x.verdict)).size > 1 ? tous : undefined;
    }
    return out;
  });
  return tous;
}

// Après chaque réponse d'un agent sur un produit (2026-11-25) : un petit appel
// IA relève son avis (verdict, note, résumé) et les autres produits ou
// déclinaisons qu'il suggère. L'avis s'ajoute à la cellule (le plus récent
// devient le verdict affiché) ; les idées deviennent des cellules « Mes produits ».
const TITRES_CHAT = { "whitelabeler-niche-analyser-v-1": "Niche Analyser", "whitelabeler-product-validator-v-1": "Product Validator", "shopfunnels-ai-product-research-analyst": "AI Product Research Analyst", "shopfunnels-winning-hunter-assistant-v-1": "Winning Hunter Assistant", "whitelabeler-ai-supplier-scout-v-2": "Supplier Scout" };
// Produits nommés (2026-12-08, lot 2) : tri variante / offre / concurrent / substitut.
const TYPES_PRODUIT = ["variante", "offre", "concurrent", "substitut"];
const CONSIGNE_TYPES = `- type de chaque produit : "variante" = autre version du MÊME produit (taille, matière, public, modèle) ; "offre" = pack, bundle, lot, accessoire ou pièce de rechange à vendre AVEC le produit ; "concurrent" = le même type de produit vendu par une autre marque (y compris ses gammes) ; "substitut" = un autre type de produit qui répond au même besoin.`;
export async function suivreAnalyse(root, id, texte, slug, marche, extra = {}) {
  const c = (await listerCandidats(root)).find((x) => x.id === id);
  if (!c || !String(texte ?? "").trim()) return undefined;
  // Le rapport complet (les « rushes ») est gardé d'abord, même si le rangement échoue.
  await enregistrerRapport(root, c, { texte, slug, marche, sources: extra.sources, moteur: extra.moteur }).catch(() => {});
  const { loadEnv } = await import("vite");
  const env = loadEnv("development", root, "");
  const parClaude = extra.moteur === "claude";
  if (!parClaude && !env.OPENAI_API_KEY) return undefined;
  const { ia } = await import("./recherche.mjs");
  // L'IA qui a écrit le rapport en relève aussi l'avis (Claude : aucun appel payant).
  const lireAvis = parClaude ? (await import("./claude-agents.mjs")).jsonClaude : (t) => ia(env, t);
  const r = await lireAvis(
    `Voici la réponse d'un agent d'analyse sur le produit « ${c.nom} ». Réponds en JSON :
{"verdict": "feu vert" | "à surveiller" | "écarté" | null, "score": nombre sur 10 ou null, "resume": "une phrase : l'avis de l'agent et sa raison principale", "produits": [{"nom": "nom court", "type": "variante" | "offre" | "concurrent" | "substitut", "notes": "une phrase : pourquoi l'agent le suggère", "lien": "adresse https://… du produit ou du site qui le vend, CITÉE dans la réponse, sinon \"\""}]}
- verdict : "feu vert" = l'agent conseille d'y aller SANS réserve importante ; "à surveiller" = GO sous conditions, « test contrôlé », « test prudent », « lancer seulement si… », attendre, avis mitigé, « consider alternatives » ; "écarté" = ne pas y aller (NO GO, « do not launch ») ; null si la réponse ne donne pas d'avis (simple question, demande de précision).
- produits : les AUTRES produits, déclinaisons ou variantes que l'agent suggère comme produits à part (pack, version pour un autre public, alternative), pas « ${c.nom} » lui-même ni ses simples options de couleur/taille. Au plus 6. [] s'il n'y en a pas.
${CONSIGNE_TYPES}
N'invente rien.

---
${String(texte).slice(0, 20000)}`,
  );
  const verdict = ["feu vert", "à surveiller", "écarté"].includes(r.verdict) ? r.verdict : null;
  const agent = TITRES_CHAT[slug] ?? slug;
  const le = new Date().toISOString();
  const analyse = verdict || r.resume ? { agent, slug, le, verdict, score: typeof r.score === "number" ? Math.round(r.score * 10) / 10 : null, resume: court(r.resume, 300), marche: marche ?? null, moteur: parClaude ? "claude" : "chatgpt" } : null;
  // Variantes (2026-11-25) : rangées DANS la fiche du produit (pas de nouvelle
  // cellule, la grille ne se surcharge pas), sans doublon.
  const existants = new Set([norm(c.nom), ...(c.variantes ?? []).map((v) => norm(v.nom))]);
  // Supplier Scout : ses annonces fournisseurs ne sont pas des variantes du produit.
  // Lien (2026-12-03) : gardé seulement s'il figure vraiment dans la réponse ou ses sources (pas d'adresse inventée).
  const cite = `${texte} ${(extra.sources ?? []).map((s) => s?.url ?? s).join(" ")}`;
  const lienCite = (u) => {
    const l = String(u ?? "").trim();
    if (!/^https?:\/\/[^\s]+$/.test(l)) return "";
    const sans = l.replace(/[).,;]+$/, "").replace(/[?&]utm_source=openai$/, "");
    const dom = sans.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
    return cite.includes(sans) || (dom && cite.includes(dom)) ? court(sans, 400) : "";
  };
  const idees = (Array.isArray(r.produits) && !/supplier-scout/.test(slug) ? r.produits : []).map((x) => ({ nom: court(x.nom, 90), ...(TYPES_PRODUIT.includes(x.type) ? { type: x.type } : {}), notes: court(x.notes, 600), lien: lienCite(x.lien) })).filter((x) => x.nom && !existants.has(norm(x.nom))).slice(0, 6);
  const copieP = id.startsWith("p-") ? (({ statut, ajouts, lance, ancien, analyses, verdictTrouve, dernierAvis, desaccord, variantes, collages, imagesAmazon, pagesSites, ...reste }) => ({ ...reste, verdict: verdictTrouve ?? reste.verdict }))(c) : null;
  await muter(root, (e) => {
    if (analyse) {
      const m = e.mes.find((x) => x.id === id);
      if (m) m.analyses = [...(m.analyses ?? []), analyse];
      else e.etats[id] = { ...(e.etats[id] ?? {}), ...(copieP ? { copie: copieP } : {}), analyses: [...(e.etats[id]?.analyses ?? []), analyse] };
    }
    if (idees.length) {
      const v = idees.map((x) => ({ ...x, agent, le, marche: marche ?? null }));
      const m = e.mes.find((x) => x.id === id);
      if (m) m.variantes = [...(m.variantes ?? []), ...v];
      else e.etats[id] = { ...(e.etats[id] ?? {}), ...(copieP ? { copie: copieP } : {}), variantes: [...(e.etats[id]?.variantes ?? []), ...v] };
    }
  });
  return { verdict, score: analyse?.score ?? null, idees: idees.map((x) => x.nom) };
}

// Collages (Amazon, Reddit) en texte, les plus récents d'abord, coupé à `max` caractères.
const SOURCES_COLLAGE = ["Amazon", "Reddit"];
export function texteCollages(l, max = 12000) {
  const tous = [...(l ?? [])].reverse().map((x) => ({ x, tete: `— ${x.type === "descriptif" ? `Descriptif produit copié de ${x.source} (texte du vendeur : caractéristiques et promesses, pas des preuves)` : `${x.source} (avis / commentaires de clients)`}, collé le ${String(x.le ?? "").slice(0, 10)} :\n`, t: String(x.texte ?? "") }));
  // Trop long : chaque collage garde sa part (5 étoiles comme 1 étoile), en avis entiers (2026-12-16).
  let reste = max;
  const ordre = [...tous].sort((a, b) => a.t.length - b.t.length);
  ordre.forEach((y, i) => {
    const part = Math.floor(reste / (ordre.length - i)) - y.tete.length - 2;
    if (y.t.length > part) y.t = part < 100 ? "" : y.x.type === "descriptif" ? `${y.t.slice(0, part - 2)}…` : blocsEntiers(avisEntiers(y.t), part).join("\n\n") || `${y.t.slice(0, part - 2)}…`;
    reste -= y.t ? y.tete.length + y.t.length + 1 : 0;
  });
  return tous.filter((y) => y.t).map((y) => `${y.tete}${y.t}\n`).join("");
}
// Images Amazon d'un produit lancé : copiées dans les médias du projet (Médiathèque, chat).
async function copierImagesProjet(root, projet, urls) {
  const { copyFile, mkdir: mk } = await import("node:fs/promises");
  const dir = join(root, "medias", "projets", projet, "televersees");
  await mk(dir, { recursive: true });
  const ok = new Set(); // seulement celles qui y sont vraiment : les autres seront réessayées
  for (const u of urls) {
    const src = join(root, u.replace(/^\//, ""));
    const nom = `amazon-${u.split("/").pop()}`;
    if (existsSync(src) && !existsSync(join(dir, nom))) await copyFile(src, join(dir, nom)).catch(() => {});
    if (existsSync(join(dir, nom))) ok.add(u);
  }
  return ok;
}
// Copie aussi un collage dans le projet (cases « Avis Amazon » / « Reddit » des Fondations).
export async function collerDansProjet(projet, x) {
  const { muterProjet } = await import("./commun.mjs");
  const champ = x.type === "descriptif" ? (x.source === "Amazon" ? "collecteAmazonContenu" : "collecteAutres") : x.source === "Reddit" ? "collecteReddit" : "collecteAmazon";
  await muterProjet(projet, (pj) => {
    pj.fondations = pj.fondations ?? {};
    pj.fondations.reponses = pj.fondations.reponses ?? {};
    const cur = String(pj.fondations.reponses[champ] ?? "").replace(/\s+$/, "");
    const bloc = x.type === "descriptif" ? `Descriptif produit (${x.source}) :\n${x.texte}` : x.texte;
    if (cur.includes(x.texte)) return;
    // Ajouté coupé à 15 000 caractères par l'ancienne règle : remplacé par le texte entier (2026-12-16).
    const coupe = x.texte.slice(0, 15000);
    if (x.texte.length > 15000 && cur.includes(coupe)) pj.fondations.reponses[champ] = cur.replace(coupe, () => x.texte);
    else if (!cur.includes(x.texte.slice(0, 1000))) pj.fondations.reponses[champ] = cur ? `${cur}\n\n${bloc}` : bloc;
  });
  return champ;
}

// ---- Rapports complets des agents (2026-11-25) ----
// Chaque réponse d'un agent sur un produit est gardée en fichier
// agents/rapports/<produit>/<date>-<agent>.md : elle survit à « Nouvelle
// conversation » et suit le produit dans son projet (Fondations).
const dossierRapports = (root, id) => join(root, "agents", "rapports", id);
const FICHIER_RAPPORT = /^[0-9T-]+-[a-z0-9-]+\.md$/;
const FICHIER_JOINT = /^[a-z0-9][a-z0-9._-]{0,140}\.(html?|pdf|png|jpe?g|webp|txt|csv|md)$/i;
export async function enregistrerRapport(root, c, { texte, slug, marche, sources = [], moteur = "chatgpt", le = new Date().toISOString() }) {
  if (String(texte ?? "").trim().length < 1500) return null; // simple question ou réponse courte : pas un rapport
  const { mkdir: mk, writeFile: wf } = await import("node:fs/promises");
  const dir = dossierRapports(root, c.id);
  await mk(dir, { recursive: true });
  const fichier = `${le.slice(0, 19).replace(/:/g, "-")}-${slug}.md`;
  if (existsSync(join(dir, fichier))) return fichier;
  const agent = TITRES_CHAT[slug] ?? slug;
  const corps = [
    `# ${agent} — ${c.nom}`,
    "",
    `Rapport complet de l'agent, ${le.slice(0, 10)}${marche ? ` · marché ${marche}` : ""} · ${moteur === "claude" ? "Claude" : "ChatGPT"}`,
    "Observations et estimations d'un agent : à vérifier, pas des preuves pour le produit.",
    "",
    "---",
    "",
    String(texte).trim(),
    ...(sources?.length ? ["", "## Sources", ...sources.map((s) => `- ${s.titre || s.url} : ${s.url}`)] : []),
    "",
  ].join("\n");
  await wf(join(dir, fichier), corps, "utf8");
  // Le résumé de Claude (« Avis des agents ») se refait avec ce nouveau compte rendu.
  import("./resume-agents.mjs").then((m) => m.programmerResume(root, c.id)).catch(() => {});
  // Produit déjà lancé : le rapport rejoint aussi les Fondations de son projet.
  if (c.lance && existsSync(join(root, "projets", `${c.lance}.json`))) await lierRapportsProjet(c.lance, c.id, [{ fichier, agent, le }]);
  return fichier;
}
// Discussion d'un agent sur un PROJET (2026-12-02) : chaque réponse complète est gardée
// en fichier projets-rapports/<projet>/<date>-<agent>.md et rejoint les « Rapports
// complets des agents » des Fondations (comme les rapports de « Préparer »).
export async function enregistrerRapportProjet(root, projet, { texte, slug, marche, sources = [], moteur = "chatgpt", le = new Date().toISOString() }) {
  if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet ?? "") || !existsSync(join(root, "projets", `${projet}.json`))) return null;
  if (String(texte ?? "").trim().length < 1500) return null;
  const { mkdir: mk, writeFile: wf } = await import("node:fs/promises");
  const dir = join(root, "projets-rapports", projet);
  await mk(dir, { recursive: true });
  const fichier = `${le.slice(0, 19).replace(/:/g, "-")}-${slug}.md`;
  if (existsSync(join(dir, fichier))) return fichier;
  const agent = TITRES_CHAT[slug] ?? slug;
  await wf(
    join(dir, fichier),
    [`# ${agent} — discussion du projet ${projet}`, "", `Rapport complet de l'agent, ${le.slice(0, 10)}${marche ? ` · marché ${marche}` : ""} · ${moteur === "claude" ? "Claude" : "ChatGPT"}`, "Observations et estimations d'un agent : à vérifier, pas des preuves pour le produit.", "", "---", "", String(texte).trim(), ...(sources?.length ? ["", "## Sources", ...sources.map((s) => `- ${s.titre || s.url} : ${s.url}`)] : []), ""].join("\n"),
    "utf8",
  );
  const { muterProjet } = await import("./commun.mjs");
  await muterProjet(projet, (pj) => {
    pj.fondations = pj.fondations ?? {};
    pj.fondations.reponses = pj.fondations.reponses ?? {};
    const l = pj.fondations.reponses.rapportsAgents ?? [];
    if (!l.some((x) => x.projet === projet && x.fichier === fichier)) l.push({ id: `r-${projet}-${fichier}`.slice(0, 150), projet, fichier, agent: `${agent} (discussion)`, le });
    pj.fondations.reponses.rapportsAgents = l;
  });
  return fichier;
}
export async function listerRapports(root, id, sous = "") {
  const dir = join(dossierRapports(root, id), sous);
  if (!existsSync(dir)) return [];
  const { stat } = await import("node:fs/promises");
  const out = [];
  for (const f of (await readdir(dir)).filter((x) => FICHIER_RAPPORT.test(x)).sort().reverse()) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(.+)\.md$/.exec(f);
    const st = await stat(join(dir, f)).catch(() => null);
    out.push({ fichier: f, agent: m ? TITRES_CHAT[m[5]] ?? m[5] : f, le: m ? `${m[1]}T${m[2]}:${m[3]}:${m[4]}Z` : null, taille: st?.size ?? 0 });
  }
  return out;
}
async function lierRapportsProjet(projet, candidat, liste) {
  const { muterProjet } = await import("./commun.mjs");
  await muterProjet(projet, (pj) => {
    pj.fondations = pj.fondations ?? {};
    pj.fondations.reponses = pj.fondations.reponses ?? {};
    const l = pj.fondations.reponses.rapportsAgents ?? [];
    for (const r of liste) if (!l.some((x) => x.candidat === candidat && x.fichier === r.fichier)) l.push({ id: `r-${candidat}-${r.fichier}`.slice(0, 150), candidat, fichier: r.fichier, agent: r.agent, le: r.le });
    pj.fondations.reponses.rapportsAgents = l;
  });
}

// Texte de la fiche, pour le chat d'un agent (« Discuter de ce produit »).
export async function ficheCandidat(root, id) {
  const c = (await listerCandidats(root)).find((x) => x.id === id);
  if (!c) return "";
  const l = [
    `PRODUIT ÉTUDIÉ DANS CETTE CONVERSATION : ${c.nom}`,
    c.moi ? "Proposé par l'utilisateur (il ne connaît pas encore bien ce marché)." : `Piste trouvée par : ${c.sources.map((s) => `${s.titre} (${String(s.le ?? "").slice(0, 10)})`).join(", ")}. Verdict de l'agent : ${c.verdict}.`,
    c.lien ? `Lien : ${c.lien}` : "",
    c.boutique ? `Boutique repérée : ${c.boutique}` : "",
    c.notes ? `Ce que l'utilisateur sait : ${c.notes}` : "",
    c.notesFiche ? `Notes de l'utilisateur sur la fiche : ${c.notesFiche}` : "",
    c.infosAgents?.length ? `INFOS AJOUTÉES PAR L'UTILISATEUR (datées, la plus récente en dernier ; à taguer [Moi]). Elles passent avant tes hypothèses et tes anciennes réponses. Si l'une contredit un relevé, signale-le :\n${texteInfos(c)}` : "",
    texteReponses(c) ? `RÉPONSES SUR LE VRAI PRODUIT (écrites par l'utilisateur, données par son fournisseur ou son essai ; à taguer [Moi]). Elles passent avant les pages des concurrents et tes hypothèses :\n${texteReponses(c)}` : "",
    texteFournisseurs(c) ? `Liens fournisseurs choisis par l'utilisateur : ${texteFournisseurs(c)}. Pars de ces pages pour le coût et la livraison ; si l'une ne s'ouvre pas, dis-le et n'invente aucun prix.` : "",
    c.mesures?.length ? (c.id.startsWith("m-") ? `Repères donnés par l'utilisateur (pas des relevés, à taguer [Moi]) : ${c.mesures.map(([k, v]) => `${k} ${v}`).join(" · ")}` : `Mesures relevées (WinningHunter, échantillon, à cette date) : ${c.mesures.map(([k, v]) => `${k} ${v}`).join(" · ")}`) : "",
    c.produitConcret ? `Produit (interprétation IA) : ${c.produitConcret}` : "",
    c.pourquoi ? `Pourquoi (IA) : ${c.pourquoi}` : "",
    c.angle ? `Angle (IA) : ${c.angle}` : "",
    c.risques?.length ? `Risques notés : ${c.risques.join(" · ")}` : "",
    // Avis ChatGPT : les infos retenues gardent leur source et leur date ; ce sont des observations d'agents, pas des faits confirmés.
    c.ajouts?.length ? `Informations gardées dans la fiche (observations d'agents triées par l'utilisateur, PAS des faits confirmés : garde leur source et leurs réserves) :\n${c.ajouts.map((a) => `- [${a.rubrique}] ${a.texte} [${a.source}]${a.agent ? ` · ${a.agent}` : ""} · ${String(a.le ?? "").slice(0, 10)}`).join("\n")}` : "",
    // Avis et contenus collés par l'utilisateur (Amazon, Reddit) : les agents n'y ont pas accès eux-mêmes.
    c.collages?.length ? `AVIS ET CONTENUS COLLÉS PAR L'UTILISATEUR (copiés de ${[...new Set(c.collages.map((x) => x.source))].join(" et ")} : vrais mots de clients, à utiliser pour les douleurs, désirs et objections ; tague-les [${[...new Set(c.collages.map((x) => x.source))].join("] / [")}] ; ce sont des observations, pas des preuves pour le produit) :\n${texteCollages(c.collages, 12000)}` : "",
    c.pagesSites?.length ? `PAGES DE SITES QUI RÉSUMENT AMAZON OU LA DEMANDE (résumés d'un tiers, pas des mots de clients ; tague-les [Web]) :\n${c.pagesSites.map((p) => `— ${p.site}, ${p.titre} (${p.url}) :\n${p.texte.slice(0, 6000)}`).join("\n")}` : "",
    c.imagesAmazon?.length ? `${c.imagesAmazon.length} image(s) copiée(s) d'Amazon par l'utilisateur ; il peut les joindre à un message pour que tu les voies.` : "",
    c.variantes?.length ? `Variantes déjà suggérées (inutile de les reproposer) : ${c.variantes.map((v) => v.nom).join(", ")}` : "",
    "Concentre ton analyse sur CE produit. Les chiffres ci-dessus sont des relevés partiels : ne les présente pas comme exacts.",
  ];
  return `\n---\n${l.filter(Boolean).join("\n")}`;
}

// Transfert d'une fiche de « Produits à lancer » vers un projet (refonte lot 1,
// 2026-12-03). Avant : un seul bloc de texte + les infos de la grille en
// propositions à accepter une par une. Maintenant : un dossier produit rangé
// (projet.dossier, src/engine/dossier-produit.js), les cases vides des Fondations
// pré-remplies sans IA (lien fournisseur, concurrent, pays, recherche), un bilan.
// Relançable sans doublon (« Reprendre la fiche »).
// 1) lireFiche : la fiche d'aujourd'hui, sans rien écrire ; 2) copierFiche : fichiers,
// images et collages vers le projet ; 3) transfererFiche (envoi ou « Mettre à jour ») et
// suivreFiches (ajouts automatiques, changements à accepter). Découpé le 2026-12-12.
async function lireFiche(root, x) {
  const { dossierDepuisFiche } = await import("../src/engine/dossier-produit.js");
  const { infoTransferee } = await import("../src/engine/passages-fiche.js");
  const echecs = [];
  const cGrille = x.source?.candidat ? (await listerCandidats(root)).find((y) => y.id === x.source.candidat) : null;
  let validation = null;
  if (cGrille && existsSync(join(root, "agents", "validations", `${cGrille.id}.json`))) {
    try {
      validation = JSON.parse(await readFile(join(root, "agents", "validations", `${cGrille.id}.json`), "utf8"));
    } catch {
      echecs.push("Validation des agents illisible : le marché visé n'a pas été repris.");
    }
  }
  // Fichiers joints : ceux du produit sauvegardé et ceux de son produit de la grille.
  const rapports = [];
  const fichiers = [];
  const toutesRetirees = new Set();
  // Tout le reste de la fiche (2026-12-11) : autres fichiers joints (maquette HTML, CSV, PDF,
  // images…), angles des pubs (Gemini), infos classées de la fiche (8 rubriques).
  const idsFiche = [x.id, x.source?.candidat].filter((v) => /^[pms]-[a-z0-9-]{1,90}$/.test(v ?? ""));
  for (const id of idsFiche) rapports.push(...(await listerRapports(root, id)).map((y) => ({ ...y, id })));
  const anglesPubs = [];
  const infosFiche = [];
  for (const dossierId of idsFiche) {
    const dir = dossierRapports(root, dossierId);
    if (existsSync(dir)) {
      for (const f of (await readdir(dir)).filter((y) => FICHIER_JOINT.test(y) && !FICHIER_RAPPORT.test(y)).sort()) fichiers.push({ id: dossierId, f });
      try {
        const fa = join(dir, "pubs", "angles.json");
        // Pubs retirées par l'utilisateur : leurs angles ne partent pas non plus (2026-12-12).
        const { pubsEcartees } = await import("./pubs-produit.mjs");
        const retirees = await pubsEcartees(root, dossierId);
        for (const c of retirees) toutesRetirees.add(String(c));
        if (existsSync(fa)) for (const [cle, a] of Object.entries(JSON.parse(await readFile(fa, "utf8")))) if (a?.angle && !retirees.has(String(cle))) anglesPubs.push({ cle, type: court(a.type, 60), angle: court(a.angle, 300), accroche: court(a.accroche, 200), modele: court(a.modele, 40), le: a.le || null });
      } catch {
        echecs.push("Angles des pubs illisibles : non repris.");
      }
    }
    try {
      const ff = join(root, "agents", "fiches", `${dossierId}.json`);
      if (existsSync(ff)) {
        const fj = JSON.parse(await readFile(ff, "utf8"));
        for (const l of fj.synthese ?? []) if (l?.texte) infosFiche.push({ rubrique: court(l.rubrique || "Synthèse", 60), sous: court(l.sous || "Synthèse de la fiche", 60), texte: court(l.texte, 600), nature: court(l.nature || "synthèse", 20), origine: "synthèse" });
        // Comptes rendus retirés : leurs informations ne partent pas non plus (2026-12-12). Produit de la
        // grille introuvable : on ne peut pas le savoir, tout est gardé.
        const { infosGardees } = await import("./infos-fiche.mjs");
        const gardees = x.source?.candidat && !cGrille ? fj.infos ?? [] : await infosGardees(root, cGrille, x, fj);
        for (const i of gardees) if (i?.texte && !i.ecartee) infosFiche.push(infoTransferee(i, x));
      }
    } catch {
      echecs.push("Infos classées de la fiche illisibles : non reprises.");
    }
  }
  const d = dossierDepuisFiche({ sauvegarde: x, candidat: cGrille, validation, rapports });
  let pubsReleves = [];
  try {
    const { pubsReleveesPourProjet } = await import("./pubs-produit.mjs");
    pubsReleves = await pubsReleveesPourProjet(root, idsFiche);
  } catch {
    echecs.push("Pubs relevées (WinningHunter) non reprises.");
  }
  pubsReleves = pubsReleves.map((r) => ({ ...r, pubs: r.pubs.filter((p) => !toutesRetirees.has(String(p.cle))) }));
  if (d) Object.assign(d, { anglesPubs, infosFiche, fichiers: fichiers.length, pubsReleves });
  // Ce qui restait seulement sur la fiche (2026-12-16) : pages web lues (adresse et texte), résumé
  // des agents par Claude, pubs TikTok gardées. Pour lecture : aucune case n'est remplie avec.
  const complements = { pagesSites: (cGrille?.pagesSites ?? []).map(({ site, titre, url, texte, publie, le }) => ({ site, titre, url, texte, publie, le })), resumesAgents: [], pubsTiktok: [] };
  for (const id of idsFiche) {
    const f = join(dossierRapports(root, id), "resume-claude.json");
    if (!existsSync(f)) continue;
    try {
      complements.resumesAgents.push(JSON.parse(await readFile(f, "utf8")));
    } catch {
      echecs.push("Résumé des agents illisible : non repris.");
    }
  }
  try {
    complements.pubsTiktok = await (await import("./pubs-produit.mjs")).tiktokPourProjet(root, idsFiche);
  } catch {
    echecs.push("Pubs TikTok non reprises.");
  }
  // Ce que les agents écrivent, mot pour mot, rangé par sujet (2026-12-20) : angles, personne visée, offre,
  // concurrence, Amazon et Reddit… comme dans la fiche.
  complements.passages = [];
  try {
    const { passagesAgent, passagesConcurrence, passagesPlaces } = await import("../src/catalogue/passages-agents.js");
    const { autreProduit } = await import("../src/engine/passages-fiche.js");
    for (const r of rapports) {
      if (autreProduit(r.fichier, x)) continue;
      const t = await readFile(join(dossierRapports(root, r.id), r.fichier), "utf8");
      const sujets = Object.entries({ ...passagesAgent(t), ...passagesConcurrence(t), ...passagesPlaces(t) }).filter(([, l]) => l.length).map(([k, l]) => [k, l.map((m) => m.texte).join("\n\n").slice(0, 60000)]);
      if (sujets.length) complements.passages.push({ agent: court(r.agent, 80), le: r.le, fichier: r.fichier, ...(rapports.some((y) => y.agent === r.agent && String(y.le) > String(r.le)) ? { ancien: true } : {}), ...Object.fromEntries(sujets) });
    }
  } catch {
    echecs.push("Passages des agents illisibles : non repris.");
  }
  if (d) d.complements = complements;
  const { hacher } = await import("../src/engine/suivi-fiche.js");
  if (d) d.collagesTextes = (cGrille?.collages ?? []).map((y) => ({ cle: `collage:${hacher(`${y.source}|${y.type}|${y.texte}`)}`, source: y.source, type: y.type, texte: y.texte }));
  // Produit de la grille introuvable : ses avis et ses informations manquent à cette lecture, ils n'ont pas été retirés.
  const complet = !echecs.length && !(x.source?.candidat && !cGrille);
  return { d, cGrille, rapports, fichiers, anglesPubs, infosFiche, pubsReleves, retirees: toutesRetirees, echecs, complet, idsFiche };
}

// Note complète de la fiche, pour la lecture dans le projet.
function noteFiche(x, { d, cGrille, anglesPubs, infosFiche, pubsReleves, fichiers }) {
  const nbFichiers = fichiers.length;
  const parRubrique = new Map();
  for (const i of infosFiche) {
    const k = `${i.rubrique}${i.sous ? ` › ${i.sous}` : ""}`;
    parRubrique.set(k, [...(parRubrique.get(k) ?? []), i]);
  }
  // Fiche de la grille à jour (avis, infos rangées, interprétations IA) si la copie sauvegardée est plus ancienne.
  const grilleAJour = cGrille ? texteLancement(cGrille) : "";
  // Note complète (détails de la recherche, sources) : gardée une seule fois, pour la lecture.
  return [
    `Produit envoyé depuis « Produits à lancer » : ${x.nom}`,
    `Origine : ${x.source?.agent || x.source?.type || "?"} (sauvegardé le ${String(x.le ?? "").slice(0, 10)}).`,
    x.lien ? `Lien : ${x.lien}` : "",
    x.boutique ? `Boutique repérée : ${x.boutique}` : "",
    x.prix ? `${d?.infos?.some((i) => i.cle === "prixVise") ? "Prix visé" : "Prix vu"} : ${x.prix}` : "",
    x.verdict ? `Verdict : ${x.verdict}` : "",
    x.teemdropInfo ? `Teemdrop : ${x.teemdropInfo}${x.teemdrop ? ` (${x.teemdrop})` : ""}` : "",
    texteFournisseurs(x) ? `Liens fournisseurs : ${texteFournisseurs(x)}` : "",
    texteInfos(x) ? `Infos ajoutées par toi :\n${texteInfos(x)}` : "",
    x.notes ? `Tes notes : ${x.notes}` : "",
    x.mesures?.length ? `Chiffres : ${x.mesures.map(([k, v]) => `${k} ${v}`).join(" · ")}.` : "",
    d?.resume ? `\nRésumé du produit repéré :\n${[d.resume.produit, d.resume.usage && `Usage : ${d.resume.usage}`, d.resume.caracteristiques.length && `Caractéristiques (du produit repéré, à confirmer pour le tien) :\n${d.resume.caracteristiques.map((y) => `- ${y}`).join("\n")}`, d.resume.avatars?.length && `Avatars proposés (à valider) :\n${d.resume.avatars.map((y) => `- ${y.nom}${y.detail ? ` : ${y.detail}` : ""}`).join("\n")}`, d.resume.concurrents.length && `Concurrents : ${d.resume.concurrents.map((y) => `${y.nom}${y.site ? ` (${y.site})` : ""}`).join(", ")}`].filter(Boolean).join("\n")}` : "",
    x.recherche ? `\nDétails de la recherche :\n${x.recherche}` : "",
    d?.variantes?.length ? `\nProduits et offres cités par les agents :\n${d.variantes.map((a) => `- ${a.type ? `[${a.type}] ` : ""}${a.nom}${a.notes ? ` — ${a.notes}` : ""}${a.agent ? ` (${a.agent})` : ""}`).join("\n")}` : "",
    grilleAJour && !String(x.recherche ?? "").includes(grilleAJour) ? `\nFiche dans la grille (à jour) :\n${grilleAJour}` : "",
    anglesPubs.length ? `\nAngles observés dans les pubs (interprétation ${anglesPubs[0].modele || "IA"}, ${anglesPubs.length} pubs) :\n${anglesPubs.map((a) => `- [${a.type}] ${a.angle}${a.accroche ? ` — accroche : « ${a.accroche} »` : ""}`).join("\n")}` : "",
    infosFiche.length ? `\nInformations classées de la fiche (${infosFiche.length}) :\n${[...parRubrique].map(([k, l]) => `${k} :\n${l.map((i) => `- ${i.texte} [${i.nature}${i.origine ? ` · ${i.origine}` : ""}${i.sujet ? ` · sur : ${i.sujet}` : ""}]`).join("\n")}`).join("\n")}` : "",
    ...pubsReleves.map((r) => `\nPubs relevées (${r.source}, ${r.mode === "mot-cle" ? `mot-clé « ${r.motCle} »` : `boutique ${r.domaine}`}, le ${String(r.le ?? "").slice(0, 10)}) : ${r.pubs.length} pubs${r.totalMarque ? ` sur ${r.totalMarque} au total` : ""}${r.marques.length ? `. Marques : ${r.marques.map((m) => `${m.nom}${m.domaine ? ` (${m.domaine})` : ""} ${m.pubs ?? "?"} pubs`).join(", ")}` : ""}\n${r.pubs.map((q) => `- ${q.titre || "(sans titre)"} · ${q.format}${q.jours != null ? ` · ${q.jours} j` : ""}${q.active ? " · active" : ""}${q.pays?.length ? ` · ${q.pays.join("/")}` : ""}${q.lien ? ` · ${q.lien}` : ""}`).join("\n")}`),
    ...(d?.complements?.resumesAgents ?? []).map((r) => `\nRésumé des agents par Claude (${String(r.le ?? "").slice(0, 10)}) : ${[r.verdict, r.avis].filter(Boolean).join(" — ")}${[["Ils sont d'accord", r.accord], ["Réserves", r.reserves], ["Conditions", r.conditions], ["À vérifier", r.verifier]].filter(([, l]) => Array.isArray(l) && l.length).map(([t, l]) => `\n${t} :\n${l.map((y) => `- ${typeof y === "string" ? y : Object.values(y ?? {}).filter((v) => typeof v === "string").join(" — ")}`).join("\n")}`).join("")}`),
    d?.complements?.pagesSites?.length ? `\nPages web lues pour ce produit (résumés d'un tiers, pas des mots de clients) :\n${d.complements.pagesSites.map((p) => `- ${p.site}, ${p.titre} : ${p.url}`).join("\n")}` : "",
    d?.complements?.pubsTiktok?.length ? `\nPubs TikTok gardées (${d.complements.pubsTiktok.length}, observations de concurrents) :\n${d.complements.pubsTiktok.map((p) => `- ${p.page || "?"} : ${String(p.texte ?? "").replace(/\s+/g, " ").slice(0, 160)}${p.aimes != null ? ` · ${p.aimes} j'aime` : ""}${p.angle ? ` · angle : ${p.angle.angle}` : ""} · ${p.lien ?? ""}`).join("\n")}` : "",
    nbFichiers ? `\nFichiers joints rattachés au projet : ${nbFichiers} (maquettes, tableaux, PDF, images).` : "",
    x.sources?.length ? `\nSources :\n${x.sources.map((s) => `- ${s.titre || s.url}${s.url ? ` : ${s.url}` : ""}`).join("\n")}` : "",
    "\nLimites : relevés et estimations (WinningHunter, Whitelabeler, agents) à leur date ; observations, pas preuves de ton produit.",
  ].filter(Boolean).join("\n");
}

// Fichiers, images et collages de la fiche vers le projet. `sauf` : ce qui a déjà été
// apporté une fois (ce que tu as supprimé du projet ensuite ne revient pas).
async function copierFiche(root, projet, x, lu, sauf = new Set()) {
  const { muterProjet, fetchPublic } = await import("./commun.mjs");
  const { hacher } = await import("../src/engine/suivi-fiche.js");
  const { cGrille } = lu;
  if (!x.image && cGrille?.image) x = { ...x, image: cGrille.image }; // vignette de la case (2026-12-20)
  const echecs = [];
  const copies = [];
  const ajouts = {};
  const fait = (cle, cat) => {
    copies.push(cle);
    if (cat && !sauf.has(cle)) ajouts[cat] = (ajouts[cat] ?? 0) + 1;
  };
  for (const id of lu.idsFiche) {
    const neufs = lu.rapports.filter((y) => y.id === id && !sauf.has(`rapport:${id}/${y.fichier}`));
    try {
      if (neufs.length) await lierRapportsProjet(projet, id, neufs);
      for (const y of lu.rapports.filter((z) => z.id === id)) fait(`rapport:${id}/${y.fichier}`, "rapports");
    } catch {
      echecs.push(`Rapports de ${id} non rattachés.`);
    }
  }
  const joints = lu.fichiers.filter((y) => !sauf.has(`fichier:${y.id}/${y.f}`));
  try {
    if (joints.length) await muterProjet(projet, (pj) => {
      pj.fondations = pj.fondations ?? {};
      pj.fondations.reponses = pj.fondations.reponses ?? {};
      const l = pj.fondations.reponses.rapportsAgents ?? [];
      for (const { id, f } of joints) if (!l.some((y) => y.candidat === id && y.fichier === f)) l.push({ id: `f-${id}-${f}`.slice(0, 150), type: "fichier", candidat: id, fichier: f, agent: "Fichier joint", le: new Date().toISOString() });
      pj.fondations.reponses.rapportsAgents = l;
    });
    // Les images jointes rejoignent aussi les médias du projet.
    const { mkdir: mk, copyFile } = await import("node:fs/promises");
    const cible = join(root, "medias", "projets", projet, "televersees");
    const rates = new Set();
    for (const { id, f } of joints.filter((y) => /\.(png|jpe?g|webp)$/i.test(y.f))) {
      await mk(cible, { recursive: true });
      if (!existsSync(join(cible, `joint-${f}`))) await copyFile(join(dossierRapports(root, id), f), join(cible, `joint-${f}`)).catch(() => (rates.add(`${id}/${f}`), echecs.push(`Image jointe ${f} non copiée.`)));
    }
    for (const { id, f } of lu.fichiers) if (!rates.has(`${id}/${f}`)) fait(`fichier:${id}/${f}`, "fichiers");
  } catch {
    echecs.push("Fichiers joints (maquettes, PDF, CSV…) non rattachés.");
  }
  // Pubs téléchargées depuis la fiche (2026-12-08) → médiathèque du projet.
  let nbPubs = 0;
  try {
    const { copierPubsVersProjet } = await import("./pubs-produit.mjs");
    const medias = [];
    const { lireMediasPubs } = await import("./medias-pubs.mjs");
    const sauf2 = new Set([...sauf, ...(await lireMediasPubs(root, projet)).copies]); // déjà venues en arrière-plan
    nbPubs = await copierPubsVersProjet(root, projet, lu.idsFiche, { reclasser: true, sauf: sauf2, copies: medias });
    for (const k of medias) fait(k, sauf2.has(k) ? null : "medias");
  } catch {
    echecs.push("Pubs téléchargées non copiées dans la médiathèque du projet.");
  }
  // Collages Amazon/Reddit et images Amazon de la grille (sans doublon : collerDansProjet vérifie).
  let nbCollages = 0;
  for (const y of cGrille?.collages ?? []) {
    const cle = `collage:${hacher(`${y.source}|${y.type}|${y.texte}`)}`;
    try {
      if (!sauf.has(cle)) await collerDansProjet(projet, y);
      fait(cle, "collages");
      nbCollages++;
    } catch {
      echecs.push(`Un collage (${y.source ?? "?"}) n'a pas été copié.`);
    }
  }
  let nbImages = 0;
  const amazonNeuves = (cGrille?.imagesAmazon ?? []).filter((y) => !sauf.has(`image:${y.url}`));
  try {
    const ok = amazonNeuves.length ? await copierImagesProjet(root, projet, amazonNeuves.map((y) => y.url)) : new Set();
    for (const y of cGrille?.imagesAmazon ?? []) if (sauf.has(`image:${y.url}`) || ok.has(y.url)) fait(`image:${y.url}`, "medias"), nbImages++;
    if (ok.size < amazonNeuves.length) echecs.push(`${amazonNeuves.length - ok.size} image(s) Amazon non copiée(s) : nouvel essai à la prochaine ouverture.`);
  } catch {
    echecs.push("Images Amazon non copiées.");
  }
  // Image du produit : copiée dans les médias du projet (une seule fois).
  const avantImage = nbImages;
  if (x.image && sauf.has(`image:${x.image}`)) nbImages++;
  else if (x.image) {
    try {
      const { mkdir: mk, writeFile: wf, copyFile } = await import("node:fs/promises");
      const dir = join(root, "medias", "projets", projet, "televersees");
      await mk(dir, { recursive: true });
      const deja = existsSync(dir) ? (await readdir(dir)).some((f) => f.startsWith(`produit-${x.id}.`) || (x.image.startsWith("/") && f === `produit-${x.image.split("?")[0].split("/").pop()}`)) : false;
      if (deja) nbImages++;
      else if (x.image.startsWith("/")) {
        const src = join(root, x.image.replace(/^\//, "").split("?")[0]);
        if (existsSync(src)) await copyFile(src, join(dir, `produit-${src.split("/").pop()}`)), nbImages++;
        else echecs.push("Image du produit introuvable sur le serveur.");
      } else {
        const r = await fetchPublic(x.image, { headers: { "User-Agent": "Mozilla/5.0 (atelier)" }, signal: AbortSignal.timeout(15000) });
        const type = r.headers.get("content-type") ?? "";
        const buf = Buffer.from(await r.arrayBuffer());
        if (r.ok && /^image\//.test(type) && buf.length < 8_000_000) await wf(join(dir, `produit-${x.id}.${/png/.test(type) ? "png" : /webp/.test(type) ? "webp" : "jpg"}`), buf), nbImages++;
        else echecs.push("Image du produit non téléchargée (lien refusé ou trop lourd).");
      }
    } catch {
      echecs.push("Image du produit non téléchargée.");
    }
  }
  if (x.image && nbImages > avantImage) fait(`image:${x.image}`, "medias");
  // Photo du produit repéré et images Amazon : des références (concurrents), pas tes photos (2026-12-12).
  try {
    const { noterFiche } = await import("./mediatheque.mjs");
    const dm = join(root, "medias", "projets", projet, "televersees");
    const locale = x.image?.startsWith("/") ? `produit-${x.image.split("?")[0].split("/").pop()}` : "";
    const amazon = new Set((cGrille?.imagesAmazon ?? []).map((y) => `amazon-${y.url.split("/").pop()}`));
    for (const f of existsSync(dm) ? await readdir(dm) : [])
      if (f.startsWith(`produit-${x.id}.`) || f === locale || amazon.has(f)) {
        const marque = f.startsWith("amazon-") ? "Amazon" : x.boutique || "produit repéré";
        await noterFiche(root, `projet-${projet}`, `/medias/projets/${projet}/televersees/${f}`, { provenance: "reference", sous: "site", origine: { source: `Site · ${marque}`, marque, lien: f.startsWith("amazon-") ? null : x.lien || null } });
      }
  } catch {
    echecs.push("Photos du produit repéré non rangées dans « Références ».");
  }
  return { echecs, copies, ajouts, nbCollages, nbImages: nbImages + nbPubs };
}

// Envoi vers un projet, et « Mettre à jour depuis la fiche » (tout reprendre, sans doublon).
async function transfererFiche(root, projet, x) {
  const { muterProjet } = await import("./commun.mjs");
  const { appliquerTransfert, fichesDuProjet } = await import("../src/engine/dossier-produit.js");
  const le = new Date().toISOString();
  const lu = await lireFiche(root, x);
  const { d, anglesPubs, infosFiche, pubsReleves } = lu;
  const pj0 = JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8"));
  const sauf = new Set(fichesDuProjet(pj0.dossier).find((y) => y.produit?.sauvegarde === x.id)?.copies ?? []);
  const cp = await copierFiche(root, projet, x, lu, sauf);
  const echecs = [...lu.echecs, ...cp.echecs];
  d.copies = [...new Set([...sauf, ...cp.copies])];
  const texte = noteFiche(x, lu);
  let bilan = null;
  await muterProjet(projet, (pj) => {
    pj.fondations = pj.fondations ?? {};
    pj.fondations.reponses = pj.fondations.reponses ?? {};
    const notes = pj.fondations.reponses.notesAgents ?? [];
    const deja = notes.find((n) => n.origine?.sauvegarde === x.id);
    if (deja && deja.texte !== texte) Object.assign(deja, { texte, majLe: le });
    else if (!deja) notes.push({ texte, agent: "produits-a-lancer", le, origine: { sauvegarde: x.id, candidat: x.source?.candidat || null, sources: x.sources ?? [], mesures: x.mesures ?? [] } });
    pj.fondations.reponses.notesAgents = notes;
    if (!pj.produit) pj.produit = String(x.nom ?? "").slice(0, 120);
    bilan = appliquerTransfert(pj, d, { sauvegarde: x, rattache: { rapports: lu.rapports.length, fichiers: lu.fichiers.length, collages: cp.nbCollages, images: cp.nbImages, anglesPubs: anglesPubs.length, pubsReleves: pubsReleves.reduce((n, r) => n + r.pubs.length, 0), infosFiche: infosFiche.length }, echecs, le });
  });
  import("./medias-pubs.mjs").then((m) => m.completerMedias(root, projet)); // en arrière-plan
  return bilan;
}

// Le projet suit sa fiche (lot 2, 2026-12-12), à l'ouverture du projet. Sans IA :
//   - les ajouts de recherche rejoignent le dossier tout seuls ;
//   - changements, retraits et cases à remplir sont retournés, pour ton accord ;
//   - prendre / garder : ta réponse sur les points affichés ({ sid, ids }).
// Un projet qui a reçu sa fiche avant cette date n'est jamais modifié ici (ancien: true).
const suivisEnCours = new Map();
export function suivreFiches(root, projet, reponse = null) {
  const p = (suivisEnCours.get(projet) ?? Promise.resolve()).catch(() => {}).then(() => suivreMaintenant(root, projet, reponse));
  suivisEnCours.set(projet, p);
  p.catch(() => {}).then(() => suivisEnCours.get(projet) === p && suivisEnCours.delete(projet));
  return p;
}
async function suivreMaintenant(root, projet, reponse) {
  const { muterProjet } = await import("./commun.mjs");
  const { blocRecherche, fichesDuProjet } = await import("../src/engine/dossier-produit.js");
  const S = await import("../src/engine/suivi-fiche.js");
  const pj0 = JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8"));
  if (!pj0.dossier) return { fiches: [], ajouts: 0, traites: 0 };
  if (!(pj0.dossier.version >= 2)) return { ancien: true, fiches: [], ajouts: 0, traites: 0 };
  const etat = await lireEtat(root);
  const out = { fiches: [], ajouts: 0, traites: 0 };
  for (const d0 of fichesDuProjet(pj0.dossier)) {
    const sid = d0.produit?.sauvegarde;
    const x = etat.sauvegardes.find((y) => y.id === sid);
    if (!x || !(d0.version >= 2)) {
      out.fiches.push({ sid, nom: d0.produit?.nom, absente: !x, points: [] });
      continue;
    }
    const lu = await lireFiche(root, x);
    // Sans son produit de la grille, le verdict de secours ferait doublon avec les avis déjà repris.
    if (x.source?.candidat && !lu.cGrille) lu.d.verdicts = [];
    const sauf = new Set(d0.copies ?? []);
    const cp = await copierFiche(root, projet, x, lu, sauf);
    const presents = new Set([...lu.rapports.map((y) => `${y.id}/${y.fichier}`), ...lu.fichiers.map((y) => `${y.id}/${y.f}`)]);
    const demande = reponse?.sid === sid ? new Set(reponse.ids ?? []) : null;
    let points = [];
    let ajouts = {};
    let suivis = d0.suivis ?? [];
    await muterProjet(projet, (pj) => {
      const ici = fichesDuProjet(pj.dossier).find((y) => y.produit?.sauvegarde === sid);
      if (!ici) return false;
      const rep = ((pj.fondations = pj.fondations ?? {}).reponses = pj.fondations.reponses ?? {});
      const avant = JSON.stringify(pj);
      if (ici.bloc === undefined) ici.bloc = blocRecherche(ici);
      const liens = (rep.rapportsAgents ?? []).filter((l) => lu.idsFiche.includes(l.candidat));
      const cmp = S.comparerFiche(ici, lu.d, { complet: lu.complet, retirees: lu.retirees, presents, liens });
      ajouts = { ...cmp.ajouts, ...cp.ajouts };
      Object.assign(ici, cmp.fusion, { copies: [...new Set([...sauf, ...cp.copies])] });
      if (lu.complet) ici.complements = lu.d.complements; // lecture seule : suit la fiche (2026-12-16)
      const lots = () => S.regrouper([...S.casesDeLaFiche(lu.d, rep, pj.dossier.deposes ?? [], ici.ignores ?? []), ...cmp.elements]);
      if (demande) {
        const choisis = lots().filter((g) => demande.has(g.id));
        out.traites += choisis.length;
        const faits = new Set(choisis.flatMap((g) => g.elements.map((e) => e.sig)));
        if (reponse.garder) ici.ignores = [...new Set([...(ici.ignores ?? []), ...faits])].slice(-2000);
        else {
          for (const g of choisis) for (const e of g.elements) e.appliquer(ici, rep, pj);
          const page = ici.infos.find((i) => i.cle === "pageConcurrent")?.valeur;
          ici.produit = { ...ici.produit, lien: page || ici.produit.lien, boutique: ici.infos.find((i) => i.cle === "boutique")?.valeur || ici.produit.boutique };
          if (choisis.length) S.rafraichirBloc(ici, rep);
        }
        cmp.elements = cmp.elements.filter((e) => !faits.has(e.sig));
      }
      points = lots();
      // Rien de différent entre la fiche et le projet : la note de lecture reprend la fiche d'aujourd'hui.
      const note = (rep.notesAgents ?? []).find((n) => n.origine?.sauvegarde === sid);
      if (note && lu.complet && !points.length && !(ici.ignores ?? []).length) {
        const texte = noteFiche(x, lu);
        if (note.texte !== texte) Object.assign(note, { texte, majLe: new Date().toISOString() });
      }
      if (S.phraseAjouts(ajouts)) {
        ici.suivis = [...(ici.suivis ?? []), { le: new Date().toISOString(), ajouts }].slice(-10);
        out.ajouts++;
      }
      suivis = ici.suivis ?? [];
      if (JSON.stringify(pj) === avant) return false;
      ici.suiviLe = new Date().toISOString();
    });
    out.fiches.push({ sid, nom: lu.d.produit.nom, points: points.map(S.pourEcran), ajoute: S.phraseAjouts(ajouts), dernier: suivis.at(-1) ? { le: suivis.at(-1).le, texte: S.phraseAjouts(suivis.at(-1).ajouts) } : null, echecs: [...lu.echecs, ...cp.echecs] });
  }
  return out;
}

function texteLancement(c) {
  return [
    `Produit lancé depuis la Recherche : ${c.nom}${c.moi ? " (proposé par toi)" : ` (verdict de l'agent : ${c.verdict})`}`,
    c.sources?.length ? `Origine : ${c.sources.map((s) => `${s.titre} (${String(s.le ?? "").slice(0, 10)})`).join(", ")}.` : "",
    c.lien ? `Lien : ${c.lien}` : "",
    c.boutique ? `Boutique repérée : ${c.boutique}` : "",
    c.notes ? `Ce que tu savais : ${c.notes}` : "",
    c.mesures?.length ? `Mesures : ${c.mesures.map(([k, v]) => `${k} ${v}`).join(" · ")}.` : "",
    c.produitConcret ? `Produit (interprétation IA) : ${c.produitConcret}` : "",
    c.pourquoi ? `Pourquoi (IA) : ${c.pourquoi}` : "",
    c.angle ? `Angle (IA) : ${c.angle}` : "",
    c.risques?.length ? `Risques : ${c.risques.join(" · ")}` : "",
    // Avis des agents (2026-12-03) : ils se perdaient dans la copie vers « Produits à lancer ».
    ...(c.analyses ?? []).filter((a) => a.verdict).map((a) => `Avis de ${a.agent} (${String(a.le ?? "").slice(0, 10)}) : ${a.verdict}${a.score != null ? ` ${a.score}/10` : ""}${a.resume ? ` — ${a.resume}` : ""}`),
    ...(c.ajouts ?? []).map((a) => `[${a.rubrique}] ${a.texte}${a.source ? ` (${a.source})` : ""}${a.agent ? ` · ${a.agent}` : ""}`),
    "Limites : relevés WinningHunter et réponses d'agents à leur date, sur des échantillons ; interprétations de l'IA à vérifier. Observation, pas preuve de ton produit.",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function candidatsRoute(req, res, parts, ctx) {
  try {
    return await routeInterne(req, res, parts, ctx);
  } catch (e) {
    return ctx.json(res, 500, { error: e.message });
  }
}

// Liens fournisseurs : un seul endroit à la fois. Ils suivent le produit de sa case à sa fiche, et retour.
function lireLiens(recus) {
  const liens = {};
  for (const cle of ["teemdrop", "cj", "alibaba"]) {
    if (typeof recus?.[cle] !== "string") continue;
    const r = lireLien(cle, recus[cle]);
    if (r.erreur) return { liens: {}, erreur: r.erreur };
    liens[cle] = r.lien;
  }
  return { liens };
}
function fournisseursVersFiche(e, item) {
  const s = e.etats[item.source?.candidat];
  if (s?.fournisseurs) poserFournisseurs(item, s.fournisseurs, true), delete s.fournisseurs;
  if (s?.infosAgents) (item.infosAgents = s.infosAgents), delete s.infosAgents;
  if (s?.reponsesFournisseur) (item.reponsesFournisseur = s.reponsesFournisseur), delete s.reponsesFournisseur;
  if (s?.plusTard) (item.plusTard = s.plusTard), delete s.plusTard;
}
function fournisseursVersCase(e, x, cid) {
  const l = liensFournisseurs(x);
  if (!/^[pm]-/.test(cid ?? "")) return;
  if (Object.keys(l).length) poserFournisseurs((e.etats[cid] ??= {}), l);
  if (x?.infosAgents?.length) (e.etats[cid] ??= {}).infosAgents = x.infosAgents;
  if (x?.reponsesFournisseur) (e.etats[cid] ??= {}).reponsesFournisseur = x.reponsesFournisseur;
  if (x?.plusTard) (e.etats[cid] ??= {}).plusTard = x.plusTard;
}

async function routeInterne(req, res, parts, { root, readBody, json }) {
  // Statistiques des pubs d un produit et pubs à modeler (2026-12-08) : server/pubs-produit.mjs.
  if (parts[1] === "pubs") {
    const { pubsRoute } = await import("./pubs-produit.mjs");
    return pubsRoute(req, res, parts, { root, readBody, json });
  }
  // Bouton « Mettre à jour » (2026-12-12) : ce qui ne suit plus le contenu de la fiche.
  if (parts[1] === "maj") {
    const { majRoute } = await import("./maj-fiche.mjs");
    return majRoute(req, res, { root, json });
  }
  // « Décortiquer avec Claude » (2026-12-12) : server/decortiquer.mjs.
  if (parts[1] === "decortiquer") {
    const { decortiquerRoute } = await import("./decortiquer.mjs");
    return decortiquerRoute(req, res, parts, { root, readBody, json });
  }
  // Informations sourcées d une fiche (2026-12-08, lot 3) : server/infos-fiche.mjs.
  if (parts[1] === "infos") {
    const { infosRoute } = await import("./infos-fiche.mjs");
    return infosRoute(req, res, parts, { root, readBody, json });
  }
  // GET /api/candidats/rapports/<id> → liste ; /api/candidats/rapport/<id>/<fichier> → texte.
  if (req.method === "GET" && parts[1] === "rapports" && /^[pms]-[a-z0-9-]{1,90}$/.test(parts[2] ?? "")) {
    // Autres fichiers joints (2026-12-01) : maquette HTML, PDF, images… du même dossier.
    const dir = dossierRapports(root, parts[2]);
    const { stat } = await import("node:fs/promises");
    const joints = async (d) => {
      const out = [];
      if (existsSync(d))
        for (const f of (await readdir(d)).filter((x) => FICHIER_JOINT.test(x) && !FICHIER_RAPPORT.test(x)).sort()) {
          const st = await stat(join(d, f)).catch(() => null);
          out.push({ fichier: f, taille: st?.size ?? 0 });
        }
      return out;
    };
    const autres = await joints(dir);
    const autresRetires = await joints(join(dir, "_retires"));
    // Analyses retirées (2026-12-12) : fichiers dans _retires/, avis dans avisRetires ; rien n'est supprimé.
    const e = await lireEtat(root);
    const avisRetires = [...(e.mes.find((x) => x.id === parts[2])?.avisRetires ?? []), ...(e.etats[parts[2]]?.avisRetires ?? [])];
    return json(res, 200, { rapports: await listerRapports(root, parts[2]), autres, retires: await listerRapports(root, parts[2], "_retires"), avisRetires, autresRetires });
  }
  if (req.method === "GET" && parts[1] === "fichier" && /^[pms]-[a-z0-9-]{1,90}$/.test(parts[2] ?? "") && FICHIER_JOINT.test(parts[3] ?? "")) {
    let f = join(dossierRapports(root, parts[2]), parts[3]);
    if (!existsSync(f)) f = join(dossierRapports(root, parts[2]), "_retires", parts[3]); // retiré de la fiche, encore lisible
    if (!existsSync(f)) return json(res, 404, { error: "Fichier introuvable." });
    const ext = parts[3].split(".").pop().toLowerCase();
    const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", txt: "text/plain; charset=utf-8", csv: "text/csv; charset=utf-8", md: "text/markdown; charset=utf-8" };
    const tel = new URL(req.url, "http://x").searchParams.has("telecharger");
    // Une maquette HTML s'ouvre sans ses scripts (lecture seule).
    res.writeHead(200, { "Content-Type": TYPES[ext] ?? "application/octet-stream", ...(ext.startsWith("htm") ? { "Content-Security-Policy": "script-src 'none'" } : {}), ...(tel ? { "Content-Disposition": `attachment; filename="${parts[3]}"` } : {}) });
    const { createReadStream } = await import("node:fs");
    return createReadStream(f).pipe(res);
  }
  if (req.method === "GET" && parts[1] === "rapport" && /^[pms]-[a-z0-9-]{1,90}$/.test(parts[2] ?? "") && FICHIER_RAPPORT.test(parts[3] ?? "")) {
    let f = join(dossierRapports(root, parts[2]), parts[3]);
    if (!existsSync(f)) f = join(dossierRapports(root, parts[2]), "_retires", parts[3]); // retiré de la fiche, encore lisible depuis un projet
    if (!existsSync(f)) return json(res, 404, { error: "Rapport introuvable." });
    res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", ...(new URL(req.url, "http://x").searchParams.has("telecharger") ? { "Content-Disposition": `attachment; filename="${parts[3]}"` } : {}) });
    return res.end(await readFile(f, "utf8"));
  }
  // Aperçu d'un produit trouvé par un agent, avant de créer sa fiche (2026-12-14).
  if (req.method === "GET" && parts[1] === "synthese" && /^[pms]-[a-z0-9-]{1,90}$/.test(parts[2] ?? "")) {
    const { etatResume } = await import("./resume-agents.mjs");
    return json(res, 200, await etatResume(root, parts[2]));
  }
  if (req.method === "GET" && parts[1] === "poids") {
    const { poidsImage } = await import("./apercu-produit.mjs");
    return json(res, 200, { octets: await poidsImage(court(new URL(req.url, "http://x").searchParams.get("image"), 600)).catch(() => 0) });
  }
  if (req.method === "GET" && parts[1] === "apercu") {
    const q = new URL(req.url, "http://x").searchParams;
    const { apercuProduit } = await import("./apercu-produit.mjs");
    return json(res, 200, await apercuProduit({ lien: court(q.get("lien"), 600), boutique: court(q.get("boutique"), 160), nom: court(q.get("nom"), 140) }));
  }
  if (req.method === "GET") {
    const { agentsEnCours } = await import("./recherche.mjs");
    const titres = await titresAgents(root);
    const candidats = sansRepetes(await listerCandidats(root), (await lireEtat(root)).sauvegardes);
    const { resumesPubs } = await import("./pubs-produit.mjs");
    return json(res, 200, { definitifs: Object.entries((await lireEtat(root)).etats).filter(([, e]) => e?.definitif).map(([id]) => id), supprimes: Object.entries((await lireEtat(root)).etats).filter(([, e]) => e?.supprime).map(([id]) => id), ordres: await lireOrdres(root), pubs: await resumesPubs(root).catch(() => ({})), candidats, sauvegardes: await avecImages(root, (await lireEtat(root)).sauvegardes, candidats), enCours: agentsEnCours().map(([agent, etape]) => ({ agent, titre: titres[agent] ?? agent, etape })), rubriques: RUBRIQUES });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = (await readBody(req).catch(() => ({}))) || {};
  const id = String(b.id ?? "");
  const champs = (x) => ({ nom: court(x.nom, 90), lien: court(x.lien, 400), prix: court(x.prix, 30), cout: court(x.cout, 30), notes: court(x.notes, 1500) });

  // Produits sauvegardés (2026-12-01) : sous-dossier de « Recherche produits ».
  // Une COPIE du produit (il reste même s'il quitte la grille), avec sa source :
  // grille, agent, WinningHunter, Claude ou autre.
  if (b.action === "sauver") {
    const p = b.produit ?? {};
    const nom = court(p.nom, 140);
    if (!nom) return json(res, 400, { error: "Donne au moins un nom au produit." });
    const src = b.source ?? {};
    const item = {
      id: `s-${Date.now().toString(36)}`,
      nom,
      image: court(p.image, 600),
      lien: court(p.lien, 400),
      boutique: court(p.boutique, 120),
      prix: court(p.prix, 30),
      verdict: court(p.verdict, 30),
      mesures: (Array.isArray(p.mesures) ? p.mesures : []).slice(0, 24).filter((m) => Array.isArray(m)).map(([k, v]) => [court(String(k), 80), court(String(v), 120)]),
      notes: court(p.notes, 3000),
      // Détails complets d'une recherche (Claude, WinningHunter, agent) : texte libre (Markdown) et sources.
      recherche: String(p.recherche ?? "").replace(/\r/g, "").slice(0, 40000).trim(), // retours à la ligne gardés (Markdown)
      sources: (Array.isArray(p.sources) ? p.sources : []).slice(0, 30).map((x) => ({ titre: court(x?.titre, 160), url: court(x?.url, 600) })).filter((x) => x.url || x.titre),
      source: { type: ["grille", "agent", "winninghunter", "claude", "autre"].includes(src.type) ? src.type : "autre", agent: court(src.agent, 90), candidat: court(src.candidat, 90) },
      le: new Date().toISOString(),
    };
    // Dossiers (2026-12-02) : sans « dossier » = Produits à lancer ;
    // "whitelabeler" = Produits Whitelabeler à valider (score, prometteur, lien Teemdrop).
    if (p.dossier === "whitelabeler") item.dossier = "whitelabeler";
    if (typeof p.score === "number") item.score = Math.round(p.score * 10) / 10;
    if (p.prometteur) item.prometteur = true;
    if (p.teemdrop) item.teemdrop = court(p.teemdrop, 400);
    if (p.teemdropInfo) item.teemdropInfo = court(p.teemdropInfo, 300);
    const televersee = await imageTeleversee(root, item.id, p.imageData); // couverture ajoutée dans l'aperçu
    if (televersee) item.image = televersee;
    const meme = await chercherDeja(root, item, item.source.candidat);
    // Sa case est déjà dans « En attente », pas encore triée : la fiche s'y relie, au lieu d'un doublon.
    if (meme?.aTrier && !item.source.candidat) item.source = { ...item.source, type: "grille", candidat: meme.id };
    else if (meme && !(meme.aTrier && item.source.candidat)) return json(res, 200, { ok: true, ...meme });
    const retiresGrille = item.source.candidat ? (await listerCandidats(root)).find((y) => y.id === item.source.candidat)?.concurrentsRetires : null;
    if (retiresGrille?.length) item.concurrentsRetires = retiresGrille;
    const r = await muter(root, (e) => {
      const deja = e.sauvegardes.find((x) => (item.source.candidat && x.source?.candidat === item.source.candidat) || (norm(x.nom) === norm(item.nom) && (x.boutique || "") === (item.boutique || "")));
      if (deja) return { deja: true, id: deja.id };
      fournisseursVersFiche(e, item);
      e.sauvegardes.unshift(item);
      return { id: item.id };
    });
    return json(res, 200, { ok: true, ...r });
  }
  // Renvoyer vers la grille (2026-12-03) : un produit des dossiers qui n a pas de case dans la
  // grille y est DÉPLACÉ (un seul endroit) : nouvelle case « Mes produits » avec nom, lien, prix,
  // image, notes et chiffres ; ses fichiers joints et sa recherche détaillée suivent (fichiers) ;
  // sa fiche de dossier est retirée.
  if (b.action === "renvoyerGrille") {
    const x = (await lireEtat(root)).sauvegardes.find((y) => y.id === b.sid);
    if (!x) return json(res, 404, { error: "Produit introuvable." });
    if (/^[pm]-/.test(x.source?.candidat ?? "")) return json(res, 400, { error: "Ce produit a déjà sa case dans la grille : utilise « Remettre »." });
    const nid = `m-${Date.now().toString(36)}`;
    const chiffres = (x.mesures ?? []).map(([k, v]) => `${k} : ${v}`).join(" · ");
    const item = {
      id: nid,
      nom: court(x.nom, 90),
      lien: court(x.lien || "", 400),
      prix: court(x.prix || "", 30),
      cout: "",
      notes: court([x.notes, x.teemdropInfo ? `Teemdrop : ${x.teemdropInfo}` : "", chiffres ? `Chiffres relevés (${x.source?.agent || x.source?.type || "recherche"}) : ${chiffres}` : ""].filter(Boolean).join(" · "), 1500),
      ...(x.image ? { image: court(x.image, 600) } : {}),
      le: new Date().toISOString(),
      ajouts: [],
    };
    const { cp, mkdir: mk, writeFile: wf } = await import("node:fs/promises");
    const src = dossierRapports(root, x.id);
    const dst = dossierRapports(root, nid);
    await mk(dst, { recursive: true });
    if (existsSync(src)) await cp(src, dst, { recursive: true }).catch(() => {});
    if (x.recherche) {
      const le = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
      const sources = (x.sources ?? []).map((s) => `- ${s.titre || s.url}${s.url ? ` : ${s.url}` : ""}`).join("\n");
      await wf(join(dst, `${le}-claude-fiche-du-dossier.md`), `# Fiche du dossier — ${x.nom}\n\nDétails de la recherche gardés quand le produit est revenu dans la grille (${le.slice(0, 10)}).\n\n---\n\n${x.recherche}\n${sources ? `\n## Sources\n${sources}\n` : ""}`, "utf8").catch(() => {});
    }
    await muter(root, (e) => {
      e.mes.unshift(item);
      fournisseursVersCase(e, x, nid);
      e.sauvegardes = e.sauvegardes.filter((y) => y.id !== x.id);
    });
    return json(res, 200, { ok: true, id: nid });
  }
  // Analyses des agents (2026-12-12) : retirer un avis et son compte rendu de la fiche, ou les remettre.
  // Un compte rendu retiré n'est plus lu par les agents ni par les informations classées.
  if (b.action === "retirerAnalyses" || b.action === "remettreAnalyses") {
    const retirer = b.action === "retirerAnalyses";
    const lignes = (Array.isArray(b.lignes) ? b.lignes : []).slice(0, 60);
    const ID = /^[pms]-[a-z0-9-]{1,90}$/;
    if (!lignes.length || lignes.some((l) => (l.fichier && (!ID.test(l.candidat ?? "") || !(FICHIER_RAPPORT.test(l.fichier) || FICHIER_JOINT.test(l.fichier)))) || (l.avis && !ID.test(id)))) return json(res, 400, { error: "Analyse inconnue." });
    const { rename } = await import("node:fs/promises");
    const bouge = lignes.filter((x) => x.fichier).map((l) => {
      const dir = dossierRapports(root, l.candidat);
      const [de, vers] = retirer ? [join(dir, l.fichier), join(dir, "_retires", l.fichier)] : [join(dir, "_retires", l.fichier), join(dir, l.fichier)];
      return { dir, de, vers };
    });
    // Tout est vérifié avant le premier déplacement : jamais un retrait à moitié fait.
    if (bouge.some((y) => existsSync(y.de) && existsSync(y.vers))) return json(res, 409, { error: "Un compte rendu du même nom est déjà là : rien n'a été changé." });
    for (const { dir, de, vers } of bouge) {
      if (!existsSync(de)) continue;
      await mkdir(join(dir, "_retires"), { recursive: true });
      await rename(de, vers);
    }
    const avis = lignes.filter((l) => l.avis);
    // Un simple fichier joint (image, PDF…) n'a pas servi au résumé.
    const lus = lignes.filter((l) => l.avis || FICHIER_RAPPORT.test(l.fichier ?? ""));
    const touches = new Set((lus.length ? [id, ...lus.map((l) => l.candidat)] : []).filter((v) => ID.test(v ?? "")));
      await muter(root, (e) => {
        // Le résumé s'appuyait sur ces comptes rendus : signalé « à refaire » (le texte reste).
        for (const r of [...e.mes.filter((x) => touches.has(x.id)), ...[...touches].map((t) => e.etats[t]), ...e.sauvegardes.filter((x) => touches.has(x.id) || touches.has(x.source?.candidat))]) if (r?.resume) r.resume.perime = true;
        const [de, vers] = retirer ? ["analyses", "avisRetires"] : ["avisRetires", "analyses"];
        for (const cible of [e.mes.find((x) => x.id === id), e.etats[id]].filter(Boolean)) {
          const pris = (cible[de] ?? []).filter((a) => avis.some((l) => l.avis.agent === a.agent && l.avis.le === a.le));
          if (!pris.length) continue;
          cible[de] = cible[de].filter((a) => !pris.includes(a));
          cible[vers] = [...(cible[vers] ?? []), ...pris].sort((x, y) => String(x.le).localeCompare(String(y.le)));
        }
      });
    return json(res, 200, { ok: true });
  }
  if (b.action === "retirerSauve") {
    // partout (2026-12-02) : « Supprimer » dans un dossier supprime aussi le produit de la grille
    // (et ses autres copies). Sans partout (☆ de la grille re-cliqué) : seulement la copie sauvegardée.
    await muter(root, (e) => {
      const x = e.sauvegardes.find((y) => y.id === b.sid);
      const cid = b.partout ? x?.source?.candidat || "" : "";
      if (!b.partout) for (const y of e.sauvegardes) if (y.id === b.sid || (b.candidat && y.source?.candidat === b.candidat)) fournisseursVersCase(e, y, y.source?.candidat);
      e.sauvegardes = e.sauvegardes.filter((y) => y.id !== b.sid && (!b.candidat || y.source?.candidat !== b.candidat) && (!cid || y.source?.candidat !== cid));
      // Ligne d'un résultat d'agent (2026-12-14) : supprimée ici, elle ne revient pas dans la liste de l'agent
      // (même repère que FichesAgent.jsx).
      if (b.partout && x?.source?.type === "agent") e.etats[`p-ligne-${norm(`${x.nom} ${x.boutique ?? ""}`)}`] = { supprime: true, le: new Date().toISOString() };
      if (/^m-/.test(cid)) (e.mes = e.mes.filter((m) => m.id !== cid)), delete e.etats[cid];
      else if (/^p-/.test(cid)) e.etats[cid] = { supprime: true, le: new Date().toISOString() };
    });
    return json(res, 200, { ok: true });
  }
  // Concurrent retiré de la fiche (2026-12-12), ou remis : gardé à part, les avis des agents, le
  // résumé et les relevés ne changent pas. Un concurrent retiré ne part plus vers un projet.
  if (b.action === "retirerConcurrent" || b.action === "remettreConcurrent") {
    const noms = (Array.isArray(b.noms) ? b.noms : []).map((n) => court(n, 160)).filter(Boolean).slice(0, 20);
    const site = court(b.site, 120).toLowerCase();
    if (!noms.length && !site) return json(res, 400, { error: "Concurrent inconnu." });
    const gCid = !b.sid && /^[pm]-[a-z0-9-]{1,90}$/.test(String(b.cid ?? "")) ? String(b.cid) : null;
    const ok = await muter(root, (e) => {
      const x = gCid ? (gCid.startsWith("m-") ? e.mes.find((m) => m.id === gCid) : (e.etats[gCid] ??= {})) : e.sauvegardes.find((y) => y.id === b.sid);
      if (!x) return false;
      const cle = (y) => JSON.stringify([y.noms?.[0] ?? "", y.site ?? ""]);
      const moi = { noms, site, le: new Date().toISOString() };
      x.concurrentsRetires = (x.concurrentsRetires ?? []).filter((y) => cle(y) !== cle(moi));
      if (b.action === "retirerConcurrent") x.concurrentsRetires.push(moi);
      if (!x.concurrentsRetires.length) delete x.concurrentsRetires;
      return true;
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 404, { error: "Produit introuvable." });
  }
  // Résumé de la fiche (2026-12-11) : ChatGPT propose, l'utilisateur valide. Sources : page produit,
  // relevé, chiffres, contenus Amazon/Reddit collés ; concurrents seulement s'ils y sont nommés.
  if (b.action === "synthese") {
    const { refaireResume } = await import("./resume-agents.mjs");
    const r = await refaireResume(root, id);
    return json(res, r.error ? 400 : 200, r);
  }
  if (b.action === "resumer" || b.action === "resumeValider" || b.action === "resumeEffacer") {
    // Produit de la grille (cid) : résumé gardé avec le produit (mes : sur la ligne ; agents : dans etats).
    const gCid = !b.sid && /^[pm]-[a-z0-9-]{1,90}$/.test(String(b.cid ?? "")) ? String(b.cid) : null;
    const cibleResume = (e) => (gCid ? (gCid.startsWith("m-") ? e.mes.find((m) => m.id === gCid) : (e.etats[gCid] ??= {})) : e.sauvegardes.find((y) => y.id === b.sid));
    if (b.action !== "resumer") {
      await muter(root, (e) => {
        const x = cibleResume(e);
        if (!x?.resume) return;
        if (b.action === "resumeValider") x.resume.valide = true;
        else delete x.resume;
      });
      return json(res, 200, { ok: true });
    }
    const e0 = await lireEtat(root);
    const x = gCid ? (await listerCandidats(root)).find((y) => y.id === gCid) : e0.sauvegardes.find((y) => y.id === b.sid);
    if (!x) return json(res, 404, { error: "Produit introuvable." });
    const { loadEnv } = await import("vite");
    const env = loadEnv("development", root, "");
    if (!env.OPENAI_API_KEY) return json(res, 400, { error: "Clé ChatGPT absente." });
    const cid = gCid ?? x.source?.candidat;
    const cG = cid ? (await listerCandidats(root)).find((y) => y.id === cid) : null;
    const sources = [];
    let page = "";
    if (x.lien) {
      try {
        const { textePageProduit } = await import("./fondations-site.mjs");
        page = await textePageProduit(x.lien);
        sources.push("page du produit");
      } catch {}
    }
    const { empreinteResume } = await import("./maj-fiche.mjs");
    const empreinte = await empreinteResume(root, x, cG); // prise avant l'écriture : un ajout pendant la rédaction compte
    const collages = (cG?.collages ?? []).map((y) => `[${y.type === "descriptif" ? `Contenu ${y.source}` : `Avis ${y.source}`}] ${String(y.texte ?? "").slice(0, 6000)}`).join("\n\n").slice(0, 12000);
    if (collages) sources.push("contenus Amazon/Reddit collés");
    if (x.recherche) sources.push("relevé de la recherche");
    // Étude des agents (rapports .md de la fiche et du produit de la grille) : passages sur les
    // concurrents et les prix, et les adresses citées (2026-12-11).
    let etude = "";
    // Avatars (2026-12-12) : ce que les comptes rendus disent des clients types.
    const CLIENTS = /avatars?\b|personas?\b|clients? (cible|id[ée]a|type)|target (customer|audience)|\blaser\b|public cible|douleurs?/i;
    let clients = "";
    const textes = []; // { nom, t } : d'où vient chaque extrait
    for (const id of [x.id, cid].filter((v) => /^[pms]-[a-z0-9-]{1,90}$/.test(v ?? ""))) {
      const dir = join(root, "agents", "rapports", id);
      if (!existsSync(dir)) continue;
      for (const f of (await readdir(dir)).filter((n) => n.endsWith(".md")).sort()) {
        const txt = await readFile(join(dir, f), "utf8").catch(() => "");
        const garde = [];
        const gens = [];
        let dans = false;
        let dansGens = false;
        for (const l of txt.split("\n")) {
          if (/^#{1,4}\s/.test(l)) dansGens = CLIENTS.test(l);
          if (dansGens || CLIENTS.test(l)) gens.push(l);
          if (/^#{1,4}\s/.test(l)) dans = /concurren|compet|alternativ|prix|march[ée]/i.test(l);
          if (dans || /concurren|compet|vs\.?\s|https?:\/\//i.test(l)) garde.push(l);
        }
        const nomR = /-claude-/.test(f) ? "Claude" : f.replace(/^[0-9T-]+-/, "").replace(/^(shopfunnels|whitelabeler)-/, "").replace(/-v-\d+(?=\.md$)/, "").replace(/\.md$/, "").split("-").map((m) => (m === "ai" ? "AI" : m[0]?.toUpperCase() + m.slice(1))).join(" ");
        textes.push({ nom: nomR, t: txt });
        if (gens.length) clients += `\n[Rapport ${nomR}, ${f.slice(0, 10)}]\n${gens.join("\n").slice(0, 2500)}\n`;
        if (garde.length) etude += `\n[Rapport ${f.replace(/^[0-9T-]+-/, "").replace(/\.md$/, "")}]\n${garde.join("\n").slice(0, 7000)}\n`;
      }
    }
    etude = etude.slice(0, 20000);
    clients = clients.slice(-16000); // les comptes rendus les plus récents sont à la fin
    textes.reverse(); // à extrait égal, le plus récent est cité
    textes.push({ nom: "avis collés", t: collages }, { nom: "page du produit", t: page }, { nom: "relevé", t: String(x.recherche ?? "") });
    if (etude || clients) sources.push("étude des agents");
    const corpus = [x.nom, x.lien, x.boutique, page, x.recherche, collages, x.teemdropInfo, etude].join("\n").toLowerCase();
    const consigne = [
      `Tu résumes un produit e-commerce pour une fiche de recherche, en français simple. Produit : « ${x.nom} »${x.boutique ? `, vendu par ${x.boutique}` : ""}${x.prix ? ` à ${x.prix}` : ""}.`,
      "Règle absolue : n'écris que ce que disent les SOURCES ci-dessous. N'invente aucun chiffre, aucune preuve, aucun avis, aucun concurrent. Si une information manque, laisse le champ vide.",
      "Réponds uniquement en JSON : {\"produit\": \"ce que c'est, 1 à 2 phrases\", \"usage\": \"à quoi il sert et pour qui, 1 à 2 phrases\", \"caracteristiques\": [\"5 à 8 caractéristiques courtes (composition, dosage, format, quantité, goûts, etc.)\"], \"concurrents\": [{\"nom\": \"marque ou produit concurrent nommé dans les sources\", \"site\": \"domaine s'il apparaît dans les sources, sinon vide\", \"source\": \"Amazon, relevé ou page\"}], \"avatars\": [{\"nom\": \"qui, en 3 à 10 mots, avec l'âge si une source le donne\", \"detail\": \"son problème et ce qu'il cherche, 1 à 2 phrases\", \"extrait\": \"5 à 15 mots copiés mot pour mot d'une source, qui décrivent ce client\"}]}",
      "Les avatars : les clients types de CE produit décrits dans les sources (pas ceux d'un autre produit ou d'une variante déconseillée), 4 au plus, le principal d'abord. Chacun doit être une personne vraiment différente (autre situation ou autre raison d'acheter) : fusionne ceux qui se recoupent, 1 ou 2 avatars suffisent souvent. Donne l'âge, le sexe et la situation quand les sources les disent, et ce qui l'agace concrètement. L'extrait doit être recopié exactement, dans sa langue, d'un seul tenant, sinon l'avatar est rejeté. Aucun avatar dans les sources : liste vide.",
      "Les concurrents : toutes les marques concurrentes explicitement nommées dans les sources (étude des agents, contenus Amazon, relevé), pas le produit lui-même ni sa marque, 12 au plus, les plus importantes d'abord. Site : le domaine de la marque s'il apparaît dans les sources (par ex. dans une adresse citée). Source : « étude des agents », « Amazon » ou « relevé ».",
      page ? `\nSOURCE — PAGE DU PRODUIT :\n${page}` : "",
      x.recherche ? `\nSOURCE — RELEVÉ DE LA RECHERCHE :\n${String(x.recherche).slice(0, 5000)}` : "",
      x.teemdropInfo ? `\nSOURCE — FOURNISSEUR : ${x.teemdropInfo}` : "",
      collages ? `\nSOURCE — CONTENUS COLLÉS PAR L'UTILISATEUR :\n${collages}` : "",
      etude ? `\nSOURCE — ÉTUDE DES AGENTS (passages sur la concurrence et les prix) :\n${etude}` : "",
      clients ? `\nSOURCE — ÉTUDE DES AGENTS (passages sur les clients) :\n${clients}` : "",
    ].filter(Boolean).join("\n");
    let r;
    try {
      const { ia } = await import("./recherche.mjs");
      r = await ia(env, consigne);
    } catch (err) {
      return json(res, 502, { error: `ChatGPT n'a pas répondu : ${court(err.message, 160)}` });
    }
    // Garde-fous en aval : concurrents nommés dans les sources seulement, site seulement s'il y figure.
    const soi = String(x.boutique ?? "").toLowerCase().replace(/^www\./, "");
    const concurrents = (Array.isArray(r?.concurrents) ? r.concurrents : [])
      .map((c) => ({ nom: court(c?.nom, 80), site: court(String(c?.site ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""), 80), source: court(c?.source, 40) }))
      .filter((c) => c.nom && corpus.includes(c.nom.toLowerCase().slice(0, 24)) && c.nom.toLowerCase() !== String(x.nom).toLowerCase())
      .map((c) => ({ ...c, site: c.site && corpus.includes(c.site) && c.site !== soi ? c.site : "" }))
      .slice(0, 12);
    // Avatar gardé seulement si son extrait est vraiment dans une source ; l'agent cité vient de là.
    const plat = (t) => String(t ?? "").toLowerCase().replace(/[’‘]/g, "'").replace(/[*_`|#>«»"“”]/g, " ").replace(/\s+/g, " ").trim();
    const lus = textes.map((y) => ({ nom: y.nom, t: plat(y.t) }));
    const avatars = (Array.isArray(r?.avatars) ? r.avatars : [])
      .map((a) => {
        const ex = plat(a?.extrait).replace(/[.…;:,]+$/, "");
        return { nom: court(a?.nom, 120), detail: court(a?.detail, 400), source: ex.split(" ").length >= 3 ? (lus.find((y) => y.t.includes(ex))?.nom ?? "") : "" };
      })
      .filter((a) => a.nom && a.source)
      .slice(0, 4);
    const resume = {
      le: new Date().toISOString(),
      modele: "ChatGPT",
      produit: court(r?.produit, 400),
      usage: court(r?.usage, 400),
      caracteristiques: (Array.isArray(r?.caracteristiques) ? r.caracteristiques : []).map((t) => court(t, 160)).filter(Boolean).slice(0, 8),
      concurrents,
      avatars,
      sources,
      empreinte,
      valide: false,
    };
    if (!resume.produit && !resume.caracteristiques.length) return json(res, 502, { error: "Résumé vide : les sources ne disent pas assez sur le produit." });
    // Effacé, ou déjà refait ailleurs, pendant la rédaction : ce texte-ci ne le remplace pas.
    const range = await muter(root, (e) => {
      const y = cibleResume(e);
      if (!y || (y.resume?.le ?? "") !== (x.resume?.le ?? "")) return false;
      y.resume = resume;
      return true;
    });
    if (!range) return json(res, 409, { error: "Le résumé a été effacé ou refait pendant la rédaction : rien n'a été remplacé." });
    return json(res, 200, { ok: true, resume });
  }
  if (b.action === "ordonner") {
    if (!["attente", "lancer", "ecartes", "projets"].includes(b.dossier)) return json(res, 400, { error: "Dossier inconnu." });
    const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => /^(w:)?[a-z0-9][a-z0-9-]{1,95}$/.test(x)))].slice(0, 1000);
    const { writeAtomic } = await import("./commun.mjs");
    const ecrire = fileOrdres.then(async () => writeAtomic(fichierOrdres(root), JSON.stringify({ ...(await lireOrdres(root)), [b.dossier]: ids }, null, 1) + "\n"));
    fileOrdres = ecrire.catch(() => {});
    await ecrire;
    return json(res, 200, { ok: true });
  }
  // Liens Teemdrop, CJ Dropshipping et Alibaba (2026-12-20) : seules les cases reçues changent.
  // Infos ajoutées pour les agents (« infosAgents ») : même endroit, une ligne ajoutée ou retirée.
  // Réponses du fournisseur (« reponseFournisseur ») : une question à la fois, vide = retirée.
  if (b.action === "fournisseurs" || b.action === "infosAgents" || b.action === "reponseFournisseur" || b.action === "plusTard") {
    const { liens, erreur } = lireLiens(b.liens);
    if (erreur) return json(res, 400, { error: erreur });
    const info = String(b.ajouter ?? "").replace(/\r/g, "").trim().slice(0, 3000);
    if (b.action === "infosAgents" && !info && !b.retirer) return json(res, 400, { error: "Écris d'abord tes nouvelles infos." });
    if (b.action === "reponseFournisseur" && (typeof b.texte !== "string" || !poserReponse({}, b.cle, b.texte))) return json(res, 400, { error: "Question inconnue." });
    // « Pas maintenant » (2026-12-24) : retire une chose du rouge, sans rien remplir.
    if (b.action === "plusTard" && !/^[a-z][a-zA-Z0-9:.-]{1,60}$/.test(b.cle ?? "")) return json(res, 400, { error: "Point inconnu." });
    let infos = null;
    const poser = (cible, sauve) => {
      if (b.action === "plusTard") {
        const l = (cible.plusTard ?? []).filter((k) => k !== b.cle);
        if (b.oui) l.push(b.cle);
        if (l.length) cible.plusTard = l.slice(-40);
        else delete cible.plusTard;
        return;
      }
      if (b.action === "reponseFournisseur") return poserReponse(cible, b.cle, b.texte);
      if (b.action === "fournisseurs") return poserFournisseurs(cible, liens, sauve);
      infos = (cible.infosAgents ?? []).filter((i) => i.id !== b.retirer);
      if (info) infos.push({ id: `i-${Date.now().toString(36)}`, texte: info, le: new Date().toISOString() });
      if (infos.length > 30) infos = infos.slice(-30);
      if (infos.length) cible.infosAgents = infos;
      else delete cible.infosAgents;
    };
    const c = b.sid || !/^[pm]-[a-z0-9-]{1,90}$/.test(id) ? null : (await listerCandidats(root)).find((y) => y.id === id);
    const ok = await muter(root, (e) => {
      const x = e.sauvegardes.find((y) => (b.sid ? y.id === b.sid : c && y.source?.candidat === id));
      if (x) return poser(x, true), true;
      if (!c) return false;
      // Piste d'un agent : sa copie la garde dans la grille, comme pour les autres actions.
      const { statut, ajouts, lance, ancien, analyses, verdictTrouve, dernierAvis, desaccord, variantes, collages, imagesAmazon, pagesSites, fournisseurs, infosAgents, reponsesFournisseur, plusTard, notesFiche, ...reste } = c;
      e.etats[id] = { ...(e.etats[id] ?? {}), ...(id.startsWith("p-") ? { copie: { ...reste, verdict: verdictTrouve ?? reste.verdict } } : {}) };
      poser(e.etats[id], false);
      return true;
    });
    return ok ? json(res, 200, { ok: true, ...(infos ? { infos } : {}) }) : json(res, 404, { error: "Produit introuvable." });
  }
  // Image choisie sur l'ordinateur pour une fiche de « Produits à lancer » (2026-12-20) :
  // la fiche et sa case de la grille montrent la même image.
  if (b.action === "imageSauve") {
    if (typeof b.sid !== "string" || typeof b.imageData !== "string") return json(res, 400, { error: "Image manquante." });
    const image = await imageTeleversee(root, b.sid.replace(/[^a-z0-9-]/gi, "").slice(0, 60) || "s", b.imageData);
    if (!image) return json(res, 400, { error: "Image illisible : choisis un fichier JPG, PNG ou WebP." });
    const ok = await muter(root, (e) => {
      const x = e.sauvegardes.find((y) => y.id === b.sid);
      if (!x) return false;
      x.image = image;
      const m = e.mes.find((y) => y.id === x.source?.candidat);
      if (m) m.image = image;
      return true;
    });
    return ok ? json(res, 200, { ok: true, image }) : json(res, 404, { error: "Fiche introuvable." });
  }
  if (b.action === "modifierSauve") {
    await muter(root, (e) => {
      const x = e.sauvegardes.find((y) => y.id === b.sid);
      if (x) {
        if (typeof b.notes === "string") x.notes = court(b.notes, 3000);
        if (typeof b.recherche === "string") x.recherche = b.recherche.replace(/\r/g, "").slice(0, 40000).trim();
        if (Array.isArray(b.sources)) x.sources = b.sources.slice(0, 30).map((y) => ({ titre: court(y?.titre, 160), url: court(y?.url, 600) })).filter((y) => y.url || y.titre);
        if (Array.isArray(b.mesures)) x.mesures = b.mesures.slice(0, 24).filter((m) => Array.isArray(m)).map(([k, v]) => [court(String(k), 80), court(String(v), 120)]);
        if (typeof b.nom === "string" && b.nom.trim()) x.nom = court(b.nom, 140);
        if (typeof b.prix === "string" && b.prix.trim()) x.prix = court(b.prix.trim(), 30); // prix vu, saisi dans la fiche (2026-12-24)
        // Passer d'un dossier à l'autre (à valider → à lancer) et relier au produit de la grille.
        if (b.dossier === "lancer") delete x.dossier;
        if (b.dossier === "whitelabeler") x.dossier = "whitelabeler";
        // Dossier choisi dans « Produits à lancer » (2026-12-20) : un rangement, pas un lien.
        if (typeof b.groupe === "string") {
          const g = court(b.groupe.trim(), 60);
          if (g) x.groupe = g;
          else delete x.groupe;
        }
        if (typeof b.candidat === "string" && /^[pm]-[a-z0-9-]{1,90}$/.test(b.candidat)) x.source = { ...(x.source ?? {}), candidat: b.candidat };
        if (typeof b.image === "string" && b.image) x.image = court(b.image, 600);
        // Écarter (2026-12-02) : rangé dans « Écartés » du dossier, et dans la grille s'il en vient.
        if (typeof b.ecarte === "boolean") {
          if (b.ecarte) x.ecarte = true;
          else delete x.ecarte;
          const cid = x.source?.candidat;
          if (/^[pm]-[a-z0-9-]{1,90}$/.test(cid ?? "")) e.etats[cid] = { ...(e.etats[cid] ?? {}), statut: b.ecarte ? "écarté" : null };
        }
      }
    });
    return json(res, 200, { ok: true });
  }
  if (b.action === "ajouter") {
    const f = champs(b);
    if (!f.nom) return json(res, 400, { error: "Donne au moins un nom au produit." });
    // pourFiche : case créée par l'atelier pour une fiche qui existe déjà (discussion avec un agent).
    const deja = b.pourFiche ? null : await chercherDeja(root, f);
    if (deja) return json(res, 200, { ok: true, ...deja });
    const { liens, erreur } = lireLiens(b.fournisseurs);
    if (erreur) return json(res, 400, { error: erreur });
    const nid = `m-${Date.now().toString(36)}`;
    const image = await imageTeleversee(root, nid, b.imageData);
    await muter(root, (e) => {
      e.mes.unshift({ id: nid, ...f, ...(image ? { image } : {}), le: new Date().toISOString(), ajouts: [] });
      if (Object.values(liens).some(Boolean)) poserFournisseurs((e.etats[nid] ??= {}), liens);
    });
    return json(res, 200, { ok: true, id: nid });
  }
  if (b.action === "ajouterProduits") {
    const choisis = (Array.isArray(b.items) ? b.items : []).map((x) => ({ nom: court(x.nom, 90), notes: court(x.notes, 600) })).filter((x) => x.nom).slice(0, 15);
    if (!choisis.length) return json(res, 400, { error: "Aucun produit coché." });
    const items = [];
    const dejaLa = [];
    for (const x of choisis) {
      const d = await chercherDeja(root, x);
      if (d) dejaLa.push({ nom: d.nom, ou: d.ou });
      else if (!items.some((y) => memeProduit(x, y))) items.push(x);
    }
    if (!items.length) return json(res, 200, { ok: true, n: 0, dejaLa });
    const le = new Date().toISOString();
    await muter(root, (e) => e.mes.unshift(...items.map((x, i) => ({ id: `m-${Date.now().toString(36)}${i}`, ...x, agent: court(b.agent, 90) || "chat", agentTitre: court(b.agent, 90), le, ajouts: [] }))));
    return json(res, 200, { ok: true, n: items.length, dejaLa });
  }
  if (b.action === "extraire") {
    // Avis ChatGPT : possible sans produit (chat du menu de gauche, mode « produits »).
    if (b.mode !== "produits" && !/^[pm]-[a-z0-9-]{1,90}$/.test(id)) return json(res, 400, { error: "Produit invalide." });
    // Range une réponse d'agent : produits proposés (→ grille) ou
    // informations sur le produit étudié (→ sa cellule). Aperçu à cocher.
    const texte = String(b.texte ?? "").slice(0, 20000);
    if (!texte.trim()) return json(res, 400, { error: "Réponse vide." });
    const { loadEnv } = await import("vite");
    const env = loadEnv("development", root, "");
    if (!env.OPENAI_API_KEY) return json(res, 400, { error: "Clé OpenAI absente (OPENAI_API_KEY)." });
    const { ia } = await import("./recherche.mjs");
    const consigne =
      b.mode === "produits"
        ? `Dans la réponse d'agent ci-dessous, relève les PRODUITS précis qu'elle propose de vendre (pas les catégories vagues, pas les marques concurrentes citées en exemple ; les déclinaisons proposées comme produits à part — pack, version pour un autre public — comptent). Réponds en JSON : {"items":[{"nom":"nom court du produit (français)","notes":"une phrase : pourquoi l'agent le propose, chiffres compris s'il y en a"}]}. Au plus 15. Si aucun produit précis : {"items":[]}.`
        : `Dans la réponse d'agent ci-dessous, relève les informations utiles sur le produit étudié, rangées par rubrique parmi : ${RUBRIQUES.join(", ")}. Une information = une phrase courte et autonome, chiffres et noms compris. source = "WH" si le chiffre vient de WinningHunter (tag [WH]), "Web" s'il vient d'une source web, "Est" pour une estimation ou un avis de l'agent. « Mots des clients » = ce que disent les CLIENTS (avis, commentaires, plaintes) ; les arguments des pubs ou des pages concurrentes vont dans « Angles et accroches ». Un prix ou un coût donné par l'utilisateur n'est pas une information à relever. Garde les réserves et le périmètre de chaque information : boutique entière ou produit, estimation ou mesure, période, pays, devise, promotion, date (ex. « revenu ESTIMÉ de toute la boutique Hismile », pas « Hismile fait »). Une pub n'est jamais un témoignage client, une recommandation n'est jamais une propriété du produit. Mets dans « Conditions et inconnues » les conditions du verdict et ce qui reste inconnu sur le produit. Écris « inconnu » plutôt que de compléter. N'invente rien, ne reformule pas en plus fort. Réponds en JSON : {"items":[{"rubrique":"…","texte":"…","source":"WH|Web|Est"}]}. Au plus 30.`;
    try {
      const etudie = /^[pm]-[a-z0-9-]{1,90}$/.test(id) ? (await listerCandidats(root)).find((x) => x.id === id)?.nom : null;
      const r = await ia(env, `${consigne}${etudie ? `\nProduit étudié dans cette conversation (ne le propose pas lui-même ; ses déclinaisons à part, oui) : ${etudie}.` : ""}\n\n---\n${texte}`);
      return json(res, 200, { items: Array.isArray(r.items) ? r.items.slice(0, 30) : [] });
    } catch (e) {
      return json(res, 502, { error: e.message });
    }
  }
  // Supprimer de la grille (2026-11-27) : tes produits sont effacés ; un résultat
  // d'agent est marqué « supprimé » (il ne revient pas, même s'il réapparaît dans un résultat).
  if (b.action === "supprimerPlusieurs") {
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x) => /^[pm]-[a-z0-9-]{1,90}$/.test(x)).slice(0, 500);
    await muter(root, (e) => {
      for (const x of ids) {
        if (x.startsWith("m-")) e.mes = e.mes.filter((m) => m.id !== x), delete e.etats[x];
        else e.etats[x] = { supprime: true, le: new Date().toISOString() };
      }
      // Supprimé partout : ses copies dans Produits à lancer / Whitelabeler à valider aussi.
      e.sauvegardes = e.sauvegardes.filter((y) => !ids.includes(y.source?.candidat));
    });
    return json(res, 200, { ok: true, n: ids.length });
  }
  // lancerSauve travaille sur un produit sauvegardé (sid), pas sur un produit de la grille.
  if (!["lancerSauve", "reprendreFiche", "suivreFiche", "fichePrincipale"].includes(b.action) && !/^[pm]-[a-z0-9-]{1,90}$/.test(id)) return json(res, 400, { error: "Produit invalide." });
  if (b.action === "supprimer") {
    await muter(root, (e) => {
      if (id.startsWith("m-")) e.mes = e.mes.filter((m) => m.id !== id), delete e.etats[id];
      // definitif (2026-12-14) : ne se montre plus, même dans la liste des produits supprimés.
      else e.etats[id] = { supprime: true, ...(b.definitif === true ? { definitif: true } : {}), le: new Date().toISOString() };
      e.sauvegardes = e.sauvegardes.filter((y) => y.source?.candidat !== id);
    });
    return json(res, 200, { ok: true });
  }

  // Copie d'une piste d'agent au moment où on la travaille (écarter, enrichir,
  // lancer) : elle reste dans la grille même sortie des 3 derniers résultats.
  const copie = async () => {
    if (!id.startsWith("p-")) return null;
    const c = (await listerCandidats(root)).find((x) => x.id === id);
    if (!c) return null;
    const { statut, ajouts, lance, ancien, analyses, verdictTrouve, dernierAvis, desaccord, variantes, collages, imagesAmazon, pagesSites, ...reste } = c;
    return { ...reste, verdict: verdictTrouve ?? reste.verdict };
  };
  const garder = (e, cp) => {
    if (cp) e.etats[id] = { ...(e.etats[id] ?? {}), copie: cp };
  };

  if (b.action === "modifier") {
    const f = champs(b);
    if (!f.nom) return json(res, 400, { error: "Le nom ne peut pas être vide." });
    const { liens, erreur } = lireLiens(b.fournisseurs);
    if (erreur) return json(res, 400, { error: erreur });
    const image = b.imageData ? await imageTeleversee(root, id || "m", b.imageData) : null;
    const ok = await muter(root, (e) => {
      const m = e.mes.find((x) => x.id === id);
      if (!m) return false;
      Object.assign(m, f);
      if (image) m.image = image;
      else if (b.retirerImage) delete m.image;
      const fiche = e.sauvegardes.find((y) => y.source?.candidat === id);
      if (Object.keys(liens).length) poserFournisseurs(fiche ?? (e.etats[id] ??= {}), liens, Boolean(fiche));
      return true;
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 404, { error: "Produit introuvable." });
  }
  if (b.action === "retirer") {
    await muter(root, (e) => {
      e.mes = e.mes.filter((x) => x.id !== id);
      delete e.etats[id];
      e.sauvegardes = e.sauvegardes.filter((y) => y.source?.candidat !== id);
    });
    return json(res, 200, { ok: true });
  }
  if (b.action === "statut") {
    const cp = await copie();
    await muter(root, (e) => {
      garder(e, cp);
      e.etats[id] = { ...(e.etats[id] ?? {}), statut: b.statut === "écarté" ? "écarté" : null };
      for (const y of e.sauvegardes) if (y.source?.candidat === id) b.statut === "écarté" ? (y.ecarte = true) : delete y.ecarte;
    });
    return json(res, 200, { ok: true });
  }
  // Pages de sites qui résument Amazon (2026-12-12) : trouvées et lues au clic, remplacées si on recommence.
  if (b.action === "sites") {
    const c = (await listerCandidats(root)).find((y) => y.id === id);
    if (!c) return json(res, 404, { error: "Produit introuvable." });
    let r;
    try {
      const m = await import("./sites-amazon.mjs");
      r = b.produit ? await m.chercherProduit(c, String(b.produit).slice(0, 2000)) : await m.chercherSites(c, root);
    } catch (e) {
      return json(res, 502, { error: court(e.message, 240) });
    }
    if (r.pages.length) {
      const cp = await copie();
      await muter(root, (e) => {
        const m = e.mes.find((y) => y.id === id);
        const urls = new Set(r.pages.map((p) => p.url));
        const l = [...((m ? m.pagesSites : e.etats[id]?.pagesSites) ?? []).filter((p) => !urls.has(p.url)), ...r.pages];
        if (m) m.pagesSites = l;
        else e.etats[id] = { ...(e.etats[id] ?? {}), ...(cp ? { copie: cp } : {}), pagesSites: l };
      });
    }
    return json(res, 200, { ok: true, pages: r.pages.map(({ texte, ...p }) => p), erreurs: r.erreurs });
  }
  if (b.action === "retirerSite") {
    await muter(root, (e) => {
      const o = e.mes.find((y) => y.id === id) ?? e.etats[id];
      if (o?.pagesSites) o.pagesSites = o.pagesSites.filter((p) => p.url !== b.url);
    });
    return json(res, 200, { ok: true });
  }
  if (b.action === "coller") {
    const x = { source: SOURCES_COLLAGE.includes(b.source) ? b.source : "Amazon", type: b.type === "descriptif" ? "descriptif" : "avis", texte: String(b.texte ?? "").replace(/\r/g, "").trim().slice(0, 40000), le: new Date().toISOString() };
    if (!x.texte) return json(res, 400, { error: "Colle d'abord le texte des avis." });
    const cp = await copie();
    let double = false;
    const lance = await muter(root, (e) => {
      const m = e.mes.find((y) => y.id === id);
      // Même fichier importé deux fois (la première ligne, le nom du produit, peut changer).
      const fond = (t) => String(t).replace(/^Produit (de ces avis|décrit) : .*\n/, "");
      if (b.fichier && ((m ? m.collages : e.etats[id]?.collages) ?? []).some((y) => fond(y.texte) === fond(x.texte))) return (double = true), null;
      if (m) m.collages = [...(m.collages ?? []), x];
      else e.etats[id] = { ...(e.etats[id] ?? {}), ...(cp ? { copie: cp } : {}), collages: [...(e.etats[id]?.collages ?? []), x] };
      return m ? m.lance : e.etats[id].lance;
    });
    if (double) return json(res, 409, { error: "Ce fichier est déjà dans la fiche." });
    // Produit déjà lancé : copié aussi dans les Fondations de son projet.
    const champ = lance && /^[a-z0-9][a-z0-9-]{1,90}$/.test(lance) && existsSync(join(root, "projets", `${lance}.json`)) ? await collerDansProjet(lance, x) : null;
    return json(res, 200, { ok: true, projet: champ ? lance : null });
  }
  // Images copiées d'Amazon (2026-11-25), déjà téléversées dans /medias/recherche-… .
  if (b.action === "images") {
    const urls = (Array.isArray(b.urls) ? b.urls : []).filter((u) => typeof u === "string" && /^\/medias\/[\w./-]+\.(png|jpe?g|webp|gif)$/i.test(u) && !u.includes("..")).slice(0, 20);
    if (!urls.length) return json(res, 400, { error: "Aucune image." });
    const le = new Date().toISOString();
    const cp = await copie();
    const lance = await muter(root, (e) => {
      const add = urls.map((url) => ({ url, le }));
      const m = e.mes.find((y) => y.id === id);
      if (m) m.imagesAmazon = [...(m.imagesAmazon ?? []), ...add];
      else e.etats[id] = { ...(e.etats[id] ?? {}), ...(cp ? { copie: cp } : {}), imagesAmazon: [...(e.etats[id]?.imagesAmazon ?? []), ...add] };
      return m ? m.lance : e.etats[id].lance;
    });
    if (lance) await copierImagesProjet(root, lance, urls);
    return json(res, 200, { ok: true, n: urls.length });
  }
  if (b.action === "retirerImage") {
    const ok = await muter(root, (e) => {
      const m = e.mes.find((y) => y.id === id);
      const l = m ? m.imagesAmazon ?? [] : e.etats[id]?.imagesAmazon ?? [];
      const i = l.findIndex((x) => x.url === b.url);
      if (i < 0) return false;
      l.splice(i, 1);
      return true;
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 404, { error: "Image introuvable." });
  }
  if (b.action === "retirerCollage") {
    const n = Number(b.index);
    const ok = await muter(root, (e) => {
      const m = e.mes.find((y) => y.id === id);
      const l = m ? m.collages ?? [] : e.etats[id]?.collages ?? [];
      if (!Number.isInteger(n) || n < 0 || n >= l.length || (b.debut && !l[n].texte.startsWith(b.debut))) return false;
      l.splice(n, 1);
      return true;
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 409, { error: "Ce collage a changé entre-temps : recharge la page." });
  }
  if (b.action === "typeVariante") {
    const n = Number(b.index);
    const type = TYPES_PRODUIT.includes(b.type) ? b.type : null;
    const ok = await muter(root, (e) => {
      const m = e.mes.find((x) => x.id === id);
      const l = m ? m.variantes ?? [] : e.etats[id]?.variantes ?? [];
      if (!Number.isInteger(n) || n < 0 || n >= l.length || (b.nom && l[n].nom !== b.nom)) return false;
      if (type) l[n].type = type;
      else delete l[n].type;
      return true;
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 409, { error: "Ce produit a changé entre-temps : recharge la page." });
  }
  if (b.action === "trierVariantes") {
    const c = (await listerCandidats(root)).find((x) => x.id === id);
    const aTrier = (c?.variantes ?? []).filter((v) => !TYPES_PRODUIT.includes(v.type));
    if (!aTrier.length) return json(res, 200, { ok: true, tries: 0 });
    const { loadEnv } = await import("vite");
    const env = loadEnv("development", root, "");
    if (!env.OPENAI_API_KEY) return json(res, 400, { error: "Clé ChatGPT absente : tri impossible." });
    const { ia } = await import("./recherche.mjs");
    const r = await ia(
      env,
      `Produit étudié : « ${c.nom} ». Classe chacun des produits ci-dessous, cités par des agents d'analyse. Réponds en JSON : {"types": [{"n": numéro, "type": "variante" | "offre" | "concurrent" | "substitut"}]}
${CONSIGNE_TYPES}
N'invente rien ; en cas de doute, choisis le type le plus probable d'après le nom et la note.

${aTrier.map((v, i) => `${i + 1}. ${v.nom}${v.notes ? ` — ${v.notes}` : ""}`).join("\n")}`,
    ).catch(() => null);
    const choix = new Map();
    for (const t of Array.isArray(r?.types) ? r.types : []) {
      const v = aTrier[Number(t.n) - 1];
      if (v && TYPES_PRODUIT.includes(t.type)) choix.set(norm(v.nom), t.type);
    }
    if (!choix.size) return json(res, 502, { error: "Le tri n'a rien donné : réessaie." });
    await muter(root, (e) => {
      const m = e.mes.find((x) => x.id === id);
      for (const v of m ? m.variantes ?? [] : e.etats[id]?.variantes ?? []) if (!TYPES_PRODUIT.includes(v.type) && choix.has(norm(v.nom))) v.type = choix.get(norm(v.nom));
    });
    return json(res, 200, { ok: true, tries: choix.size });
  }
  if (b.action === "variante") {
    const n = Number(b.index);
    if (b.faire === "produit") {
      const e = await lireEtat(root);
      const v = (e.mes.find((x) => x.id === id) ?? e.etats[id])?.variantes?.[n];
      const deja = v ? await chercherDeja(root, v) : null;
      if (deja) return json(res, 200, { ok: true, ...deja });
    }
    let cree = null;
    const ok = await muter(root, (e) => {
      const m = e.mes.find((x) => x.id === id);
      const l = m ? m.variantes ?? [] : e.etats[id]?.variantes ?? [];
      if (!Number.isInteger(n) || n < 0 || n >= l.length || (b.nom && l[n].nom !== b.nom)) return false;
      const [v] = l.splice(n, 1);
      if (b.faire === "produit") {
        cree = `m-${Date.now().toString(36)}`;
        e.mes.unshift({ id: cree, nom: v.nom, notes: v.notes, ...(v.lien ? { lien: v.lien } : {}), agent: v.agent, agentTitre: v.agent, parent: { id, nom: b.parentNom || id }, le: new Date().toISOString(), ajouts: [] });
      }
      return true;
    });
    return ok ? json(res, 200, { ok: true, id: cree }) : json(res, 409, { error: "Cette variante a changé entre-temps : recharge la page." });
  }
  if (b.action === "retirerAjout") {
    const n = Number(b.index);
    const ok = await muter(root, (e) => {
      const m = e.mes.find((x) => x.id === id);
      const l = m ? m.ajouts ?? [] : e.etats[id]?.ajouts ?? [];
      if (!Number.isInteger(n) || n < 0 || n >= l.length || (b.texte && l[n].texte !== b.texte)) return false;
      l.splice(n, 1);
      return true;
    });
    return ok ? json(res, 200, { ok: true }) : json(res, 409, { error: "Cette information a changé entre-temps : recharge la page." });
  }
  if (b.action === "ajouts") {
    const le = new Date().toISOString();
    const items = (Array.isArray(b.items) ? b.items : [])
      .map((x) => ({ rubrique: RUBRIQUES.includes(x.rubrique) ? x.rubrique : "Autre", texte: court(x.texte, 500), source: ["WH", "Web", "Est"].includes(x.source) ? x.source : "Est", agent: court(b.agent, 90), le }))
      .filter((x) => x.texte)
      .slice(0, 30);
    if (!items.length) return json(res, 400, { error: "Rien de coché." });
    const cp = await copie();
    const lance = await muter(root, (e) => {
      garder(e, cp);
      const m = e.mes.find((x) => x.id === id);
      if (m) m.ajouts = [...(m.ajouts ?? []), ...items];
      else e.etats[id] = { ...(e.etats[id] ?? {}), ajouts: [...(e.etats[id]?.ajouts ?? []), ...items] };
      return m ? m.lance : e.etats[id].lance;
    });
    // Produit déjà lancé (2026-11-25) : les nouvelles infos vont aussi dans
    // les notes de recherche de son projet, avec leur origine.
    if (lance && /^[a-z0-9][a-z0-9-]{1,90}$/.test(lance) && existsSync(join(root, "projets", `${lance}.json`))) {
      const { muterProjet } = await import("./commun.mjs");
      const nom = (await listerCandidats(root)).find((x) => x.id === id)?.nom ?? id;
      const texte = [`Nouvelles infos sur ${nom}${items[0].agent ? ` (conversation avec ${items[0].agent})` : ""} :`, ...items.map((a) => `[${a.rubrique}] ${a.texte} (${a.source})`), "Observation d'un agent à cette date, pas une preuve de ton produit."].join("\n");
      await muterProjet(lance, (pj) => {
        pj.fondations = pj.fondations ?? {};
        pj.fondations.reponses = pj.fondations.reponses ?? {};
        pj.fondations.reponses.notesAgents = [...(pj.fondations.reponses.notesAgents ?? []), { texte, agent: items[0].agent || "recherche-grille", le: items[0].le, origine: { candidat: id, ajouts: items } }];
      });
      const { ajouterBrouillons, depuisAjouts } = await import("./brouillons.mjs");
      const nb = await ajouterBrouillons(lance, depuisAjouts(items), { type: "cellule", candidat: id, dejaValide: true });
      return json(res, 200, { ok: true, n: items.length, projet: lance, brouillons: nb });
    }
    return json(res, 200, { ok: true, n: items.length });
  }
  // Produits à lancer → projet (2026-12-02) : crée le projet (ou en choisit un) et
  // y emporte toute la fiche (recherche, chiffres, sources, notes, image) comme note
  // de recherche des Fondations, avec les fichiers joints (rapportsAgents).
  if (b.action === "lancerSauve") {
    const etat = await lireEtat(root);
    const x = etat.sauvegardes.find((y) => y.id === b.sid);
    if (!x) return json(res, 404, { error: "Produit introuvable." });
    const { muterProjet, writeAtomic, fetchPublic } = await import("./commun.mjs");
    let projet = String(b.projet ?? "");
    if (!projet) {
      const nom = court(b.nouveau || x.nom, 80);
      projet = norm(nom).slice(0, 60);
      if (!nom || !/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet)) return json(res, 400, { error: "Donne un nom au nouveau projet." });
      if (existsSync(join(root, "projets", `${projet}.json`))) return json(res, 409, { error: `Le projet « ${nom} » existe déjà : choisis-le dans la liste.` });
      await (await import("./commun.mjs")).nouveauProjetPropre(root, projet); // pas les rapports d'un ancien projet du même nom
      await writeAtomic(join(root, "projets", `${projet}.json`), JSON.stringify({ id: projet, nom, produit: court(x.nom, 120), description: (x.resume?.valide ? [x.resume.produit, x.resume.usage] : []).filter(Boolean).join(" ") || (x.notes ?? ""), creeLe: new Date().toISOString() }, null, 2) + "\n");
    }
    if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet) || !existsSync(join(root, "projets", `${projet}.json`))) return json(res, 404, { error: "Projet introuvable." });
    const bilan = await transfererFiche(root, projet, x);
    // « Tout préparer par l'IA » coché : les 7 passes démarrent tout de suite (plafond vérifié).
    let preparation = null;
    if (b.preparer === true) {
      const { lancerTout } = await import("./coordinateur.mjs");
      preparation = await lancerTout(root, projet).catch((e) => ({ error: e.message }));
    }
    await muter(root, (e) => {
      const y = e.sauvegardes.find((z) => z.id === x.id);
      if (y) y.projet = projet;
      const cid = x.source?.candidat;
      if (cid) {
        const m = e.mes.find((z) => z.id === cid);
        if (m) m.lance = m.lance ?? projet;
        else if (cid.startsWith("p-")) e.etats[cid] = { ...(e.etats[cid] ?? {}), lance: e.etats[cid]?.lance ?? projet };
      }
    });
    return json(res, 200, { ok: true, projet, bilan, preparation });
  }
  // Projet déjà créé (refonte lot 1, 2026-12-03) : « Reprendre la fiche » refait le
  // transfert sans doublon (cases vides seulement, rien de ce que tu as corrigé n'est remis).
  if (b.action === "reprendreFiche") {
    const projet = String(b.projet ?? "");
    if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet) || !existsSync(join(root, "projets", `${projet}.json`))) return json(res, 404, { error: "Projet introuvable." });
    const etat = await lireEtat(root);
    const pj = JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8"));
    // Plusieurs fiches dans ce projet (2026-12-12) : chacune est remise à jour, la principale d'abord.
    const envoyees = [pj.dossier, ...(pj.dossier?.autres ?? [])].map((d) => etat.sauvegardes.find((y) => y.id === d?.produit?.sauvegarde)).filter(Boolean);
    let x = b.sid ? etat.sauvegardes.find((y) => y.id === b.sid) : envoyees[0] ?? etat.sauvegardes.find((y) => y.projet === projet);
    if (!x) {
      const sid = (pj.fondations?.reponses?.notesAgents ?? []).map((n) => n.origine?.sauvegarde).find(Boolean) || pj.dossier?.produit?.sauvegarde;
      x = sid ? etat.sauvegardes.find((y) => y.id === sid) : null;
    }
    if (!x) return json(res, 404, { error: "Aucune fiche de « Produits à lancer » n'est liée à ce projet. Envoie le produit vers ce projet depuis « Produits à lancer »." });
    // Le projet suit déjà cette fiche : même chemin que « La fiche a changé » (2026-12-16). Les cases
    // vides se remplissent ; un changement attend ta réponse, et un « Garder » d'avant est respecté.
    if (!b.sid && pj.dossier?.version >= 2 && envoyees.length) {
      const avant = await suivreFiches(root, projet);
      const rempli = [];
      for (const f of avant.fiches) {
        const cases = f.points.filter((p) => p.type === "case");
        if (!cases.length) continue;
        await suivreFiches(root, projet, { sid: f.sid, ids: cases.map((p) => p.id), garder: false });
        rempli.push(...cases.map((p) => p.libelle));
      }
      const fin = await suivreFiches(root, projet);
      const enAttente = fin.fiches.reduce((n, f) => n + f.points.length, 0);
      (await import("./medias-pubs.mjs")).completerMedias(root, projet);
      const der = pj.dossier.transferts?.at(-1) ?? {};
      return json(res, 200, { ok: true, projet, enAttente, bilan: { ...der, le: new Date().toISOString(), rempli, complete: [], conflits: [], echecs: [...new Set(fin.fiches.flatMap((f) => f.echecs ?? []))] } });
    }
    const bilan = await transfererFiche(root, projet, x);
    if (!b.sid) for (const y of envoyees.slice(1)) {
      const b2 = await transfererFiche(root, projet, y);
      for (const k of ["rempli", "complete", "conflits", "echecs"]) bilan[k] = [...(bilan[k] ?? []), ...(b2[k] ?? [])];
    }
    await muter(root, (e) => {
      const y = e.sauvegardes.find((z) => z.id === x.id);
      if (y && !y.projet) y.projet = projet;
    });
    return json(res, 200, { ok: true, projet, bilan });
  }
  // Suivi de la fiche (lot 2, 2026-12-12) : voir suivreFiches.
  if (b.action === "suivreFiche" || b.action === "fichePrincipale") {
    const projet = String(b.projet ?? "");
    if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet) || !existsSync(join(root, "projets", `${projet}.json`))) return json(res, 404, { error: "Projet introuvable." });
    if (b.action === "fichePrincipale") {
      const { muterProjet } = await import("./commun.mjs");
      const { changerPrincipale } = await import("../src/engine/dossier-produit.js");
      let ok = false;
      await muterProjet(projet, (pj) => {
        const d = changerPrincipale(pj.dossier, b.sid);
        if (!d) return false;
        pj.dossier = d;
        ok = true;
      });
      return ok ? json(res, 200, { ok: true }) : json(res, 404, { error: "Cette fiche n'est pas dans ce projet." });
    }
    const reponse = b.sid && Array.isArray(b.ids) ? { sid: String(b.sid), ids: b.ids.map(String).slice(0, 500), garder: b.garder === true } : null;
    const suivi = await suivreFiches(root, projet, reponse);
    // Les pubs gardées qui n'ont pas encore leur vidéo ou leur image : en arrière-plan (2026-12-16).
    const { completerMedias, bilanMediasPubs } = await import("./medias-pubs.mjs");
    if (!suivi.ancien) completerMedias(root, projet);
    return json(res, 200, { ok: true, ...suivi, mediasPubs: await bilanMediasPubs(root, projet) });
  }
  // « Lancer ce produit » (grille), 2026-12-02 : le produit va dans « Produits à lancer »
  // (copie avec tout ce qui a été trouvé) ; le projet se crée ensuite depuis là
  // (« Envoyer vers un projet », action lancerSauve).
  if (b.action === "lancer") {
    const c = (await listerCandidats(root)).find((x) => x.id === id);
    if (!c) return json(res, 404, { error: "Produit introuvable." });
    const r = await muter(root, (e) => {
      const deja = e.sauvegardes.find((x) => x.source?.candidat === c.id);
      if (deja) {
        delete deja.dossier;
        return { id: deja.id, deja: true };
      }
      const item = {
        id: `s-${Date.now().toString(36)}`,
        nom: court(c.nom, 140),
        image: court(c.image, 600),
        lien: court(c.lien, 400),
        boutique: court(c.boutique, 120),
        prix: court(c.prix, 30),
        verdict: court(c.verdict, 30),
        mesures: (c.mesures ?? []).slice(0, 24).filter((m) => Array.isArray(m)).map(([k, v]) => [court(String(k), 80), court(String(v), 120)]),
        notes: court(c.notes, 3000),
        recherche: texteLancement(c).slice(0, 40000),
        sources: [],
        ...(c.concurrentsRetires?.length ? { concurrentsRetires: c.concurrentsRetires } : {}), // retirés depuis la grille
        source: { type: "grille", agent: c.moi ? "Mes produits" : court(c.sources?.[0]?.titre, 90), candidat: c.id },
        le: new Date().toISOString(),
      };
      fournisseursVersFiche(e, item);
      e.sauvegardes.unshift(item);
      return { id: item.id };
    });
    return json(res, 200, { ok: true, ...r });
  }
  return json(res, 400, { error: "Action inconnue." });
}
