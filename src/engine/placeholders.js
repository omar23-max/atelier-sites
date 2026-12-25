// Page sans textes ni images d'origine (2026-11-17, « Miroring » vierge).
//
// Même mise en page et même design ; chaque texte devient une consigne
// « [ Titre H2 — 7 mots ] » (le rôle et la longueur d'origine), les chiffres
// gardent leur forme (0,00 $), les emplacements d'image sont vidés et
// props.wireframe cache aussi les photos d'origine de la copie. Sert à la
// « version wireframe » de l'atelier et au miroring sans contenu d'origine.

const plainText = (html) =>
  String(html ?? "")
    .replace(/<br\s*\/?>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export function brief(html, label) {
  // Encadré en plusieurs morceaux (nom, étiquette, prix…) : une consigne par morceau, balises gardées (2026-12-24).
  const d = decouper(html, label);
  if (d) return d.assembler(d.morceaux.map((m) => brief(m.texte, m.nom)));
  const t = plainText(html);
  if (!t || !/[\p{L}\d]/u.test(t)) return html; // ★, ✓ : du décor
  if (/^[\d\s$€£.,:%/+×x*-]+$/i.test(t)) return t.replace(/\d/g, "0");
  const w = t.split(" ").length;
  return `[ ${label} — ${w} mot${w > 1 ? "s" : ""} ]`;
}

import { familyOf } from "./families.js";
import { decouper } from "./structure-texte.js";

// Titre lisible (2026-12-18) : le premier titre d'une section vierge reçoit le nom de
// sa famille (« Guarantee », « Customer reviews »…) pour savoir à quoi elle sert.
const SANS_TITRE = new Set(["autres", "article", "entete", "pied-de-page", "bandeaux"]);

const TEXTUAL = ["text", "textarea", "richtext", "inline_richtext"];

export function placeholderContent(content = [], sectionsById = {}) {
  return content.map((item) => {
    const section = sectionsById[item.type];
    const props = { ...item.props, wireframe: true };
    const fam = section ? familyOf(section) : null;
    const titreSection = fam && !SANS_TITRE.has(fam.id) ? fam.label : "";
    let titrePris = false;
    const briefSec = (html, label) => {
      if (titreSection && !titrePris && /^(titre|title|heading)/i.test(label ?? "") && plainText(html)) {
        titrePris = true;
        return titreSection;
      }
      return brief(html, label);
    };
    // Noms des éléments d'une copie (meta.arbre) : Titre H2, Paragraphe…
    const names = {};
    (function walk(t) {
      if (!t) return;
      if (t.group) return (t.children ?? []).forEach(walk);
      names[t.slot] = t.name;
    })(section?.meta?.arbre);
    for (const [key, value] of Object.entries(props)) {
      if (!Array.isArray(value)) continue;
      const blockType = key.replace(/^blocks_/, "");
      const defs = section?.schema?.blocks?.find((b) => b.type === blockType)?.settings ?? [];
      props[key] = value.map((b) => {
        if (!b || typeof b !== "object") return b;
        const out = { ...b };
        if ("slot" in out) {
          if (out.text) out.text = briefSec(out.text, names[out.slot] ?? "Texte");
          if (out.image) out.image = "";
          return out;
        }
        for (const s of defs) {
          if (s.type === "image_picker") out[s.id] = "";
          else if (TEXTUAL.includes(s.type) && out[s.id]) out[s.id] = briefSec(out[s.id], s.label ?? "Texte");
        }
        return out;
      });
    }
    for (const s of section && !section.meta?.pageSpecific ? section.schema?.settings ?? [] : []) {
      if (s.type === "image_picker") props[s.id] = "";
      else if (TEXTUAL.includes(s.type) && props[s.id]) props[s.id] = briefSec(props[s.id], s.label ?? "Texte");
    }
    return { ...item, props };
  });
}
