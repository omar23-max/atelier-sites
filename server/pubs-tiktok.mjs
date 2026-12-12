// Pubs TikTok d'un produit (2026-12-12) : chapitre « Pubs TikTok » de la fiche.
// Elles viennent de WinningHunter : soit trouvées par « Décortiquer avec Claude », soit cherchées
// depuis la fiche (adresse d'une boutique, ou mots). Une pub déjà connue est mise à jour, jamais doublée.
// Fichier : agents/rapports/<id>/pubs/tiktok.json. Clé d'une pub : « tt » + numéro TikTok, pour ne pas se
// mélanger aux pubs Meta ; les fichiers téléchargés suivent le même chemin (medias/wh-tt….mp4).
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const court = (s, n) => String(s ?? "").trim().slice(0, n);
const num = (v) => (v !== null && v !== undefined && v !== "" && Number(v) > 0 ? Number(v) : null);
const MAX = 200; // pubs gardées par produit
const ACTIVE = 14 * 864e5; // vue par WinningHunter depuis moins de 14 jours

// Les fichiers sont à part, dans le même espace public que celui du site de WinningHunter.
const TIKTOK = "https://adslibrary.eu-central-1.linodeobjects.com/";
const fichierTiktok = (v) => (/^https:/.test(String(v ?? "")) ? v : /^[a-f0-9]{20,}\.(mp4|jpg|png|webp)$/.test(String(v ?? "")) ? TIKTOK + v : null);

export const etatTiktok = (vue) => (Date.now() - Date.parse(vue) < ACTIVE ? "en cours" : vue ? `pas revue depuis le ${vue}` : "inconnu");

// Réponse de search_tiktok_ads ou de get_store_top_ads (platform: "tiktok") → pubs réduites aux champs utiles.
export function tiktokCourtes(r) {
  const l = r?.ads ?? r?.data?.data ?? r?.data;
  return (Array.isArray(l) ? l : [])
    .filter((a) => /^\d{5,25}$/.test(String(a?.productid ?? "")))
    .map((a) => {
      const vue = String(a.lastSeen ?? a.updated_at ?? "").slice(0, 10);
      const o = {
        id: String(a.productid),
        page: court(a.pageName, 80),
        texte: court(a.description, 500),
        aimes: num(a.likeCount),
        commentaires: num(a.commentCount),
        partages: num(a.shareCount),
        depense_estimee_usd: num(a.total_adspend) === null ? null : Math.round(num(a.total_adspend)),
        debut: court(a.started ?? a.created_at, 10),
        derniere_vue: vue,
        jours: num(a.daysrunning),
        etat: etatTiktok(vue),
        pays: (a.countries ?? []).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 10),
        page_de_vente: court(a.urlStore, 200),
        lien: `https://app.winninghunter.com/ad/${a.productid}?platform=tiktok`,
      };
      return Object.defineProperty(o, "media", { value: { video: fichierTiktok(a.video), image: fichierTiktok(a.image) }, enumerable: false });
    });
}

const fichier = (root, id) => join(root, "agents", "rapports", id, "pubs", "tiktok.json");
export async function lireTiktok(root, id) {
  const o = await readFile(fichier(root, id), "utf8").then(JSON.parse).catch(() => null);
  return { recherches: Array.isArray(o?.recherches) ? o.recherches : [], pubs: Array.isArray(o?.pubs) ? o.pubs : [] };
}

// source : { mode: "analyse" | "boutique" | "mot-cle", valeur, credits }
export async function garderTiktok(root, id, pubs, source) {
  const avant = await lireTiktok(root, id);
  const le = new Date().toISOString();
  const par = new Map(avant.pubs.map((p) => [p.cle, p]));
  let nouvelles = 0;
  for (const p of pubs) {
    const cle = `tt${p.id}`;
    if (!par.has(cle)) nouvelles++;
    const { etat, id: _, ...reste } = p;
    par.set(cle, { ...par.get(cle), cle, ...reste, video: p.media?.video ?? null, image: p.media?.image ?? null, trouvee: par.get(cle)?.trouvee ?? le, releve: le });
  }
  // Trop de pubs : les plus anciennement relevées partent d'abord.
  const tout = [...par.values()].sort((a, b) => String(b.releve).localeCompare(String(a.releve))).slice(0, MAX);
  const o = { recherches: [{ le, ...source, trouvees: pubs.length, nouvelles }, ...avant.recherches].slice(0, 30), pubs: tout };
  const f = fichier(root, id);
  await mkdir(join(f, ".."), { recursive: true });
  await writeFile(`${f}.tmp`, JSON.stringify(o, null, 1));
  await rename(`${f}.tmp`, f);
  return { trouvees: pubs.length, nouvelles };
}

// Recherche depuis la fiche : les pubs d'une boutique, ou celles qui contiennent des mots.
export async function releverTiktok(root, id, { domaine = "", motCle = "", cle }) {
  const { sessionMcp } = await import("./recherche.mjs");
  const appeler = await sessionMcp(cle, new Set(["get_store_top_ads", "search_tiktok_ads"]));
  const toutes = motCle
    ? [...(await Promise.all(["adspend", "lastseen"].map((sort_by) => appeler("search_tiktok_ads", { keyword: motCle, limit: 30, sort_by })))).flatMap(tiktokCourtes)]
    : tiktokCourtes((await appeler("get_store_top_ads", { domain: domaine, platform: "tiktok" }))?.data);
  const pubs = [...new Map(toutes.map((p) => [p.id, p])).values()];
  const credits = motCle ? 2 : 1;
  if (!pubs.length) return { trouvees: 0, nouvelles: 0, credits };
  return { ...(await garderTiktok(root, id, pubs, { mode: motCle ? "mot-cle" : "boutique", valeur: motCle || domaine, credits })), credits };
}
