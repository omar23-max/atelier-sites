// Fondations : images et vidéos du site d'un concurrent (2026-12-04).
// POST /api/fondations-site { url } : la page est lue côté serveur, on en
//   tire les images et vidéos (balises img, srcset, og:image, video, source,
//   liens .mp4). Rien n'est téléchargé : on renvoie la liste à choisir.
// POST /api/fondations-site/importer { projet, urls } : les médias cochés sont
//   copiés dans les médias du projet (televersees), comme un envoi du PC.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mediaPlace, stamp } from "./commun.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const MAX = 70 * 1024 * 1024;

// Adresse publique seulement (pas le serveur lui-même ni le réseau local).
function adressePrivee(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const m = v.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? adressePrivee(m[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function verifier(u) {
  let url;
  try {
    url = new URL(u);
  } catch {
    throw new Error("adresse invalide");
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error("adresse invalide (http ou https seulement)");
  const ips = isIP(url.hostname) ? [{ address: url.hostname }] : await lookup(url.hostname, { all: true }).catch(() => []);
  if (!ips.length) throw new Error("site introuvable");
  if (ips.some((x) => adressePrivee(x.address))) throw new Error("adresse refusée");
  return url;
}
// Suit les redirections à la main pour vérifier chaque étape.
async function chercher(u, ms = 25000) {
  let url = await verifier(u);
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { redirect: "manual", headers: { "User-Agent": UA, Accept: "*/*" }, signal: AbortSignal.timeout(ms) });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      url = await verifier(new URL(r.headers.get("location"), url).href);
      continue;
    }
    return { r, url };
  }
  throw new Error("trop de redirections");
}

const genre = (u) => (/\.(mp4|webm|mov)(\?|$)/i.test(u) ? "video" : "image");
function extraire(html, base) {
  const vus = new Map();
  const ajouter = (brut) => {
    let s = String(brut ?? "").trim().replace(/&amp;/g, "&");
    if (!s || s.startsWith("data:") || s.includes("{{")) return;
    if (s.startsWith("//")) s = `https:${s}`;
    let u;
    try {
      u = new URL(s, base);
    } catch {
      return;
    }
    if (!/^https?:$/.test(u.protocol)) return;
    if (/\.(svg|ico|avif)(\?|$)/i.test(u.pathname)) return;
    // Shopify : la plus grande version (sans width= ni _100x100).
    u.searchParams.delete("width");
    u.searchParams.delete("height");
    u.pathname = u.pathname.replace(/_(\d+x\d*|\d*x\d+|small|medium|thumb|compact|pico|icon)(?=\.(jpe?g|png|webp|gif)$)/i, "");
    const cle = `${u.host}${u.pathname}`;
    if (!/\.(jpe?g|png|webp|gif|mp4|webm|mov)$/i.test(u.pathname) && !/[?&](format|fm)=/i.test(u.search)) return;
    if (/(favicon|sprite|pixel|spacer|loader|placeholder|blank)\b/i.test(u.pathname)) return;
    if (!vus.has(cle)) vus.set(cle, { url: u.href, kind: genre(u.pathname) });
  };
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|og:video|twitter:image)(?::(?:src|url|secure_url))?["'][^>]*>/gi)) ajouter((m[0].match(/content=["']([^"']+)/i) ?? [])[1]);
  for (const m of html.matchAll(/<(?:img|video|source)\b[^>]*>/gi)) {
    const t = m[0];
    for (const a of ["src", "data-src", "data-original", "data-lazy-src", "poster"]) ajouter((t.match(new RegExp(`\\s${a}=["']([^"']+)`, "i")) ?? [])[1]);
    for (const a of ["srcset", "data-srcset"]) {
      const v = (t.match(new RegExp(`\\s${a}=["']([^"']+)`, "i")) ?? [])[1];
      if (v) ajouter(v.split(",").map((x) => x.trim().split(/\s+/)[0]).pop());
    }
  }
  for (const m of html.matchAll(/(?:https?:)?\/\/[^\s"'()<>\\]+?\.(?:mp4|webm|mov)(?:\?[^\s"'()<>\\]*)?/gi)) ajouter(m[0].replace(/\\\//g, "/"));
  const out = [...vus.values()];
  return [...out.filter((x) => x.kind === "video"), ...out.filter((x) => x.kind === "image")].slice(0, 80);
}

// Un média d'un site (adresse publique seulement) : { buf, ext, court } (2026-12-11, réutilisé par la fiche produit).
export async function telechargerMedia(u) {
  const { r } = await chercher(u, 120000);
  if (!r.ok) throw new Error(`erreur ${r.status}`);
  const type = String(r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" }[type];
  if (!ext) throw new Error(`format non pris en charge (${type || "inconnu"})`);
  if (Number(r.headers.get("content-length") ?? 0) > MAX) throw new Error("trop lourd (70 Mo au plus)");
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX) throw new Error("trop lourd (70 Mo au plus)");
  const nom = decodeURIComponent(new URL(u).pathname.split("/").pop() || "media").replace(/\.[a-z0-9]+$/i, "");
  const court = nom.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "media";
  return { buf, ext, court };
}

// Texte d'une page produit pour le résumé de la fiche (2026-12-11) : Shopify (product.js) d'abord, sinon la page.
const sansBalises = (h) => String(h ?? "").replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|li|h[1-6]|div|tr)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
export async function textePageProduit(u, max = 7000) {
  const prod = String(u ?? "").match(/^(https?:\/\/[^/]+)(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:collections\/[^/]+\/)?products\/([^/?#]+)/i);
  if (prod) {
    try {
      const { r } = await chercher(`${prod[1]}/products/${prod[2]}.js`, 15000);
      if (r.ok) {
        const p = await r.json();
        const variantes = (p.variants ?? []).slice(0, 12).map((v) => `${v.title} : ${(Number(v.price) / 100).toFixed(2)}`).join(" ; ");
        const fiche = [`Titre : ${p.title}`, p.vendor ? `Marque : ${p.vendor}` : "", p.type ? `Type : ${p.type}` : "", variantes ? `Variantes et prix : ${variantes}` : "", `Description :\n${sansBalises(p.description)}`].filter(Boolean).join("\n");
        // Description courte : on ajoute le texte de la page (ingrédients, avantages, FAQ…).
        let reste = "";
        if (fiche.length < 2500) {
          try {
            const { r: rp } = await chercher(String(u).trim());
            if (rp.ok) reste = sansBalises(((await rp.text()).slice(0, 3_000_000).match(/<main[\s\S]*?<\/main>/i) ?? [""])[0]);
          } catch {}
        }
        return [fiche, reste ? `Texte de la page :\n${reste}` : ""].filter(Boolean).join("\n\n").slice(0, max);
      }
    } catch {}
  }
  const { r } = await chercher(String(u ?? "").trim());
  if (!r.ok) throw new Error(`la page répond ${r.status}`);
  const html = (await r.text()).slice(0, 3_000_000);
  const meta = (html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)/i) ?? [])[1] ?? "";
  const titre = (html.match(/<title[^>]*>([^<]+)/i) ?? [])[1] ?? "";
  const corps = sansBalises((html.match(/<main[\s\S]*?<\/main>/i) ?? [html])[0]);
  return [`Titre : ${titre.trim()}`, meta ? `Description : ${meta}` : "", corps].filter(Boolean).join("\n").slice(0, max);
}

export async function fondationsSite(req, res, parts, { readBody, json }) {
  const b = await readBody(req);
  if (parts[1] === "importer") {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(b.projet ?? "")) return json(res, 400, { error: "Projet invalide." });
    const urls = (Array.isArray(b.urls) ? b.urls : []).slice(0, 30);
    const { dir, url: base } = await mediaPlace(`projet-${b.projet}`, "televersees");
    await mkdir(dir, { recursive: true });
    const ok = [];
    const ko = [];
    for (const u of urls) {
      try {
        const { r } = await chercher(u, 120000);
        if (!r.ok) throw new Error(`erreur ${r.status}`);
        const type = String(r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" }[type];
        if (!ext) throw new Error(`format non pris en charge (${type || "inconnu"})`);
        if (Number(r.headers.get("content-length") ?? 0) > MAX) throw new Error("trop lourd (70 Mo au plus)");
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > MAX) throw new Error("trop lourd (70 Mo au plus)");
        const nom = decodeURIComponent(new URL(u).pathname.split("/").pop() || "media").replace(/\.[a-z0-9]+$/i, "");
        const court = nom.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "media";
        const file = `site-${court}-${stamp()}.${ext}`;
        await writeFile(join(dir, file), buf);
        ok.push({ url: `${base}/${file}`, nom: `${court}.${ext}`, origine: u });
      } catch (e) {
        ko.push({ url: u, error: e.message });
      }
    }
    console.log(`[fondations-site] ${b.projet} : ${ok.length} importé(s), ${ko.length} refusé(s)`);
    return json(res, 200, { ok, ko });
  }
  try {
    const { r, url } = await chercher(String(b.url ?? "").trim());
    if (!r.ok) throw new Error(`le site répond ${r.status}`);
    const html = (await r.text()).slice(0, 4_000_000);
    let medias = extraire(html, url);
    // Boutique Shopify, page produit : toutes les photos et vidéos de la fiche (product.js).
    const prod = String(b.url ?? "").match(/^(https?:\/\/[^/]+)(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(?:collections\/[^/]+\/)?products\/([^/?#]+)/i);
    if (prod) {
      try {
        const { r: rj } = await chercher(`${prod[1]}/products/${prod[2]}.js`, 15000);
        if (rj.ok) {
          const p = await rj.json();
          const sup = [...(p.media ?? []).flatMap((m) => (m.media_type === "video" ? (m.sources ?? []).filter((x) => /mp4/.test(x.format ?? x.mime_type ?? "")).slice(-1).map((x) => x.url) : [m.src])), ...(p.images ?? [])].filter(Boolean);
          const plus = extraire(sup.map((u) => `<img src="${u}">`).join(""), url);
          const vus = new Set(medias.map((m) => m.url));
          medias = [...plus.filter((m) => !vus.has(m.url)), ...medias].slice(0, 80);
          medias = [...medias.filter((m) => m.kind === "video"), ...medias.filter((m) => m.kind === "image")];
        }
      } catch {}
    }
    // Onglet ouvert (2026-12-04) : seulement les images, ou seulement les vidéos.
    if (b.genre === "image" || b.genre === "video") medias = medias.filter((m) => m.kind === b.genre);
    return json(res, 200, { medias, page: url.href });
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
}
