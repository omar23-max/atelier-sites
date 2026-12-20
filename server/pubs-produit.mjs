// Statistiques des pubs d'un produit (2026-12-08), sur le modèle de la page
// produit de Whitelabeler. Un relevé = UNE demande à l'API WinningHunter
// (1 crédit) : les 30 meilleures pubs ACTIVES de la boutique (classement
// WinningHunter), avec le nombre de pubs actives aujourd'hui et il y a
// 1 semaine, 2 semaines, 1 mois et 3 mois (nombres absolus, d'après la doc
// officielle de /adlibrary). Rien n'est inventé : le relevé est gardé tel quel,
// avec sa date ; l'interface n'affiche que ce qu'il contient.
// Le relevé se fait seulement quand l'utilisateur clique (économie de crédits).
//
// Fichiers : agents/rapports/<id>/pubs/releve-<date>.json (le plus récent sert)
//            agents/rapports/<id>/pubs/medias/wh-<pub>.mp4|jpg (téléchargés)
// Les fichiers téléchargés vont dans la médiathèque du projet (dossier
// televersees, nom en wh- = Références · WinningHunter) quand le produit est
// envoyé vers un projet, ou tout de suite s'il l'est déjà.
//   GET  /api/candidats/pubs/<id>[?aussi=<id2>]      → { releve, id, telecharges, cle }
//   POST /api/candidats/pubs/<id> { domaine }         → { releve } (1 crédit)
//   POST /api/candidats/pubs/<id> { motCle }          → { releve } (1 crédit) : produit
//        sans boutique (pistes du radar…) → les pubs actives qui en parlent, toutes marques.
//   POST /api/candidats/pubs/<id>/telecharger { cles, projet } → { items }
//   POST /api/candidats/pubs/<id>/retirer-boutique | remettre-boutique { domaine } → relevé caché, ou remis
//   POST /api/candidats/pubs/<id>/retirer | remettre { cles } → pubs cachées de la fiche, ou remises
//   GET  /api/candidats/pubs/<id>/tiktok[?aussi=<id2>]   → { pubs, retirees, recherches } (server/pubs-tiktok.mjs)
//   POST /api/candidats/pubs/<id>/tiktok { domaine | motCle } → recherche TikTok (1 à 2 crédits)
//   GET  /api/candidats/pubs/<id>/media/<fichier>     → le fichier
//   POST /api/candidats/pubs/<id>/angles { cles }     → { angles } : l'IA (Gemini Flash) lit le
//        texte et l'image de chaque pub et PROPOSE son angle (2026-12-08). Gardé à part, dans
//        agents/rapports/<id>/pubs/angles.json : le relevé WinningHunter n'est pas touché.
import { existsSync, createReadStream } from "node:fs";
import { link, copyFile, mkdir, readFile, readdir, rename, stat, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { etatTiktok, lireTiktok, releverTiktok } from "./pubs-tiktok.mjs";

const ID = /^[pms]-[a-z0-9-]{1,90}$/;
const PROJET = /^[a-z0-9][a-z0-9-]{1,90}$/;
const MEDIA = /^(wh|site)-[a-z0-9-]{1,80}\.(mp4|webm|mov|jpg|png|webp|gif)$/;
// Images du site du produit (2026-12-11) : site-<nom>-<date>.<ext>, à côté des pubs téléchargées.
const SITE = /^site-[a-z0-9-]{1,80}\.(jpg|png|webp|gif|mp4|webm|mov)$/;
const RELEVE = /^releve-[0-9T-]+\.json$/;
const DOMAINE = /^[a-z0-9.-]{1,100}\.[a-z]{2,24}$/;
const WH = "https://app.winninghunter.com/api/v1";
const enCours = new Set();
const TYPES_ANGLE = ["Résultat / transformation", "Douleur / problème", "Preuve sociale / avis", "Expert / autorité", "Comparaison", "Curiosité / nouveauté", "Offre / promotion", "Mécanisme / ingrédient", "Démonstration", "Style de vie / identité", "Humour / divertissement", "Urgence / rareté"];

const dossier = (root, id) => join(root, "agents", "rapports", id, "pubs");
const dossierMedias = (root, id) => join(dossier(root, id), "medias");
const nombre = (v) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const http = (u) => (typeof u === "string" && /^https:\/\//.test(u) ? u : null);

export function domaineDe(t) {
  const s = String(t ?? "").trim();
  if (!s) return "";
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

async function cleWH(root) {
  try {
    const env = await readFile(join(root, ".env.local"), "utf8");
    return (/^WINNINGHUNTER_API_KEY=(.*)$/m.exec(env)?.[1] ?? "").trim();
  } catch {
    return "";
  }
}

async function dernierReleve(root, id) {
  const d = dossier(root, id);
  if (!existsSync(d)) return null;
  const f = (await readdir(d)).filter((x) => RELEVE.test(x)).sort().pop();
  if (!f) return null;
  try {
    return JSON.parse(await readFile(join(d, f), "utf8"));
  } catch {
    return null;
  }
}

// Pubs retirées par l'utilisateur (2026-12-12) : leurs clés sont dans pubs/retirees.json. Le relevé
// n'est pas modifié, la pub peut donc être remise ; elle reste cachée dans les relevés suivants.
export async function pubsRetirees(root, id) {
  const l = await readFile(join(dossier(root, id), "retirees.json"), "utf8").then(JSON.parse).catch(() => []);
  return new Set(Array.isArray(l) ? l.map(String) : []);
}
// Pubs que la fiche ne montre plus : retirées une à une, ou vues seulement dans une boutique retirée.
// Tout ce qui se sert des angles passe par ici : informations classées, projet, texte des angles.
export async function pubsEcartees(root, id) {
  const out = await pubsRetirees(root, id);
  const d = dossier(root, id);
  const cachees = await lireBoutiquesRetirees(root, id);
  if (!cachees.size || !existsSync(d)) return out;
  const ailleurs = new Set();
  const dedans = new Set();
  for (const f of (await readdir(d)).filter((x) => RELEVE.test(x))) {
    const r = await readFile(join(d, f), "utf8").then(JSON.parse).catch(() => null);
    for (const p of r?.pubs ?? []) (r.mode !== "mot-cle" && cachees.has(r.domaine) ? dedans : ailleurs).add(String(p.cle));
  }
  for (const c of dedans) if (!ailleurs.has(c)) out.add(c);
  return out;
}
// Deux enregistrements à la fois sur la même fiche : l'un après l'autre, sinon le second efface le premier.
const files = new Map();
function enFile(id, faire) {
  const p = (files.get(id) ?? Promise.resolve()).then(faire);
  const fin = p.catch(() => {});
  files.set(id, fin);
  fin.then(() => files.get(id) === fin && files.delete(id));
  return p;
}
async function changerRetirees(root, id, cles, retirer) {
  const d = dossier(root, id);
  if (!existsSync(d)) throw Object.assign(new Error("Aucun relevé de pubs pour ce produit."), { status: 404 });
  const s = await pubsRetirees(root, id);
  for (const c of cles) retirer ? s.add(c) : s.delete(c);
  await writeFile(join(d, "retirees.json.tmp"), JSON.stringify([...s], null, 1));
  await rename(join(d, "retirees.json.tmp"), join(d, "retirees.json"));
  // Les fichiers déjà téléchargés suivent (mis de côté, jamais supprimés). Le projet n'est pas touché.
  const garde = dossierMedias(root, id);
  const cote = join(d, "medias-retires");
  const [de, vers] = retirer ? [garde, cote] : [cote, garde];
  const bouge = existsSync(de) ? (await readdir(de)).filter((f) => MEDIA.test(f) && cles.some((c) => f.startsWith(`wh-${c}.`))) : [];
  if (bouge.length) await mkdir(vers, { recursive: true });
  for (const f of bouge) await rename(join(de, f), join(vers, f));
  return s.size;
}

// Dernier relevé de chaque sorte (2026-12-08) : la boutique et la recherche par nom
// (toutes marques) sont gardées côte à côte, l'une ne cache plus l'autre.
// Depuis le 2026-12-12, toutes les boutiques relevées restent : « boutiques » = le dernier relevé
// de chacune, la plus récente d'abord (« boutique » = la première) ; « cachees » = celles retirées.
export const lireBoutiquesRetirees = async (root, id) => {
  const l = await readFile(join(dossier(root, id), "boutiques-retirees.json"), "utf8").then(JSON.parse).catch(() => []);
  return new Set(Array.isArray(l) ? l.map(String) : []);
};
async function changerBoutiqueRetiree(root, id, domaine, retirer) {
  const s = await lireBoutiquesRetirees(root, id);
  if (retirer === s.has(domaine)) return;
  retirer ? s.add(domaine) : s.delete(domaine);
  const f = join(dossier(root, id), "boutiques-retirees.json");
  await writeFile(`${f}.tmp`, JSON.stringify([...s], null, 1));
  await rename(`${f}.tmp`, f);
}
// Suppression définitive (2026-12-12), seulement de ce qui est déjà retiré et après confirmation à l'écran.
// supprimees.json garde les clés : une pub supprimée ne revient pas au relevé suivant.
async function pubsSupprimees(root, id) {
  const l = await readFile(join(dossier(root, id), "supprimees.json"), "utf8").then(JSON.parse).catch(() => []);
  return new Set(Array.isArray(l) ? l.map(String) : []);
}
async function ecrireJson(f, x) {
  await writeFile(`${f}.tmp`, JSON.stringify(x, null, 1));
  await rename(`${f}.tmp`, f);
}
async function oublierAngles(root, id, cles) {
  const a = await lireAngles(root, id);
  const l = cles.filter((c) => c in a);
  if (!l.length) return;
  for (const c of l) delete a[c];
  await ecrireJson(join(dossier(root, id), "angles.json"), a);
}
async function supprimerPubs(root, id, demandees) {
  const d = dossier(root, id);
  const retirees = await pubsRetirees(root, id);
  const cles = demandees.filter((c) => retirees.has(c));
  if (!cles.length) throw Object.assign(new Error("Retire d'abord ces pubs de la fiche."), { status: 400 });
  await ecrireJson(join(d, "supprimees.json"), [...new Set([...(await pubsSupprimees(root, id)), ...cles])]);
  for (const f of (await readdir(d)).filter((x) => RELEVE.test(x))) {
    const r = await readFile(join(d, f), "utf8").then(JSON.parse).catch(() => null);
    const reste = r?.pubs?.filter((p) => !cles.includes(String(p.cle)));
    if (!reste || reste.length === r.pubs.length) continue;
    await ecrireJson(join(d, f), { ...r, supprimees: (r.supprimees ?? 0) + r.pubs.length - reste.length, pubs: reste });
  }
  await oublierAngles(root, id, cles);
  const cote = join(d, "medias-retires");
  for (const f of existsSync(cote) ? await readdir(cote) : []) if (MEDIA.test(f) && cles.some((c) => f.startsWith(`wh-${c}.`))) await unlink(join(cote, f));
  return cles.length;
}
// Tous les relevés de cette boutique. Les pubs vues aussi ailleurs (recherche par nom) et les fichiers téléchargés restent.
async function supprimerBoutique(root, id, domaine) {
  const d = dossier(root, id);
  if (!existsSync(d)) return;
  const dedans = new Set();
  const ailleurs = new Set();
  const efface = [];
  for (const f of (await readdir(d)).filter((x) => RELEVE.test(x))) {
    const r = await readFile(join(d, f), "utf8").then(JSON.parse).catch(() => null);
    if (!r) continue;
    const elle = r.mode !== "mot-cle" && r.domaine === domaine;
    if (elle) efface.push(f);
    for (const p of r.pubs ?? []) (elle ? dedans : ailleurs).add(String(p.cle));
  }
  for (const f of efface) await unlink(join(d, f));
  await oublierAngles(root, id, [...dedans].filter((c) => !ailleurs.has(c)));
  await changerBoutiqueRetiree(root, id, domaine, false);
}
// La même pub peut revenir deux fois dans une recherche (une ligne par groupe de pays, 2026-12-14) :
// une seule carte, avec sa durée la plus longue et tous ses pays. Le relevé gardé ne change pas.
function sansDoublons(pubs) {
  const vues = new Map();
  for (const p of pubs ?? []) {
    const v = vues.get(String(p.cle));
    if (!v) vues.set(String(p.cle), { ...p });
    else Object.assign(v, { jours: v.jours == null && p.jours == null ? null : Math.max(v.jours ?? 0, p.jours ?? 0), active: Boolean(v.active || p.active), pays: [...new Set([...(v.pays ?? []), ...(p.pays ?? [])])] });
  }
  return [...vues.values()];
}
async function derniersParMode(root, id) {
  const d = dossier(root, id);
  const out = { boutique: null, "mot-cle": null, boutiques: [], cachees: [] };
  if (!existsSync(d)) return out;
  const cachees = await lireBoutiquesRetirees(root, id);
  for (const f of (await readdir(d)).filter((x) => RELEVE.test(x)).sort().reverse()) {
    try {
      const r = JSON.parse(await readFile(join(d, f), "utf8"));
      if (!r.trouvees) continue;
      r.pubs = sansDoublons(r.pubs);
      if (r.mode === "mot-cle") out["mot-cle"] ??= r;
      else if (cachees.has(r.domaine)) out.cachees.includes(r.domaine) || out.cachees.push(r.domaine);
      else if (!out.boutiques.some((x) => x.domaine === r.domaine)) out.boutiques.push(r);
    } catch {}
  }
  out.boutique = out.boutiques[0] ?? null;
  const sup = await pubsSupprimees(root, id);
  if (sup.size)
    for (const r of tousReleves(out)) {
      const reste = (r.pubs ?? []).filter((p) => !sup.has(String(p.cle)));
      r.supprimees = (r.supprimees ?? 0) + (r.pubs ?? []).length - reste.length;
      r.pubs = reste;
    }
  const ret = await pubsRetirees(root, id);
  if (ret.size)
    for (const r of tousReleves(out)) {
      r.retirees = (r.pubs ?? []).filter((p) => ret.has(String(p.cle)));
      r.pubs = (r.pubs ?? []).filter((p) => !ret.has(String(p.cle)));
    }
  return out;
}

// Pubs relevées (Meta) sans angle encore, pour « Mettre à jour » (server/maj-fiche.mjs).
export async function pubsSansAngle(root, id) {
  const a = await lireAngles(root, id);
  return [...new Set(tousReleves(await derniersParMode(root, id)).flatMap((r) => (r.pubs ?? []).map((p) => String(p.cle))))].filter((c) => !a[c]);
}

// Tous les relevés gardés d'une fiche : ses boutiques, puis la recherche par nom.
const tousReleves = (m) => [...m.boutiques, m["mot-cle"]].filter(Boolean);

export async function telecharges(root, id) {
  const d = dossierMedias(root, id);
  return existsSync(d) ? (await readdir(d)).filter((f) => MEDIA.test(f)).sort() : [];
}

const cleDe = (a, i) => String(a.productid ?? a.collationID ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 40).toLowerCase() || `pub${i}`;

async function relever(root, id, domaine, motCle = "") {
  const key = await cleWH(root);
  if (!key) throw Object.assign(new Error("Clé WinningHunter absente : colle-la une fois dans le Canvas (bouton WH)."), { status: 400 });
  const demander = async (params) => {
    const r = await fetch(`${WH}/adlibrary?${params}`, { headers: { "X-API-Key": key, Accept: "application/json" }, signal: AbortSignal.timeout(90000) });
    const text = await r.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {}
    if (!r.ok) {
      const msg = body?.error ?? body?.message ?? `erreur ${r.status}`;
      throw Object.assign(new Error(r.status === 401 ? "Clé WinningHunter refusée." : r.status === 429 ? `WinningHunter : ${msg} (crédits épuisés ou trop de demandes à la minute).` : `WinningHunter : ${msg}`), { status: 502 });
    }
    return body;
  };
  let body;
  let credits = 1;
  let www = false;
  // « activestatus » n'existe pas dans l'API WinningHunter (ignoré) : la recherche par nom
  // renvoyait des pubs arrêtées depuis un an, aux aperçus Facebook expirés (2026-12-11).
  // On ne garde que les pubs vues par WinningHunter ces 14 derniers jours.
  const jourISO = (d) => d.toISOString().slice(0, 10);
  const recentes = { fromlastseen: jourISO(new Date(Date.now() - 14 * 864e5)), tolastseen: jourISO(new Date()) };
  if (motCle) body = await demander(new URLSearchParams({ keyword: motCle, sorting: "relevance", sortdirection: "desc", limit: "30", ...recentes }));
  else {
    // WinningHunter cherche l'adresse telle qu'elle est enregistrée : certaines boutiques
    // n'y figurent qu'avec « www. » (constaté le 2026-12-08) → 2e essai seulement si le 1er est vide.
    const essai = (k) => demander(new URLSearchParams({ keyword: k, searchkeyword: "landingurl", sorting: "toprank", sortdirection: "asc", limit: "30", ...recentes }));
    // L'adresse qui a marché la dernière fois passe en premier : un seul crédit (2026-12-12).
    const avant = (await derniersParMode(root, id)).boutiques.find((r) => r.domaine === domaine);
    const adresses = [domaine, `www.${domaine}`];
    if (avant?.www) adresses.reverse();
    let bonne = adresses[0];
    body = await essai(bonne);
    if (!body?.data?.length) (body = await essai((bonne = adresses[1]))), (credits = 2);
    www = bonne !== domaine;
  }
  const toutes = Array.isArray(body?.data) ? body.data : [];
  // La recherche porte sur l'adresse de la page : on ne garde que les pubs qui mènent vraiment à cette boutique.
  // Par mot-clé : langues voulues par l'utilisateur seulement (anglais, français, italien, espagnol).
  const data = motCle
    ? toutes.filter((a) => !a.language || ["en", "fr", "it", "es"].includes(a.language))
    : toutes.filter((a) => {
        const d = domaineDe(a.urlStore || a.link);
        return d === domaine || d.endsWith(`.${domaine}`);
      });
  // Pubs actives : par page Facebook de la boutique (souvent une seule), additionnées.
  const pages = new Map();
  for (const a of data) {
    const k = String(a.page_id ?? a.pageName ?? "");
    if (!k || pages.has(k)) continue;
    pages.set(k, { nom: a.pageName ?? "", maintenant: nombre(a.total_active_ads_on_page), s1: nombre(a.total_active_ads_on_page_growth_1w), s2: nombre(a.total_active_ads_on_page_growth_14d), m1: nombre(a.total_active_ads_on_page_growth_1m), m3: nombre(a.total_active_ads_on_page_growth_3m) });
  }
  const somme = (k) => {
    const v = [...pages.values()].map((p) => p[k]);
    return v.length && v.every((x) => x !== null) ? v.reduce((s, x) => s + x, 0) : null;
  };
  // Recherche par nom de produit : une ligne par marque (pubs actives de SA page Facebook).
  const marques = [];
  if (motCle) {
    for (const a of data) {
      const k = String(a.page_id ?? a.pageName ?? "");
      const m = marques.find((x) => x.k === k);
      if (m) m.pubs++;
      else marques.push({ k, nom: a.pageName ?? "", domaine: domaineDe(a.urlStore || a.link), pubs: 1, actives: nombre(a.total_active_ads_on_page) || null, m1: nombre(a.total_active_ads_on_page_growth_1m) || null });
    }
    marques.sort((x, y) => y.pubs - x.pubs || (y.actives ?? 0) - (x.actives ?? 0));
  }
  const p0 = motCle ? {} : data[0] ?? {};
  const rev = nombre(p0.productrevenue);
  const revMax = nombre(p0.productrevenue_max);
  const releve = {
    le: new Date().toISOString(),
    domaine: motCle ? "" : domaine,
    mode: motCle ? "mot-cle" : "boutique",
    motCle: motCle || null,
    marques: marques.map(({ k, ...m }) => m),
    source: "WinningHunter · bibliothèque de pubs Meta (Facebook, Instagram)",
    credits,
    www,
    trouvees: data.length,
    ecartees: toutes.length - data.length,
    totalMarque: nombre(body?.total),
    pages: motCle ? [] : [...pages.values()].map((p) => p.nom).filter(Boolean),
    actives: motCle ? {} : { maintenant: somme("maintenant"), s1: somme("s1"), s2: somme("s2"), m1: somme("m1"), m3: somme("m3") },
    visites: nombre(p0.store_traffic?.monthly_visits),
    // Champs non documentés par WinningHunter (période inconnue) : affichés avec cette réserve.
    estimation: rev && rev > 0 ? { produit: p0.shopify_productname || "", revenu: rev, revenuMax: revMax && revMax > rev ? revMax : null, depensePubs: nombre(p0.productadspend) } : null,
    pubs: data.map((a, i) => {
      const v0 = Array.isArray(a.videos) ? a.videos[0] ?? {} : {};
      // Carrousels (2026-12-08) : sans vidéo ni image principale, la 1re carte donne l'aperçu.
      const c0 = Array.isArray(a.cards) ? a.cards.find((c) => c && typeof c === "object") ?? {} : {};
      const video = http(a.video) ?? http(v0.video_hd_url) ?? http(v0.video_sd_url) ?? http(a.facebook_video_url) ?? http(c0.video_hd_url) ?? http(c0.video_sd_url);
      // Pays : « countries », sinon le pays de la pub ou ceux de la page (souvent vide dans la recherche par nom).
      const majuscules = (l) => (Array.isArray(l) ? l : []).map((c) => String(c ?? "").trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c));
      const paysPub = majuscules(a.countries).length ? majuscules(a.countries) : majuscules([a.country_code]).length ? majuscules([a.country_code]) : majuscules(a.pagecountries);
      return {
        cle: cleDe(a, i),
        // Par mot-clé, le rang WinningHunter est celui de la pub DANS sa marque : on garde l'ordre de la recherche.
        rang: motCle ? i + 1 : nombre(a.ad_rank),
        debut: a.started ?? null,
        jours: nombre(a.daysrunning),
        active: String(a.active) === "true",
        pays: paysPub,
        score: a.adscore ?? null,
        format: a.display_format ?? null,
        titre: String(a.caption ?? "").slice(0, 160),
        texte: String(a.copy ?? "").slice(0, 400),
        lien: http(a.urlStore) ?? http(a.link),
        page: a.pageName ?? "",
        video,
        poster: http(a.poster) ?? http(v0.video_preview_image_url) ?? http(a.facebook_thumbnail_url) ?? http(c0.video_preview_image_url),
        image: video ? null : http(a.image) ?? http(a.facebook_image_url) ?? http(c0.resized_image_url) ?? http(c0.original_image_url) ?? http(c0.image),
        // Lien de la pub dans la bibliothèque Facebook : pour voir celles dont WinningHunter n'a pas l'aperçu.
        pub: http(a.adLink),
      };
    }),
  };
  // Rien trouvé : le relevé précédent (s'il existe) reste celui de la fiche.
  if (!releve.trouvees) return releve;
  const d = dossier(root, id);
  await mkdir(d, { recursive: true });
  const f = join(d, `releve-${releve.le.replace(/[:.]/g, "-").slice(0, 19)}.json`);
  await writeFile(`${f}.tmp`, JSON.stringify(releve, null, 1));
  await rename(`${f}.tmp`, f);
  if (domaine) await changerBoutiqueRetiree(root, id, domaine, false); // relevée de nouveau : elle revient
  return releve;
}

// linodeobjects : là où WinningHunter range les vidéos des pubs TikTok.
const HOTES = (h) => /(^|\.)winninghunter\.com$|(^|\.)fbcdn\.net$|(^|\.)cdninstagram\.com$|^adslibrary\.eu-central-1\.linodeobjects\.com$/.test(h);
const signature = (b) => {
  const l = b.subarray(0, 12).toString("latin1");
  return l.startsWith("\xff\xd8\xff") ? "image/jpeg" : l.startsWith("\x89PNG") ? "image/png" : l.startsWith("GIF8") ? "image/gif" : l.startsWith("RIFF") && l.endsWith("WEBP") ? "image/webp" : l.slice(4, 8) === "ftyp" ? "video/mp4" : "";
};
export async function enregistrer(src, dest) {
  const u = new URL(src);
  if (u.protocol !== "https:" || !HOTES(u.hostname)) throw new Error(`adresse non autorisée (${u.hostname})`);
  const r = await fetch(src, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`fichier indisponible (${r.status})`);
  let type = r.headers.get("content-type") ?? "";
  // WinningHunter sert certaines images sans leur type : la signature du fichier le donne.
  const inconnu = !type || /^(application|binary)\/octet-stream/.test(type);
  if (Number(r.headers.get("content-length")) > 80 * 1024 * 1024) throw new Error("fichier trop lourd (80 Mo au plus)");
  const buf = inconnu || /^(image|video)\//.test(type) ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0);
  if (inconnu) type = signature(buf);
  const m = /^(image|video)\/(png|jpe?g|webp|gif|mp4|webm|quicktime)/.exec(type);
  if (!m) throw new Error(`type inattendu (${type || "inconnu"})`);
  if (buf.length > 80 * 1024 * 1024) throw new Error("fichier trop lourd (80 Mo au plus)");
  const ext = m[2] === "jpeg" ? "jpg" : m[2] === "quicktime" ? "mov" : m[2];
  const nom = `${dest}.${ext}`;
  // Nom final seulement quand le fichier est complet : un autre projet peut le copier au même moment.
  const tmp = `${nom}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await writeFile(tmp, buf);
  await rename(tmp, nom);
  return nom.split("/").pop();
}

// Copie les pubs téléchargées des produits `ids` dans la médiathèque du projet.
// Les images reprises des sites (site-…) sont rangées dans « Références », avec leur vraie
// marque : ce sont les photos d'un concurrent (2026-12-12). `reclasser` : aussi celles déjà copiées.
// sauf : fichiers déjà apportés une fois (un fichier que tu as supprimé du projet ne revient pas) ;
// copies : reçoit la liste de ceux qui y sont maintenant.
export async function copierPubsVersProjet(root, projet, ids, { reclasser = false, sauf = null, copies = [], force = [] } = {}) {
  if (!PROJET.test(projet ?? "")) return 0;
  const cible = join(root, "medias", "projets", projet, "televersees");
  // Sans liste donnée (bouton « Télécharger », images de site) : ce que le projet a déjà reçu, sauf ce
  // qui est demandé maintenant (`force`). Un fichier supprimé du projet ne revient donc pas tout seul.
  const { placeDisque, recusParProjet, noterRecus } = await import("./medias-pubs.mjs");
  await placeDisque(root);
  const noter = !sauf;
  if (!sauf) sauf = new Set([...(await recusParProjet(root, projet))].filter((k) => !force.some((p) => k.includes(`/${p}`))));
  let n = 0;
  for (const id of [...new Set(ids)].filter((v) => ID.test(v ?? ""))) {
    // Pubs retirées (ou d'une boutique retirée) : leurs fichiers ne partent pas.
    const ret = await pubsEcartees(root, id);
    const fichiers = (await telecharges(root, id)).filter((f) => !(/^wh-/.test(f) && ret.has(f.replace(/^wh-/, "").replace(/\.[a-z0-9]+$/, ""))));
    if (!fichiers.length) continue;
    await mkdir(cible, { recursive: true });
    const meta = await readFile(join(dossier(root, id), "site.json"), "utf8").then(JSON.parse).catch(() => ({}));
    for (const f of fichiers) {
      copies.push(`media:${id}/${f}`);
      if (sauf.has(`media:${id}/${f}`)) {
        if (existsSync(join(cible, f)) && (!/\.(jpg|png|webp|gif)$/.test(f) || !fichiers.some((g) => g !== f && g.replace(/\.[a-z0-9]+$/, "") === f.replace(/\.[a-z0-9]+$/, "")))) n++;
        continue;
      }
      const nouveau = !existsSync(join(cible, f));
      // Lien vers le même fichier (pas de place en double) ; copie si ce n'est pas possible.
      if (nouveau) await link(join(dossierMedias(root, id), f), join(cible, f)).catch((e) => (e.code === "EEXIST" ? null : copyFile(join(dossierMedias(root, id), f), join(cible, f))));
      if (/^site-/.test(f) && (nouveau || reclasser)) {
        const { noterFiche } = await import("./mediatheque.mjs");
        const marque = meta[f]?.marque || "";
        await noterFiche(root, `projet-${projet}`, `/medias/projets/${projet}/televersees/${f}`, { provenance: "reference", sous: "site", origine: { source: marque ? `Site · ${marque}` : "Site non noté", ...(marque ? { marque } : {}), lien: meta[f]?.origine ?? null } });
      }
      if (!/\.(jpg|png|webp|gif)$/.test(f) || !fichiers.some((g) => g !== f && g.replace(/\.[a-z0-9]+$/, "") === f.replace(/\.[a-z0-9]+$/, ""))) n++;
    }
  }
  if (noter) await noterRecus(root, projet, copies);
  return n;
}

// Pubs gardées d'une fiche qui ont un fichier : derniers relevés Meta et TikTok, sans les retirées.
export async function pubsGardees(root, id) {
  const ret = await pubsEcartees(root, id);
  const l = [...tousReleves(await derniersParMode(root, id)).flatMap((r) => r.pubs ?? []), ...(await lireTiktok(root, id)).pubs];
  const vus = new Set();
  return l.filter((p) => (p.video || p.image || p.poster) && !ret.has(String(p.cle)) && !vus.has(p.cle) && vus.add(p.cle));
}

export async function telecharger(root, id, cles, projet) {
  const m = await derniersParMode(root, id);
  const pubs = [...tousReleves(m).flatMap((r) => r.pubs ?? []), ...(await lireTiktok(root, id)).pubs];
  if (!pubs.length) throw Object.assign(new Error("Fais d'abord un relevé des pubs."), { status: 400 });
  const voulues = pubs.filter((p, i) => cles.includes(p.cle) && pubs.findIndex((q) => q.cle === p.cle) === i).slice(0, 12);
  const d = dossierMedias(root, id);
  await mkdir(d, { recursive: true });
  const deja = await telecharges(root, id);
  const items = [];
  for (const p of voulues) {
    const base = `wh-${p.cle}`;
    if (deja.some((f) => f.startsWith(`${base}.`) && !/\.(jpg|png|webp)$/.test(f) === Boolean(p.video))) {
      items.push({ cle: p.cle, ok: true, deja: true });
      continue;
    }
    try {
      const principal = p.video ?? p.image ?? p.poster;
      if (!principal) throw new Error("aucun fichier dans le relevé");
      const f = await enregistrer(principal, join(d, base));
      const apercu = p.video && (p.poster ?? p.image); // TikTok : « image » est l'aperçu de la vidéo
      if (apercu) await enregistrer(apercu, join(d, base)).catch(() => null);
      items.push({ cle: p.cle, ok: true, fichier: f });
    } catch (e) {
      items.push({ cle: p.cle, ok: false, error: e.message });
    }
  }
  let projetCopie = 0;
  if (projet && PROJET.test(projet) && existsSync(join(root, "projets", `${projet}.json`))) projetCopie = await copierPubsVersProjet(root, projet, [id], { force: voulues.map((p) => `wh-${p.cle}.`) });
  return { items, projet: projetCopie ? projet : null, telecharges: await telecharges(root, id) };
}

// Résumé du dernier relevé de chaque produit (repère sur les cellules de la grille).
export async function resumesPubs(root) {
  const base = join(root, "agents", "rapports");
  const out = {};
  if (!existsSync(base)) return out;
  for (const id of await readdir(base)) {
    if (!ID.test(id) || !existsSync(dossier(root, id))) continue;
    const r = await dernierReleve(root, id);
    if (r) out[id] = { le: r.le, actives: r.actives?.maintenant ?? null, trouvees: r.trouvees ?? 0, mode: r.mode ?? "boutique" };
  }
  return out;
}

async function lireAngles(root, id) {
  try {
    return JSON.parse(await readFile(join(dossier(root, id), "angles.json"), "utf8"));
  } catch {
    return {};
  }
}

// Angles des pubs TikTok (2026-12-12) : même demande que pour les pubs Meta, mais l'IA regarde et écoute la
// vidéo, car l'accroche y est souvent dite. Gardés à part (angles-tiktok.json) : ils n'ont pas de durée mesurée.
const lireAnglesTiktok = (root, id) => readFile(join(dossier(root, id), "angles-tiktok.json"), "utf8").then(JSON.parse).catch(() => ({}));
const VIDEO_MAX = 14 * 1024 * 1024; // une demande à Gemini ne peut pas dépasser 20 Mo une fois la vidéo encodée

// Angles des pubs TikTok encore dans la fiche, par type, les plus fréquents d'abord.
export async function anglesTiktok(root, id) {
  const ret = await pubsRetirees(root, id);
  const a = await lireAnglesTiktok(root, id);
  const par = {};
  for (const p of (await lireTiktok(root, id)).pubs) if (a[p.cle]?.type && !ret.has(p.cle)) (par[a[p.cle].type] ??= []).push({ ...a[p.cle], cle: p.cle, aimes: p.aimes ?? 0 });
  return Object.entries(par).map(([type, l]) => [type, l.sort((x, y) => y.aimes - x.aimes)]).sort((x, y) => y[1].length - x[1].length);
}

async function trouverAnglesTiktok(root, id, cles) {
  const { loadEnv } = await import("vite");
  const key = loadEnv("development", root, "").GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error("Clé Gemini absente (GEMINI_API_KEY)."), { status: 400 });
  const file = (await lireTiktok(root, id)).pubs.filter((p) => cles.includes(p.cle));
  if (!file.length) throw Object.assign(new Error("Pubs TikTok introuvables."), { status: 404 });
  const faits = {};
  const erreurs = [];
  const medias = await telecharges(root, id);
  // Le fichier déjà téléchargé d'abord, sinon l'adresse gardée. Trop gros ou absent : rien.
  const lire = async (p, re, url, max) => {
    const f = medias.find((x) => x.startsWith(`wh-${p.cle}.`) && re.test(x));
    if (f) return (await stat(join(dossierMedias(root, id), f))).size <= max ? readFile(join(dossierMedias(root, id), f)) : null;
    if (!url) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(40000) }).catch(() => null);
    if (!r?.ok || Number(r.headers.get("content-length")) > max) return (await r?.body?.cancel().catch(() => {}), null);
    const b = await r.arrayBuffer().then(Buffer.from).catch(() => null);
    return b && b.length <= max ? b : null;
  };
  const travail = async () => {
    for (let p = file.shift(); p; p = file.shift()) {
      try {
        const parts = [];
        let vu = "texte";
        const v = await lire(p, /\.(mp4|webm|mov)$/, p.video, VIDEO_MAX);
        if (v) parts.push({ inline_data: { mime_type: "video/mp4", data: v.toString("base64") } }), (vu = "vidéo");
        else {
          const i = await lire(p, /\.(jpg|png|webp)$/, p.image, 6 * 1024 * 1024);
          const type = i?.[0] === 0xff ? "image/jpeg" : i?.[0] === 0x89 ? "image/png" : i?.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "";
          if (type && i.length > 500) parts.push({ inline_data: { mime_type: type, data: i.toString("base64") } }), (vu = "image");
        }
        if (!parts.length && !p.texte) throw new Error("ni vidéo, ni image, ni texte");
        parts.push({ text: `Tu analyses une publicité TikTok pour un e-commerçant. Marque : ${p.page || "inconnue"}.
Texte : ${p.texte || "(aucun)"}
${vu === "vidéo" ? "La vidéo est jointe : regarde-la et écoute-la." : vu === "image" ? "L'aperçu de la vidéo est joint (la vidéo n'a pas pu être lue)." : "Ni vidéo ni image disponible."}
Dis quel est l'angle de cette pub : l'argument principal utilisé pour donner envie d'acheter. Ne t'appuie que sur ce que montrent ${vu === "vidéo" ? "la vidéo, le son" : "l'image"} et le texte, n'invente rien. Presque toutes les vidéos montrent le produit : ne réponds « Démonstration » que si aucun autre argument ne ressort.
Réponds en JSON, en français :
{"type": un de ${JSON.stringify(TYPES_ANGLE)}, "angle": "l'argument en une phrase courte (12 mots au plus)", "accroche": "la première phrase forte, recopiée telle quelle dans sa langue : dite ou écrite à l'écran dans les premières secondes, sinon tirée du texte, ou une chaîne vide", "ou": "dite", "écran" ou "texte" selon l'endroit d'où vient l'accroche}` });
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent", {
          method: "POST",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: "application/json", temperature: 0.2, mediaResolution: "MEDIA_RESOLUTION_LOW" } }),
          signal: AbortSignal.timeout(75000),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error?.message?.slice(0, 160) || `Gemini a répondu ${r.status}`);
        const o = JSON.parse((d.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "").replace(/^```json\s*|```\s*$/g, ""));
        if (!TYPES_ANGLE.includes(o.type) || !o.angle) throw new Error("réponse de l'IA incomplète");
        faits[p.cle] = { type: o.type, angle: String(o.angle).slice(0, 140), accroche: String(o.accroche ?? "").slice(0, 200), ou: vu === "vidéo" && ["dite", "écran"].includes(o.ou) ? o.ou : "texte", vu, jetons: [d.usageMetadata?.promptTokenCount ?? 0, (d.usageMetadata?.totalTokenCount ?? 0) - (d.usageMetadata?.promptTokenCount ?? 0)], le: new Date().toISOString(), modele: "Gemini 3.5 Flash" };
      } catch (e) {
        erreurs.push({ cle: p.cle, erreur: String(e.message).slice(0, 160) });
      }
    }
  };
  await Promise.all([travail(), travail(), travail()]);
  if (Object.keys(faits).length) await enFile(id, async () => ecrireJson(join(dossier(root, id), "angles-tiktok.json"), { ...(await lireAnglesTiktok(root, id)), ...faits }));
  return { angles: faits, erreurs };
}

async function trouverAngles(root, id, cles) {
  const { loadEnv } = await import("vite");
  const key = loadEnv("development", root, "").GEMINI_API_KEY;
  if (!key) throw Object.assign(new Error("Clé Gemini absente (GEMINI_API_KEY)."), { status: 400 });
  const m = await derniersParMode(root, id);
  const pubs = new Map();
  for (const r of tousReleves(m)) for (const p of r.pubs ?? []) if (cles.includes(p.cle) && !pubs.has(p.cle)) pubs.set(p.cle, p);
  if (!pubs.size) throw Object.assign(new Error("Pubs introuvables dans les relevés."), { status: 404 });
  const faits = {};
  const erreurs = [];
  const file = [...pubs.values()];
  const travail = async () => {
    for (let p = file.shift(); p; p = file.shift()) {
      try {
        const parts = [];
        const img = p.poster || p.image;
        if (img) {
          const r = await fetch(img, { signal: AbortSignal.timeout(20000) }).catch(() => null);
          const type = r?.headers.get("content-type") ?? "";
          if (r?.ok && /^image\/(jpeg|png|webp)/.test(type)) {
            const buf = Buffer.from(await r.arrayBuffer());
            if (buf.length < 6 * 1024 * 1024) parts.push({ inline_data: { mime_type: type.split(";")[0], data: buf.toString("base64") } });
          }
        }
        const consigne = `Tu analyses une publicité Facebook/Instagram pour un e-commerçant. Marque : ${p.page || "inconnue"}.
Titre : ${p.titre || "(aucun)"}
Texte : ${p.texte || "(aucun)"}
${parts.length ? "L'image (ou l'aperçu de la vidéo) est jointe." : "Pas d'image disponible."}
Dis quel est l'angle de cette pub : l'argument principal utilisé pour donner envie d'acheter. Ne t'appuie que sur ce que montrent le texte et l'image, n'invente rien.
Réponds en JSON, en français :
{"type": un de ${JSON.stringify(TYPES_ANGLE)}, "angle": "l'argument en une phrase courte (12 mots au plus)", "accroche": "la phrase d'accroche recopiée telle quelle depuis le titre, le texte ou l'image, dans sa langue, ou une chaîne vide"}`;
        parts.push({ text: consigne });
        const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent", {
          method: "POST",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }),
          signal: AbortSignal.timeout(60000),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error?.message?.slice(0, 160) || `Gemini a répondu ${r.status}`);
        const t = d.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
        const o = JSON.parse(t.replace(/^```json\s*|```\s*$/g, ""));
        faits[p.cle] = {
          type: TYPES_ANGLE.includes(o.type) ? o.type : "",
          angle: String(o.angle ?? "").slice(0, 140),
          accroche: String(o.accroche ?? "").slice(0, 200),
          image: parts.length > 1,
          jetons: [d.usageMetadata?.promptTokenCount ?? 0, (d.usageMetadata?.totalTokenCount ?? 0) - (d.usageMetadata?.promptTokenCount ?? 0)],
          le: new Date().toISOString(),
          modele: "Gemini 3.5 Flash",
        };
      } catch (e) {
        erreurs.push({ cle: p.cle, erreur: e.message });
      }
    }
  };
  await Promise.all([travail(), travail(), travail(), travail()]);
  if (Object.keys(faits).length) {
    const d = dossier(root, id);
    await mkdir(d, { recursive: true });
    await enFile(id, async () => {
      const tout = { ...(await lireAngles(root, id)), ...faits };
      const f = join(d, "angles.json");
      await writeFile(`${f}.tmp`, JSON.stringify(tout, null, 1));
      await rename(`${f}.tmp`, f);
    });
  }
  return { angles: faits, erreurs };
}

// Pubs TikTok d'une fiche : celles rangées sous la fiche et sous sa case de la grille, réunies.
// « ou » dit où chacune est rangée (pour télécharger ou retirer au bon endroit).
async function tiktokFiche(root, ids) {
  const pubs = new Map();
  const retirees = new Map();
  const recherches = [];
  const enleve = new Set();
  for (const id of ids) for (const c of await pubsRetirees(root, id)) enleve.add(c);
  for (const id of ids) {
    const t = await lireTiktok(root, id);
    const ici = await pubsRetirees(root, id);
    const fichiers = await telecharges(root, id);
    const angles = await lireAnglesTiktok(root, id);
    recherches.push(...t.recherches);
    for (const p of t.pubs) {
      const local = (re) => fichiers.find((f) => f.startsWith(`wh-${p.cle}.`) && re.test(f));
      const url = (f) => (f ? `/api/candidats/pubs/${id}/media/${f}` : null);
      const v = local(/\.(mp4|webm|mov)$/);
      const o = { ...p, etat: etatTiktok(p.derniere_vue), marque: p.page || domaineDe(p.page_de_vente).replace(/^([a-z]+\.)?tiktok\.com$/, "") || "marque non indiquée", ou: id, video: url(v) ?? p.video, image: url(local(/\.(jpg|png|webp|gif)$/)) ?? p.image, telechargee: v ? url(v) : null, angle: angles[p.cle] ?? null };
      const cible = enleve.has(p.cle) ? retirees : pubs;
      const deja = cible.get(p.cle);
      if (!deja || (enleve.has(p.cle) ? ici.has(p.cle) : !deja.telechargee && o.telechargee)) cible.set(p.cle, o);
    }
  }
  return { pubs: [...pubs.values()], retirees: [...retirees.values()], recherches: recherches.sort((a, b) => String(b.le).localeCompare(String(a.le))).slice(0, 10), cle: Boolean(await cleWH(root)) };
}

export async function pubsRoute(req, res, parts, { root, readBody, json }) {
  const id = parts[2] ?? "";
  if (!ID.test(id)) return json(res, 400, { error: "Produit invalide." });
  if (req.method === "GET" && parts[3] === "media" && MEDIA.test(parts[4] ?? "")) {
    const f = join(dossierMedias(root, id), parts[4]);
    if (!existsSync(f)) return json(res, 404, { error: "Fichier introuvable." });
    const ext = parts[4].split(".").pop();
    const type = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" }[ext];
    const taille = (await stat(f)).size;
    const tel = new URL(req.url, "http://x").searchParams.has("telecharger") ? { "Content-Disposition": `attachment; filename="${parts[4]}"` } : {};
    // Les vidéos se lisent par morceaux (avance rapide dans le lecteur).
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (m && (m[1] || m[2])) {
      const debut = m[1] ? Number(m[1]) : Math.max(0, taille - Number(m[2]));
      const fin = m[1] && m[2] ? Math.min(Number(m[2]), taille - 1) : taille - 1;
      if (debut > fin || debut >= taille) return res.writeHead(416, { "Content-Range": `bytes */${taille}` }), res.end();
      res.writeHead(206, { "Content-Type": type, "Content-Length": fin - debut + 1, "Content-Range": `bytes ${debut}-${fin}/${taille}`, "Accept-Ranges": "bytes", ...tel });
      return createReadStream(f, { start: debut, end: fin }).pipe(res);
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": taille, "Accept-Ranges": "bytes", ...tel });
    return createReadStream(f).pipe(res);
  }
  if (parts[3] === "site") {
    const d = dossierMedias(root, id);
    const liste = async () => (existsSync(d) ? (await readdir(d)).filter((f) => SITE.test(f)).sort() : []);
    // Marque de chaque image gardée (2026-12-11), pour les ranger par site.
    const fMeta = join(dossier(root, id), "site.json");
    const lireMeta = async () => JSON.parse(await readFile(fMeta, "utf8").catch(() => "{}"));
    const ecrireMeta = async (m) => {
      await mkdir(dossier(root, id), { recursive: true });
      await writeFile(`${fMeta}.tmp`, JSON.stringify(m, null, 1));
      await rename(`${fMeta}.tmp`, fMeta);
    };
    const reponse = async (plus = {}) => ({ ...plus, fichiers: await liste(), meta: await lireMeta() });
    if (req.method === "GET") return json(res, 200, await reponse());
    if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
    const b = (await readBody(req).catch(() => ({}))) || {};
    if (parts[4] === "retirer") {
      const f = String(b.fichier ?? "");
      if (!SITE.test(f)) return json(res, 400, { error: "Fichier invalide." });
      if (existsSync(join(d, f))) await unlink(join(d, f));
      const m = await lireMeta();
      if (m[f]) delete m[f], await ecrireMeta(m);
      return json(res, 200, await reponse());
    }
    const urls = (Array.isArray(b.urls) ? b.urls : []).filter((u) => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, 30);
    if (!urls.length) return json(res, 400, { error: "Coche au moins une image." });
    const { telechargerMedia } = await import("./fondations-site.mjs");
    await mkdir(d, { recursive: true });
    const ko = [];
    let n = 0;
    const marque = String(b.marque ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const meta = await lireMeta();
    for (const u of urls) {
      try {
        const { buf, ext, court } = await telechargerMedia(u);
        const nomF = `site-${court.slice(0, 50)}-${Date.now().toString(36)}.${ext}`;
        await writeFile(join(d, nomF), buf);
        meta[nomF] = { marque, origine: u.slice(0, 600), le: new Date().toISOString() };
        n++;
      } catch (e) {
        ko.push({ url: u, error: e.message });
      }
    }
    const projet = String(b.projet ?? "");
    let projetCopie = 0;
    if (n && PROJET.test(projet) && existsSync(join(root, "projets", `${projet}.json`))) (await ecrireMeta(meta)), (projetCopie = await copierPubsVersProjet(root, projet, [id]));
    else if (n) await ecrireMeta(meta); // marque et adresse d'abord : la copie les lit
    return json(res, 200, await reponse({ ajoutees: n, ko, projet: projetCopie ? projet : null }));
  }
  if (parts[3] === "tiktok") {
    const aussi = new URL(req.url, "http://x").searchParams.get("aussi");
    const ids = [...new Set([id, aussi])].filter((x) => ID.test(x ?? ""));
    if (req.method === "GET") return json(res, 200, await tiktokFiche(root, ids));
    if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
    const b = (await readBody(req).catch(() => ({}))) || {};
    const motCle = String(b.motCle ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const domaine = motCle ? "" : domaineDe(b.domaine);
    if (motCle ? motCle.length < 3 : !DOMAINE.test(domaine) || /myshopify\.com$/.test(domaine)) return json(res, 400, { error: motCle ? "Écris au moins 3 lettres." : "Écris l'adresse de la boutique (ex. mantasleep.com)." });
    const cle = await cleWH(root);
    if (!cle) return json(res, 400, { error: "Clé WinningHunter absente : colle-la une fois dans le Canvas (bouton WH)." });
    if (enCours.has(`tiktok:${id}`)) return json(res, 409, { error: "Une recherche TikTok est déjà en cours pour ce produit." });
    enCours.add(`tiktok:${id}`);
    try {
      const recherche = await releverTiktok(root, id, { domaine, motCle, cle });
      return json(res, 200, { recherche, ...(await tiktokFiche(root, ids)) });
    } catch (e) {
      return json(res, 502, { error: `WinningHunter : ${String(e?.message ?? "pas de réponse").slice(0, 200)}` });
    } finally {
      enCours.delete(`tiktok:${id}`);
    }
  }
  if (req.method === "GET" && !parts[3]) {
    const aussi = new URL(req.url, "http://x").searchParams.get("aussi");
    let releve = await dernierReleve(root, id);
    let ou = id;
    // Fiche « Produits à lancer » : relevé fait depuis la grille, s'il n'y en a pas ici.
    if (!releve && ID.test(aussi ?? "")) (releve = await dernierReleve(root, aussi)), (ou = releve ? aussi : id);
    // Les deux sortes de relevé, chacune avec le produit où elle est rangée (fiche ou grille).
    const ici = await derniersParMode(root, id);
    const la = ID.test(aussi ?? "") ? await derniersParMode(root, aussi) : { boutique: null, "mot-cle": null, boutiques: [], cachees: [] };
    const entree = async (releve, quel) => ({ releve, id: quel, telecharges: await telecharges(root, quel), angles: await lireAngles(root, quel) });
    const releves = { boutiques: [] };
    releves["mot-cle"] = ici["mot-cle"] ? await entree(ici["mot-cle"], id) : la["mot-cle"] ? await entree(la["mot-cle"], aussi) : null;
    for (const r of ici.boutiques) releves.boutiques.push(await entree(r, id));
    // Une boutique relevée aux deux endroits : celle de la fiche. Retirée de la fiche : elle ne revient pas par la grille.
    for (const r of la.boutiques) if (!ici.boutiques.some((x) => x.domaine === r.domaine) && !ici.cachees.includes(r.domaine)) releves.boutiques.push(await entree(r, aussi));
    releves.boutiques.sort((a, b) => String(b.releve.le).localeCompare(String(a.releve.le)));
    releves.boutique = releves.boutiques[0] ?? null;
    releves.cachees = [...ici.cachees.map((domaine) => ({ domaine, id })), ...la.cachees.filter((c) => !ici.cachees.includes(c) && !releves.boutiques.some((x) => x.releve.domaine === c)).map((domaine) => ({ domaine, id: aussi }))];
    return json(res, 200, { releve, releves, id: ou, telecharges: await telecharges(root, ou), cle: Boolean(await cleWH(root)), enCours: enCours.has(id) });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = (await readBody(req).catch(() => ({}))) || {};
  try {
    if (parts[3] === "telecharger") {
      const cles = Array.isArray(b.cles) ? b.cles.map(String).filter((c) => /^[a-z0-9]{1,40}$/.test(c)) : [];
      if (!cles.length) return json(res, 400, { error: "Coche au moins une pub." });
      return json(res, 200, await telecharger(root, id, cles, String(b.projet ?? "")));
    }
    if (parts[3] === "retirer-boutique" || parts[3] === "remettre-boutique") {
      const domaine = domaineDe(b.domaine);
      const m = await derniersParMode(root, id);
      if (!m.cachees.includes(domaine) && !m.boutiques.some((r) => r.domaine === domaine)) return json(res, 404, { error: "Boutique introuvable dans les relevés." });
      await enFile(id, () => changerBoutiqueRetiree(root, id, domaine, parts[3] === "retirer-boutique"));
      return json(res, 200, { ok: true });
    }
    if (parts[3] === "supprimer-boutique") {
      const domaine = domaineDe(b.domaine);
      const aussi = String(b.aussi ?? "");
      if (!(await derniersParMode(root, id)).cachees.includes(domaine)) return json(res, 400, { error: "Retire d'abord cette boutique de la fiche." });
      // Fiche et grille : le même relevé à l'autre endroit la ferait revenir.
      const ids = [...new Set([id, aussi])].filter((x) => ID.test(x));
      if (ids.some((x) => enCours.has(x))) return json(res, 409, { error: "Un relevé est en cours pour ce produit : réessaie quand il est fini." });
      for (const x of ids) await enFile(x, () => supprimerBoutique(root, x, domaine));
      return json(res, 200, { ok: true });
    }
    if (parts[3] === "supprimer") {
      const cles = Array.isArray(b.cles) ? b.cles.map(String).filter((c) => /^[a-z0-9]{1,40}$/.test(c)).slice(0, 100) : [];
      if (!cles.length) return json(res, 400, { error: "Choisis au moins une pub." });
      return json(res, 200, { ok: true, supprimees: await enFile(id, () => supprimerPubs(root, id, cles)) });
    }
    if (parts[3] === "retirer" || parts[3] === "remettre") {
      const cles = Array.isArray(b.cles) ? b.cles.map(String).filter((c) => /^[a-z0-9]{1,40}$/.test(c)).slice(0, 100) : [];
      if (!cles.length) return json(res, 400, { error: "Choisis au moins une pub." });
      return json(res, 200, { ok: true, retirees: await enFile(id, () => changerRetirees(root, id, cles, parts[3] === "retirer")) });
    }
    if (parts[3] === "angles-tiktok") {
      // Six au plus par demande (l'IA regarde chaque vidéo) : la fiche envoie les lots l'un après l'autre.
      const cles = Array.isArray(b.cles) ? b.cles.map(String).filter((c) => /^tt[0-9]{1,30}$/.test(c)).slice(0, 6) : [];
      if (!cles.length) return json(res, 400, { error: "Aucune pub à analyser." });
      return json(res, 200, await trouverAnglesTiktok(root, id, cles));
    }
    if (parts[3] === "angles") {
      const cles = Array.isArray(b.cles) ? b.cles.map(String).filter((c) => /^[a-z0-9]{1,40}$/.test(c)).slice(0, 30) : [];
      if (!cles.length) return json(res, 400, { error: "Aucune pub à analyser." });
      return json(res, 200, await trouverAngles(root, id, cles));
    }
    if (parts[3]) return json(res, 404, { error: "Route inconnue." });
    const motCle = String(b.motCle ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const domaine = motCle ? "" : domaineDe(b.domaine);
    if (motCle ? motCle.length < 3 : !DOMAINE.test(domaine) || /myshopify\.com$/.test(domaine)) return json(res, 400, { error: motCle ? "Écris le nom du produit (3 lettres au moins)." : "Écris l'adresse de la boutique (ex. mindlyplay.com)." });
    if (enCours.has(id)) return json(res, 409, { error: "Un relevé est déjà en cours pour ce produit." });
    enCours.add(id);
    try {
      return json(res, 200, { releve: await relever(root, id, domaine, motCle), id });
    } finally {
      enCours.delete(id);
    }
  } catch (e) {
    return json(res, e.status ?? 500, { error: e.message });
  }
}

// Angles des pubs analysées d'un produit (2026-12-09), en texte pour l'étape « Angles » d'un projet.
// ids : les fiches liées au projet. Observations de concurrents (interprétation Gemini), pas des preuves.
// Pubs relevées d une fiche, pour son projet (2026-12-11) : le dernier relevé de chaque boutique, et la recherche par nom.
export async function pubsReleveesPourProjet(root, ids) {
  const out = [];
  for (const id of [...new Set(ids)].filter((x) => ID.test(x ?? ""))) {
    const m = await derniersParMode(root, id);
    for (const r of tousReleves(m)) {
      out.push({
        le: r.le || null,
        mode: r.mode,
        motCle: r.motCle || "",
        domaine: r.domaine || "",
        source: r.source || "WinningHunter",
        totalMarque: r.totalMarque ?? null,
        marques: (r.marques ?? []).slice(0, 12).map((x) => ({ nom: x.nom, domaine: x.domaine, pubs: x.pubs })),
        pubs: (r.pubs ?? []).map((p) => ({ cle: String(p.cle), debut: p.debut || null, jours: p.jours ?? null, active: p.active ?? null, pays: p.pays ?? [], score: p.score || "", format: p.format || "", titre: String(p.titre ?? "").slice(0, 200), texte: String(p.texte ?? "").slice(0, 600), lien: p.lien || "", page: p.page || "", pub: p.pub || "", image: p.image || p.poster || "" })),
      });
    }
  }
  return out;
}

// Pubs TikTok gardées d'une fiche, avec leur angle, pour son projet (2026-12-16). Les pubs retirées ne partent pas.
export async function tiktokPourProjet(root, ids) {
  const out = [];
  const vus = new Set();
  for (const id of [...new Set(ids)].filter((x) => ID.test(x ?? ""))) {
    const ret = await pubsEcartees(root, id);
    const angles = await lireAnglesTiktok(root, id);
    for (const p of (await lireTiktok(root, id)).pubs) {
      if (ret.has(String(p.cle)) || vus.has(p.cle)) continue;
      vus.add(p.cle);
      const { cle, page, texte, aimes, commentaires, partages, depense_estimee_usd, debut, derniere_vue, jours, pays, page_de_vente, lien, video, image } = p;
      const a = angles[p.cle];
      out.push({ cle, page, texte: String(texte ?? "").slice(0, 600), aimes, commentaires, partages, depense_estimee_usd, debut, derniere_vue, jours, pays, page_de_vente, lien, video, image, ...(a?.angle ? { angle: { type: a.type, angle: a.angle, accroche: a.accroche, ou: a.ou } } : {}) });
    }
  }
  return out;
}

export async function anglesPubsTexte(root, ids, horsSujet = new Set()) {
  const lignes = [];
  const tiktok = []; // après les pubs Meta, qui ont une durée de diffusion mesurée
  for (const id of [...new Set(ids)].filter((x) => ID.test(x ?? ""))) {
    for (const [type, l] of await anglesTiktok(root, id)) {
      tiktok.push(`[TikTok · ${type}] ${l.length} pub(s) :`);
      for (const a of l.slice(0, 4)) tiktok.push(`  - ${a.angle}${a.accroche ? ` — accroche « ${a.accroche.slice(0, 140)} »` : ""}`);
    }
    const angles = await lireAngles(root, id);
    for (const c of await pubsEcartees(root, id)) delete angles[c];
    for (const c of horsSujet) delete angles[c]; // pub d'un autre produit, ramenée par la recherche
    if (!Object.keys(angles).length) continue;
    const jours = new Map();
    const d = dossier(root, id);
    for (const f of existsSync(d) ? (await readdir(d)).filter((x) => /^releve-.*\.json$/.test(x)) : []) {
      try {
        for (const p of JSON.parse(await readFile(join(d, f), "utf8")).pubs ?? []) jours.set(String(p.cle), Math.max(jours.get(String(p.cle)) ?? 0, Number(p.jours) || 0));
      } catch {}
    }
    const parType = {};
    for (const [cle, a] of Object.entries(angles)) if (a?.angle || a?.accroche) (parType[a.type || "Autre"] = parType[a.type || "Autre"] ?? []).push({ ...a, jours: jours.get(String(cle)) ?? 0 });
    for (const [type, l] of Object.entries(parType).sort((x, y) => y[1].length - x[1].length)) {
      l.sort((x, y) => y.jours - x.jours);
      lignes.push(`[${type}] ${l.length} pub(s)${l[0].jours ? `, la plus durable active depuis ${l[0].jours} jours` : ""} :`);
      for (const a of l.slice(0, 5)) lignes.push(`  - ${a.angle ?? ""}${a.accroche ? ` — accroche « ${String(a.accroche).slice(0, 140)} »` : ""}${a.jours ? ` (${a.jours} j)` : ""}`);
    }
  }
  return [...lignes, ...tiktok].join("\n").slice(0, 8000);
}
