// Recoloration des sections sans rôles de couleur (2026-12-01).
//
// Les sections importées telles quelles (Kimi, Whitelabeler…) écrivent leurs
// couleurs en dur dans leur style.css (`color: rgb(30, 42, 58) !important`) et
// n'ont pas de « designRoles » : un design.md, une palette ou un logo n'y
// changeait rien. Ici, chaque couleur de leur CSS reçoit un rôle (fond, texte,
// bouton, accent…) selon son usage ; appliquer un design calcule une table
//   root.props.atl_recolor = { design: "<id>", map: { "#1e2a3a": "#0f2e22", … } }
// (couleur d'origine → couleur affichée). Le style.css n'est jamais modifié :
// l'aperçu, les exports et les vignettes remplacent les couleurs à la volée.
// Changer la table (setData) suffit : la page change en direct.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hex2 = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0");
const toHex = (r, g, b) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;
const rgbOf = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hsl = (h) => {
  const [r, g, b] = rgbOf(h).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hue * 60, s, l];
};
const fromHsl = (h, s, l) => {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex(f(0) * 255, f(8) * 255, f(4) * 255);
};
const neutral = (h) => {
  const [, s, l] = hsl(h);
  return s < 0.12 || l < 0.06 || l > 0.96;
};
const isHex6 = (c) => /^#[0-9a-f]{6}$/i.test(String(c ?? "").trim());

// Un jeton de couleur CSS → { hex, alpha } (alpha = null si opaque d'origine).
function parseToken(tok) {
  const t = tok.toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) return { hex: `#${[...m[1]].map((c) => c + c).join("")}`, alpha: null };
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return { hex: t, alpha: null };
  m = /^rgba?\(\s*(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(t);
  if (m) return { hex: toHex(+m[1], +m[2], +m[3]), alpha: m[4] ?? null };
  return null;
}
const TOKEN = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^()]*\)/g;
const DECL = /([a-zA-Z-]+)(\s*:\s*)([^;{}]+)/g;

// Couleurs d'un CSS avec leur usage (fond, texte, trait).
function usage(css, acc = new Map()) {
  for (const [, prop, , value] of String(css ?? "").matchAll(DECL)) {
    const p = prop.toLowerCase();
    const kind = p.startsWith("background") ? "bg" : p === "color" || p === "fill" || p === "-webkit-text-fill-color" ? "text" : /border|outline|shadow|stroke|decoration|caret/.test(p) ? "line" : null;
    if (!kind) continue;
    for (const tok of value.match(TOKEN) ?? []) {
      const c = parseToken(tok);
      if (!c) continue;
      const u = acc.get(c.hex) ?? { bg: 0, text: 0, line: 0 };
      u[kind]++;
      acc.set(c.hex, u);
    }
  }
  return acc;
}

// Rôle de chaque couleur, d'après son usage et sa clarté.
function rolesOf(colors) {
  const out = new Map();
  const lightBgs = [];
  for (const [c, u] of colors) {
    const [h, s, l] = hsl(c);
    const neu = neutral(c);
    const kind = u.bg >= u.text && u.bg >= u.line ? "bg" : u.text >= u.line ? "text" : "line";
    let role = null;
    // Jaune doré vif (étoiles, badges, bandeaux promo) : rôle « étoiles », quel que soit l'usage.
    if (!neu && h >= 38 && h <= 58 && s > 0.6 && l > 0.45) role = "etoiles";
    else if (kind === "bg") {
      if (l >= 0.85) lightBgs.push(c);
      else if (l <= 0.25) role = "fond-sombre";
      else if (!neu) role = "bouton";
    } else if (kind === "text") {
      if (l <= 0.32) role = "texte";
      else if (l >= 0.85) role = "texte-sur-sombre";
      else role = neu ? "texte" : "accent";
    } else if (!neu) role = "accent";
    if (role) out.set(c, role);
  }
  // Le fond clair le plus employé = « fond » ; les autres fonds clairs = « surface ».
  lightBgs.sort((a, b) => colors.get(b).bg - colors.get(a).bg);
  lightBgs.forEach((c, i) => out.set(c, i === 0 ? "fond" : "surface"));
  return out;
}

// c (rôle dont la couleur type est rep) → même écart, autour de la cible.
function transfer(c, rep, target) {
  if (c === rep) return target.toLowerCase();
  const [h1, s1, l1] = hsl(c);
  const [h0, s0, l0] = hsl(rep);
  const [ht, st, lt] = hsl(target);
  const dh = neutral(c) || neutral(rep) ? 0 : h1 - h0;
  const h = neutral(target) ? h1 : (((ht + dh) % 360) + 360) % 360;
  return fromHsl(h, clamp(st + (s1 - s0)), clamp(lt + (l1 - l0), 0.02, 0.98));
}

export const hasDesignRoles = (section) => Object.keys(section?.meta?.designRoles ?? {}).length > 0;

// Nouvelle table de recoloration de la page pour ce design.
//   previous : le design d'avant ; ses rôles inchangés gardent leur couleur
//   (palette « Discrète » : seuls boutons et liens changent). S'il n'a jamais
//   été appliqué à ces sections (table faite pour un autre design), tout suit
//   le nouveau design.
export function recolorFor(page, design, sectionsById, previous = null) {
  const seen = new Set();
  const colors = new Map();
  for (const item of page.content ?? []) {
    const section = sectionsById[item.type];
    if (!section || seen.has(item.type) || hasDesignRoles(section) || !section.css) continue;
    seen.add(item.type);
    usage(section.css, colors);
  }
  const old = page.root?.props?.atl_recolor ?? null;
  if (!colors.size) return old;
  const target = design?.tokens?.couleurs ?? {};
  const prev = previous && old?.design === previous.id ? previous.tokens?.couleurs ?? {} : null;
  const roles = rolesOf(colors);
  // Couleur type de chaque rôle : la plus employée.
  const rep = {};
  for (const [c, r] of roles) {
    const n = (u) => u.bg + u.text + u.line;
    if (!rep[r] || n(colors.get(c)) > n(colors.get(rep[r]))) rep[r] = c;
  }
  const map = { ...(old?.map ?? {}) };
  for (const [c, r] of roles) {
    const t = target[r];
    if (!isHex6(t)) continue;
    if (prev && isHex6(prev[r]) && prev[r].toLowerCase() === t.toLowerCase()) continue;
    const next = transfer(c, rep[r], t);
    if (next === c) delete map[c];
    else map[c] = next;
  }
  return { design: design?.id ?? null, map };
}

// CSS avec les couleurs remplacées (transparence gardée).
export function recolorCss(css, recolor) {
  const map = recolor?.map;
  if (!css || !map || !Object.keys(map).length) return css ?? "";
  return css.replace(DECL, (all, prop, sep, value) => {
    const v = value.replace(TOKEN, (tok) => {
      const c = parseToken(tok);
      const to = c && map[c.hex];
      if (!to || !isHex6(to)) return tok;
      if (c.alpha == null) return to;
      const [r, g, b] = rgbOf(to);
      return `rgba(${r}, ${g}, ${b}, ${c.alpha})`;
    });
    return prop + sep + v;
  });
}

// CSS d'une section tel qu'affiché sur la page (recolorée si elle n'a pas de rôles).
// Blocs « .ic-rv » des templates Impact Conversion (2026-12-25) : cachés en attendant un
// script d'apparition au défilement qui n'est pas importé. Ils sont affichés tout de suite.
const sansAttente = (css) => css.replace(/(\.ic-rv\s*\{\s*opacity:\s*)0(\s*!important;\s*translate:)[^;}]*/g, "$11$2 none !important");
export const sectionCss = (section, rootProps) => sansAttente(hasDesignRoles(section) ? section?.css ?? "" : recolorCss(section?.css ?? "", rootProps?.atl_recolor));
