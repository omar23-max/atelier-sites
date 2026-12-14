// Aperçu d'un produit trouvé par un agent, avant de lui créer une fiche (2026-12-14) : ce que dit la page de
// la boutique (nom, prix, description, photos). Lecture seule, gratuite, rien n'est enregistré.
import { fetchPublic } from "./commun.mjs";

const UA = { "User-Agent": "Mozilla/5.0 (atelier)" };
const cache = new Map(); // adresse → { le, d }
const UNE_HEURE = 36e5;

const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…", eacute: "é", egrave: "è", agrave: "à" };
const decoder = (t) =>
  String(t ?? "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] !== "#") return ENTITES[e.toLowerCase()] ?? " ";
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
  });
const texte = (h, max) => {
  const t = decoder(
    String(h ?? "")
      .replace(/<(style|script|svg|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h\d|tr)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\r ]+/g, " ")
    .replace(/ *\n[\n ]*/g, "\n")
    .trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, "")}…` : t;
};
const adresse = (src, base) => {
  if (!src) return null;
  try {
    const u = new URL(decoder(src), base);
    return /^https?:$/.test(u.protocol) ? u.href.replace(/^http:/, "https:") : null;
  } catch {
    return null;
  }
};
async function lire(url, json = false) {
  try {
    const r = await fetchPublic(url, { headers: { ...UA, Accept: json ? "application/json" : "text/html,*/*" }, signal: AbortSignal.timeout(9000) });
    if (!r.ok || Number(r.headers.get("content-length") ?? 0) > 6e6) return null;
    return json ? await r.json() : (await r.text()).slice(0, 3e6);
  } catch {
    return null;
  }
}
const meta = (html, nom) => {
  const m = html?.match(new RegExp(`<meta[^>]+(?:property|name)=["']${nom}["'][^>]*>`, "i"))?.[0];
  return m ? decoder(decoder((m.match(/content="([^"]*)"/i) ?? m.match(/content='([^']*)'/i) ?? [])[1] ?? "")).trim() : "";
};
// Produit Shopify (/products/<nom>.json) → forme simple.
const simple = (p, origine) => {
  const prix = [...new Set((p.variants ?? []).map((v) => Number(v.price)).filter((n) => n > 0))].sort((a, b) => a - b);
  return {
    nom: decoder(p.title ?? ""),
    prix: prix.length ? (prix.length > 1 ? `${prix[0].toFixed(2)} à ${prix.at(-1).toFixed(2)}` : prix[0].toFixed(2)) : "",
    description: texte(p.body_html, 1500),
    images: (p.images ?? []).map((i) => adresse(i.src ?? i, origine)).filter(Boolean).slice(0, 8),
    lien: `${origine}/products/${p.handle}`,
  };
};

// Poids d'une image de pub (WinningHunter seulement) : une première image toute noire est très légère.
const poids = new Map();
export async function poidsImage(url) {
  if (!/^https:\/\/media\.winninghunter\.com\//.test(url)) return 0;
  if (!poids.has(url)) {
    if (poids.size > 2000) poids.clear();
    const r = await fetchPublic(url, { headers: UA, signal: AbortSignal.timeout(9000) }).catch(() => null);
    if (!r?.ok) return 0;
    poids.set(url, (await r.arrayBuffer()).byteLength);
  }
  return poids.get(url);
}

export async function apercuProduit({ lien = "", boutique = "", nom = "" }) {
  let u = null;
  try {
    u = new URL(/^https?:/i.test(lien || boutique) ? lien || boutique : `https://${lien || boutique}`);
  } catch {
    return { trouve: false };
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return { trouve: false };
  const cle = `${u.href}|${lien ? "" : nom}`;
  const garde = cache.get(cle);
  if (garde && Date.now() - garde.le < UNE_HEURE) return garde.d;
  const o = u.origin;
  const fiche = async (h) => {
    const p = (await lire(`${o}/products/${h}.json`, true))?.product;
    return p?.title ? simple(p, o) : null;
  };
  const d = { trouve: false, sorte: "", page: u.href, nom: "", prix: "", description: "", images: [], produits: [] };
  const mp = u.pathname.match(/\/products\/([^/?#]+)/);
  const mc = u.pathname.match(/\/collections\/([^/?#]+)/);
  const [html, produit, liste] = await Promise.all([
    lire(u.href),
    mp ? fiche(mp[1]) : null,
    !mp && mc ? lire(`${o}/collections/${mc[1]}/products.json?limit=6`, true) : !lien && nom ? lire(`${o}/search/suggest.json?q=${encodeURIComponent(nom.replace(/[™®©]/g, "").slice(0, 80))}&resources[type]=product&resources[limit]=4`, true) : null,
  ]);
  const devise = meta(html, "og:price:currency") || meta(html, "product:price:currency");
  if (produit) Object.assign(d, produit, { sorte: "produit", page: u.href });
  else {
    d.nom = meta(html, "og:title") || texte(html?.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1], 160);
    d.description = meta(html, "og:description") || meta(html, "description");
    d.prix = meta(html, "og:price:amount") || meta(html, "product:price:amount");
    const img = adresse(meta(html, "og:image:secure_url") || meta(html, "og:image") || "", u.href);
    if (img && img !== u.href) d.images = [img];
    d.sorte = mp && (d.prix || /product/i.test(meta(html, "og:type"))) ? "produit" : "page";
    // Un titre ou une description qui ne dit que le nom de la boutique n'apprend rien.
    const maison = u.hostname.replace(/^www\./, "").split(".")[0].toLowerCase();
    const creux = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, "") === maison.replace(/[^a-z0-9]/g, "");
    if (creux(d.nom)) (d.nom = ""), (d.sorte = "page");
    if (d.description.length < 20 || creux(d.description)) d.description = "";
    // Page de collection, page de pub ou boutique seule : les produits qu'elle met en avant.
    const vus = liste?.products ?? null;
    const proposes = liste?.resources?.results?.products ?? null;
    let l = vus?.length ? vus.map((p) => simple(p, o)) : [];
    // Sur une page produit, les autres liens sont des suggestions sans rapport : on ne les montre pas.
    if (!l.length && !mp) {
      const noms = proposes?.length ? proposes.map((p) => p.handle) : [...String(html ?? "").matchAll(/href=["'][^"']*\/products\/([a-z0-9%_-]+)/gi)].map((m) => m[1]);
      l = (await Promise.all([...new Set(noms.filter(Boolean))].slice(0, 4).map(fiche))).filter(Boolean);
    }
    d.produits = l.slice(0, 6).map(({ nom: n, prix, images, lien: x }) => ({ nom: n, prix, image: images[0] ?? null, lien: x }));
  }
  d.devise = /^[A-Z]{3}$/.test(devise) ? devise : "";
  d.trouve = Boolean(d.nom || d.description || d.produits.length);
  if (d.trouve) {
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    cache.set(cle, { le: Date.now(), d });
  }
  return d;
}
