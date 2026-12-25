// HTML + CSS rendus par Claude → section de l'atelier. Sans aucune dépendance : le
// serveur l'exécute aussi dans un navigateur (server/travaux.mjs), où il y a un DOM.
export function htmlToSection(html, css, id, rootClass, label, page) {
  const INLINE_TAGS = /^(SPAN|B|STRONG|I|EM|U|A|BR|SMALL|SUP|SUB|MARK)$/;
  const TYPE = { titre: { label: "Titre" }, texte: { label: "Texte" }, bouton: { label: "Bouton" } };
  const plain = (h) => String(h ?? "").replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) throw new Error("L'IA n'a pas rendu de HTML exploitable.");
  // Classes « ROOT__titre » : renommées comme dans le CSS, sinon la section perd son style.
  for (const el of [root, ...root.querySelectorAll("[class]")]) for (const c of [...el.classList]) if (c !== rootClass && c.startsWith(rootClass)) el.classList.replace(c, `atl-${id}${c.slice(rootClass.length)}`);
  root.classList.add(`atl-${id}`);
  const blocks = [];
  const leaves = [];
  let n = 0;
  const isLeaf = (el) => el.textContent.trim() && [...el.querySelectorAll("*")].every((c) => INLINE_TAGS.test(c.tagName));
  const walk = (el) => {
    for (const c of [...el.children]) {
      if (c.tagName === "IMG") {
        const slot = `i${++n}`;
        blocks.push({ slot, repere: "Image", text: c.getAttribute("alt") ?? "", image: c.getAttribute("src") ?? "", link: "", style: "" });
        leaves.push({ slot, type: "image" });
        c.setAttribute("src", `@@IMG_${slot}@@`);
        c.setAttribute("data-atl-slot", slot);
        c.setAttribute("style", `@@STYLE_${slot}@@`);
        continue;
      }
      if (isLeaf(c)) {
        const slot = `s${++n}`;
        const text = c.innerHTML.trim();
        const type = /^H[1-4]$/.test(c.tagName) ? "titre" : c.tagName === "A" || c.tagName === "BUTTON" ? "bouton" : "texte";
        blocks.push({ slot, repere: `${TYPE[type].label} · ${plain(text).slice(0, 38)}`, text, image: "", link: "", style: "" });
        leaves.push({ slot, type });
        c.innerHTML = `@@TEXT_${slot}@@`;
        c.setAttribute("data-atl-slot", slot);
        c.setAttribute("style", `@@STYLE_${slot}@@`);
        if (c.tagName === "A") c.setAttribute("href", `@@LINK_${slot}@@`);
        continue;
      }
      walk(c);
    }
  };
  walk(root);
  const loop = (slot, inner) => `{%- for b in section.blocks -%}{%- if b.settings.slot == '${slot}' -%}${inner}{%- endif -%}{%- endfor -%}`;
  const template = root.outerHTML
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;")
    .replace(/@@TEXT_(\w+)@@/g, (_, s) => loop(s, "{{ b.settings.text | newline_to_br }}"))
    .replace(/@@IMG_(\w+)@@/g, (_, s) => loop(s, "{{ b.settings.image | image_url: width: 1600 }}"))
    .replace(/@@STYLE_(\w+)@@/g, (_, s) => loop(s, "{{ b.settings.style }}"))
    .replace(/@@LINK_(\w+)@@/g, (_, s) => loop(s, "{{ b.settings.link | default: '#' }}"));
  const scoped = css.replaceAll(`.${rootClass}`, `.atl-${id}`);
  const schema = {
    name: `Atl · IA ${id.slice(-10)}`,
    tag: "section",
    settings: [{ type: "paragraph", content: "Section refaite par l'IA dans l'atelier." }],
    max_blocks: 50,
    blocks: [
      {
        type: "element",
        name: "Élément",
        settings: [
          { type: "text", id: "repere", label: "Repère" },
          { type: "text", id: "slot", label: "Emplacement (ne pas modifier)" },
          { type: "textarea", id: "text", label: "Texte (ou texte alternatif de l'image)" },
          { type: "image_picker", id: "image", label: "Image" },
          { type: "url", id: "link", label: "Lien (boutons et liens)" },
          { type: "text", id: "style", label: "Style de l'élément (réglé par l'atelier)" },
        ],
      },
    ],
    presets: [{ name: `Atl · IA ${id.slice(-10)}` }],
  };
  const meta = {
    label: `${label} — refaite par l'IA`,
    family: "article",
    pageSpecific: page,
    source: { url: null, capturedAt: new Date().toISOString().slice(0, 10), note: "Section reconstruite avec l'IA (Reconstruire / Nettoyer)." },
    preview: {},
    previewBlocks: {},
    arbre: { group: true, kind: "groupe", label: "Section", children: leaves.map((l) => ({ slot: l.slot, type: l.type })) },
  };
  return { schema, template, css: scoped, meta, blocks: blocks.slice(0, 50) };
}

