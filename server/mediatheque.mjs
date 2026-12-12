// Médiathèque (lot A du plan images et vidéos, 2026-11-24).
// Chaque image ou vidéo du projet reçoit une fiche, sans déplacer les fichiers :
//   type        image | video
//   provenance  projet | reference | creee        (onglets Projet / Références / Créées)
//   sous        produit, marque, ajoutee, origine, wh (pub Meta), tiktok (pub TikTok), site, ia, agent, studio, mirror
//   destination [produit, landing, homepage, advertorial, pub, marque]
//   style       mockup, ugc, avant-apres, lifestyle, fond-blanc, infographie, autre
//   choix       brouillon | selectionnee | ecartee
//   utiliseeDans [pages et pubs où l'adresse apparaît] (calculé à chaque lecture)
//   origine     { source, consigne, agent, modele, depuis, references, cout }
// Le classement automatique part des dossiers, des noms de fichiers, des
// tableaux du Canvas (customData.origine) et de la liste des pubs ; ce que
// l'utilisateur change est gardé dans _fiches.json (prioritaire).
//   GET   /api/mediatheque/<page>                         → { projet, items }
//   PATCH /api/mediatheque/<page> { urls, set }           → { ok, n }
import { existsSync } from "node:fs";
import { readFile, readdir, rename, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const IMG = /\.(png|jpe?g|webp|gif|avif)$/i;
const VID = /\.(mp4|webm|mov)$/i;
const CHOIX = ["brouillon", "selectionnee", "ecartee"];
const DESTS = ["produit", "landing", "homepage", "advertorial", "pub", "marque"];
const STYLES = ["mockup", "ugc", "avant-apres", "lifestyle", "fond-blanc", "infographie", "autre"];
const PROVS = ["projet", "reference", "creee"];
const STYLE_MODE = { mockup: "mockup", ugc: "ugc", transformation: "avant-apres", marque: "autre", scroll: "autre", rebuild: "autre", replicator: "autre" };
const AGENT_MODE = { rebuild: "AI Ad Rebuilder V3", replicator: "AI Winning Ad Replicator", ugc: "Hyper Realistic UGC Image Studio", mockup: "Product Mockup Generator", marque: "Branded Image Creator", scroll: "Scroll-Stopping Image Ad Specialists", transformation: "AI Transformation Image Ad Generator" };

const lire = async (f, d) => {
  try {
    return existsSync(f) ? JSON.parse(await readFile(f, "utf8")) : d;
  } catch {
    return d;
  }
};
const verrous = new Map();
function sousVerrou(cle, fn) {
  const next = (verrous.get(cle) ?? Promise.resolve()).then(fn, fn);
  verrous.set(cle, next.catch(() => {}));
  return next;
}

async function lieux(root, page) {
  const { mediaPlace } = await import("./commun.mjs");
  const place = await mediaPlace(page, "images-creees");
  const base = place.projet ? join(root, "medias", "projets", place.projet) : join(root, "medias", page);
  const baseUrl = place.projet ? `/medias/projets/${place.projet}` : `/medias/${page}`;
  return { projet: place.projet, base, baseUrl, fiches: join(base, "_fiches.json") };
}

// Une fiche ajoutée par une création (Canvas, pub, import WH…) : n'écrase pas ce que l'utilisateur a choisi.
export async function noterFiche(root, page, url, data) {
  try {
    const { base, fiches } = await lieux(root, page);
    await mkdir(base, { recursive: true });
    await sousVerrou(fiches, async () => {
      const all = await lire(fiches, {});
      all[url] = { ...data, ...(all[url] ?? {}), origine: { ...(data.origine ?? {}), ...(all[url]?.origine ?? {}) }, quand: all[url]?.quand ?? new Date().toISOString() };
      const tmp = `${fiches}.${Date.now().toString(36)}.tmp`;
      await writeFile(tmp, JSON.stringify(all, null, 1));
      await rename(tmp, fiches);
    });
  } catch {}
}

// Change une fiche en imposant les valeurs (ex. ancienne version d'une pub → écartée).
export async function forcerFiche(root, page, url, set) {
  try {
    const { base, fiches } = await lieux(root, page);
    await mkdir(base, { recursive: true });
    await sousVerrou(fiches, async () => {
      const all = await lire(fiches, {});
      all[url] = { ...(all[url] ?? {}), ...set, modifie: new Date().toISOString() };
      const tmp = `${fiches}.${Date.now().toString(36)}.tmp`;
      await writeFile(tmp, JSON.stringify(all, null, 1));
      await rename(tmp, fiches);
    });
  } catch {}
}

async function fichiers(dir, url) {
  if (!existsSync(dir)) return [];
  const out = [];
  const { stat } = await import("node:fs/promises");
  for (const f of await readdir(dir)) if (IMG.test(f) || VID.test(f)) out.push({ f, url: `${url}/${f}`, quand: (await stat(join(dir, f)).catch(() => null))?.mtime?.toISOString() ?? null });
  return out;
}

// Pubs WinningHunter relevées depuis les fiches produits (pubs-produit.mjs) : clé → détails.
const cacheReleves = new Map();
async function indexPubsWh(root) {
  const idx = new Map();
  const base = join(root, "agents", "rapports");
  for (const id of existsSync(base) ? await readdir(base) : []) {
    const d = join(base, id, "pubs");
    if (!existsSync(d)) continue;
    for (const f of (await readdir(d)).filter((x) => /^(releve-.*|tiktok)\.json$/.test(x)).sort()) {
      const c = await parDate(cacheReleves, join(d, f), async () => ({ r: await lire(join(d, f), {}) }));
      for (const p of c?.r?.pubs ?? []) {
        if (!p?.cle) continue;
        idx.set(String(p.cle), { marque: p.page || null, debut: p.debut || null, jours: p.jours ?? null, pays: Array.isArray(p.pays) ? p.pays.slice(0, 8) : [], lien: (f === "tiktok.json" ? p.page_de_vente : p.lien) || null, texte: String(p.texte || p.titre || "").slice(0, 300), active: p.active ?? null });
      }
    }
  }
  return idx;
}

// Audit F17 (2026-11-25) : chaque page et chaque tableau ne sont relus et
// analysés que s'ils ont changé (date de modification) ; sinon on reprend ce
// qui a été extrait la dernière fois. Une ouverture ne relit plus les ~250 pages.
const cachePages = new Map(); // fichier → { mtimeMs, raw, projet, titre, photos, logo }
const cacheTableaux = new Map(); // fichier → { mtimeMs, liens: [{ url, origine }] }
async function parDate(cache, file, extraire) {
  const { stat } = await import("node:fs/promises");
  const st = await stat(file).catch(() => null);
  if (!st) return cache.delete(file), null;
  const c = cache.get(file);
  if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) return c;
  const v = { mtimeMs: st.mtimeMs, size: st.size, ...(await extraire()) };
  cache.set(file, v);
  return v;
}

export async function mediathequeRoute(req, res, parts, { root, readBody, json }) {
  const page = parts[1];
  if (!/^[a-z0-9][a-z0-9_-]{0,90}$/i.test(page ?? "")) return json(res, 400, { error: "Page invalide." });
  const L = await lieux(root, page);

  // Décrire des images avec l'IA (2026-12-08) : Gemini regarde chaque image une fois ;
  // la description (titre, contenu, texte écrit dessus) et une PROPOSITION de style et de
  // destination sont gardées dans la fiche (champ « ia ») : rien n'est appliqué tout seul.
  if (parts[2] === "decrire" && req.method === "POST") {
    const b = await readBody(req);
    const urls = (Array.isArray(b.urls) ? b.urls : []).filter((u) => typeof u === "string" && /^\/(medias|imports)\//.test(u) && IMG.test(u.split("?")[0])).slice(0, 80);
    if (!urls.length) return json(res, 400, { error: "Aucune image à décrire." });
    const { loadEnv } = await import("vite");
    const key = loadEnv("development", root, "").GEMINI_API_KEY;
    if (!key) return json(res, 400, { error: "Clé Gemini absente (GEMINI_API_KEY)." });
    const { normalize, resolve } = await import("node:path");
    const faits = {};
    const erreurs = [];
    const file = urls.slice();
    const travail = async () => {
      for (let u = file.shift(); u; u = file.shift()) {
        try {
          const chemin = resolve(root, normalize(decodeURIComponent(u.split("?")[0]).slice(1)));
          if (!chemin.startsWith(resolve(root) + "/") || !existsSync(chemin)) throw new Error("fichier introuvable");
          const buf = await readFile(chemin);
          if (buf.length > 15 * 1024 * 1024) throw new Error("image trop lourde");
          const ext = (chemin.match(/\.([a-z0-9]+)$/i)?.[1] ?? "png").toLowerCase();
          const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
          const consigne = `Tu ranges les images d'une boutique en ligne. Regarde cette image et réponds en JSON, en français, sans rien inventer :
{"titre": "2 à 6 mots qui disent ce que montre l'image", "contenu": "une phrase sur ce qu'on voit", "texte": "le texte écrit sur l'image, recopié tel quel, ou une chaîne vide", "style": un de ${JSON.stringify(STYLES)}, "destination": liste prise dans ${JSON.stringify(DESTS)} (où cette image servirait le mieux)}`;
          const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent", {
            method: "POST",
            headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mime, data: buf.toString("base64") } }, { text: consigne }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error?.message?.slice(0, 160) || `Gemini a répondu ${r.status}`);
          const t = d.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "";
          const o = JSON.parse(t.replace(/^```json\s*|```\s*$/g, ""));
          faits[u] = {
            titre: String(o.titre ?? "").slice(0, 80),
            contenu: String(o.contenu ?? "").slice(0, 300),
            texte: String(o.texte ?? "").slice(0, 400),
            style: STYLES.includes(o.style) ? o.style : "",
            destination: (Array.isArray(o.destination) ? o.destination : []).filter((x) => DESTS.includes(x)),
            le: new Date().toISOString(),
            modele: "Gemini 3.5 Flash",
          };
        } catch (e) {
          erreurs.push({ url: u, erreur: e.message });
        }
      }
    };
    await Promise.all([travail(), travail(), travail(), travail()]);
    if (Object.keys(faits).length) {
      await mkdir(L.base, { recursive: true });
      await sousVerrou(L.fiches, async () => {
        const all = await lire(L.fiches, {});
        for (const [u, ia] of Object.entries(faits)) all[u] = { ...(all[u] ?? {}), ia };
        const tmp = `${L.fiches}.${Date.now().toString(36)}.tmp`;
        await writeFile(tmp, JSON.stringify(all, null, 1));
        await rename(tmp, L.fiches);
      });
    }
    return json(res, 200, { ok: true, faits, erreurs });
  }

  if (req.method === "PATCH") {
    const b = await readBody(req);
    const urls = (Array.isArray(b.urls) ? b.urls : []).filter((u) => typeof u === "string" && u.startsWith("/")).slice(0, 500);
    const s = b.set ?? {};
    const set = {};
    if (CHOIX.includes(s.choix)) set.choix = s.choix;
    if (PROVS.includes(s.provenance)) set.provenance = s.provenance;
    if (typeof s.sous === "string") set.sous = s.sous.slice(0, 30);
    if (Array.isArray(s.destination)) set.destination = s.destination.filter((d) => DESTS.includes(d));
    if (STYLES.includes(s.style) || s.style === "") set.style = s.style;
    // Marque d'une référence, écrite par l'utilisateur (2026-12-12) ; vide = on oublie ce qu'il avait écrit.
    const marque = typeof s.marque === "string" ? s.marque.trim().slice(0, 90) : null;
    await mkdir(L.base, { recursive: true });
    await sousVerrou(L.fiches, async () => {
      const all = await lire(L.fiches, {});
      for (const u of urls) {
        all[u] = { ...(all[u] ?? {}), ...set, modifie: new Date().toISOString() };
        if (marque !== null) {
          const { marque: _, ...reste } = all[u].origine ?? {};
          all[u].origine = marque ? { ...reste, marque } : reste;
        }
      }
      const tmp = `${L.fiches}.${Date.now().toString(36)}.tmp`;
      await writeFile(tmp, JSON.stringify(all, null, 1));
      await rename(tmp, L.fiches);
    });
    return json(res, 200, { ok: true, n: urls.length });
  }
  if (req.method !== "GET") return json(res, 405, { error: "Méthode non prise en charge." });

  const items = new Map();
  const put = (url, it) => {
    const cur = items.get(url);
    items.set(url, cur ? { ...it, ...cur, origine: { ...(it.origine ?? {}), ...(cur.origine ?? {}) } } : { url, ...it });
  };

  // 1. Fichiers des dossiers du projet (ou de la page hors projet).
  const dossiers = L.projet
    ? [["images-creees", "creee"], ["videos-creees", "creee"], ["televersees", null]]
    : [[".", null]];
  for (const [d, prov] of dossiers) {
    const list = await fichiers(d === "." ? L.base : join(L.base, d), d === "." ? L.baseUrl : `${L.baseUrl}/${d}`);
    const noms = new Set(list.map((x) => x.f));
    for (const { f, url, quand } of list) {
      const type = VID.test(f) ? "video" : "image";
      // Image d'aperçu d'une vidéo (même nom en .jpg) : pas une image à part.
      if (type === "image" && [".mp4", ".webm", ".mov"].some((e) => noms.has(f.replace(/\.[a-z]+$/i, e)))) continue;
      const poster = type === "video" ? [".jpg", ".png"].map((e) => f.replace(/\.[a-z0-9]+$/i, e)).find((p) => noms.has(p)) : null;
      let provenance = prov;
      let sous = "ia";
      if (!provenance) {
        // « wh-tt<numéro> » = pub TikTok (pubs-tiktok.mjs), les autres « wh- » = pubs Meta (2026-12-12).
        if (/^wh-/.test(f)) (provenance = "reference"), (sous = /^wh-tt\d/.test(f) ? "tiktok" : "wh");
        // Fichiers repris de la boutique du produit (« site-… », 2026-12-08) : photos du produit.
        else if (/^site-/.test(f)) (provenance = "projet"), (sous = "site-produit");
        else if (/^(studio|ia|omni)-/.test(f)) (provenance = "creee"), (sous = /^studio-/.test(f) ? "studio" : "ia");
        else (provenance = "projet"), (sous = "a-classer");
      } else if (/^studio-/.test(f)) sous = "studio";
      put(url, { type, provenance, sous, poster: poster ? url.replace(/[^/]+$/, poster) : null, choix: provenance === "creee" ? "brouillon" : "selectionnee", destination: [], style: "", origine: {}, quand });
    }
  }

  // 1 bis. Mirror : la pub vidéo concurrente analysée → Références ; les images
  // de référence qu'il a fabriquées (mirror/<id>/images/) → Créées.
  const mdir = join(L.base, "mirror");
  for (const id of existsSync(mdir) ? await readdir(mdir) : []) {
    const st = await lire(join(mdir, id, "etat.json"), null);
    if (!st) continue;
    if (typeof st.video === "string") {
      const it = items.get(st.video);
      put(st.video, { type: "video", provenance: "reference", sous: "concurrent", poster: st.poster || it?.poster || null, choix: "selectionnee", destination: [], style: "", origine: { source: "Mirror · pub concurrente" } });
      if (it) items.set(st.video, { ...items.get(st.video), provenance: "reference", sous: "concurrent" });
    }
    for (const { f, url, quand } of await fichiers(join(mdir, id, "images"), `${L.baseUrl}/mirror/${id}/images`)) {
      if (!IMG.test(f)) continue;
      const k = f.replace(/\.[a-z0-9]+$/i, "");
      put(url, { type: "image", provenance: "creee", sous: "mirror", choix: "brouillon", destination: ["pub"], style: "", quand, origine: { source: "Mirror · images de référence", modele: st.images?.[k]?.modele ?? null, depuis: st.video ?? null } });
    }
  }

  // 2. Photos du produit et logo des pages du projet, kit de marque du projet.
  const pagesDir = join(root, "pages");
  const pagesProjet = [];
  for (const f of existsSync(pagesDir) ? await readdir(pagesDir) : []) {
    if (!f.endsWith(".json")) continue;
    const nom = f.slice(0, -5);
    if (!L.projet && nom !== page) continue;
    const c = await parDate(cachePages, join(pagesDir, f), async () => {
      const raw = await readFile(join(pagesDir, f), "utf8").catch(() => "");
      try {
        const r = JSON.parse(raw).root?.props ?? {};
        return { raw, projet: r.projet ?? null, titre: r.title || nom, photos: Array.isArray(r.photos_produit) ? r.photos_produit : [], logo: r.logo ?? null };
      } catch {
        return { raw: "", projet: null, invalide: true };
      }
    });
    if (!c || c.invalide) continue;
    if (L.projet && c.projet !== L.projet) continue;
    pagesProjet.push({ nom, raw: c.raw, titre: c.titre });
    for (const u of c.photos) if (typeof u === "string" && u.startsWith("/")) put(u, { type: "image", provenance: "projet", sous: "produit", choix: "selectionnee", destination: [], style: "", origine: {} });
    if (typeof c.logo === "string" && c.logo.startsWith("/")) put(c.logo, { type: "image", provenance: "projet", sous: "marque", choix: "selectionnee", destination: ["marque"], style: "", origine: {} });
  }
  if (L.projet) {
    const pj = await lire(join(root, "projets", `${L.projet}.json`), {});
    const m = pj.marque ?? {};
    for (const u of [...(m.logos ?? []), ...(m.brandBoard ? [m.brandBoard] : [])]) if (typeof u === "string" && u.startsWith("/")) put(u, { type: "image", provenance: "projet", sous: "marque", choix: "selectionnee", destination: ["marque"], style: "", origine: {} });
  }

  // 3. Pubs (étape Publicités) : destination pub, style et agent d'après le mode.
  const pubs = L.projet ? (await lire(join(root, "projets", "_publicites", `${L.projet}.json`), { pubs: [] })).pubs ?? [] : [];
  for (const p of pubs) {
    const pu = p.image || p.video;
    if (!pu) continue;
    const it = items.get(pu);
    if (!it) continue;
    // Média ajouté au registre depuis la médiathèque : seulement la destination « pub ».
    if (p.mode === "ajoutee") {
      items.set(pu, { ...it, destination: [...new Set([...(it.destination ?? []), "pub"])] });
      continue;
    }
    items.set(pu, { ...it, destination: [...new Set([...(it.destination ?? []), "pub"])], style: it.style || STYLE_MODE[p.mode] || "", sous: "agent", origine: { source: "Publicités", agent: AGENT_MODE[p.mode] ?? p.mode, consigne: p.plan?.accroche ? `${p.plan.idee ?? ""} · « ${p.plan.accroche} »` : p.consigne || "", depuis: p.source || null, modele: "Nano Banana", ...it.origine } });
  }

  // 4. Tableaux du Canvas : la fiche « origine » posée sur chaque image ou vidéo.
  const cdir = join(L.base, "canvas");
  for (const f of existsSync(cdir) ? await readdir(cdir) : []) {
    if (!f.endsWith(".json")) continue;
    const c = await parDate(cacheTableaux, join(cdir, f), async () => {
      const b = await lire(join(cdir, f), null);
      const files = b?.files ?? {};
      const liens = [];
      for (const e of b?.elements ?? []) {
        if (e.isDeleted) continue;
        const url = e.customData?.url ?? (e.fileId && files[e.fileId]?.dataURL?.startsWith?.("/") ? files[e.fileId].dataURL : null);
        if (url && e.customData?.origine) liens.push({ url, origine: e.customData.origine });
      }
      return { liens };
    });
    for (const { url, origine: o } of c?.liens ?? []) {
      if (!items.has(url)) continue;
      const it = items.get(url);
      const sous = o.source === "WinningHunter" && it.sous !== "tiktok" ? "wh" : it.sous;
      items.set(url, { ...it, sous, provenance: o.source === "WinningHunter" ? "reference" : it.provenance, origine: { source: o.source, consigne: o.consigne, modele: o.modele, references: o.references, ...it.origine } });
    }
  }

  // 4 bis (2026-12-08). Détails de provenance :
  // - photos du site du produit : boutique et lien du produit (dossier produit du projet) ;
  // - pubs WinningHunter téléchargées depuis une fiche produit (wh-<clé>) : marque, début,
  //   durée, pays, lien, texte, retrouvés dans les relevés des pubs (agents/rapports/*/pubs).
  const pjDossier = L.projet ? (await lire(join(root, "projets", `${L.projet}.json`), {})).dossier?.produit ?? {} : {};
  const whIndex = await indexPubsWh(root);
  for (const [url, it] of items) {
    if (it.sous === "site-produit") {
      items.set(url, { ...it, origine: { source: pjDossier.boutique ? `Site du produit · ${pjDossier.boutique}` : "Site du produit", lien: pjDossier.lien || null, ...it.origine } });
    } else if (it.provenance === "reference" && /\/wh-[^/]+$/.test(url)) {
      const cle = (url.split("/").pop() ?? "").replace(/^wh-/, "").replace(/\.[a-z0-9]+$/i, "");
      const p = whIndex.get(cle);
      if (p) items.set(url, { ...it, origine: { ...it.origine, source: it.sous === "concurrent" ? it.origine?.source : "WinningHunter", marque: p.marque, debut: p.debut, jours: p.jours, pays: p.pays, lien: p.lien, texte: p.texte, actif: p.active, ...Object.fromEntries(Object.entries(it.origine ?? {}).filter(([k, v]) => v && k !== "source")) } });
    }
  }

  // 5. Fiches enregistrées (choix de l'utilisateur, créations notées) : prioritaires.
  const fiches = await lire(L.fiches, {});
  for (const [url, fi] of Object.entries(fiches)) {
    const it = items.get(url);
    if (!it) continue;
    items.set(url, { ...it, ...fi, origine: { ...(it.origine ?? {}), ...(fi.origine ?? {}) } });
  }

  // 6. Où chaque média est utilisé (pages du projet, pubs).
  for (const it of items.values()) {
    const ou = pagesProjet.filter((p) => p.raw.includes(it.url)).map((p) => ({ type: "page", nom: p.nom, titre: p.titre }));
    for (const p of pubs) if (p.image === it.url || p.video === it.url) ou.push({ type: "pub", id: p.id, titre: p.plan?.accroche || p.titre || "Pub" });
    it.utiliseeDans = ou;
  }

  const list = [...items.values()].sort((a, b) => String(b.quand ?? b.url).localeCompare(String(a.quand ?? a.url)));
  // Descriptions IA des images qui ne sont pas dans la liste (images du template, lues par la page).
  const iaHors = Object.fromEntries(Object.entries(fiches).filter(([u, fi]) => fi?.ia && !items.has(u)).map(([u, fi]) => [u, fi.ia]));
  return json(res, 200, { projet: L.projet, boutique: pjDossier.boutique ?? null, items: list, iaHors });
}
