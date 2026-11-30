// Contrôle des restes du site d'origine (audit ChatGPT F05, audit Gemini 6.2,
// 2026-11-30). Une page de projet copiée d'un template peut garder des textes,
// la marque, des liens ou des photos du site copié (ex. une étude citée, un
// lien « Shop » vers la boutique d'origine). Ce module compare la page à son
// template (pages/<root.props.importSource>.json) et dit ce qui reste.
// Module pur : aucune dépendance au navigateur (utilisable par les scripts Node).

export const A_REMPLACER = "[À REMPLACER : reste du site d'origine]";

// Champs qui ne sont pas des textes lus par le client.
const NON_TEXTE = new Set(["id", "slot", "repere", "link", "href", "url", "image", "src", "video", "poster", "style", "design", "pageType", "pageAchat", "projet", "importSource", "propositionsImport", "font_heading", "font_body"]);
const LIEN = new Set(["link", "href", "url"]);
const IMAGE = new Set(["image", "src", "video", "poster"]);
const PAS_TEXTE = /^(#[0-9a-f]{3,8}|https?:|\/|data:|rgb|hsl|\d+(px|%|rem|em)?$)/i;

const plain = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
const norm = (t) => plain(t).toLowerCase().replace(/[^\p{L}\p{N}%$€£]+/gu, " ").trim();

// Libellés courts et génériques (navigation, boutons) et consignes de modèle
// entre crochets (« [ Promo offer line ] ») : pas des restes.
const generique = (n) => n.split(" ").length < 3 || n.length < 12;
const consigne = (t) => /^\[[^\]]*\]$/.test(plain(t));

// Parcourt les sections : chaque valeur texte / lien / image avec son chemin.
function feuilles(page) {
  const out = [];
  const walk = (v, key, path, sectionId) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, key, [...path, i], sectionId));
    if (v && typeof v === "object") return Object.entries(v).forEach(([k, x]) => walk(x, k, [...path, k], sectionId));
    if (typeof v !== "string" || !v.trim()) return;
    const sorte = LIEN.has(key) ? "lien" : IMAGE.has(key) ? "image" : NON_TEXTE.has(key) || PAS_TEXTE.test(v.trim()) ? null : "texte";
    if (sorte) out.push({ sorte, key, valeur: v, path, sectionId });
  };
  (page?.content ?? []).forEach((item, i) => walk(item?.props ?? {}, null, ["content", i, "props"], item?.props?.id ?? `#${i}`));
  return out;
}

const hote = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
// Plateformes de templates, réseaux et CDN : leur nom n'est pas la marque copiée.
const NEUTRES = /(^|\.)(whitelabeler\.ai|shopify\.com|myshopify\.com|shopifycdn\.com|cdn\.shopify\.com|google\.com|googleapis\.com|gstatic\.com|facebook\.com|instagram\.com|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|pinterest\.com|apple\.com|klaviyo\.com|trustpilot\.com|judge\.me|okendo\.io|cloudfront\.net|amazonaws\.com)$/;
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// page, origin : données { root, content } ; opts.marque / opts.url : template.json du template.
export function restesOrigine(page, origin, opts = {}) {
  const vide = { textes: [], marques: [], liens: [], photos: [], total: 0, domaines: [], marqueOrigine: null };
  if (!page || !origin) return vide;
  const avant = feuilles(origin);
  const textesAvant = new Set(avant.filter((f) => f.sorte === "texte" && !consigne(f.valeur)).map((f) => norm(f.valeur)).filter((n) => n && !generique(n)));
  const imagesAvant = new Set(avant.filter((f) => f.sorte === "image" && /^\/imports\//.test(f.valeur)).map((f) => f.valeur));
  // Domaines du site copié : adresse du template et liens absolus de la page d'origine.
  const domaines = new Set([hote(opts.url), ...avant.filter((f) => f.sorte === "lien").map((f) => hote(f.valeur))].filter((h) => h && !NEUTRES.test(h)));
  const r = page.root?.props ?? {};
  const maMarque = norm(r.marque ?? r.brand ?? "");
  const monDomaine = hote(r.url ?? r.domaine ?? "");
  if (monDomaine) domaines.delete(monDomaine);
  // Noms à chercher dans les textes : la marque du template et le nom de ses domaines.
  const marqueOrigine = norm(opts.marque ?? "");
  const noms = [...new Set([marqueOrigine, ...[...domaines].map((d) => d.split(".").slice(-2)[0])].filter((n) => n && n.length >= 4 && n !== maMarque && !NEUTRES.test(`${n}.com`) && !["whitelabeler", "template", "brand"].includes(n)))];
  const reNoms = noms.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${noms.map(echapper).join("|")})(?![\\p{L}\\p{N}])`, "iu") : null;

  const out = { ...vide, domaines: [...domaines], marqueOrigine: opts.marque ?? null };
  const extrait = (t) => {
    const p = plain(t);
    return p.length > 90 ? `${p.slice(0, 88)}…` : p;
  };
  for (const f of feuilles(page)) {
    if (f.sorte === "texte") {
      if (f.valeur.includes(A_REMPLACER)) continue;
      const n = norm(f.valeur);
      if (n && !generique(n) && textesAvant.has(n)) out.textes.push({ sectionId: f.sectionId, path: f.path, extrait: extrait(f.valeur) });
      else if (reNoms && reNoms.test(plain(f.valeur))) out.marques.push({ sectionId: f.sectionId, path: f.path, nom: reNoms.exec(plain(f.valeur))[1], extrait: extrait(f.valeur) });
    } else if (f.sorte === "lien") {
      const h = hote(f.valeur);
      if (h && [...domaines].some((d) => h === d || h.endsWith(`.${d}`))) out.liens.push({ sectionId: f.sectionId, path: f.path, lien: f.valeur });
    } else if (f.sorte === "image" && imagesAvant.has(f.valeur)) out.photos.push({ sectionId: f.sectionId, path: f.path, image: f.valeur });
  }
  out.total = out.textes.length + out.marques.length + out.liens.length + out.photos.length;
  return out;
}

// « Neutraliser les restes » : copie de la page où les textes identiques au
// site d'origine deviennent [À REMPLACER : …] et les liens vers le site copié
// sont vidés. Les mentions de marque dans un texte réécrit et les photos ne
// sont pas touchées (à corriger à la main ; l'export laisse déjà les photos
// d'origine de côté). Rien n'est inventé.
export function neutraliserRestes(page, diag) {
  const next = structuredClone(page);
  const poser = (path, v) => {
    let o = next;
    for (const k of path.slice(0, -1)) o = o?.[k];
    if (o && typeof o === "object") o[path.at(-1)] = v;
  };
  for (const t of diag?.textes ?? []) poser(t.path, A_REMPLACER);
  for (const l of diag?.liens ?? []) poser(l.path, "");
  return next;
}
