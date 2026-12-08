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
//   POST /api/candidats/pubs/<id>/telecharger { cles, projet } → { items }
//   GET  /api/candidats/pubs/<id>/media/<fichier>     → le fichier
import { existsSync, createReadStream } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

const ID = /^[pms]-[a-z0-9-]{1,90}$/;
const PROJET = /^[a-z0-9][a-z0-9-]{1,90}$/;
const MEDIA = /^wh-[a-z0-9-]{1,80}\.(mp4|webm|mov|jpg|png|webp|gif)$/;
const RELEVE = /^releve-[0-9T-]+\.json$/;
const DOMAINE = /^[a-z0-9.-]{1,100}\.[a-z]{2,24}$/;
const WH = "https://app.winninghunter.com/api/v1";
const enCours = new Set();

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

async function telecharges(root, id) {
  const d = dossierMedias(root, id);
  return existsSync(d) ? (await readdir(d)).filter((f) => MEDIA.test(f)).sort() : [];
}

const cleDe = (a, i) => String(a.productid ?? a.collationID ?? "").replace(/[^a-z0-9]/gi, "").slice(0, 40).toLowerCase() || `pub${i}`;

async function relever(root, id, domaine) {
  const key = await cleWH(root);
  if (!key) throw Object.assign(new Error("Clé WinningHunter absente : colle-la une fois dans le Canvas (bouton WH)."), { status: 400 });
  const params = new URLSearchParams({ keyword: domaine, searchkeyword: "landingurl", sorting: "toprank", sortdirection: "asc", limit: "30", activestatus: "active" });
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
  const toutes = Array.isArray(body?.data) ? body.data : [];
  // La recherche porte sur l'adresse de la page : on ne garde que les pubs qui mènent vraiment à cette boutique.
  const data = toutes.filter((a) => {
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
  const p0 = data[0] ?? {};
  const rev = nombre(p0.productrevenue);
  const revMax = nombre(p0.productrevenue_max);
  const releve = {
    le: new Date().toISOString(),
    domaine,
    source: "WinningHunter · bibliothèque de pubs Meta (Facebook, Instagram)",
    credits: 1,
    trouvees: data.length,
    ecartees: toutes.length - data.length,
    totalMarque: nombre(body?.total),
    pages: [...pages.values()].map((p) => p.nom).filter(Boolean),
    actives: { maintenant: somme("maintenant"), s1: somme("s1"), s2: somme("s2"), m1: somme("m1"), m3: somme("m3") },
    visites: nombre(p0.store_traffic?.monthly_visits),
    // Champs non documentés par WinningHunter (période inconnue) : affichés avec cette réserve.
    estimation: rev && rev > 0 ? { produit: p0.shopify_productname || "", revenu: rev, revenuMax: revMax && revMax > rev ? revMax : null, depensePubs: nombre(p0.productadspend) } : null,
    pubs: data.map((a, i) => {
      const v0 = Array.isArray(a.videos) ? a.videos[0] ?? {} : {};
      const video = http(a.video) ?? http(v0.video_hd_url) ?? http(v0.video_sd_url) ?? http(a.facebook_video_url);
      return {
        cle: cleDe(a, i),
        rang: nombre(a.ad_rank),
        debut: a.started ?? null,
        jours: nombre(a.daysrunning),
        active: String(a.active) === "true",
        pays: Array.isArray(a.countries) ? a.countries.filter((c) => /^[A-Z]{2}$/.test(c)) : [],
        score: a.adscore ?? null,
        format: a.display_format ?? null,
        titre: String(a.caption ?? "").slice(0, 160),
        texte: String(a.copy ?? "").slice(0, 400),
        lien: http(a.urlStore) ?? http(a.link),
        page: a.pageName ?? "",
        video,
        poster: http(a.poster) ?? http(v0.video_preview_image_url) ?? http(a.facebook_thumbnail_url),
        image: video ? null : http(a.image) ?? http(a.facebook_image_url),
      };
    }),
  };
  const d = dossier(root, id);
  await mkdir(d, { recursive: true });
  const f = join(d, `releve-${releve.le.replace(/[:.]/g, "-").slice(0, 19)}.json`);
  await writeFile(`${f}.tmp`, JSON.stringify(releve, null, 1));
  await rename(`${f}.tmp`, f);
  return releve;
}

const HOTES = (h) => /(^|\.)winninghunter\.com$|(^|\.)fbcdn\.net$|(^|\.)cdninstagram\.com$/.test(h);
async function enregistrer(src, dest) {
  const u = new URL(src);
  if (u.protocol !== "https:" || !HOTES(u.hostname)) throw new Error(`adresse non autorisée (${u.hostname})`);
  const r = await fetch(src, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`fichier indisponible (${r.status})`);
  const type = r.headers.get("content-type") ?? "";
  const m = /^(image|video)\/(png|jpe?g|webp|gif|mp4|webm|quicktime)/.exec(type);
  if (!m) throw new Error(`type inattendu (${type || "inconnu"})`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 80 * 1024 * 1024) throw new Error("fichier trop lourd (80 Mo au plus)");
  const ext = m[2] === "jpeg" ? "jpg" : m[2] === "quicktime" ? "mov" : m[2];
  const nom = `${dest}.${ext}`;
  await writeFile(nom, buf);
  return nom.split("/").pop();
}

// Copie les pubs téléchargées des produits `ids` dans la médiathèque du projet.
export async function copierPubsVersProjet(root, projet, ids) {
  if (!PROJET.test(projet ?? "")) return 0;
  const cible = join(root, "medias", "projets", projet, "televersees");
  let n = 0;
  for (const id of [...new Set(ids)].filter((v) => ID.test(v ?? ""))) {
    const fichiers = await telecharges(root, id);
    if (!fichiers.length) continue;
    await mkdir(cible, { recursive: true });
    for (const f of fichiers) {
      if (!existsSync(join(cible, f))) await copyFile(join(dossierMedias(root, id), f), join(cible, f));
      if (!/\.(jpg|png|webp|gif)$/.test(f) || !fichiers.some((g) => g !== f && g.replace(/\.[a-z0-9]+$/, "") === f.replace(/\.[a-z0-9]+$/, ""))) n++;
    }
  }
  return n;
}

async function telecharger(root, id, cles, projet) {
  const r = await dernierReleve(root, id);
  if (!r) throw Object.assign(new Error("Fais d'abord un relevé des pubs."), { status: 400 });
  const voulues = r.pubs.filter((p) => cles.includes(p.cle)).slice(0, 12);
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
      if (p.video && p.poster) await enregistrer(p.poster, join(d, base)).catch(() => null);
      items.push({ cle: p.cle, ok: true, fichier: f });
    } catch (e) {
      items.push({ cle: p.cle, ok: false, error: e.message });
    }
  }
  let projetCopie = 0;
  if (projet && PROJET.test(projet) && existsSync(join(root, "projets", `${projet}.json`))) projetCopie = await copierPubsVersProjet(root, projet, [id]);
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
    if (r) out[id] = { le: r.le, actives: r.actives?.maintenant ?? null, trouvees: r.trouvees ?? 0 };
  }
  return out;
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
  if (req.method === "GET" && !parts[3]) {
    const aussi = new URL(req.url, "http://x").searchParams.get("aussi");
    let releve = await dernierReleve(root, id);
    let ou = id;
    // Fiche « Produits à lancer » : relevé fait depuis la grille, s'il n'y en a pas ici.
    if (!releve && ID.test(aussi ?? "")) (releve = await dernierReleve(root, aussi)), (ou = releve ? aussi : id);
    return json(res, 200, { releve, id: ou, telecharges: await telecharges(root, ou), cle: Boolean(await cleWH(root)), enCours: enCours.has(id) });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = (await readBody(req).catch(() => ({}))) || {};
  try {
    if (parts[3] === "telecharger") {
      const cles = Array.isArray(b.cles) ? b.cles.map(String).filter((c) => /^[a-z0-9]{1,40}$/.test(c)) : [];
      if (!cles.length) return json(res, 400, { error: "Coche au moins une pub." });
      return json(res, 200, await telecharger(root, id, cles, String(b.projet ?? "")));
    }
    if (parts[3]) return json(res, 404, { error: "Route inconnue." });
    const domaine = domaineDe(b.domaine);
    if (!DOMAINE.test(domaine) || /myshopify\.com$/.test(domaine)) return json(res, 400, { error: "Écris l'adresse de la boutique (ex. mindlyplay.com)." });
    if (enCours.has(id)) return json(res, 409, { error: "Un relevé est déjà en cours pour ce produit." });
    enCours.add(id);
    try {
      return json(res, 200, { releve: await relever(root, id, domaine), id });
    } finally {
      enCours.delete(id);
    }
  } catch (e) {
    return json(res, e.status ?? 500, { error: e.message });
  }
}
