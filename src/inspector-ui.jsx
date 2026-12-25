import { STYLE_CLIP_KEY, readStyleClipboard } from "./engine/frame.js";
import { CHAMP_EN_ATTENTE, DEBUT_MARQUE } from "./engine/fondations-etat.js";
import { croquisFor, dataUrlOf } from "./stylet-ui.jsx";
import { resumeFiche } from "./engine/offre-fiche.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MediaPicker } from "./fields-ui.jsx";
import { useGetPuck } from "@puckeditor/core";
import { addSections, sections, sectionsIndex } from "./engine/sections.js";
import { fieldsFor } from "./engine/puck-config.jsx";
import { blocksKey, editableSettings, normalizeProps } from "./engine/render.js";
import { FAMILIES, familyOf } from "./engine/families.js";
import { decouper } from "./engine/structure-texte.js";
import { StyleEditor, currentDevice } from "./style-editor-ui.jsx";
import { CarrouselPanel } from "./carrousel-ui.jsx";
import { ROOT_ZONE, Thumb, scrollCanvasTo, usePuckSelect, AddSectionButton } from "./library-ui.jsx";
import { designById } from "./engine/designs.js";
import { ROLES_VISUELS, autoRole, charteForItem, measureIn, roleLabel } from "./engine/charte.js";
import { consigneLangue, langueOf } from "./engine/langue.js";
import { scorePage, familiesOf } from "./engine/page-score.js";
import { TYPES_CONTENU, briefFor, briefPourSection } from "./engine/page-blueprints.js";
import { declineParAngle, pageTypeById } from "./engine/page-types.js";
import { fondationsPourAudit, localFidelity, knownNumbers, hasUnknownFigure, knownClaims, hasUnknownClaim } from "./engine/fidelite.js";
import { isAngleZone, pageRole, zonesFromMother } from "./angle-zones.js";
import { getPage } from "./projects.js";
import { originalPhotoTargets } from "./engine/photos.js";
import { AJOUT_NOM, GROUP_ICON, TYPE, aiTargets, applyValues, isImageType, leavesOf, orderOf, parseOrders, pathTo, plain, runHtml, sameNode, splitRun, textRuns, treeForItem, withAjouts, writeOrders } from "./engine/arbre-section.js";
export { aiTargets, applyValues } from "./engine/arbre-section.js";

// Panneau de droite, façon éditeur de thème Shopify :
//   - en haut, l'arbre de la page : sections, sous-sections (groupes,
//     colonnes), puis chaque texte, titre, bouton, lien, image et vidéo ;
//   - en bas, les réglages de ce qui est choisi ;
//   - le choix est lié dans les deux sens : un clic dans l'arbre éclaire
//     l'élément dans l'aperçu (et seulement lui), un clic dans l'aperçu
//     ouvre et éclaire sa ligne dans l'arbre ;
//   - glisser-déposer (sections entre elles, éléments entre frères) ;
//   - clic droit : Retravailler avec l'IA, Monter, Descendre, Dupliquer, Supprimer.
// Les sections copiées d'une page (meta.arbre) donnent leur arbre détaillé et
// l'ordre de leurs éléments (réglage « ordres ») ; les autres listent leurs blocs.

const byId = sectionsIndex;
const pageName = new URLSearchParams(location.search).get("page");

// Arbre d'une section, aiTargets, applyValues… : src/engine/arbre-section.js (audit F23).

// Déplace l'enfant `k` avant (ou après) l'enfant `target` dans son conteneur.
function moveInItem(item, parent, k, target, after) {
  const section = byId[item.type];
  const props = normalizeProps(section, item.props);
  if (parent?.startsWith("@")) {
    const key = blocksKey(parent.slice(1));
    const list = [...(props[key] ?? [])];
    const [moved] = list.splice(k, 1);
    let at = list.indexOf((props[key] ?? [])[target]);
    if (after) at += 1;
    list.splice(at, 0, moved);
    return { ...item, props: { ...props, [key]: list } };
  }
  const group = pathTo(treeForItem(item), (n) => n.group && n.gid === parent)?.at(-1);
  const orders = parseOrders(props.ordres);
  const size = group?.size ?? Math.max(k, target) + 1;
  const ord = orderOf(orders, parent, size).filter((x) => x !== k);
  let at = ord.indexOf(target);
  if (after) at += 1;
  ord.splice(at, 0, k);
  return { ...item, props: { ...props, ordres: writeOrders({ ...orders, [parent]: ord }) } };
}

// ---- Aperçu : surbrillance et défilement ----
function canvasFrame() {
  for (const frame of document.querySelectorAll("iframe")) {
    if (frame.contentDocument?.querySelector("[data-atl-id]")) return frame;
  }
  return null;
}
// Élément de l'aperçu d'un nœud : texte/image (data-atl-slot), groupe
// (data-atl-group), ou, pour une colonne sans conteneur propre, son contenu.
function domOf(sectionId, node) {
  const root = canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sectionId)}"]`);
  if (!root || !node) return null;
  if (node.key) return root.querySelector(`[data-atl-slot="${CSS.escape(node.key)}"]`);
  if (node.gid) return root.querySelector(`[data-atl-group="${CSS.escape(node.gid)}"]`);
  if (node.group) {
    // Groupe sans conteneur marqué : le plus petit bloc qui contient tous ses
    // éléments (le groupe entier s'éclaire, pas seulement le premier élément).
    const els = leavesOf(node.children)
      .map((l) => domOf(sectionId, l))
      .filter(Boolean);
    if (!els.length) return null;
    let common = els[0];
    while (common && common !== root && !els.every((e) => common.contains(e))) common = common.parentElement;
    return common && common !== root ? common : els[0];
  }
  return null;
}
function mark(el, cls) {
  canvasFrame()?.contentDocument.querySelectorAll(`.${cls}`).forEach((e) => e.classList.remove(cls));
  el?.classList.add(cls);
}


// ---- Reconstruire une section avec l'IA (aussi utilisé par le Page Score) ----
// « ADN » de la page : palette et polices du design.md, plus un extrait du CSS
// d'une partie copiée voisine (rayons, ombres, boutons, tailles) comme modèle.
// produit : les textes sont en plus réécrits pour ce produit.
export function adaptInstructionFor(data, sectionId, { produit = null } = {}) {
  const root = data.root?.props ?? {};
  const design = designById[root.design];
  const index = data.content.findIndex((c) => c.props.id === sectionId);
  const neighbours = [index - 1, index + 1, index - 2, index + 2, index - 3, index + 3].map((i) => data.content[i]).filter((c) => c && byId[c.type]?.meta.pageSpecific);
  const css = neighbours[0] ? byId[neighbours[0].type].css.replace(/@font-face\s*{[^}]*}/g, "").slice(0, 6000) : "";
  const colors = design?.tokens?.couleurs ? Object.entries(design.tokens.couleurs).map(([r, c]) => `${r} ${c}`).join(", ") : "";
  const fonts = [root.font_heading || design?.tokens?.polices?.titres, root.font_body || design?.tokens?.polices?.texte].filter(Boolean).join(" / ");
  return [
    "Adapte cette section au style du reste de la page, pour qu'elle s'y fonde : mêmes couleurs, polices, tailles de texte, espacements, coins arrondis, ombres et style de boutons.",
    colors && `Palette de la page (rôle couleur) : ${colors}.`,
    fonts && `Polices de la page (titres / texte) : ${fonts}.`,
    css && `Extrait du CSS d'une section voisine, à prendre comme modèle de style (pas de structure) :\n${css}`,
    consigneLangue(root),
    produit
      ? `Réécris aussi tous les textes pour le produit « ${produit} »${root.profil ? `, pour ce profil de client : ${root.profil}` : ""} : même longueur, même rôle (titre, liste, avis…), pas de chiffres inventés. Garde les images et l'ordre du contenu.`
      : "Garde tous les textes, toutes les images et l'ordre du contenu.",
  ]
    .filter(Boolean)
    .join("\n");
}

// Refait une section : l'IA rend HTML + CSS, qui deviennent une section de la
// page (sections/<page>-ia-…). reload : false pour enchaîner plusieurs
// sections ; on reçoit alors { sectionId, item } et c'est à l'appelant
// d'enregistrer la page puis de la recharger.
export async function rebuildSectionWith(getPuck, sectionId, instruction, reference, { reload = true } = {}) {
  const data = getPuck().appState.data;
  const item = data.content.find((c) => c.props.id === sectionId);
  const section = byId[item.type];
  const root = canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sectionId)}"]`);
  if (!root) throw new Error("Section introuvable dans l'aperçu.");
  const html = root.querySelector(":scope > div:last-child")?.innerHTML ?? root.innerHTML;
  const res = await fetch("/api/ia/section", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page: pageName, html, css: section.css, prompt: `${instruction}
${consigneLangue(data.root?.props)}`, reference, rootClass: "ROOT" }),
  });
  const body = await iaJson(res);
  const id = `${pageName}-ia-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 80);
  const label = (section.meta.label ?? section.id).replace(/ — refaite par l'IA$/, "");
  const made = htmlToSection(body.html, body.css, id, "ROOT", label, pageName);
  const saved = await fetch("/api/sections-ia", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, schema: made.schema, template: made.template, css: made.css, meta: { ...made.meta, family: section.meta.family ?? made.meta.family } }),
  });
  if (!saved.ok) throw new Error((await saved.json()).error);
  const replacement = { sectionId, item: { type: id, props: { id, blocks_element: made.blocks } }, old: item };
  if (!reload) return replacement;
  await applyReplacements(getPuck, [replacement]);
  return replacement;
}

// Retour au même endroit après un rechargement (2026-11-19). Avant chaque
// rechargement (F5, « Recharger », design appliqué…), la position dans
// l'aperçu et la section choisie sont retenues pour cette page ; après une
// section créée ou refaite par l'IA, c'est cette section (prioritaire).
const RETOUR_KEY = "atl-retour";
function goToAfterReload(sectionId) {
  if (!sectionId) return;
  try {
    sessionStorage.setItem(RETOUR_KEY, JSON.stringify({ page: pageName, section: sectionId, goto: true, le: Date.now() }));
  } catch {}
}

// Nouvelle section depuis une image ou un croquis (2026-11-18) : l'IA rend
// HTML + CSS d'après l'image ; la section (sections/<page>-ia-…) est posée à
// l'index donné. Même filet que applyReplacements : si l'aperçu ne l'affiche
// pas, la page est enregistrée puis rechargée.
export async function createSectionFromImage(getPuck, index, image, instruction = "") {
  const data = getPuck().appState.data;
  const prompt = [
    "Crée une NOUVELLE section de page de vente qui reproduit l'image de référence : même disposition, même hiérarchie (titres, textes, boutons, images, cartes), mêmes proportions et un style proche (couleurs, tailles, coins, ombres).",
    "Si l'image est un croquis dessiné à la main ou une capture annotée (traits, flèches, mots écrits par-dessus), suis ces annotations comme des consignes ; ne reproduis pas les annotations elles-mêmes.",
    "Textes : reprends ceux qu'on lit sur l'image ; sinon des textes courts et plausibles, à remplacer ensuite.",
    'Images : une balise <img> à chaque emplacement d\'image, avec src="" et un alt qui décrit l\'image attendue.',
    instruction ? `Précisions : ${instruction}` : "",
    consigneLangue(data.root?.props),
  ]
    .filter(Boolean)
    .join("\n");
  const res = await fetch("/api/ia/section", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page: pageName, html: '<div class="ROOT"></div>', css: "", prompt, reference: image, rootClass: "ROOT" }),
  });
  const body = await iaJson(res);
  const id = `${pageName}-ia-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 80);
  const made = htmlToSection(body.html, body.css, id, "ROOT", "Section depuis une image", pageName);
  const saved = await fetch("/api/sections-ia", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, schema: made.schema, template: made.template, css: made.css, meta: made.meta }),
  });
  if (!saved.ok) throw new Error((await saved.json()).error);
  await fetch(`/api/pages/${pageName}/snapshot`, { method: "POST" }).catch(() => {});
  await addSections([id]);
  await new Promise((r) => setTimeout(r, 400));
  const { appState, dispatch } = getPuck();
  const content = [...appState.data.content];
  const at = Math.max(0, Math.min(index, content.length));
  content.splice(at, 0, { type: id, props: { id, blocks_element: made.blocks } });
  dispatch({ type: "setData", data: { ...appState.data, content } });
  dispatch({ type: "setUi", ui: { itemSelector: { index: at, zone: ROOT_ZONE } } });
  const shown = () => canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(id)}"]`);
  for (let i = 0; i < 20 && !shown(); i++) await new Promise((r) => setTimeout(r, 200));
  if (!shown()) {
    goToAfterReload(id);
    await savePageWith(getPuck, []);
    location.reload();
  } else setTimeout(() => scrollCanvasTo(id), 150);
  return id;
}

// Pose des sections retravaillées dans l'éditeur, sans recharger la page
// (2026-11-16) : copie de sécurité, sections chargées, puis remplacement dans
// Puck (Ctrl+Z l'annule ; la page s'enregistre toute seule).
export async function applyReplacements(getPuck, replacements) {
  const snap = await fetch(`/api/pages/${pageName}/snapshot`, { method: "POST" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  await addSections(replacements.map((r) => r.item.type));
  // Puck applique la nouvelle config après le rendu d'App : attendre un
  // court instant avant de poser la section, sinon elle reste invisible.
  await new Promise((r) => setTimeout(r, 400)); // pas requestAnimationFrame : suspendu dans un onglet caché
  // Puck refuse de changer l'id d'une section par « replace » : on remplace
  // tout le contenu en une seule étape (un seul Ctrl+Z l'annule).
  const { appState, dispatch } = getPuck();
  const byOld = new Map(replacements.map((r) => [r.sectionId, r.item]));
  dispatch({ type: "setData", data: { ...appState.data, content: appState.data.content.map((c) => byOld.get(c.props.id) ?? c) } });
  // Position dans l'historique de Puck juste après le retravail : « Revenir à
  // avant » y revient (comme Ctrl+Z), sans reconstruire la page à la main.
  await new Promise((r) => setTimeout(r, 50));
  const at = getPuck().history?.index;
  for (const r of replacements) r.historyIndex = at;
  // Filet (2026-11-18) : si l'aperçu n'affiche pas la section neuve (Puck
  // n'a pas pris la config complétée : « No configuration for … »), la page
  // est enregistrée puis rechargée ; la section apparaît alors.
  const shown = () => replacements.every((r) => canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(r.item.props.id)}"]`));
  for (let i = 0; i < 20 && !shown(); i++) await new Promise((r) => setTimeout(r, 200));
  if (!shown()) {
    goToAfterReload(replacements[0]?.item.props.id);
    // Rechargement = historique de Puck perdu (2026-12-10) : la copie d'avant le
    // retravail est retenue, le bouton ↶ la restaure après le rechargement.
    const file = snap?.file?.split("/").pop();
    if (file)
      try {
        sessionStorage.setItem("atl-annuler-ia", JSON.stringify({ page: pageName, file, le: Date.now() }));
      } catch {}
    await savePageWith(getPuck, []);
    location.reload();
  }
}

// « Revenir à avant » : revient à l'état d'avant le retravail dans
// l'historique de Puck (comme Ctrl+Z). Si d'autres changements ont été faits
// depuis, ils seraient annulés aussi : on demande d'abord.
export function undoReplacements(getPuck, replacements) {
  const history = getPuck().history;
  const at = replacements[0]?.historyIndex;
  if (!history || typeof at !== "number") return false;
  const later = history.index - at;
  if (later < 0) return false;
  if (later > 0 && !confirm(`Revenir à avant annulera aussi ${later} modification(s) faite(s) depuis le retravail. Continuer ?`)) return false;
  history.setHistoryIndex(at - 1);
  return true;
}

// Enregistre la page avec des sections remplacées (copie de sécurité avant).
export async function savePageWith(getPuck, replacements) {
  await fetch(`/api/pages/${pageName}/snapshot`, { method: "POST" });
  const data = getPuck().appState.data;
  const byOld = new Map(replacements.map((r) => [r.sectionId, r.item]));
  const content = data.content.map((c) => byOld.get(c.props.id) ?? c);
  const put = await fetch(`/api/pages/${pageName}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, content }) });
  if (!put.ok) throw new Error((await put.json()).error);
}

// ---- Panneau ----
// Lot 3 : lu dès le chargement du fichier, avant que l éditeur ne réécrive l adresse.
const OUTIL_ARRIVEE = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("remplir") : null;
if (["fondations", "claude"].includes(OUTIL_ARRIVEE)) {
  // Le menu ✨ IA ouvre ses outils par l'événement « atl-ai-page » : on le renvoie
  // chaque seconde jusqu'à ce que la fenêtre soit là (l'éditeur se monte en plusieurs temps).
  let essais = 0;
  const t = setInterval(() => {
    if (document.querySelector(".atl-aidlg") || ++essais > 20) return clearInterval(t);
    if (essais > 2) window.dispatchEvent(new CustomEvent("atl-ai-page", { detail: OUTIL_ARRIVEE === "fondations" ? "claude" : OUTIL_ARRIVEE }));
  }, 1000);
}
export function Inspector({ children }) {
  const getPuck = useGetPuck();
  const content = usePuckSelect((s) => s.appState.data.content);
  const selected = usePuckSelect((s) => s.selectedItem);
  // sel : { sectionId, key? (élément), group? (groupe) } ou { page: true }.
  const [sel, setSel] = useState(null);
  // Sélection multiple (Ctrl+clic, 2026-11-17) : plusieurs éléments ou
  // groupes, même dans des sections différentes → style, masquer, supprimer.
  const [multi, setMulti] = useState([]);
  const multiRef = useRef(multi);
  multiRef.current = multi;
  const [openSec, setOpenSec] = useState({});
  const [openGroups, setOpenGroups] = useState({});
  const [menu, setMenu] = useState(null);
  // Petite fenêtre Couleurs… / Police… du clic droit (2026-11-18).
  const [stylePop, setStylePop] = useState(null);
  const [ai, setAi] = useState(null);
  // Outil IA de la page ouvert depuis le rail de gauche : « reecrire »,
  // « traduire » ou « adapter ».
  const [pageAi, setPageAi] = useState(null);
  const [rebuilt, setRebuilt] = useState(null); // dernier retravail : { list, label }
  const patchRoot = (patch) => {
    const { appState, dispatch } = getPuck();
    dispatch({ type: "replaceRoot", root: { ...appState.data.root, props: { ...appState.data.root.props, ...patch } } });
  };
  const treeRef = useRef(null);
  const editRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const selRef = useRef(sel);
  selRef.current = sel;
  // Puck affiche ce panneau à deux endroits (dont un caché) : seul le panneau
  // visible écoute l'aperçu, sinon chaque clic compterait deux fois.
  const rootRef = useRef(null);
  // Le panneau de droite de Puck (pas sa copie cachée) : c'est lui qui pilote.
  const isMain = () => Boolean(rootRef.current?.closest('[class*="Sidebar--right"]'));
  const visible = () => isMain() && (rootRef.current?.getBoundingClientRect().width ?? 0) > 0;

  const indexOf = (id) => content.findIndex((c) => c.props.id === id);
  const itemOf = (id) => getPuck().appState.data.content[indexOf(id)];
  const nodeOf = (s) => (s?.sectionId && (s.key || s.group) && content[indexOf(s.sectionId)] ? pathTo(treeForItem(content[indexOf(s.sectionId)]), sameNode(s))?.at(-1) : null);

  function choose(next, { scroll = true } = {}) {
    // Un paragraphe d'un texte regroupé est choisi SEUL (demande du
    // 2026-11-14 : chaque texte sélectionnable seul). Tout le texte reste
    // accessible par la ligne « ¶ » de l'arbre ou par ⬆ (parent).
    // Tout de suite : la sélection de section que Puck déclenche ensuite ne
    // doit pas effacer l'élément choisi.
    selRef.current = next;
    setSel(next);
    if (!next?.sectionId) return;
    const index = indexOf(next.sectionId);
    if (index < 0) return;
    if (getPuck().appState.ui.itemSelector?.index !== index) getPuck().dispatch({ type: "setUi", ui: { itemSelector: { index, zone: ROOT_ZONE } } });
    // Ouvre le chemin dans l'arbre.
    const path = pathTo(treeForItem(content[index]), sameNode(next)) ?? [];
    setOpenSec((o) => ({ ...o, [next.sectionId]: true }));
    setOpenGroups((o) => ({ ...o, ...Object.fromEntries(path.filter((n) => n.group).map((n) => [`${next.sectionId}/${n.id}`, true])) }));
    if (scroll && !next.key && !next.group) scrollCanvasTo(next.sectionId);
  }

  // Aperçu : seul l'élément choisi s'éclaire (pas toute la section) ; l'arbre
  // fait défiler sa ligne.
  useEffect(() => {
    const doc = canvasFrame()?.contentDocument;
    const sub = Boolean(sel?.key || sel?.group);
    // Sur <html> : la classe de <body> est réécrite par ailleurs.
    if (doc) sub ? doc.documentElement.setAttribute("data-atl-sub", "") : doc.documentElement.removeAttribute("data-atl-sub");
    const node = sub ? nodeOf(sel) : null;
    const el = node ? domOf(sel.sectionId, node) : null;
    mark(el, "atl-hl-on");
    if (node?.run) node.children.forEach((c) => domOf(sel.sectionId, c)?.classList.add("atl-hl-on"));
    // Groupes parents (dossiers de l'arbre) : contour léger, tant que l'élément
    // reste choisi. Seuls ceux qui ont un conteneur propre (data-atl-group).
    doc?.querySelectorAll(".atl-hl-parent").forEach((e) => e.classList.remove("atl-hl-parent"));
    if (node) {
      const path = pathTo(treeForItem(content[indexOf(sel.sectionId)]), sameNode(sel)) ?? [];
      for (const p of path.slice(0, -1)) if (p.gid) domOf(sel.sectionId, p)?.classList.add("atl-hl-parent");
    }
    if (el && sel.fromTree) el.scrollIntoView({ block: "center", behavior: "smooth" });
    const row = treeRef.current?.querySelector(".is-chosen");
    row?.scrollIntoView({ block: "nearest" });

    // Toute la surface de l'élément choisi s'éclaire en bleu (calque posé
    // par-dessus, sans toucher à la page) : on voit où commence et où finit un
    // grand groupe. Il suit le défilement et les changements de taille.
    const win = doc?.defaultView;
    if (!doc || !win) return;
    let box = doc.getElementById("atl-hl-box");
    if (!el) {
      box?.remove();
      return;
    }
    if (!box) {
      box = doc.createElement("div");
      box.id = "atl-hl-box";
      doc.body.appendChild(box);
    }
    const targets = node?.run ? node.children.map((c) => domOf(sel.sectionId, c)).filter(Boolean) : [el];
    const place = () => {
      const rects = targets.filter((t) => t.isConnected).map((t) => t.getBoundingClientRect());
      if (!rects.length) return void (box.style.display = "none");
      const top = Math.min(...rects.map((r) => r.top));
      const left = Math.min(...rects.map((r) => r.left));
      box.style.display = "block";
      box.style.top = `${top}px`;
      box.style.left = `${left}px`;
      box.style.width = `${Math.max(...rects.map((r) => r.right)) - left}px`;
      box.style.height = `${Math.max(...rects.map((r) => r.bottom)) - top}px`;
    };
    place();
    win.addEventListener("scroll", place, { capture: true, passive: true });
    win.addEventListener("resize", place);
    const ro = new win.ResizeObserver(place);
    targets.forEach((t) => ro.observe(t));
    return () => {
      win.removeEventListener("scroll", place, { capture: true });
      win.removeEventListener("resize", place);
      ro.disconnect();
    };
  }, [sel, content]);

  // Comme Whitelabeler : l'éditeur s'ouvre à gauche (à côté du rail) quand
  // une section, un élément ou les réglages de la page sont choisis, et se
  // referme sinon ; un outil du rail ouvert le referme.
  useEffect(() => {
    if (!isMain()) return;
    document.documentElement.toggleAttribute("data-atl-edit", Boolean(sel) || multi.length > 1);
    if (sel || multi.length > 1) window.dispatchEvent(new CustomEvent("atl-left-tool", { detail: null }));
  }, [sel, multi]);
  useEffect(() => {
    const onClose = () => isMain() && selRef.current && close();
    const onPage = () => isMain() && (getPuck().dispatch({ type: "setUi", ui: { itemSelector: null } }), setSel({ page: true }));
    window.addEventListener("atl-close-editor", onClose);
    window.addEventListener("atl-open-page-settings", onPage);
    return () => {
      window.removeEventListener("atl-close-editor", onClose);
      window.removeEventListener("atl-open-page-settings", onPage);
      if (isMain()) document.documentElement.removeAttribute("data-atl-edit");
    };
  }, []);

  // Section choisie dans l'aperçu (hors élément) : elle devient le choix.
  useEffect(() => {
    if (!selected || multiRef.current.length > 1) return;
    const id = selected.props.id;
    if (selRef.current?.sectionId !== id) choose({ sectionId: id }, { scroll: false });
  }, [selected?.props?.id]);

  // Clics dans l'aperçu : l'élément (ou le groupe) sous la souris est choisi ;
  // clic droit : le menu.
  useEffect(() => {
    let doc = null;
    // Puck rend l'aperçu insensible à la souris : on cherche l'élément dont
    // le cadre contient le point cliqué (le plus petit gagne).
    // Avant / après : les deux images sont superposées, à la taille du bloc. Le clic
    // choisit celle qu'on voit de ce côté du curseur ; le bloc entier se choisit
    // avec ← dans le panneau (2026-12-18).
    const horsAvantApres = (e, x) => {
      const ba = x.closest(".before-after");
      const curseur = ba?.querySelector(".before-after__cursor");
      if (!curseur) return false;
      if (x === ba || x.matches(".before-after__before-image, .before-after__after-image")) return true;
      const cote = x.closest(".before-after__before-image, .before-after__after-image");
      if (!cote || x.closest(".before-after__content-wrapper")) return false;
      const r = ba.getBoundingClientRect();
      const part = (parseFloat(curseur.getAttribute("aria-valuenow")) || 0) / 100;
      const apres = ba.classList.contains("before-after--vertical")
        ? e.clientY > r.top + r.height * part
        : doc.defaultView.getComputedStyle(ba).direction === "rtl"
          ? e.clientX < r.right - r.width * part
          : e.clientX > r.left + r.width * part;
      return cote.classList.contains("before-after__after-image") !== apres;
    };
    const under = (e, sel) => {
      let best = null;
      let area = Infinity;
      for (const x of doc.querySelectorAll(sel)) {
        const r = x.getBoundingClientRect();
        if (horsAvantApres(e, x)) continue;
        if (!r.width || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) continue;
        if (r.width * r.height < area) {
          best = x;
          area = r.width * r.height;
        }
      }
      return best;
    };
    // Le plus petit élément sous la souris qui a une ligne dans l'arbre. Le
    // cadre extérieur d'une copie (groupe racine de meta.arbre) n'en a pas :
    // c'est la section elle-même. Avant (2026-11-17), cliquer dessus ouvrait
    // un panneau vide ; maintenant la section est choisie.
    const target = (e) => {
      const sec = under(e, "[data-atl-id]");
      if (!sec) return null;
      const sectionId = sec.dataset.atlId;
      const item = getPuck().appState.data.content.find((c) => c.props.id === sectionId);
      const tree = item ? treeForItem(item) : [];
      const hits = [];
      for (const x of sec.querySelectorAll("[data-atl-slot], [data-atl-group]")) {
        const r = x.getBoundingClientRect();
        if (r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && !horsAvantApres(e, x)) hits.push([r.width * r.height, x]);
      }
      hits.sort((m, n) => m[0] - n[0]);
      for (const [, x] of hits) {
        const t = { sectionId, key: x.dataset.atlSlot ?? undefined, group: x.dataset.atlSlot ? undefined : x.dataset.atlGroup ?? undefined };
        if (pathTo(tree, sameNode(t))) return t;
      }
      return { sectionId };
    };
    // Emplacement de section conseillée (« + Ajouter une section « … » ici ») :
    // repéré par la géométrie comme le reste (Puck peut couper les clics).
    // Le clic ne doit PAS choisir la section voisine : il ouvre directement le
    // choix du modèle de cette famille (bogue du 2026-11-14).
    const slotBoxAt = (e) => {
      for (const box of doc.querySelectorAll(".atl-slot")) {
        const r = box.getBoundingClientRect();
        if (r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return box;
      }
      return null;
    };
    const onSlotPress = (e) => {
      if (e.isTrusted && (slotBoxAt(e) || ((e.ctrlKey || e.metaKey) && isMain() && !editRef.current))) e.stopPropagation();
    };
    const onClick = (e) => {
      if (e.isTrusted) {
        const box = slotBoxAt(e);
        if (box) {
          e.stopPropagation();
          e.preventDefault();
          // L'élément de l'emplacement sous la souris (ou le seul) → son bouton.
          // Le plus proche verticalement (0 = la souris est dessus).
          const dist = (it) => {
            const r = it.getBoundingClientRect();
            return e.clientY < r.top ? r.top - e.clientY : e.clientY > r.bottom ? e.clientY - r.bottom : 0;
          };
          const items = [...box.querySelectorAll(".atl-slot__item")];
          const item = items.reduce((best, it) => (!best || dist(it) < dist(best) ? it : best), null);
          // Bouton « Ignorer » sous la souris (2026-11-18) : c'est lui qui reçoit le clic.
          const ignore = [...box.querySelectorAll("button[data-ignore-key]")].find((b) => {
            const r = b.getBoundingClientRect();
            return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          });
          (ignore ?? item?.querySelector("button[data-slot-key]"))?.click();
          return;
        }
      }
      // Un clic lancé par un script de la page (défilement automatique d'un
      // bandeau, d'un carrousel) n'est pas un clic de l'utilisateur : le
      // bouton le reçoit, mais il s'arrête à la section (Puck ne doit pas
      // sélectionner la section pour autant).
      if (!e.isTrusted) {
        const sec = e.target?.closest?.("[data-atl-id]");
        sec?.addEventListener("click", (ev) => ev.stopPropagation(), { once: true });
        return;
      }
      if (!isMain() || editRef.current) return;
      const t = target(e);
      // Ctrl+clic (Cmd+clic sur Mac) : ajoute ou retire de la sélection.
      if (t && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        e.stopPropagation();
        setTimeout(() => toggleMulti(t), 0);
        return;
      }
      if (multiRef.current.length) setMulti([]);
      if (t) setTimeout(() => choose(t, { scroll: false }), 0);
    };
    // Double-clic sur un texte : on écrit directement dans la page.
    const onDouble = (e) => {
      if (slotBoxAt(e)) return void e.stopPropagation();
      if (!isMain() || editRef.current) return;
      const t = target(e);
      if (!t?.key) return;
      e.preventDefault();
      choose(t, { scroll: false });
      setTimeout(() => startEdit(t, { x: e.clientX, y: e.clientY }), 0);
    };
    const onMenu = (e) => {
      if (slotBoxAt(e)) return;
      if (!isMain()) return;
      let t = target(e);
      if (!t) return;
      e.preventDefault();
      // Clic droit dans ce qui est déjà choisi (la section entière, un
      // groupe) : le menu porte sur tout le choix, pas sur l'élément pointé.
      const cur = selRef.current;
      if (cur?.sectionId === t.sectionId && (t.key || t.group)) {
        const sec = doc.querySelector(`[data-atl-id="${CSS.escape(t.sectionId)}"]`);
        const box = cur.group ? sec?.querySelector(`[data-atl-group="${CSS.escape(cur.group)}"]`) : null;
        const pointed = e.target?.nodeType === 1 ? e.target : null;
        const r = box?.getBoundingClientRect();
        const inBox = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!cur.key && !cur.group) t = { sectionId: t.sectionId };
        else if (cur.group && (inBox || box?.contains(pointed))) t = { sectionId: t.sectionId, group: cur.group };
      }
      const frame = canvasFrame();
      const r = frame.getBoundingClientRect();
      const scale = r.width / frame.offsetWidth || 1;
      choose(t, { scroll: false });
      setMenu({ x: r.left + e.clientX * scale, y: r.top + e.clientY * scale, ...t });
    };
    // Pas d'éclairage au survol : seul l'élément choisi s'éclaire.
    // Léger soulèvement de l'élément (texte/image) survolé : la géométrie
    // décide (comme les clics), car des calques peuvent recouvrir le slot.
    let hovered = null;
    let rafPending = false;
    let lastMove = null;
    const applyHover = () => {
      rafPending = false;
      const e = lastMove;
      if (!e || !doc) return;
      if (editRef.current) {
        hovered?.classList.remove("atl-hover");
        hovered = null;
        placeTag(null);
        return;
      }
      const sec = under(e, "[data-atl-id]");
      const el = sec ? under(e, `[data-atl-id="${CSS.escape(sec.dataset.atlId)}"] [data-atl-slot], [data-atl-id="${CSS.escape(sec.dataset.atlId)}"] [data-atl-group]`) : null;
      if (el === hovered) return;
      hovered?.classList.remove("atl-hover");
      hovered = el;
      hovered?.classList.add("atl-hover");
      placeTag(el);
    };
    // Étiquette du type d'élément survolé (Titre, Texte, Bouton, Image, Bloc),
    // posée dans le coin haut gauche, comme dans les éditeurs visuels.
    const tagLabel = (el) => {
      if (el.hasAttribute("data-atl-group") && !el.hasAttribute("data-atl-slot")) return "▢ Bloc";
      // Vidéo posée à la place d’une image (2026-11-30) : « Vidéo », pas « Texte ».
      if (el.tagName === "VIDEO" || el.querySelector?.(":scope > video:only-child")) return "▶ Vidéo";
      if (el.tagName === "IMG" || el.tagName === "PICTURE" || el.querySelector?.(":scope > img:only-child")) return "🖼 Image";
      // Cadres d image vides (atl-vide, image de fond Whitelabeler) et icônes : image aussi (2026-11-24).
      if (el.classList.contains("atl-vide") || el.classList.contains("atl-wl-fond")) return "🖼 Image";
      if (el.hasAttribute("data-atl-slot") && /(^|[\s_-])icon/i.test(el.className) && !el.hasAttribute("data-atl-group")) return "🖼 Icône";
      if (el.tagName === "A" || el.tagName === "BUTTON" || el.getAttribute("role") === "button") return "⚡ Bouton";
      if (/^H[1-6]$/.test(el.tagName)) return `T ${el.tagName === "H1" ? "Titre 1" : el.tagName === "H2" ? "Titre 2" : "Titre"}`;
      return "T Texte";
    };
    const placeTag = (el) => {
      let tag = doc.getElementById("atl-tag");
      if (!el) return void (tag && (tag.style.display = "none"));
      if (!tag) {
        tag = doc.createElement("div");
        tag.id = "atl-tag";
        doc.body.appendChild(tag);
      }
      const r = el.getBoundingClientRect();
      tag.textContent = tagLabel(el);
      tag.style.display = "block";
      tag.style.left = `${Math.max(0, r.left)}px`;
      tag.style.top = `${r.top > 22 ? r.top - 20 : r.top + 2}px`;
    };
    const onScrollDoc = () => {
      const tag = doc?.getElementById("atl-tag");
      if (tag) tag.style.display = "none";
      hovered?.classList.remove("atl-hover");
      hovered = null;
    };
    const onMove = (e) => {
      lastMove = e;
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(applyHover);
      }
    };
    const onLeaveDoc = () => {
      lastMove = null;
      onScrollDoc();
    };
    const attach = () => {
      const next = canvasFrame()?.contentDocument ?? null;
      if (next === doc) return;
      doc?.removeEventListener("click", onClick, true);
      doc?.removeEventListener("pointerdown", onSlotPress, true);
      doc?.removeEventListener("mousedown", onSlotPress, true);
      doc?.removeEventListener("contextmenu", onMenu, true);
      doc?.removeEventListener("dblclick", onDouble, true);
      doc?.removeEventListener("mousemove", onMove, true);
      doc?.removeEventListener("mouseleave", onLeaveDoc, true);
      doc?.removeEventListener("scroll", onScrollDoc, true);
      onLeaveDoc();
      doc = next;
      doc?.addEventListener("click", onClick, true);
      doc?.addEventListener("pointerdown", onSlotPress, true);
      doc?.addEventListener("mousedown", onSlotPress, true);
      doc?.addEventListener("contextmenu", onMenu, true);
      doc?.addEventListener("dblclick", onDouble, true);
      doc?.addEventListener("mousemove", onMove, true);
      doc?.addEventListener("mouseleave", onLeaveDoc, true);
      doc?.addEventListener("scroll", onScrollDoc, { capture: true, passive: true });
    };
    attach();
    const timer = setInterval(attach, 1000);
    return () => {
      clearInterval(timer);
      doc?.removeEventListener("click", onClick, true);
      doc?.removeEventListener("pointerdown", onSlotPress, true);
      doc?.removeEventListener("mousedown", onSlotPress, true);
      doc?.removeEventListener("contextmenu", onMenu, true);
      doc?.removeEventListener("dblclick", onDouble, true);
      doc?.removeEventListener("mousemove", onMove, true);
      doc?.removeEventListener("mouseleave", onLeaveDoc, true);
      doc?.removeEventListener("scroll", onScrollDoc, true);
    };
  }, [content]);

  function run(action, nextIndex) {
    const { dispatch } = getPuck();
    dispatch(action);
    dispatch({ type: "setUi", ui: { itemSelector: nextIndex == null ? null : { index: nextIndex, zone: ROOT_ZONE } } });
  }
  function replaceItem(id, data) {
    const index = indexOf(id);
    if (index >= 0) getPuck().dispatch({ type: "replace", destinationIndex: index, destinationZone: ROOT_ZONE, data });
  }
  const updateValues = (id, values) => itemOf(id) && replaceItem(id, applyValues(itemOf(id), values));
  const updateProps = (id, props) => itemOf(id) && replaceItem(id, { ...itemOf(id), props });

  // Déplacer : sections entre elles, éléments entre frères d'un même conteneur.
  function moveNode(sectionId, node, target, after) {
    if (!node || !target || node === target || node.parent !== target.parent || node.k == null || target.k == null || !node.parent) return;
    replaceItem(sectionId, moveInItem(itemOf(sectionId), node.parent, node.k, target.k, after));
  }
  function moveSection(fromId, toId, after) {
    const from = indexOf(fromId);
    let to = indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    if (after) to += 1;
    if (from < to) to -= 1;
    run({ type: "reorder", sourceIndex: from, destinationIndex: to, destinationZone: ROOT_ZONE }, to);
  }
  function siblingsOf(sectionId, node) {
    const nodes = treeForItem(itemOf(sectionId));
    const path = pathTo(nodes, (n) => n === node || (node.key ? n.key === node.key : n.group && n.id === node.id)) ?? [];
    const parentNode = path.at(-2);
    return (parentNode ? parentNode.children : nodes).filter((n) => n.parent === node.parent && n.k != null);
  }
  function step(sectionId, node, dir) {
    const sibs = siblingsOf(sectionId, node);
    const i = sibs.findIndex((n) => (node.key ? n.key === node.key : n.id === node.id));
    const other = sibs[i + dir];
    if (other) moveNode(sectionId, sibs[i], other, dir > 0);
  }

  // Arrivée depuis le catalogue (« + Ajouter ») : ?section=<id> → la section
  // ajoutée est choisie et l'aperçu défile jusqu'à elle, dès qu'elle est là.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const target = params.get("section");
    if (!target) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      const doc = canvasFrame()?.contentDocument;
      if (doc?.querySelector(`[data-atl-id="${CSS.escape(target)}"]`)) {
        clearInterval(timer);
        choose({ sectionId: target });
        setTimeout(() => scrollCanvasTo(target), 300);
        params.delete("section");
        history.replaceState(null, "", `${location.pathname}?${params}`);
      } else if (tries > 60) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, []);

  // Menu ✨ IA du rail de gauche (outils de toute la page), et « Refaire avec
  // l'IA » d'une image : la fenêtre Retravailler, sur cette image seulement.
  useEffect(() => {
    // Un seul éditeur ouvre la fenêtre (deux exemplaires écoutent : fenêtres en double, 2026-11-27).
    const onPage = (e) => isMain() && setPageAi(e.detail);
    const onImage = () => {
      const cur = selRef.current;
      if (cur?.sectionId && cur.key) setAi({ sectionId: cur.sectionId, keys: [cur.key], tab: "images" });
      // Image hors d'un élément (fond de section…) : le Studio d'images
      // (la planche des images a été retirée le 2026-11-12).
      else window.dispatchEvent(new CustomEvent("atl-open-studio"));
    };
    // Depuis le stylet (2026-11-19) : section dessinée, onglet Design, le
    // croquis comme exemple à imiter.
    const onSection = (e) => {
      const id = e.detail?.sectionId;
      if (!id || !isMain()) return;
      choose({ sectionId: id }, { scroll: false });
      setAi({ sectionId: id, keys: null, tab: "design", reference: e.detail.image ?? null });
    };
    window.addEventListener("atl-ai-page", onPage);
    // Lot 3 (2026-11-27) : arrivée depuis « Créer la page mère » → l'outil s'ouvre seul.
    const q = new URLSearchParams(location.search);
    if (q.get("remplir") === "fondations") {
      q.delete("remplir");
      history.replaceState(history.state, "", `${location.pathname}?${q}${location.hash}`);
    }
    window.addEventListener("atl-ai-image", onImage);
    window.addEventListener("atl-ai-section", onSection);
    return () => {
      window.removeEventListener("atl-ai-page", onPage);
      window.removeEventListener("atl-ai-image", onImage);
      window.removeEventListener("atl-ai-section", onSection);
    };
  }, []);

  // Suppressions, toujours après confirmation.
  // Section : retirée de la page (Annuler / Historique pour revenir).
  const removeSection = (sectionId) => {
    const index = indexOf(sectionId);
    const item = content[index];
    if (!item) return;
    if (!confirm(`Supprimer la section « ${(byId[item.type]?.meta.label ?? item.type).split(" — ")[0]} » de la page ?`)) return;
    run({ type: "remove", index, zone: ROOT_ZONE }, null);
    setSel(null);
  };
  // Élément ou groupe d'une copie : masqué partout (display: none dans
  // atl_styles), comme « Masquer partout » du panneau de style, qui le fait
  // revenir. Le texte et l'image restent dans la page, au cas où.
  const removeNode = (sectionId, node) => {
    const item = itemOf(sectionId);
    if (!item || !node) return;
    if (node.ajout) {
      if (!confirm(`Supprimer « ${(node.label ?? node.name ?? "").slice(0, 50)} » ?`)) return;
      const list = item.props.atl_ajouts ?? [];
      const gone = list.find((a) => a.id === node.key);
      const ajouts = list.filter((a) => a.id !== node.key).map((a) => (a.apres === node.key ? { ...a, apres: gone?.apres ?? a.apres } : a));
      const styles = structuredClone(item.props.atl_styles ?? {});
      delete styles[node.key];
      updateProps(sectionId, { ...item.props, atl_ajouts: ajouts, atl_styles: styles });
      close();
      return;
    }
    const targets = node.group ? (node.gid ? [node.gid] : leavesOf(node.children).map((l) => l.key)) : [node.key];
    const what = node.group ? `le groupe « ${node.label} »` : `l'élément « ${(node.label ?? node.name ?? "").slice(0, 50)} »`;
    if (!confirm(`Supprimer ${what} ?\n\nIl est masqué sur tous les écrans ; pour le faire revenir : panneau de style, « Masquer partout ».`)) return;
    const styles = structuredClone(item.props.atl_styles ?? {});
    for (const t of targets) {
      styles[t] ??= {};
      styles[t].all ??= {};
      styles[t].all.base = { ...styles[t].all.base, display: "none" };
    }
    updateProps(sectionId, { ...item.props, atl_styles: styles });
    close();
  };

  // ---- Ajouter ou dupliquer un bloc dans une copie (2026-11-22) ----
  const nextAjoutId = (item) => `x${Math.max(0, ...(item.props.atl_ajouts ?? []).map((a) => Number(String(a.id).slice(1)) || 0)) + 1}`;
  function pushAjout(sectionId, a) {
    const item = itemOf(sectionId);
    if (!item) return;
    const full = { id: nextAjoutId(item), ...a };
    updateProps(sectionId, { ...item.props, atl_ajouts: [...(item.props.atl_ajouts ?? []), full] });
    setTimeout(() => setSel({ sectionId, key: full.id }), 250);
  }
  function duplicateNode(sectionId, node) {
    if (!node || node.group) return;
    const item = itemOf(sectionId);
    const src = node.ajout ? (item.props.atl_ajouts ?? []).find((a) => a.id === node.key) : null;
    if (src) return pushAjout(sectionId, { ...src, id: undefined, apres: node.key });
    pushAjout(sectionId, { type: "copie", modele: node.key, apres: node.key, text: node.text ?? null, image: node.image ?? null });
  }
  // Titre de niveau n dans la section (nom « Titre H2 »… relevé à l'import).
  const titleOfLevel = (leaves, n) => leaves.find((l) => !l.ajout && new RegExp(`^titre\\s*h${n}\\b`, "i").test(l.name ?? ""));
  function setTitleLevel(sectionId, key, n) {
    const item = itemOf(sectionId);
    if (!item) return;
    const leaves = leavesOf(treeForItem(item));
    const model = titleOfLevel(leaves, n);
    const ajouts = (item.props.atl_ajouts ?? []).map((a) => (a.id === key ? { ...a, niveau: n, modele: model?.key ?? null } : a));
    updateProps(sectionId, { ...item.props, atl_ajouts: ajouts });
  }
  async function addBlock(sectionId, node, type, niveau = null) {
    const item = itemOf(sectionId);
    if (!item || !node) return;
    const leaves = leavesOf(treeForItem(item)).filter((l) => !l.ajout);
    const after = node.group ? leavesOf(node.children).at(-1)?.key : node.key;
    if (!after) return;
    // Modèle : l'élément choisi s'il est du bon genre, sinon le premier de la
    // section qui l'est (même police, même taille, même couleur).
    const isTitle = (l) => /^titre/i.test(l.name ?? "") || l.type === "titre";
    const isPara = (l) => /^paragraphe/i.test(l.name ?? "") || (l.type === "texte" && plain(l.text).length > 40);
    const isImg = (l) => l.type === "image";
    const want = type === "titre" ? isTitle : type === "paragraphe" ? isPara : type === "image" ? isImg : null;
    // Image : seulement l'image choisie comme modèle (la première image d'une
    // section est souvent son fond, étiré derrière tout) ; sinon image simple.
    const model = type === "titre" && niveau ? titleOfLevel(leaves, niveau) ?? null : want ? (!node.group && want(node) ? node : type === "image" ? null : leaves.find(want)) : null;
    if (type === "video") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "video/mp4,video/webm,video/quicktime";
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        if (f.size > 70 * 1024 * 1024) return alert("Vidéo trop lourde (70 Mo au plus).");
        try {
          const dataUrl = await new Promise((ok, ko) => {
            const r = new FileReader();
            r.onload = () => ok(r.result);
            r.onerror = ko;
            r.readAsDataURL(f);
          });
          const res = await fetch(`/api/medias/${pageName}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, dataUrl }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok || !body.url) throw new Error(body.error ?? "Envoi refusé");
          pushAjout(sectionId, { type: "video", apres: after, video: body.url });
        } catch (e) {
          alert(`Vidéo non ajoutée : ${e.message}`);
        }
      };
      input.click();
      return;
    }
    pushAjout(sectionId, {
      type,
      apres: after,
      modele: model?.key ?? null,
      text: type === "titre" ? "Nouveau titre" : type === "paragraphe" ? "Nouveau paragraphe : écris ton texte ici." : null,
      image: null,
      ...(type === "titre" && niveau ? { niveau } : {}),
    });
  }

  // ---- Style d'un élément, d'un groupe ou de la section (2026-11-18) ----
  // Écrit dans atl_styles[cible].all.base (tous les écrans) ; valeur vide =
  // retour au style d'origine. Section : sa racine (« section ») et les
  // variables de police, que les textes de la copie suivent.
  function applyStyleDecl(sectionId, targets, decl, isSection) {
    const item = itemOf(sectionId);
    if (!item) return;
    const styles = structuredClone(item.props.atl_styles ?? {});
    const put = (t, d) => {
      styles[t] ??= {};
      styles[t].all ??= {};
      const base = { ...(styles[t].all.base ?? {}) };
      for (const [k, v] of Object.entries(d)) {
        if (v === "" || v == null) delete base[k];
        else base[k] = v;
      }
      styles[t].all.base = base;
    };
    for (const t of targets) {
      if (isSection && decl["font-family"] !== undefined) {
        // Pas de variable qui se référence elle-même (ignorée par le
        // navigateur) : « titres » = la police du texte suit celle des titres.
        const f = decl["font-family"];
        const vars = /--atl-font-heading/.test(f)
          ? { "--atl-font-body": "var(--atl-font-heading, inherit)", "--atl-font-heading": "" }
          : /--atl-font-body/.test(f)
            ? { "--atl-font-heading": "var(--atl-font-body, inherit)", "--atl-font-body": "" }
            : { "--atl-font-heading": "", "--atl-font-body": "" };
        put(t, { ...decl, ...vars });
      } else put(t, decl);
    }
    updateProps(sectionId, { ...item.props, atl_styles: styles });
  }
  function copyStyle(sectionId, node) {
    const item = itemOf(sectionId);
    const root = canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sectionId)}"]`);
    const el = node ? domOf(sectionId, node) : root?.querySelector(`.${CSS.escape(`atl-${item?.type}`)}`) ?? root;
    if (!el) return;
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    const props = node ? STYLE_COPY_PROPS : ["background-color", "background-image", "padding-top", "padding-bottom", "color"];
    const decl = {};
    for (const p of props) {
      const v = cs.getPropertyValue(p);
      if (!v || v === "none" || v === "normal" || v === "rgba(0, 0, 0, 0)" || /url\(/.test(v)) continue;
      decl[p] = p === "font-family" ? v.replace(/"/g, "'") : v;
    }
    writeStyleClip(decl);
  }
  function pasteStyle(sectionId, targets, isSection) {
    const clip = readStyleClip();
    if (!clip) return;
    if (isSection) {
      const base = clip.all?.base ?? {};
      const decl = Object.fromEntries(Object.entries(base).filter(([k]) => ["background-color", "background-image", "padding-top", "padding-bottom", "color"].includes(k)));
      return applyStyleDecl(sectionId, targets, decl, isSection);
    }
    // Élément : tout le style copié (écrans, survol…), ajouté à ses retouches.
    const item = itemOf(sectionId);
    if (!item) return;
    const styles = structuredClone(item.props.atl_styles ?? {});
    for (const t of targets) {
      styles[t] ??= {};
      for (const [dev, parts] of Object.entries(clip)) {
        styles[t][dev] ??= {};
        for (const [part, decl] of Object.entries(parts)) styles[t][dev][part] = { ...(styles[t][dev][part] ?? {}), ...decl };
      }
    }
    updateProps(sectionId, { ...item.props, atl_styles: styles });
  }

  const menuItems = (m) => {
    const index = indexOf(m.sectionId);
    const item = content[index];
    if (!item) return [];
    const node = nodeOf(m);
    const keys = node ? (node.group ? leavesOf(node.children).map((l) => l.key) : [node.key]) : null;
    const items = [{ label: "✨ Retravailler avec l'IA…", action: () => setAi({ sectionId: m.sectionId, keys, label: node?.group ? node.label : null }) }];
    // Style (2026-11-18) : copier / coller le style affiché, Couleurs…, Police…
    const targets = styleTargetsOf(item, node);
    items.push(
      { sep: true },
      { label: "Copier le style", action: () => copyStyle(m.sectionId, node) },
      { label: "Coller le style", disabled: !readStyleClip(), action: () => pasteStyle(m.sectionId, targets, !node) },
      { label: "Couleurs…", action: () => setStylePop({ kind: "couleurs", x: m.x, y: m.y, sectionId: m.sectionId, targets, isSection: !node }) },
      { label: "Police…", action: () => setStylePop({ kind: "police", x: m.x, y: m.y, sectionId: m.sectionId, targets, isSection: !node }) },
      { sep: true },
    );
    if (node) {
      const sibs = siblingsOf(m.sectionId, node);
      const i = sibs.findIndex((n) => (node.key ? n.key === node.key : n.id === node.id));
      items.push(
        { label: "Modifier", action: () => (choose({ sectionId: m.sectionId, key: node.key, group: node.group ? node.id : undefined, fromTree: true }), window.dispatchEvent(new CustomEvent("atl-rp-open"))) },
        { sep: true },
        { label: "Monter", disabled: i <= 0, action: () => step(m.sectionId, node, -1) },
        { label: "Descendre", disabled: i < 0 || i >= sibs.length - 1, action: () => step(m.sectionId, node, 1) },
        { sep: true },
        { label: node.group ? "Supprimer le groupe" : "Supprimer l'élément", danger: true, action: () => removeNode(m.sectionId, node) },
      );
    } else {
      items.push(
        { label: "Réglages de la section", action: () => (choose({ sectionId: m.sectionId }), window.dispatchEvent(new CustomEvent("atl-rp-open"))) },
        { sep: true },
        { label: "Monter", disabled: index === 0, action: () => run({ type: "reorder", sourceIndex: index, destinationIndex: index - 1, destinationZone: ROOT_ZONE }, index - 1) },
        { label: "Descendre", disabled: index === content.length - 1, action: () => run({ type: "reorder", sourceIndex: index, destinationIndex: index + 1, destinationZone: ROOT_ZONE }, index + 1) },
        { label: "Dupliquer", action: () => run({ type: "duplicate", sourceIndex: index, sourceZone: ROOT_ZONE }, index + 1) },
        { label: "Supprimer la section", danger: true, action: () => removeSection(m.sectionId) },
      );
    }
    return items;
  };

  // ---- Sélection multiple (Ctrl+clic) ----
  function toggleMulti(t) {
    if (!t.key && !t.group) return; // une section entière : pas en multiple
    const same = (a, b) => a.sectionId === b.sectionId && a.key === b.key && a.group === b.group;
    const cur = selRef.current;
    let list = multiRef.current.length ? multiRef.current : cur?.key || cur?.group ? [{ sectionId: cur.sectionId, key: cur.key, group: cur.group }] : [];
    list = list.some((x) => same(x, t)) ? list.filter((x) => !same(x, t)) : [...list, { sectionId: t.sectionId, key: t.key, group: t.group }];
    if (list.length < 2) {
      setMulti([]);
      if (list[0]) choose(list[0], { scroll: false });
      return;
    }
    finishEdit();
    selRef.current = null;
    setSel(null);
    setMulti(list);
  }
  const multiEntries = multi
    .map((m) => {
      const item = content[indexOf(m.sectionId)];
      const node = nodeOf(m);
      if (!item || !node) return null;
      const keys = node.group ? (node.gid ? [node.gid] : leavesOf(node.children).map((l) => l.key)) : [!isImageType(node.type) && node.lien ? node.lien : node.key];
      const kind = node.group ? "groupe" : isImageType(node.type) ? "image" : node.lien || node.type === "bouton" || node.type === "lien" ? "bouton" : "texte";
      const label = node.group ? node.label : node.name ?? (TYPE[node.type] ?? TYPE.texte).label;
      return { ...m, item, node, keys, kind, label, el: domOf(m.sectionId, node) };
    })
    .filter(Boolean);
  // Les éléments choisis : un contour violet dans l'aperçu.
  // (Relevé un peu après le rendu : l'aperçu redessine ses sections ensuite.)
  useEffect(() => {
    const marked = [];
    const paint = () => {
      for (const e of multiEntries) {
        const el = domOf(e.sectionId, e.node);
        if (!el || marked.some(([m]) => m === el)) continue;
        marked.push([el, el.style.outline, el.style.outlineOffset]);
        el.style.outline = "2px solid #4f46e5";
        el.style.outlineOffset = "2px";
      }
    };
    const timers = [0, 120, 500].map((ms) => setTimeout(paint, ms));
    return () => {
      timers.forEach(clearTimeout);
      marked.forEach(([el, o, oo]) => ((el.style.outline = o), (el.style.outlineOffset = oo)));
    };
  }, [multi, content]);
  // Échap vide la sélection multiple (aussi depuis l'aperçu).
  useEffect(() => {
    if (multi.length < 2) return;
    const onKey = (e) => e.key === "Escape" && setMulti([]);
    const win = canvasFrame()?.contentWindow;
    window.addEventListener("keydown", onKey);
    win?.addEventListener("keydown", onKey);
    return () => (window.removeEventListener("keydown", onKey), win?.removeEventListener("keydown", onKey));
  }, [multi.length > 1]);
  // Une seule étape d'historique pour toutes les sections touchées (Ctrl+Z).
  function patchMultiStyles(fn) {
    const { appState, dispatch } = getPuck();
    const bySection = new Map();
    for (const e of multiEntries) bySection.set(e.sectionId, [...(bySection.get(e.sectionId) ?? []), ...e.keys]);
    const next = appState.data.content.map((c) => {
      const keys = bySection.get(c.props.id);
      if (!keys) return c;
      const styles = structuredClone(c.props.atl_styles ?? {});
      fn(styles, keys);
      return { ...c, props: { ...c.props, atl_styles: styles } };
    });
    dispatch({ type: "setData", data: { ...appState.data, content: next }, recordHistory: true });
  }
  const setDisplay = (styles, keys, dev, value) => {
    for (const k of keys) {
      if (value) {
        styles[k] ??= {};
        styles[k][dev] ??= {};
        styles[k][dev].base = { ...styles[k][dev].base, display: value };
      } else if (styles[k]?.[dev]?.base) {
        delete styles[k][dev].base.display;
      }
    }
  };
  function multiHide() {
    const dev = currentDevice().value;
    const allHidden = multiEntries.every((e) => e.keys.every((k) => e.item.props.atl_styles?.[k]?.[dev]?.base?.display === "none"));
    patchMultiStyles((styles, keys) => setDisplay(styles, keys, dev, allHidden ? "" : "none"));
  }
  function multiDelete() {
    if (!confirm(`Supprimer ces ${multiEntries.length} éléments ?\n\nIls sont masqués sur tous les écrans ; Ctrl+Z les fait revenir.`)) return;
    patchMultiStyles((styles, keys) => setDisplay(styles, keys, "all", "none"));
    setMulti([]);
  }
  // Le panneau de style du premier élément, appliqué à tous : seules les
  // retouches faites ici sont recopiées (le reste de chaque style est gardé).
  function multiStyle(before, after) {
    patchMultiStyles((styles, keys) => {
      for (const k of keys) styles[k] = mergeStyleDiff(styles[k], before, after);
      for (const k of Object.keys(styles)) if (!styles[k] || !Object.keys(styles[k]).length) delete styles[k];
    });
  }

  const selNode = nodeOf(sel);
  const close = () => {
    finishEdit();
    setSel(null);
    getPuck().dispatch({ type: "setUi", ui: { itemSelector: null } });
  };

  // ---- Écrire directement dans la page ----
  // Le texte choisi devient modifiable dans l'aperçu ; Échap, un clic ailleurs
  // ou ✓ enregistre. Les raccourcis de Puck sont coupés pendant la frappe.
  function startEdit(target, point) {
    const node = nodeOf(target);
    const el = node && !node.group && !isImageType(node.type) ? domOf(target.sectionId, node) : null;
    if (!el) return;
    const doc = el.ownerDocument;
    const win = doc.defaultView;
    const before = el.innerHTML;
    el.contentEditable = "true";
    doc.documentElement.setAttribute("data-atl-editing", "");
    el.focus();
    const range = point && doc.caretRangeFromPoint?.(point.x, point.y);
    if (range) {
      const s = win.getSelection();
      s.removeAllRanges();
      s.addRange(range);
    }
    const keys = (e) => {
      if (!el.contains(e.target)) return;
      e.stopPropagation();
      if (e.key === "Escape") finishEdit();
    };
    const blur = () => setTimeout(() => editRef.current?.el === el && finishEdit(), 120);
    win.addEventListener("keydown", keys, true);
    el.addEventListener("blur", blur);
    editRef.current = { el, key: node.key, sectionId: target.sectionId, before, keys, blur, win };
    setEditing(true);
  }
  function finishEdit() {
    const ed = editRef.current;
    if (!ed) return;
    editRef.current = null;
    ed.win.removeEventListener("keydown", ed.keys, true);
    ed.el.removeEventListener("blur", ed.blur);
    ed.el.contentEditable = "false";
    ed.el.ownerDocument.documentElement.removeAttribute("data-atl-editing");
    const html = cleanHtml(ed.el.innerHTML);
    setEditing(false);
    if (html !== cleanHtml(ed.before)) updateValues(ed.sectionId, { [ed.key]: { text: html } });
  }
  function format(cmd) {
    const ed = editRef.current;
    if (!ed) return;
    if (cmd === "done") return finishEdit();
    ed.el.focus();
    if (cmd === "link") {
      const url = prompt("Lien (https://… ou /products/…) :");
      if (url) ed.el.ownerDocument.execCommand("createLink", false, url);
      return;
    }
    ed.el.ownerDocument.execCommand(cmd, false);
  }

  // ---- « ADN » de la page : une section ajoutée prend son style ----
  // Palette et polices du design.md de la page, plus un extrait du CSS d'une
  // partie copiée voisine (rayons, ombres, boutons, tailles) comme modèle.
  const withUndoBar = async (job) => {
    const r = await job;
    if (r?.old) setRebuilt({ list: [r], label: "Section retravaillée" });
    return r;
  };
  const adaptToPage = (sectionId) => withUndoBar(rebuildSectionWith(getPuck, sectionId, adaptInstructionFor(getPuck().appState.data, sectionId), null));
  const rebuildSection = (sectionId, instruction, reference) => withUndoBar(rebuildSectionWith(getPuck, sectionId, instruction, reference));

  return (
    <div className="atl-insp" ref={rootRef}>
      {/* Comme Whitelabeler : soit la structure de la page, soit les réglages
          de l'élément choisi, jamais les deux (un seul ascenseur). */}
      {multi.length > 1 && (
        <MultiPanel
          entries={multiEntries}
          onClear={() => setMulti([])}
          onRemove={(e) => toggleMulti(e)}
          onHide={multiHide}
          onDelete={multiDelete}
          onStyle={multiStyle}
          onAi={(sectionId, keys) => setAi({ sectionId, keys, tab: "textes", label: `${keys.length} éléments choisis` })}
        />
      )}
      {!sel && multi.length < 2 && <TreeView
        content={content}
        sel={sel}
        openSec={openSec}
        setOpenSec={setOpenSec}
        openGroups={openGroups}
        setOpenGroups={setOpenGroups}
        onChoose={(s) => choose({ ...s, fromTree: true })}
        onPage={() => (getPuck().dispatch({ type: "setUi", ui: { itemSelector: null } }), setSel({ page: true }))}
        onMenu={(m) => (choose({ sectionId: m.sectionId, key: m.key, group: m.group }, { scroll: false }), setMenu(m))}
        onMove={moveNode}
        onMoveSection={moveSection}
        treeRef={treeRef}
      />}
      <div className="atl-insp__detail">
        {sel?.page && (
          <div className="atl-insp__panel">
            <PanelHead onBack={close} title="Réglages de la page" sub="Titre, type de page, page d'achat liée" />
            <BrandSheet root={getPuck().appState.data.root?.props ?? {}} onChange={patchRoot} />
            <div className="atl-insp__puck">{children}</div>
          </div>
        )}
        {sel?.sectionId && !sel.key && !sel.group && content[indexOf(sel.sectionId)] &&
          (byId[content[indexOf(sel.sectionId)].type]?.meta.arbre ? (
            <CopySectionSettings
              key={sel.sectionId}
              item={content[indexOf(sel.sectionId)]}
              onBack={close}
              onChange={(props) => updateProps(sel.sectionId, props)}
              onAiTexts={() => setAi({ sectionId: sel.sectionId, keys: null })}
              onAiDesign={(prompt) => setAi({ sectionId: sel.sectionId, keys: null, tab: "design", prompt })}
              onValues={(values) => updateValues(sel.sectionId, values)}
              onOpen={(key) => setSel({ sectionId: sel.sectionId, key })}
              onMoveNode={(child, dir) => step(sel.sectionId, child, dir)}
              onDelete={() => removeSection(sel.sectionId)}
            />
          ) : (
            <SectionSettings
              item={content[indexOf(sel.sectionId)]}
              onBack={close}
              onAi={() => setAi({ sectionId: sel.sectionId, keys: null })}
              onAiDesign={(prompt) => setAi({ sectionId: sel.sectionId, keys: null, tab: "design", prompt })}
              onChange={(props) => updateProps(sel.sectionId, props)}
              onDelete={() => removeSection(sel.sectionId)}
            />
          ))}
        {sel?.key && content[indexOf(sel.sectionId)] && (
          <ElementSettings
            item={content[indexOf(sel.sectionId)]}
            elementKey={sel.key}
            onBack={close}
            onAi={() => setAi({ sectionId: sel.sectionId, keys: [sel.key] })}
            onChange={(values) => updateValues(sel.sectionId, values)}
            onChangeProps={(props) => updateProps(sel.sectionId, props)}
            onDelete={() => removeNode(sel.sectionId, selNode)}
          />
        )}
        {sel?.group && selNode?.run && (
          <TextRunSettings
            key={selNode.id}
            item={content[indexOf(sel.sectionId)]}
            node={selNode}
            onBack={close}
            onAi={() => setAi({ sectionId: sel.sectionId, keys: selNode.children.map((l) => l.key), label: "Texte" })}
            onChange={(values) => updateValues(sel.sectionId, values)}
            onChangeProps={(props) => updateProps(sel.sectionId, props)}
            onDelete={() => removeNode(sel.sectionId, selNode)}
          />
        )}
        {sel?.group && selNode && !selNode.run && (
          <div className="atl-insp__panel">
            <PanelHead
              onBack={close}
              title={`${GROUP_ICON[selNode.kind] ?? "▤"} ${selNode.label}`}
              sub={`${leavesOf(selNode.children).length} élément(s)`}
              onAi={() => setAi({ sectionId: sel.sectionId, keys: leavesOf(selNode.children).map((l) => l.key), label: selNode.label })}
              onDelete={() => removeNode(sel.sectionId, selNode)}
            />
            <div className="atl-insp__moves">
              <button type="button" onClick={() => step(sel.sectionId, selNode, -1)}>
                ↑ Monter
              </button>
              <button type="button" onClick={() => step(sel.sectionId, selNode, 1)}>
                ↓ Descendre
              </button>
            </div>
            {selNode.gid ? (
              <StyleEditor
                key={selNode.gid}
                kind="groupe"
                targets={[selNode.gid]}
                props={content[indexOf(sel.sectionId)].props}
                onChangeProps={(props) => updateProps(sel.sectionId, props)}
                el={domOf(sel.sectionId, selNode)}
              />
            ) : (
              <p className="atl-insp__hint">Cette colonne n'a pas de conteneur propre : règle ses éléments un par un, ou la section entière.</p>
            )}
            <GroupContents
              node={selNode}
              onChange={(values) => updateValues(sel.sectionId, values)}
              onOpen={(key) => setSel({ sectionId: sel.sectionId, key })}
              onMove={(child, dir) => step(sel.sectionId, child, dir)}
            />
            <p className="atl-insp__hint">Glisse les lignes de l'arbre pour changer l'ordre. Clic droit pour l'IA sur tout le groupe.</p>
          </div>
        )}
        {/* Barre « Demander une modification » retirée le 2026-11-16 (demande de
            l'utilisateur) : l'IA s'ouvre par le clic droit ou le bouton ✨ IA. */}
      </div>
      {!sel?.page && <div style={{ display: "none" }}>{children}</div>}
      {sel?.sectionId && !selNode && !editing && isMain() && itemOf(sel.sectionId) && (
        <SectionResizer
          sectionId={sel.sectionId}
          type={itemOf(sel.sectionId).type}
          minHeight={itemOf(sel.sectionId).props.atl_styles?.section?.all?.base?.["min-height"] ?? null}
          onCommit={(r) => {
            const item = itemOf(sel.sectionId);
            updateProps(sel.sectionId, { ...item.props, atl_styles: withSectionHeight(item.props.atl_styles, r) });
          }}
        />
      )}
      {sel?.sectionId && selNode && !selNode.run && (selNode.key || selNode.gid) && !editing && isMain() && itemOf(sel.sectionId) && (
        <ElementFrame key={`${sel.sectionId}:${selNode.key ?? selNode.gid}`} sectionId={sel.sectionId} node={selNode} onCommit={(decl) => applyStyleDecl(sel.sectionId, [selNode.key ?? selNode.gid], decl, false)} />
      )}
      {sel?.sectionId && isMain() && (
        <CanvasToolbar
          sel={sel}
          node={selNode}
          label={selNode ? (selNode.run ? "Paragraphes" : selNode.group ? selNode.label : selNode.name ?? (TYPE[selNode.type] ?? TYPE.texte).label) : "Section"}
          editing={editing}
          onFormat={format}
          onParent={() => {
            const path = pathTo(treeForItem(itemOf(sel.sectionId)), sameNode(sel)) ?? [];
            const parent = path.at(-2);
            choose(parent ? { sectionId: sel.sectionId, group: parent.id } : { sectionId: sel.sectionId });
          }}
          onUp={() => (selNode ? step(sel.sectionId, selNode, -1) : moveSection(sel.sectionId, content[indexOf(sel.sectionId) - 1]?.props.id, false))}
          onDown={() => (selNode ? step(sel.sectionId, selNode, 1) : moveSection(sel.sectionId, content[indexOf(sel.sectionId) + 1]?.props.id, true))}
          onAddSection={() => window.dispatchEvent(new CustomEvent("atl-add-section", { detail: { index: indexOf(sel.sectionId) + 1 } }))}
          onEdit={() => startEdit(sel)}
          onMoveSection={moveSection}
          onDragNode={
            selNode && selNode.k != null && selNode.parent && siblingsOf(sel.sectionId, selNode).length > 1
              ? (e) => startNodeDrag(e, sel.sectionId, selNode, siblingsOf(sel.sectionId, selNode), moveNode)
              : null
          }
          onAi={() => setAi({ sectionId: sel.sectionId, keys: selNode ? (selNode.group ? leavesOf(selNode.children).map((l) => l.key) : [selNode.key]) : null, label: selNode?.group ? selNode.label : null })}
          onDuplicate={selNode && !selNode.group && !selNode.run && byId[itemOf(sel.sectionId)?.type]?.meta.arbre ? () => duplicateNode(sel.sectionId, selNode) : null}
          onAddBlock={selNode && !selNode.run && byId[itemOf(sel.sectionId)?.type]?.meta.arbre ? (t, n) => addBlock(sel.sectionId, selNode, t, n) : null}
          onLevel={selNode?.ajout ? (n) => setTitleLevel(sel.sectionId, selNode.key, n) : null}
          onHide={() => {
            if (selNode?.ajout) {
              const st = itemOf(sel.sectionId).props.atl_styles?.[selNode.key]?.all?.base ?? {};
              applyStyleDecl(sel.sectionId, [selNode.key], { display: st.display === "none" ? "" : "none" }, false);
              return;
            }
            const block = (normalizeProps(byId[itemOf(sel.sectionId).type], itemOf(sel.sectionId).props).blocks_element ?? []).find((b) => b.slot === sel.key);
            const d = parseStyle(block?.style);
            d.display = /none/.test(d.display ?? "") ? "" : "none";
            updateValues(sel.sectionId, { [sel.key]: { style: writeStyle(d) } });
          }}
        />
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu)} onClose={() => setMenu(null)} />}
      {stylePop && itemOf(stylePop.sectionId) && (
        <StylePop
          pop={stylePop}
          item={itemOf(stylePop.sectionId)}
          design={designById[getPuck().appState.data.root?.props?.design]}
          onWrite={(decl) => applyStyleDecl(stylePop.sectionId, stylePop.targets, decl, stylePop.isSection)}
          onClose={() => setStylePop(null)}
        />
      )}
      {ai && content[indexOf(ai.sectionId)] && (
        <AiDialog
          target={ai}
          item={content[indexOf(ai.sectionId)]}
          onClose={() => setAi(null)}
          onApply={(values) => updateValues(ai.sectionId, values)}
          root={getPuck().appState.data.root?.props ?? {}}
          // Design : toujours la section entière qui est redessinée ; pour un
          // élément ou un groupe, la consigne ne vise que cette partie.
          onRebuild={(instruction, reference) => {
            if (!ai.keys) return rebuildSection(ai.sectionId, instruction, reference);
            const part = aiTargets(content[indexOf(ai.sectionId)], ai.keys)
              .texts.map((t) => String(t.text ?? "").replace(/<[^>]+>/g, " ").trim())
              .filter(Boolean)
              .slice(0, 3)
              .join(" / ")
              .slice(0, 200);
            const which = `« ${ai.label ?? "élément choisi"} »${part ? ` (celle qui contient : ${part})` : ""}`;
            return rebuildSection(ai.sectionId, `Ne change QUE la partie ${which} ; tout le reste de la section reste identique. Consigne : ${instruction}`, reference);
          }}
          onAdapt={!ai.keys ? () => adaptToPage(ai.sectionId) : null}
          onUndo={(r) => undoReplacements(getPuck, [r])}
        />
      )}
      {pageAi && (
        <PageAiDialog
          tool={pageAi}
          content={content}
          root={getPuck().appState.data.root?.props ?? {}}
          onApplyMany={(map) => {
            // Propositions acceptées : une seule étape d'historique (Ctrl+Z).
            const { appState, dispatch } = getPuck();
            // « @props » (2026-12-01) : réglages de la section elle-même (ex. ancre « offre »).
            const poser = (c, v) => {
              const { "@props": pp, ...vals } = v;
              const n = applyValues(c, vals);
              return pp ? { ...n, props: { ...n.props, ...pp } } : n;
            };
            const next = appState.data.content.map((c) => (map[c.props.id] ? poser(c, map[c.props.id]) : c));
            dispatch({ type: "setData", data: { ...appState.data, content: next }, recordHistory: true });
          }}
          onRoot={patchRoot}
          onAdaptAll={async (onStep) => {
            const data = getPuck().appState.data;
            const replacements = [];
            for (const [i, item] of data.content.entries()) {
              onStep(`Section ${i + 1} / ${data.content.length}…`);
              replacements.push(await rebuildSectionWith(getPuck, item.props.id, adaptInstructionFor(data, item.props.id), null, { reload: false }));
            }
            onStep("Mise en place…");
            await applyReplacements(getPuck, replacements);
            setRebuilt({ list: replacements, label: "Page adaptée" });
            return replacements;
          }}
          onUndoAll={(replacements) => undoReplacements(getPuck, replacements)}
          onClose={() => setPageAi(null)}
        />
      )}
      {rebuilt &&
        createPortal(
          <div className="atl-undobar" role="status">
            <span>✓ {rebuilt.label}, déjà dans la page (enregistrement automatique).</span>
            <button type="button" onClick={() => (undoReplacements(getPuck, rebuilt.list), setRebuilt(null))}>
              ↶ Revenir à avant
            </button>
            <button type="button" className="atl-undobar__x" onClick={() => setRebuilt(null)} aria-label="Fermer">
              ×
            </button>
          </div>,
          document.body,
        )}
      {/* « + Ajouter une section » entre les sections de l'aperçu. */}
      {isMain() && <CanvasInsertChips content={content} />}
      {/* Modale d'ajout, ouverte par la barre flottante ou un espace entre sections. */}
      {isMain() && <AddSectionButton variant="hidden" />}
    </div>
  );
}

// ---- « + Ajouter une section » entre les sections (comme les éditeurs visuels) ----
// Un sillon discret sur chaque joint entre sections : au survol, une pastille
// « + » ; un clic ouvre la modale d'ajout, qui insère à cet emplacement exact.
function CanvasInsertChips({ content }) {
  const [chips, setChips] = useState([]);
  useEffect(() => {
    let raf;
    const tick = () => {
      const frame = canvasFrame();
      const next = [];
      const doc = frame?.contentDocument;
      if (frame && doc) {
        const fr = frame.getBoundingClientRect();
        const scale = fr.width / frame.offsetWidth || 1;
        // Joint au-dessus de chaque section (sauf la première) + un en fin de page.
        content.forEach((item, i) => {
          if (i === 0) return;
          const el = doc.querySelector(`[data-atl-id="${CSS.escape(item.props.id)}"]`);
          if (!el) return;
          const r = el.getBoundingClientRect();
          const top = fr.top + r.top * scale;
          if (top > fr.top + 40 && top < fr.bottom - 8) {
            next.push({ key: `j${item.props.id}`, index: i, top: Math.round(top), left: Math.round(fr.left + r.left * scale), width: Math.max(120, Math.round(r.width * scale)) });
          }
        });
        const last = content[content.length - 1];
        const lastEl = last && doc.querySelector(`[data-atl-id="${CSS.escape(last.props.id)}"]`);
        if (lastEl) {
          const r = lastEl.getBoundingClientRect();
          const top = fr.top + r.bottom * scale;
          if (top > fr.top + 40 && top < fr.bottom - 8) {
            next.push({ key: "j-fin", index: content.length, top: Math.round(top), left: Math.round(fr.left + r.left * scale), width: Math.max(120, Math.round(r.width * scale)) });
          }
        }
      }
      setChips((c) => (JSON.stringify(c) === JSON.stringify(next) ? c : next));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [content]);
  return createPortal(
    <>
      {chips.map((c) => (
        <div
          key={c.key}
          className="atl-chip"
          style={{ top: c.top, left: c.left, width: c.width }}
          onClick={() => window.dispatchEvent(new CustomEvent("atl-add-section", { detail: { index: c.index } }))}
        >
          <span className="atl-chip__line" />
          <span className="atl-chip__btn" title="Ajouter une section ici">
            ＋<em>Ajouter une section</em>
          </span>
        </div>
      ))}
    </>,
    document.body,
  );
}

// ---- L'arbre ----
const dragState = { current: null };

function TreeView({ content, sel, openSec, setOpenSec, openGroups, setOpenGroups, onChoose, onPage, onMenu, onMove, onMoveSection, treeRef }) {
  const [hint, setHint] = useState(null);
  const dropSide = (e) => (e.clientY - e.currentTarget.getBoundingClientRect().top > e.currentTarget.offsetHeight / 2 ? "after" : "before");
  return (
    <div className="atl-insp__tree" ref={treeRef}>
      <div className="atl-insp__head">
        <b>Page</b>
        <small>{content.length} section(s) · glisser pour déplacer · clic droit pour l'IA</small>
      </div>
      <button type="button" className={`atl-insp__row atl-insp__row--page${sel?.page ? " is-chosen" : ""}`} onClick={onPage}>
        <span className="atl-insp__ico">⚙</span>
        <span className="atl-insp__name">Réglages de la page</span>
      </button>
      {content.map((item) => {
        const section = byId[item.type];
        if (!section) return null;
        const id = item.props.id;
        const isOpen = openSec[id];
        const nodes = isOpen ? treeForItem(item) : null;
        // Nom de la section seulement, sans le site d'où elle vient (2026-11-16).
        const name = (section.meta.label ?? section.id).split(" — ")[0];
        const chosen = sel?.sectionId === id && !sel.key && !sel.group;
        const h = hint?.id === `sec:${id}` ? ` is-drop-${hint.side}` : "";
        return (
          <div key={id} className={`atl-insp__sec${sel?.sectionId === id ? " is-sel" : ""}`}>
            <div
              className={`atl-insp__row atl-insp__row--sec${chosen ? " is-chosen" : ""}${h}`}
              draggable
              onDragStart={(e) => ((dragState.current = { section: id }), (e.dataTransfer.effectAllowed = "move"))}
              onDragOver={(e) => {
                if (!dragState.current?.section) return;
                e.preventDefault();
                setHint({ id: `sec:${id}`, side: dropSide(e) });
              }}
              onDragLeave={() => setHint(null)}
              onDrop={(e) => {
                e.preventDefault();
                const d = dragState.current;
                setHint(null);
                if (d?.section) onMoveSection(d.section, id, dropSide(e) === "after");
              }}
              onContextMenu={(e) => (e.preventDefault(), onMenu({ x: e.clientX, y: e.clientY, sectionId: id }))}
            >
              <button type="button" className="atl-insp__chev" onClick={() => setOpenSec({ ...openSec, [id]: !isOpen })} aria-label={isOpen ? "Replier" : "Déplier"}>
                {isOpen ? "▾" : "▸"}
              </button>
              <span className="atl-insp__ico">▦</span>
              <button type="button" className="atl-insp__name" onClick={() => onChoose({ sectionId: id })} title={`${name} — ${familyOf(section).label}`}>
                {name}
              </button>
              <button type="button" className="atl-insp__ai" title="Actions" onClick={(e) => onMenu({ x: e.clientX, y: e.clientY, sectionId: id })}>
                ⋯
              </button>
            </div>
            {isOpen && (
              <Nodes
                nodes={nodes}
                sectionId={id}
                depth={1}
                sel={sel}
                openGroups={openGroups}
                setOpenGroups={setOpenGroups}
                onChoose={onChoose}
                onMenu={onMenu}
                onMove={onMove}
                hint={hint}
                setHint={setHint}
                dropSide={dropSide}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function Nodes({ nodes, sectionId, depth, sel, openGroups, setOpenGroups, onChoose, onMenu, onMove, hint, setHint, dropSide }) {
  const movable = (n) => n.k != null && n.parent;
  const dragProps = (n, rowId) => ({
    draggable: movable(n),
    onDragStart: (e) => {
      e.stopPropagation();
      dragState.current = { sectionId, node: n };
      e.dataTransfer.effectAllowed = "move";
    },
    onDragOver: (e) => {
      const d = dragState.current;
      if (!d?.node || d.sectionId !== sectionId || d.node.parent !== n.parent || !movable(n)) return;
      e.preventDefault();
      e.stopPropagation();
      setHint({ id: rowId, side: dropSide(e) });
    },
    onDragLeave: () => setHint(null),
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      const d = dragState.current;
      setHint(null);
      if (d?.node && d.sectionId === sectionId) onMove(sectionId, d.node, n, dropSide(e) === "after");
    },
  });
  return nodes.map((n, i) => {
    // Texte de plusieurs paragraphes : une seule ligne, comme un élément.
    if (n.run) {
      const chosen = sel?.sectionId === sectionId && sel.group === n.id;
      return (
        <div
          key={n.id}
          className={`atl-insp__row atl-insp__row--leaf${chosen ? " is-chosen" : ""}`}
          style={{ paddingLeft: 22 + depth * 14 }}
          onContextMenu={(e) => (e.preventDefault(), onMenu({ x: e.clientX, y: e.clientY, sectionId, group: n.id }))}
        >
          <span className="atl-insp__ico atl-insp__ico--texte">¶</span>
          <button type="button" className="atl-insp__name" onClick={() => onChoose({ sectionId, group: n.id })} title={n.label}>
            {n.label}
          </button>
        </div>
      );
    }
    if (n.group) {
      const gkey = `${sectionId}/${n.id}`;
      const isOpen = openGroups[gkey] ?? depth <= 1;
      const keys = leavesOf(n.children).map((l) => l.key);
      const rowId = `g:${gkey}`;
      const chosen = sel?.sectionId === sectionId && sel.group === n.id;
      // Dossier parent de l'élément choisi : il reste éclairé (plus clair).
      const onPath = !chosen && sel?.sectionId === sectionId && Boolean(pathTo(n.children, sameNode(sel)));
      return (
        <div key={n.id}>
          <div
            className={`atl-insp__row${chosen ? " is-chosen" : ""}${onPath ? " is-on-path" : ""}${hint?.id === rowId ? ` is-drop-${hint.side}` : ""}`}
            style={{ paddingLeft: 8 + depth * 14 }}
            {...dragProps(n, rowId)}
            onContextMenu={(e) => (e.preventDefault(), onMenu({ x: e.clientX, y: e.clientY, sectionId, group: n.id }))}
          >
            <button type="button" className="atl-insp__chev" onClick={() => setOpenGroups({ ...openGroups, [gkey]: !isOpen })}>
              {isOpen ? "▾" : "▸"}
            </button>
            <span className="atl-insp__ico">{GROUP_ICON[n.kind] ?? "▤"}</span>
            <button type="button" className="atl-insp__name atl-insp__name--group" onClick={() => onChoose({ sectionId, group: n.id })}>
              {n.label} <small>{keys.length}</small>
            </button>
            {movable(n) && <span className="atl-insp__grip">⋮⋮</span>}
          </div>
          {isOpen && (
            <Nodes
              nodes={n.children}
              sectionId={sectionId}
              depth={depth + 1}
              sel={sel}
              openGroups={openGroups}
              setOpenGroups={setOpenGroups}
              onChoose={onChoose}
              onMenu={onMenu}
              onMove={onMove}
              hint={hint}
              setHint={setHint}
              dropSide={dropSide}
            />
          )}
        </div>
      );
    }
    const t = TYPE[n.type] ?? TYPE.texte;
    const rowId = `l:${sectionId}/${n.key}`;
    const chosen = sel?.sectionId === sectionId && sel.key === n.key;
    return (
      <div
        key={n.key}
        className={`atl-insp__row atl-insp__row--leaf${chosen ? " is-chosen" : ""}${hint?.id === rowId ? ` is-drop-${hint.side}` : ""}`}
        style={{ paddingLeft: 22 + depth * 14 }}
        {...dragProps(n, rowId)}
        onContextMenu={(e) => (e.preventDefault(), onMenu({ x: e.clientX, y: e.clientY, sectionId, key: n.key }))}
      >
        {n.image && isImageType(n.type) ? <img className="atl-insp__thumb" src={n.image} alt="" /> : <span className={`atl-insp__ico atl-insp__ico--${n.type}`}>{t.icon}</span>}
        <button type="button" className="atl-insp__name" onClick={() => onChoose({ sectionId, key: n.key })} title={`${n.name ?? t.label} : ${n.label}`}>
          <small className="atl-insp__kind">{n.name ?? t.label}</small>
          {n.label || t.label}
        </button>
        {movable(n) && <span className="atl-insp__grip">⋮⋮</span>}
      </div>
    );
  });
}

// ---- Réglages ----
function FieldList({ settings, meta, blockType, values, onChange, namePrefix = "" }) {
  const fields = fieldsFor(settings, { meta, blockType });
  return Object.entries(fields).map(([id, field]) => {
    const Render = field.render;
    if (!Render) return null;
    return (
      <div className="atl-insp__field" key={id}>
        <Render field={field} name={`${namePrefix}${id}`} id={id} value={values[id]} onChange={(v) => onChange({ ...values, [id]: v })} />
      </div>
    );
  });
}

// onDelete : bouton 🗑 (section, élément, groupe) ; la confirmation est
// demandée par l'action elle-même.
// Recopie dans `target` ce qui a changé entre `before` et `after`
// ({ écran: { partie: { propriété: valeur } } }).
function mergeStyleDiff(target, before = {}, after = {}) {
  const out = structuredClone(target ?? {});
  const devs = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const dev of devs) {
    const parts = new Set([...Object.keys(before?.[dev] ?? {}), ...Object.keys(after?.[dev] ?? {})]);
    for (const part of parts) {
      const b = before?.[dev]?.[part] ?? {};
      const a = after?.[dev]?.[part] ?? {};
      for (const p of new Set([...Object.keys(b), ...Object.keys(a)])) {
        if (a[p] === b[p]) continue;
        if (a[p] == null || a[p] === "") {
          delete out[dev]?.[part]?.[p];
        } else {
          out[dev] ??= {};
          out[dev][part] ??= {};
          out[dev][part][p] = a[p];
        }
      }
      if (out[dev]?.[part] && !Object.keys(out[dev][part]).length) delete out[dev][part];
    }
    if (out[dev] && !Object.keys(out[dev]).length) delete out[dev];
  }
  return out;
}

// Panneau de la sélection multiple : la liste, Masquer, Supprimer, et le
// panneau de style (celui du premier élément, appliqué à tous).
function MultiPanel({ entries, onClear, onRemove, onHide, onDelete, onStyle, onAi = null }) {
  if (!entries.length) return null;
  const first = entries[0];
  const kinds = new Set(entries.map((e) => e.kind));
  // Textes et boutons mêlés : la typographie leur est commune.
  const kind = kinds.size === 1 ? first.kind : [...kinds].every((k) => k === "texte" || k === "bouton") ? "texte" : "groupe";
  const own = structuredClone(first.item.props.atl_styles?.[first.keys[0]] ?? {});
  const synth = { atl_styles: { __multi: own } };
  const where = currentDevice().where;
  return (
    <div className="atl-insp__panel atl-multi">
      <PanelHead onBack={onClear} title={`${entries.length} éléments choisis`} sub="Ctrl+clic pour en ajouter ou en retirer" onDelete={onDelete} />
      <ul className="atl-multi__list">
        {entries.map((e) => (
          <li key={`${e.sectionId}/${e.key ?? e.group}`}>
            <span>{String(e.label ?? "").slice(0, 40)}</span>
            <button type="button" onClick={() => onRemove(e)} title="Retirer de la sélection" aria-label="Retirer de la sélection">
              ×
            </button>
          </li>
        ))}
      </ul>
      {onAi && new Set(entries.map((e) => e.sectionId)).size === 1 && (
        <button type="button" className="atl-insp__aibtn atl-multi__ai" onClick={() => onAi(first.sectionId, [...new Set(entries.flatMap((e) => e.keys))])} title="Seulement les éléments choisis, pas toute la section">
          ✨ Retravailler ces {entries.length} éléments avec l'IA
        </button>
      )}
      <button type="button" className="atl-multi__hide" onClick={onHide}>
        Masquer / afficher {where}
      </button>
      <StyleEditor
        key={entries.map((e) => `${e.sectionId}/${e.keys.join("+")}`).join(",")}
        kind={kind}
        targets={["__multi"]}
        props={synth}
        el={first.el}
        onChangeProps={(next) => onStyle(own, next.atl_styles?.__multi ?? {})}
      />
    </div>
  );
}

// Rôle visuel d'un élément pour la charte (lot 2, 2026-11-17) : deviné
// d'après son nom et sa taille, corrigeable ici. Si la page suit une charte,
// la section est recalculée tout de suite.
function RoleSelect({ item, leaf, props, onChangeProps }) {
  const getPuck = useGetPuck();
  const doc = canvasFrame()?.contentDocument;
  const auto = autoRole(leaf, measureIn(doc, item.props.id)(leaf.key), byId[item.type]?.meta?.family);
  const own = props.atl_roles?.[leaf.key] ?? "";
  const change = (value) => {
    const roles = { ...(props.atl_roles ?? {}) };
    if (value) roles[leaf.key] = value;
    else delete roles[leaf.key];
    const next = { ...props, atl_roles: roles };
    const ch = getPuck().appState.data.root?.props?.charte;
    const design = ch && designById[ch.design];
    if (design) {
      const { charte } = charteForItem({ ...item, props: next }, byId[item.type], design, ch, measureIn(doc, item.props.id));
      if (charte) next.atl_charte = charte;
      else delete next.atl_charte;
    }
    onChangeProps(next);
  };
  return (
    <label className="atl-insp__field atl-role">
      <span className="atl-rte__label">Rôle visuel (charte)</span>
      <select value={own} onChange={(e) => change(e.target.value)}>
        <option value="">Automatique : {auto ? roleLabel(auto) : "aucun"}</option>
        {ROLES_VISUELS.map((r) => (
          <option key={r.id} value={r.id}>
            {r.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function PanelHead({ onBack, title, sub, onAi, onDelete, saveItem }) {
  return (
    <div className="atl-insp__bar">
      <button type="button" className="atl-insp__back" onClick={onBack} title="Revenir à la page">
        ←
      </button>
      <div className="atl-insp__bartitle">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </div>
      {saveItem && <SaveSectionMenu item={saveItem} />}
      {onAi && (
        <button type="button" className="atl-insp__aibtn" onClick={onAi} title="Retravailler avec l'IA">
          ✨ IA
        </button>
      )}
      {onDelete && (
        <button type="button" className="atl-insp__delete" onClick={onDelete} title="Supprimer">
          🗑
        </button>
      )}
      <button
        type="button"
        className="atl-insp__collapse"
        title="Ranger le panneau (Échap)"
        onClick={() => window.dispatchEvent(new CustomEvent("atl-close-editor"))}
      >
        →
      </button>
    </div>
  );
}

// Anatomie (2026-12-01) : rôle trouvé par l'IA, preuve exigée, ce qui vient du
// concurrent ; « Corriger » change le nom ou le rôle (enregistré pour le template).
const PREUVE_NOM = { avis: "avis clients réels", etude: "une étude", expert: "un expert", presse: "des mentions presse", chiffres: "des chiffres vérifiés", "avant-apres": "des avant / après", certification: "une certification", origine: "l'origine des ingrédients" };
function AnatomieSection({ section }) {
  const a = section.meta?.anatomie;
  const [edit, setEdit] = useState(null);
  const [, refaire] = useState(0);
  if (!a) return null;
  async function enregistrer() {
    try {
      const r = await fetch(`/api/anatomie/${a.template}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ n: a.n, nom: edit.nom, role: edit.role, role2: edit.role2 || null }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      // Affichage tout de suite ; le serveur prévient aussi les autres onglets.
      const [, variante] = String(section.meta.label ?? "").split(" — ");
      section.meta.label = `${b.section.nom}${variante ? ` — ${variante}` : ""}`;
      section.meta.anatomie = { ...a, nom: b.section.nom, role: b.section.role, role2: b.section.role2, corrige: true };
      setEdit(null);
      refaire((x) => x + 1);
    } catch (e) {
      alert(`Correction impossible : ${e.message}`);
    }
  }
  if (edit)
    return (
      <div className="atl-anat is-edit">
        <label>
          Nom
          <input value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} />
        </label>
        <label>
          Rôle
          <select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
            {FAMILIES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          2e rôle
          <select value={edit.role2 ?? ""} onChange={(e) => setEdit({ ...edit, role2: e.target.value })}>
            <option value="">—</option>
            {FAMILIES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <div className="atl-anat__btns">
          <button type="button" onClick={() => setEdit(null)}>
            Annuler
          </button>
          <button type="button" className="is-main" onClick={enregistrer}>
            Enregistrer
          </button>
        </div>
      </div>
    );
  const lab = (id) => FAMILIES.find((f) => f.id === id)?.label ?? id;
  return (
    <div className="atl-anat">
      <p>
        <b>Rôle :</b> {lab(a.role)}
        {a.role2 ? ` + ${lab(a.role2)}` : ""} {a.corrige ? <small>(corrigé)</small> : <small>(trouvé par l'IA)</small>}
      </p>
      {a.preuve && a.preuve !== "aucune" && (
        <p>
          <b>Exige :</b> {PREUVE_NOM[a.preuve] ?? a.preuve}
        </p>
      )}
      {a.concurrent?.length > 0 && (
        <p className="atl-anat__conc">
          <b>À retirer (concurrent) :</b> {a.concurrent.join(" · ")}
        </p>
      )}
      <button type="button" className="atl-anat__fix" onClick={() => setEdit({ nom: a.nom, role: a.role, role2: a.role2 ?? "" })}>
        ✎ Corriger le nom ou le rôle
      </button>
    </div>
  );
}

function SectionSettings({ item, onBack, onAi, onAiDesign, onChange, onDelete }) {
  const [busy, setBusy] = useState(false);
  if (!item) return null;
  const section = byId[item.type];
  if (!section) return null; // section en cours de chargement (retravail IA)
  const props = normalizeProps(section, item.props);
  const [name, variant] = (section.meta.label ?? section.id).split(" — ");
  const hasSettings = editableSettings(section.schema.settings).length > 0;
  return (
    <div className="atl-insp__panel">
      <PanelHead onBack={onBack} title={name} sub={familyOf(section).label} onAi={onAi} onDelete={onDelete} saveItem={item} />
      <AnatomieSection section={section} />
      <div className="atl-insp__thumbbox">
        <Thumb section={section} />
      </div>
      {/* Fond et marges : pour toute section (rendu dans engine/render.js). */}
      <div className="atl-style">
        <p className="atl-style__title">Fond de la section</p>
        <div className="atl-style__row">
          <span>Couleur</span>
          <span className="atl-style__color">
            <input type="color" value={props.fond_section || "#ffffff"} onChange={(e) => onChange({ ...props, fond_section: e.target.value })} />
            <code>{props.fond_section || "d'origine"}</code>
            {props.fond_section && (
              <button type="button" onClick={() => onChange({ ...props, fond_section: "" })}>
                ↺
              </button>
            )}
          </span>
        </div>
        <div className="atl-style__two">
          {[
            ["marge_haut", "Marge haut"],
            ["marge_bas", "Marge bas"],
          ].map(([id, label]) => (
            <label key={id}>
              <span>{label}</span>
              <span className="atl-style__px">
                <input type="number" min="0" max="400" value={props[id] ?? ""} placeholder="—" onChange={(e) => onChange({ ...props, [id]: e.target.value })} />
                px
              </span>
            </label>
          ))}
        </div>
      </div>
      <CarrouselPanel section={section} props={props} el={canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(item.props.id)}"]`)} onChange={onChange} onAiDesign={onAiDesign} />
      <StyleEditor
        key={item.props.id}
        kind="section"
        targets={["section"]}
        props={props}
        onChangeProps={onChange}
        el={canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(item.props.id)}"] [class^="atl-"]`)}
      />
      {hasSettings ? (
        <FieldList settings={section.schema.settings} meta={section.meta} values={props} onChange={onChange} />
      ) : (
        <p className="atl-insp__empty">Cette section n'a pas de réglage général : ouvre ses éléments dans l'arbre.</p>
      )}
      <button type="button" className="atl-aibtn-wide" onClick={onAi}>
        ✨ Retravailler avec l'IA…
        <small>Textes, images ou design de la section</small>
      </button>
    </div>
  );
}

// Contenu d'un groupe, modifiable sur place (comme la liste « Blocks » de
// Whitelabeler) : une FAQ montre une carte par question (question + réponse,
// ↑ ↓) ; tout autre groupe, ses éléments avec leur nom. Le texte est modifié
// en texte simple ; la mise en forme se règle dans l'éditeur de l'élément.
function GroupContents({ node, onChange, onOpen, onMove }) {
  const setText = (leaf, value) => onChange({ [leaf.key]: { text: value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>") } });
  const Field = ({ leaf, rows }) =>
    isImageType(leaf.type) ? (
      <button type="button" className="atl-gc__img" onClick={() => onOpen(leaf.key)} title="Ouvrir l'image">
        {leaf.image ? <img src={leaf.image} alt="" /> : <span>{leaf.name}</span>}
      </button>
    ) : rows > 1 ? (
      <textarea rows={rows} defaultValue={plain(leaf.text)} onBlur={(e) => e.target.value !== plain(leaf.text) && setText(leaf, e.target.value)} />
    ) : (
      <input defaultValue={plain(leaf.text)} onBlur={(e) => e.target.value !== plain(leaf.text) && setText(leaf, e.target.value)} />
    );
  const Label = ({ leaf }) => (
    <button type="button" className="atl-gc__label" onClick={() => onOpen(leaf.key)} title="Ouvrir l'élément (style, IA…)">
      {leaf.name ?? TYPE[leaf.type]?.label}
    </button>
  );

  if (node.kind === "faq") {
    const items = node.children.filter((c) => c.group);
    return (
      <div className="atl-gc">
        <p className="atl-gc__title">Questions ({items.length})</p>
        {items.map((q, i) => {
          const leaves = leavesOf(q.children);
          const question = leaves.find((l) => l.name === "Question") ?? leaves[0];
          const answers = leaves.filter((l) => l !== question);
          return (
            <div key={q.id ?? i} className="atl-gc__card">
              <div className="atl-gc__head">
                <b>{q.label}</b>
                <span>
                  <button type="button" disabled={i === 0} onClick={() => onMove(q, -1)} title="Monter">
                    ↑
                  </button>
                  <button type="button" disabled={i === items.length - 1} onClick={() => onMove(q, 1)} title="Descendre">
                    ↓
                  </button>
                </span>
              </div>
              {question && <Field leaf={question} rows={1} />}
              {answers.map((a) => (
                <Field key={a.key} leaf={a} rows={3} />
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  const leaves = leavesOf(node.children);
  return (
    <div className="atl-gc">
      <p className="atl-gc__title">Contenu ({leaves.length})</p>
      {leaves.slice(0, 40).map((leaf) => (
        <div key={leaf.key} className="atl-gc__row">
          <Label leaf={leaf} />
          <Field leaf={leaf} rows={plain(leaf.text).length > 70 ? 3 : 1} />
        </div>
      ))}
      {leaves.length > 40 && <p className="atl-insp__hint">… et {leaves.length - 40} autres : ouvre les sous-groupes dans l'arbre.</p>}
    </div>
  );
}

function ElementSettings({ item, elementKey, onBack, onAi, onChange, onChangeProps, onDelete }) {
  if (!item) return null;
  const section = byId[item.type];
  if (!section) return null; // section en cours de chargement (retravail IA)
  const props = normalizeProps(section, item.props);
  const [sectionName] = (section.meta.label ?? section.id).split(" — ");
  if (section.meta.arbre) {
    const leaf = leavesOf(treeForItem(item)).find((l) => l.key === elementKey);
    const block = (props.blocks_element ?? []).find((b) => b.slot === elementKey);
    if (!leaf || !block) return <PanelHead onBack={onBack} title="Élément introuvable" onAi={onAi} />;
    const t = TYPE[leaf.type] ?? TYPE.texte;
    const set = (patch) => onChange({ [elementKey]: patch });
    // Lien ou bouton : son propre emplacement de lien si la copie en a un (« l12 »),
    // sinon l'élément lui-même quand c'est le lien.
    const linkSlot = leaf.lien ?? (leaf.type === "bouton" || leaf.type === "lien" ? elementKey : null);
    const linkBlock = linkSlot ? (props.blocks_element ?? []).find((b) => b.slot === linkSlot) : null;
    const isButton = Boolean(leaf.lien) || leaf.type === "bouton" || leaf.type === "lien" || /Lien|Bouton|CTA/.test(leaf.name ?? "");
    const blockDefs = section.schema.blocks[0].settings;
    const fields = fieldsFor(blockDefs, { meta: section.meta, blockType: "element" });
    const F = (id, patchKey = id) => {
      const field = fields[id];
      const Render = field?.render;
      return Render ? (
        <div className="atl-insp__field">
          <Render field={field} name={`blocks_element[0].${id}`} id={id} value={block[id]} onChange={(v) => (patchKey === "text" ? set({ text: v }) : patchKey === "image" ? set({ image: v }) : onChange({ [elementKey]: { [patchKey]: v } }))} />
        </div>
      ) : null;
    };
    return (
      <div className="atl-insp__panel">
        <PanelHead onBack={onBack} title={isImageType(leaf.type) && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(block.image ?? "") ? "▶ Vidéo (à la place de l’image)" : `${t.icon} ${leaf.name ?? t.label}${leaf.size ? ` ${leaf.size}` : ""}`} sub={sectionName} onAi={onAi} onDelete={onDelete} />
        {isImageType(leaf.type) ? (
          <>
            {F("image", "image")}
            {F("text", "text")}
          </>
        ) : (
          <>
            <div className="atl-insp__field">
              <span className="atl-rte__label">{t.label}</span>
              <RichText value={block.text} onChange={(v) => set({ text: v })} />
            </div>
            {linkBlock && <LinkField block={linkBlock} onChange={(link) => onChangeLink(onChangeProps, props, linkBlock.slot, link)} />}
            <RoleSelect item={item} leaf={leaf} props={props} onChangeProps={onChangeProps} />
            <p className="atl-insp__hint">Double-clic sur le texte dans la page pour l'écrire directement.</p>
          </>
        )}
        <StyleEditor
          key={elementKey}
          kind={isImageType(leaf.type) ? "image" : isButton ? "bouton" : "texte"}
          targets={[!isImageType(leaf.type) && leaf.lien ? leaf.lien : elementKey]}
          props={props}
          onChangeProps={onChangeProps}
          el={domOf(item.props.id, leaf)}
          legacy={block.style}
          onResetLegacy={() => onChange({ [elementKey]: { style: "" } })}
        />
        <p className="atl-insp__hint">Clic droit sur un élément (ici ou dans l'aperçu) pour le retravailler avec l'IA.</p>
      </div>
    );
  }
  // Bloc d'une section du catalogue : tous ses réglages.
  const [type, i] = elementKey.split(":");
  const block = section.schema.blocks.find((b) => b.type === type);
  const list = props[blocksKey(type)] ?? [];
  const values = list[Number(i)] ?? {};
  const removeBlock = () => confirm("Supprimer ce bloc ?") && (onChangeProps({ ...props, [blocksKey(type)]: list.filter((_, j) => j !== Number(i)) }), onBack());
  return (
    <div className="atl-insp__panel">
      <PanelHead onBack={onBack} title={`${block?.name ?? "Bloc"} ${Number(i) + 1}`} sub={sectionName} onAi={onAi} onDelete={removeBlock} />
      <FieldList
        settings={block?.settings}
        meta={section.meta}
        blockType={type}
        values={values}
        namePrefix={`${blocksKey(type)}[${i}].`}
        onChange={(v) => onChangeProps({ ...props, [blocksKey(type)]: list.map((b, j) => (j === Number(i) ? v : b)) })}
      />
      <button
        type="button"
        className="atl-insp__remove"
        onClick={removeBlock}
      >
        Supprimer le bloc
      </button>
    </div>
  );
}

// Texte de plusieurs paragraphes : une seule zone (une ligne vide sépare les
// paragraphes) ; le style choisi s'applique à tous.
function TextRunSettings({ item, node, onBack, onAi, onChange, onChangeProps, onDelete }) {
  if (!item) return null;
  const section = byId[item.type];
  if (!section) return null; // section en cours de chargement (retravail IA)
  const props = normalizeProps(section, item.props);
  const [sectionName] = (section.meta.label ?? section.id).split(" — ");
  const leaves = node.children;
  const first = (props.blocks_element ?? []).find((b) => b.slot === leaves[0].key);
  return (
    <div className="atl-insp__panel">
      <PanelHead onBack={onBack} title="¶ Texte" sub={`${sectionName} · ${leaves.length} paragraphes`} onAi={onAi} onDelete={onDelete} />
      <div className="atl-insp__field">
        <span className="atl-rte__label">Texte</span>
        <RichText value={runHtml(leaves)} onChange={(v) => onChange(splitRun(v, leaves))} />
        <p className="atl-insp__hint">Une ligne vide sépare deux paragraphes. Double-clic dans la page pour écrire directement.</p>
      </div>
      {first && (
        <StyleEditor
          key={node.id}
          kind="texte"
          targets={leaves.map((l) => l.key)}
          props={props}
          onChangeProps={onChangeProps}
          el={domOf(item.props.id, leaves[0])}
          legacy={first.style}
          onResetLegacy={() => onChange(Object.fromEntries(leaves.map((l) => [l.key, { style: "" }])))}
        />
      )}
    </div>
  );
}

function onChangeLink(onChangeProps, props, slot, link) {
  onChangeProps({ ...props, blocks_element: (props.blocks_element ?? []).map((b) => (b.slot === slot ? { ...b, link } : b)) });
}

// Lien d'un bouton : adresse libre, ancre d'une section (#offre), ou ajout
// direct au panier d'une variante de la boutique (/cart/add?id=…).
function LinkField({ block, onChange }) {
  const [products, setProducts] = useState(null);
  const load = () =>
    products ??
    fetch("/api/shopify/products")
      .then((r) => (r.ok ? r.json() : []))
      .then((c) => setProducts(c.produits ?? []))
      .catch(() => setProducts([]));
  const variants = (products ?? []).flatMap((p) => (p.variants ?? []).map((v) => ({ id: String(v.id).split("/").pop(), label: p.variants.length > 1 ? `${p.title} — ${v.title}` : p.title })));
  return (
    <div className="atl-insp__field atl-insp__link">
      <label>
        <span>Lien</span>
        <input value={block.link ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="https://…, /products/… ou #ancre" />
      </label>
      <select value="" onFocus={load} onMouseDown={load} onChange={(e) => e.target.value && onChange(`/cart/add?id=${e.target.value}&quantity=1`)}>
        <option value="">🛒 Ajouter au panier…</option>
        {products === null && <option disabled>Chargement des produits…</option>}
        {products?.length === 0 && <option disabled>Aucun produit (synchronise la boutique)</option>}
        {variants.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ---- Menu du clic droit ----
// ---- Copier / coller le style, Couleurs…, Police… (clic droit, 2026-11-18) ----
const STYLE_COPY_PROPS = [
  "color", "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing", "text-transform", "text-align",
  "background-color", "border-radius", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-style", "border-color",
  "box-shadow", "padding-top", "padding-right", "padding-bottom", "padding-left",
];
// Même presse-papiers que le panneau de style, rangé sous la même forme
// ({ all: { base: {…} } }) et lu par engine/frame.js (2026-12-01).
const readStyleClip = readStyleClipboard;
function writeStyleClip(decl) {
  try {
    localStorage.setItem(STYLE_CLIP_KEY, JSON.stringify({ all: { base: decl } }));
  } catch {}
}
// Cibles de style d'un nœud : l'élément, le conteneur du groupe, ou chaque
// élément d'un groupe sans conteneur ; sans nœud, la section entière.
function styleTargetsOf(item, node) {
  if (!node) return ["section"];
  if (node.key) return [node.key];
  if (node.gid) return [node.gid];
  return leavesOf(node.children ?? []).map((l) => l.key).filter(Boolean);
}
const spopHex = (c) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c ?? "");
  if (!m) return /^#[0-9a-f]{6}$/i.test(c ?? "") ? c : "#000000";
  return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
};

function StylePop({ pop, item, design, onWrite, onClose }) {
  const ref = useRef(null);
  const base = pop.targets.length ? item.props.atl_styles?.[pop.targets[0]]?.all?.base ?? {} : {};
  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && onClose();
    const esc = (e) => e.key === "Escape" && onClose();
    const shut = () => onClose();
    // L'aperçu est un autre document : un clic, la molette ou Échap dedans
    // ferment aussi la fenêtre (comme le menu du clic droit).
    const frames = [...document.querySelectorAll("iframe")].map((f) => f.contentWindow).filter(Boolean);
    const timer = setTimeout(() => {
      window.addEventListener("mousedown", close);
      frames.forEach((w) => {
        w.addEventListener("mousedown", shut);
        w.addEventListener("wheel", shut, { passive: true });
        w.addEventListener("keydown", esc);
      });
    }, 0);
    window.addEventListener("keydown", esc);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      frames.forEach((w) => {
        w.removeEventListener("mousedown", shut);
        w.removeEventListener("wheel", shut);
        w.removeEventListener("keydown", esc);
      });
    };
  }, []);
  const left = Math.min(pop.x, window.innerWidth - 300);
  const top = Math.min(pop.y, window.innerHeight - (pop.kind === "police" ? 360 : 300));
  const swatches = [...new Set([...Object.values(design?.tokens?.couleurs ?? {}), "#ffffff", "#000000", "#111827", "#f5f5f4"].filter((c) => /^#[0-9a-f]{3,8}$/i.test(c)))].slice(0, 12);
  const colorRow = (label, prop) => (
    <div className="atl-spop__row">
      <span>{label}</span>
      <div className="atl-spop__swatches">
        {swatches.map((c) => (
          <button key={c} type="button" style={{ background: c }} className={base[prop] === c ? "is-on" : ""} title={c} onClick={() => onWrite({ [prop]: c })} />
        ))}
        <input type="color" value={spopHex(base[prop])} onChange={(e) => onWrite({ [prop]: e.target.value })} title="Autre couleur" />
        <button type="button" className="atl-spop__reset" onClick={() => onWrite({ [prop]: "" })} title="Couleur d'origine">
          ↺
        </button>
      </div>
    </div>
  );
  const px = (v) => (v ? String(parseFloat(v)) : "");
  return createPortal(
    <div ref={ref} className="atl-spop" style={{ left, top }} onMouseDown={(e) => e.stopPropagation()}>
      <header>
        <b>{pop.kind === "couleurs" ? "Couleurs" : "Police"}</b>
        <span>{pop.isSection ? "toute la section" : pop.targets.length > 1 ? `${pop.targets.length} éléments` : "cet élément"}</span>
        <button type="button" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      {pop.kind === "couleurs" ? (
        <>
          {!pop.isSection && colorRow("Texte", "color")}
          {colorRow(pop.isSection ? "Fond de la section" : "Fond", "background-color")}
          {!pop.isSection && colorRow("Bordure", "border-color")}
          {pop.isSection && colorRow("Texte (par défaut)", "color")}
        </>
      ) : (
        <>
          <label className="atl-spop__row">
            <span>Police</span>
            <select value={base["font-family"] ?? ""} onChange={(e) => onWrite({ "font-family": e.target.value })}>
              <option value="">D'origine</option>
              <option value="var(--atl-font-heading, inherit)">Police des titres de la page</option>
              <option value="var(--atl-font-body, inherit)">Police du texte de la page</option>
            </select>
          </label>
          {!pop.isSection && (
            <>
              <label className="atl-spop__row">
                <span>Taille</span>
                <span className="atl-spop__inline">
                  <input type="number" min="8" max="200" value={px(base["font-size"])} placeholder="—" onChange={(e) => onWrite({ "font-size": e.target.value ? `${e.target.value}px` : "" })} /> px
                </span>
              </label>
              <div className="atl-spop__row">
                <span>Graisse</span>
                <div className="atl-spop__seg">
                  {[["", "Orig."], ["400", "Normal"], ["600", "Semi"], ["700", "Gras"], ["800", "Très gras"]].map(([v, l]) => (
                    <button key={l} type="button" className={(base["font-weight"] ?? "") === v ? "is-on" : ""} onClick={() => onWrite({ "font-weight": v })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <label className="atl-spop__row">
                <span>Interligne</span>
                <input type="number" step="0.05" min="0.8" max="3" value={base["line-height"] ?? ""} placeholder="—" onChange={(e) => onWrite({ "line-height": e.target.value })} />
              </label>
              <label className="atl-spop__row">
                <span>Espacement</span>
                <span className="atl-spop__inline">
                  <input type="number" step="0.5" min="-5" max="20" value={px(base["letter-spacing"])} placeholder="—" onChange={(e) => onWrite({ "letter-spacing": e.target.value ? `${e.target.value}px` : "" })} /> px
                </span>
              </label>
              <div className="atl-spop__row">
                <span>Casse</span>
                <div className="atl-spop__seg">
                  {[["", "Orig."], ["none", "Normale"], ["uppercase", "MAJUSCULES"]].map(([v, l]) => (
                    <button key={l} type="button" className={(base["text-transform"] ?? "") === v ? "is-on" : ""} onClick={() => onWrite({ "text-transform": v })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="atl-spop__row">
                <span>Alignement</span>
                <div className="atl-spop__seg">
                  {[["", "Orig."], ["left", "Gauche"], ["center", "Centre"], ["right", "Droite"]].map(([v, l]) => (
                    <button key={l} type="button" className={(base["text-align"] ?? "") === v ? "is-on" : ""} onClick={() => onWrite({ "text-align": v })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
          <p className="atl-spop__hint">Les polices de la page se choisissent dans Palette.</p>
        </>
      )}
    </div>,
    document.body,
  );
}

function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && onClose();
    const esc = (e) => e.key === "Escape" && onClose();
    const shut = () => onClose();
    // L'aperçu est un autre document : un clic, un défilement ou une touche
    // dedans ferment aussi le menu.
    const frames = [...document.querySelectorAll("iframe")].map((f) => f.contentWindow).filter(Boolean);
    const timer = setTimeout(() => {
      window.addEventListener("mousedown", close);
      frames.forEach((w) => {
        w.addEventListener("mousedown", shut);
        w.addEventListener("wheel", shut, { passive: true });
        w.addEventListener("keydown", esc);
      });
    }, 0);
    window.addEventListener("keydown", esc);
    window.addEventListener("blur", shut);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("blur", shut);
      frames.forEach((w) => {
        w.removeEventListener("mousedown", shut);
        w.removeEventListener("wheel", shut);
        w.removeEventListener("keydown", esc);
      });
    };
  }, []);
  // zoom: sur .atl-ctx dilate aussi les coordonnées inline : on divise par la
  // compensation de zoom (voir App.jsx) pour que le menu reste sous la souris.
  const uiZoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--atl-ui-zoom")) || 1;
  // Une action ne part qu'une fois (appui, puis « click » éventuel).
  const fired = useRef(false);
  const fire = (it) => {
    if (fired.current || it.disabled) return;
    fired.current = true;
    onClose();
    try {
      it.action();
    } catch (err) {
      console.error("Action du menu contextuel:", err);
    }
  };
  const left = Math.min(x / uiZoom, innerWidth / uiZoom - 240);
  const top = Math.min(y / uiZoom, innerHeight / uiZoom - 40 * items.length - 20);
  return createPortal(
    <div className="atl-ctx" ref={ref} style={{ left, top }} role="menu">
      {items.map((it, i) =>
        it.sep ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            className={it.danger ? "is-danger" : ""}
            // L'action part dès l'appui (bouton gauche) : entre l'appui et le
            // relâchement, l'éditeur peut redessiner le menu (la page perd le
            // focus, la sélection change) et le navigateur annule alors le
            // « click ». onClick reste pour le clavier (Entrée).
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              fire(it);
            }}
            onClick={() => fire(it)}
          >
            {it.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}


// Réponse d'une demande à l'IA (2026-11-18) : erreur dans { error } même en
// 200 (réponse longue commencée par le serveur), et message clair si la
// réponse n'est pas du JSON (page d'erreur de Cloudflare, coupure…).
async function iaJson(res) {
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    const why = {
      413: "image ou demande trop lourde",
      502: "serveur indisponible (redémarrage ?)",
      503: "serveur indisponible",
      504: "délai dépassé",
      520: "réponse coupée par le serveur",
      522: "serveur injoignable",
      524: "le serveur a mis plus de 100 s à répondre",
    }[res.status];
    if (/cloudflare/i.test(text) || why) throw new Error(`Cloudflare a répondu à la place du serveur (erreur ${res.status}${why ? ` : ${why}` : ""}). Réessaie dans un instant.`);
    throw new Error(`Réponse inattendue du serveur (erreur ${res.status}). Recharge la page (F5) puis réessaie.`);
  }
  if (!res.ok || body?.error) throw new Error(body?.error ?? `Erreur ${res.status}`);
  return body;
}

// ---- Retravailler avec l'IA ----
// Actions rapides par onglet (2026-11-18) : un clic ajoute la consigne.
const QUICK = {
  design: [
    "Réduire la hauteur de la section",
    "Supprimer les espaces vides",
    "Plus d'espace entre les éléments",
    "Adapter les polices au reste de la page",
    "Agrandir le titre",
    "Changer l'arrière-plan (couleur du style)",
    "Fond clair",
    "Fond sombre",
    "Centrer le contenu",
    "Image à gauche, texte à droite",
    "Texte à gauche, image à droite",
    "Mettre en 2 colonnes",
    "Boutons plus visibles",
    "Coins arrondis et ombres douces",
    "Plus moderne et épuré",
    "Mieux lisible sur mobile",
  ],
  images: [
    "Mettre mon produit à la place",
    "Fond blanc, photo studio",
    "Photo lifestyle (produit en situation)",
    "Une personne qui utilise le produit",
    "Gros plan sur le produit",
    "Plus lumineuse",
    "Ambiance chaleureuse",
    "Plus de contraste",
    "Retirer le texte de l'image",
    "Retirer le logo de l'autre marque",
    "Aux couleurs de ma marque",
  ],
  textes: ["Plus court", "Plus percutant", "Plus émotionnel", "Adapter à mon produit", "Plus clair et simple", "Ajouter un chiffre ou une preuve (sans inventer)", "Traduire en français", "Traduire en anglais"],
};
const REFS_KEY = "atl-ia-references";

// Trois onglets : Textes, Images, Design (section entière seulement :
// redessiner, nettoyer, adapter au style de la page).
function AiDialog({ target, item, onClose, onApply, root, onRebuild, onAdapt, onUndo }) {
  const { texts, images, vides = [] } = useMemo(() => aiTargets(item, target.keys), [item, target.keys]);
  const nbImages = images.length + vides.length;
  const [prompt, setPrompt] = useState(target.prompt ?? "");
  // Design en premier et par défaut (2026-11-18, onglet le plus utilisé).
  // Un élément image choisi (même vide) : onglet Images d'office (2026-11-23).
  const [tab, setTab] = useState(target.tab ?? (target.keys && !texts.length && nbImages ? "images" : onRebuild ? "design" : texts.length ? "textes" : nbImages ? "images" : "design"));
  const doTexts = tab === "textes";
  // Titres par Claude : le texte choisi, ou le titre principal de la section.
  const titreCible = texts.length === 1 ? texts[0] : texts.find((t) => /h1|h2|titre|title|heading/i.test(t.role ?? "")) ?? null;
  // Sous-titre lié au titre (2026-12-17) : Claude propose les deux ensemble, un clic pose les deux.
  const sousTitre = useMemo(() => {
    if (!titreCible) return null;
    const ok = (t) => t && t.id !== titreCible.id && !/bouton|button|cta|lien|link/i.test(t.role ?? "") && plain(t.text).length >= 25 && plain(t.text).length <= 400;
    if (texts.length === 2) return texts.find((t) => t.id !== titreCible.id && ok(t)) ?? null;
    const tous = aiTargets(item, null).texts;
    const i = tous.findIndex((t) => t.id === titreCible.id);
    return i >= 0 && ok(tous[i + 1]) ? tous[i + 1] : null;
  }, [item, titreCible?.id, texts.length]);
  const doImages = tab === "images";
  const [designRef, setDesignRef] = useState(target.reference ?? null);
  const [refs, setRefs] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(REFS_KEY) ?? "[]");
    } catch {
      return [];
    }
  });
  const [state, setState] = useState(null);
  // Croquis du stylet (2026-11-18) : proposés comme images de référence,
  // ceux qui touchent cette section d'abord.
  const [croquis, setCroquis] = useState([]);
  const [usedCroquis, setUsedCroquis] = useState([]);
  useEffect(() => {
    croquisFor(item.props.id).then(setCroquis);
  }, [item.props.id]);
  async function removeCroquis(c) {
    await fetch(`/api/croquis/${encodeURIComponent(pageName)}/${encodeURIComponent(c.fichier)}`, { method: "DELETE" }).catch(() => {});
    setCroquis((list) => list.filter((x) => x.url !== c.url));
  }
  async function useCroquis(c) {
    const data = await dataUrlOf(c.url);
    if (tab === "design") setDesignRef(data);
    else setRefs((r) => [...r, data].slice(0, 6));
    setUsedCroquis((u) => [...u, c.url]);
  }
  const section = byId[item.type];
  if (!section) return null;
  const [sectionName] = (section.meta.label ?? section.id).split(" — ");
  const what = target.keys?.length === 1 ? "cet élément" : target.label ? `« ${target.label} »` : `la section « ${sectionName} »`;

  useEffect(() => {
    try {
      sessionStorage.setItem(REFS_KEY, JSON.stringify(refs));
    } catch {
      // stockage plein ou bloqué : les références restent pour cette fenêtre
    }
  }, [refs]);

  // Références prises dans les médias du projet (2026-12-25) : { adresse: image }.
  const [mediasOuverts, setMediasOuverts] = useState(null); // "refs" ou "design"
  const [refsMedias, setRefsMedias] = useState({});
  const mediasChoisis = Object.keys(refsMedias).filter((u) => refs.includes(refsMedias[u]));
  async function prendreMedia(url) {
    if (mediasChoisis.includes(url)) return setRefs((r) => r.filter((x) => x !== refsMedias[url]));
    if (mediasOuverts === "refs" && refs.length >= 6) return alert("6 photos de référence au maximum : retires-en une d'abord.");
    const data = await dataUrlOf(url).catch(() => null);
    if (!data?.startsWith("data:image/")) return alert("Cette image n'a pas pu être lue. Choisis-en une autre.");
    if (mediasOuverts === "design") return setDesignRef(data), setMediasOuverts(null);
    setRefsMedias((m) => ({ ...m, [url]: data }));
    setRefs((r) => (r.includes(data) ? r : [...r, data].slice(0, 6)));
  }

  async function addFiles(files) {
    const read = (f) => new Promise((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.readAsDataURL(f);
    });
    const added = [];
    for (const f of files) if (f.type.startsWith("image/")) added.push(await read(f));
    setRefs((r) => [...r, ...added].slice(0, 6));
  }

  // Onglet Design : la section est redessinée et posée dans la page, sans
  // rechargement ; « Revenir à avant » ou Ctrl+Z l'annulent (2026-11-16).
  async function design(kind) {
    setState({ busy: true, step: "Section en cours de redessin (30 à 90 s)…" });
    try {
      const r = kind === "adapter" ? await onAdapt() : await onRebuild(kind === "nettoyer" ? "Remets de l'ordre dans cette section : alignements, espacements et tailles cohérents et réguliers, sans changer les textes ni les images." : prompt.trim() || "Redessine cette section comme sur l'image de référence, en gardant ses textes et ses images.", designRef);
      setState({ rebuilt: r ?? true });
    } catch (e) {
      setState({ error: e.message });
    }
  }

  async function launch() {
    if (tab === "design") return design("redessiner");
    if (!prompt.trim() && !(doImages && vides.length && !images.length)) return setState({ error: "Écris ce que tu veux changer." });
    setState({ busy: true, step: "" });
    let propTextes = null;
    try {
      if (doTexts && texts.length) {
        setState({ busy: true, step: `Textes : ${texts.length} en cours…` });
        const res = await fetch("/api/ia/textes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page: pageName, savoir: !/tradui|translat/i.test(prompt), items: texts, regles: !/tradui|translat/i.test(prompt), prompt: /tradui|translat/i.test(prompt) ? prompt : `${prompt}
${consigneLangue(root)}`, contexte: { marque: root.marque ?? "", produit: root.produit ?? "", profil: root.profil ?? "", infosProduit: String(root.infos ?? "").slice(0, 8000), typeDePage: root.pageType ?? "" }, references: refs }),
        });
        const body = await iaJson(res);
        // Lot 5 (2026-12-18) : proposé avant d'entrer dans la page (avant/après à cocher).
        propTextes = body.items.filter((x) => texts.some((t) => t.id === x.id)).map((x) => ({ id: x.id, avant: texts.find((t) => t.id === x.id)?.text ?? "", apres: x.text, ok: true }));
      }
      if (doImages && images.length) {
        for (const [i, img] of images.entries()) {
          setState({ busy: true, step: `Images : ${i + 1} / ${images.length}…` });
          const [w, h] = (img.size ?? "").split("×").map(Number);
          const res = await fetch("/api/ia/image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ page: pageName, source: img.src, prompt, references: refs, width: w, height: h }),
          });
          const body = await iaJson(res);
          onApply({ [img.key]: { image: body.url } });
        }
      }
      if (doImages && vides.length) {
        for (const [i, v] of vides.entries()) {
          setState({ busy: true, step: `Image à créer : ${i + 1} / ${vides.length} (20 à 60 s)…` });
          const [w, h] = (v.size ?? "").split("×").map(Number);
          const res = await fetch("/api/ia/canvas-image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ page: pageName, prompt: [prompt.trim(), v.consigne && `Image attendue dans ce cadre : ${v.consigne}`].filter(Boolean).join("\n"), produit: root.produit ?? "", description: String(root.infos ?? "").slice(0, 1500), references: refs, width: w || undefined, height: h || undefined }),
          });
          const body = await iaJson(res);
          onApply({ [v.key]: { image: body.url } });
        }
      }
      if (propTextes?.length) setState({ textes: propTextes });
      else {
        setState({ done: true });
        setTimeout(onClose, 700);
      }
    } catch (e) {
      setState({ error: e.message });
    }
  }

  return createPortal(
    <div className="atl-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && !state?.busy && onClose()}>
      <div className="atl-modal__panel atl-aidlg">
        <header className="atl-modal__head">
          <h2>✨ Retravailler avec l'IA</h2>
          <button type="button" className="atl-modal__close" onClick={onClose} aria-label="Fermer" disabled={state?.busy}>
            ×
          </button>
        </header>
        <div className="atl-aidlg__body">
          <p className="atl-aidlg__target">
            Sur {what} : {texts.length} texte(s), {nbImages} image(s){vides.length ? ` (dont ${vides.length} à créer d'après la consigne du cadre)` : ""}.
          </p>
          {/* Boutons à côté des onglets (2026-11-18) : visibles sans défiler. */}
          <div className="atl-aidlg__tabrow">
          <div className="atl-tabs2 atl-aidlg__tabs">
            {[
              ["design", "Design", Boolean(onRebuild)],
              ["textes", `Textes (${texts.length})`, texts.length > 0],
              ["images", `Images (${nbImages})`, nbImages > 0],
            ].map(([id, label, ok]) => (
              <button key={id} type="button" className={tab === id ? "is-on" : ""} disabled={!ok || state?.busy} onClick={() => (setTab(id), setState(null))}>
                {label}
              </button>
            ))}
          </div>
          <div className="atl-aidlg__actions">
            <button type="button" onClick={onClose} disabled={state?.busy}>
              Annuler
            </button>
            <button type="button" className="atl-newpage__create" disabled={state?.busy || (tab === "design" && !prompt.trim() && !designRef)} onClick={launch}>
              {state?.busy ? "En cours…" : tab === "design" ? "Redessiner" : tab === "images" ? "Refaire" : "Réécrire"}
            </button>
          </div>
          </div>
          <p className="atl-aidlg__how">
            {tab === "textes" && "Réécrit les textes choisis — gpt-5.4-mini, immédiat."}
            {tab === "images" && `Refait ${images.length > 1 ? `les ${images.length} images` : "l'image"} — gpt-image-2, ~30 s et quelques cents par image.`}
            {tab === "design" && "Redessine la section (disposition, tailles, espacements) en gardant ses textes et ses images — 30 à 90 s."}
          </p>
          <label className="atl-aidlg__prompt">
            <span>Ce que tu veux changer</span>
            <textarea
              rows={4}
              autoFocus
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="ex. Pour ma crème au collagène, une maman de 35 ans raconte, ton rassurant. / Montre le produit dans la main d'une femme, salle de bain lumineuse."
            />
          </label>
          {tab === "textes" && titreCible && (
            <ClaudeTitres texte={titreCible} sousTitre={sousTitre} root={root} busy={state?.busy} onPick={(t, sub) => (onApply({ [titreCible.id]: { text: t }, ...(sub && sousTitre ? { [sousTitre.id]: { text: sub } } : {}) }), setState({ done: true }), setTimeout(onClose, 700))} />
          )}
          <div className="atl-aidlg__chips">
            {(QUICK[tab] ?? QUICK.textes).map((q) => (
              <button key={q} type="button" onClick={() => setPrompt((p) => (p ? `${p} ${q}.` : `${q}.`))}>
                {q}
              </button>
            ))}
          </div>
          {croquis.length > 0 && (
            <div className="atl-aidlg__croquis">
              <span>✎ Tes croquis : clique pour {tab === "design" ? "le prendre comme exemple à imiter" : "l'ajouter aux références"}</span>
              <div>
                {croquis.slice(0, 12).map((c) => {
                  const here = c.sections?.includes(item.props.id);
                  return (
                    <div key={c.url} className={`atl-aidlg__croq${here ? " is-here" : ""}${usedCroquis.includes(c.url) ? " is-used" : ""}`}>
                      <button type="button" onClick={() => useCroquis(c)} title={c.le ? new Date(c.le).toLocaleString() : ""}>
                        <img src={c.url} alt="" />
                        {here && <em>cette section</em>}
                      </button>
                      <button type="button" className="atl-aidlg__croq-del" onClick={() => removeCroquis(c)} title="Supprimer ce croquis (corbeille)" aria-label="Supprimer ce croquis">
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {tab === "design" && (
            <div className="atl-aidlg__design">
              <label className="atl-aibox__ref">
                {designRef ? <img src={designRef} alt="" /> : <span>+ Exemple à imiter (image, facultatif)</span>}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files[0];
                    if (!file) return;
                    const r = new FileReader();
                    r.onload = () => setDesignRef(r.result);
                    r.readAsDataURL(file);
                  }}
                />
              </label>
              <button type="button" className="atl-aidlg__source" onClick={() => setMediasOuverts("design")}>
                🖼 Prendre l'exemple dans mes médias
              </button>
              <div className="atl-aibox__row">
                <button type="button" disabled={state?.busy} onClick={() => design("nettoyer")} title="Alignements, espacements et tailles réguliers, sans rien changer d'autre">
                  Nettoyer la mise en page
                </button>
                {onAdapt && (
                  <button type="button" disabled={state?.busy} onClick={() => design("adapter")} title="Palette, polices, espacements et boutons du reste de la page">
                    Adapter au style de la page
                  </button>
                )}
              </div>
            </div>
          )}
          {mediasOuverts && <MediaPicker choisis={mediasOuverts === "refs" ? mediasChoisis : null} onPick={prendreMedia} onClose={() => setMediasOuverts(null)} />}
          {tab !== "design" && (
            <div className="atl-aidlg__refs" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), addFiles(e.dataTransfer.files))}>
              <span>Photos de référence (facultatif) — l'IA s'en inspire pour les textes et les images : glisse-les ici, ou choisis-les. 6 au maximum, clique sur une photo pour la retirer.</span>
              <div>
                {refs.map((r, i) => (
                  <button key={i} type="button" title="Retirer" onClick={() => setRefs(refs.filter((_, j) => j !== i))}>
                    <img src={r} alt="" />
                  </button>
                ))}
                <label className="atl-aidlg__source">
                  💻 Mon ordinateur
                  <input type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles([...e.target.files]), (e.target.value = ""))} />
                </label>
                <button type="button" className="atl-aidlg__source" onClick={() => setMediasOuverts("refs")}>
                  🖼 Mes médias
                </button>
              </div>
            </div>
          )}
          {state?.textes && (
            <div className="atl-prop">
              <p className="atl-prop__title">
                Propositions : {state.textes.length} texte(s) · <b>rien n'est encore dans la page</b>
              </p>
              <ul className="atl-prop__list">
                {state.textes.map((c, k) => (
                  <li key={c.id} className={c.ok ? "" : "is-off"}>
                    <div className="atl-prop__head">
                      <label>
                        <input type="checkbox" checked={c.ok} onChange={() => setState((s) => ({ ...s, textes: s.textes.map((x, j) => (j === k ? { ...x, ok: !x.ok } : x)) }))} />
                        <b>Texte {k + 1}</b>
                      </label>
                    </div>
                    <div className="atl-prop__diff">
                      <del>{plain(c.avant) || "(vide)"}</del>
                      <ins>{plain(c.apres)}</ins>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="atl-prop__actions">
                <button
                  type="button"
                  className="atl-aibox__go"
                  disabled={!state.textes.some((c) => c.ok)}
                  onClick={() => {
                    onApply(Object.fromEntries(state.textes.filter((c) => c.ok).map((c) => [c.id, { text: c.apres }])));
                    setState({ done: true });
                    setTimeout(onClose, 700);
                  }}
                >
                  Appliquer {state.textes.filter((c) => c.ok).length} texte(s)
                </button>
                <button type="button" className="atl-prop__reject" onClick={() => setState(null)}>
                  Tout rejeter
                </button>
              </div>
            </div>
          )}
        </div>
        <footer className="atl-newpage__foot">
          {state?.error && <span className="atl-topbar__error">{state.error}</span>}
          {state?.busy && <span className="atl-aidlg__step">{state.step}</span>}
          {state?.done && <span className="atl-topbar__ok">Fait. Ctrl+Z pour annuler.</span>}
          {state?.rebuilt && (
            <span className="atl-topbar__ok">
              Section retravaillée, déjà dans la page (enregistrement automatique).{" "}
              {state.rebuilt?.old && onUndo && (
                <button type="button" className="atl-aidlg__undo" onClick={() => (onUndo(state.rebuilt), setState({ undone: true }))}>
                  ↶ Revenir à avant
                </button>
              )}
            </span>
          )}
          {state?.undone && <span className="atl-topbar__ok">Section d'avant remise en place.</span>}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

// ---- Enregistrer la section modifiée dans le catalogue (menu en haut à droite) ----
// « Nouvelle section » : copie avec ces textes, images et styles, sous un nom
// choisi. « Remplacer » : la section du catalogue d'où vient celle-ci (elle-même,
// ou l'originale d'une copie figée / d'une section perso) prend ces valeurs ;
// les pages qui l'utilisent sont listées avant de confirmer (elles ne bougent pas).
function catalogueTargetOf(section) {
  if (!section.meta.pageSpecific) return section.id;
  // L'atelier charge toutes les sections du catalogue : une originale absente
  // de l'index est une partie de template (ou supprimée) → rien à remplacer.
  const orig = section.meta.figeeDepuis || section.meta.copieDe;
  return orig && byId[orig] && !byId[orig].meta.pageSpecific ? orig : null;
}

function SaveSectionMenu({ item }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(null); // null | "nouvelle" | "ecraser"
  const [label, setLabel] = useState("");
  const [pages, setPages] = useState(null);
  const [state, setState] = useState(null);
  const [pos, setPos] = useState(null);
  const box = useRef(null);
  const pop = useRef(null);
  const section = byId[item.type];
  useEffect(() => {
    if (!open) return;
    // Menu affiché par-dessus tout (portail) : le panneau de droite le couperait.
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (r) setPos({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    };
    place();
    window.addEventListener("resize", place);
    const away = (e) => !box.current?.contains(e.target) && !pop.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  if (!section) return null;
  const name = (section.meta.label ?? section.id).replace(/ — .*$/, "");
  const target = catalogueTargetOf(section);
  const targetName = target ? (byId[target]?.meta.label ?? target) : null;

  const toggle = () => {
    setOpen((o) => !o);
    setStep(null);
    setState(null);
  };
  const askNew = () => {
    setLabel(`${name} — perso`);
    setStep("nouvelle");
    setState(null);
  };
  const askReplace = async () => {
    setStep("ecraser");
    setState(null);
    setPages(null);
    try {
      const list = await fetch(`/api/sections/${encodeURIComponent(target)}/pages`).then((r) => (r.ok ? r.json() : []));
      setPages(list);
    } catch {
      setPages([]);
    }
  };
  async function save(mode) {
    if (mode === "nouvelle" && !label.trim()) return;
    setState({ busy: true });
    try {
      const res = await fetch("/api/sections-save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: section.id, target: mode === "ecraser" ? target : undefined, mode, props: item.props, label: mode === "nouvelle" ? label.trim() : null }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Enregistrement refusé.");
      // Disponible tout de suite dans « Ajouter une section », sans recharger.
      if (mode === "nouvelle") addSections([body.id]).catch(() => {});
      setStep(null);
      setState({ done: mode === "nouvelle" ? `✓ Ajoutée au catalogue : « ${label.trim()} ».` : `✓ « ${targetName} » mise à jour dans le catalogue.` });
    } catch (e) {
      setState({ error: e.message });
    }
  }

  return (
    <div className="atl-savemenu" ref={box}>
      <button
        type="button"
        className={`atl-savemenu__btn${open ? " is-open" : ""}`}
        onClick={toggle}
        title="Enregistrer cette section dans le catalogue"
        aria-label="Enregistrer cette section dans le catalogue"
        aria-expanded={open}
      >
        💾<span aria-hidden="true">▾</span>
      </button>
      {open && pos && createPortal(
        <div className="atl-savemenu__pop" ref={pop} style={{ top: pos.top, right: pos.right }} role="dialog" aria-label="Enregistrer la section">
          <p className="atl-savemenu__title">Enregistrer cette version dans le catalogue</p>
          <p className="atl-savemenu__hint">Textes, images, styles et réglages tels qu'ils sont dans la page.</p>

          {step !== "ecraser" && (
            <div className={`atl-savemenu__opt${step === "nouvelle" ? " is-on" : ""}`}>
              {step === "nouvelle" ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    save("nouvelle");
                  }}
                >
                  <label>
                    <span>Nom de la nouvelle section</span>
                    <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} />
                  </label>
                  <div className="atl-savemenu__row">
                    <button type="button" onClick={() => setStep(null)} disabled={state?.busy}>
                      Retour
                    </button>
                    <button type="submit" className="is-primary" disabled={state?.busy || !label.trim()}>
                      {state?.busy ? "Enregistrement…" : "Enregistrer"}
                    </button>
                  </div>
                </form>
              ) : (
                <button type="button" className="atl-savemenu__choice" onClick={askNew}>
                  <b>Nouvelle section</b>
                  <small>Une copie sous un nouveau nom ; l'originale ne change pas.</small>
                </button>
              )}
            </div>
          )}

          {step !== "nouvelle" && (
            <div className={`atl-savemenu__opt${step === "ecraser" ? " is-on" : ""}`}>
              {step === "ecraser" ? (
                <>
                  <p>
                    <b>Remplacer « {targetName} »</b> du catalogue par cette version ?
                  </p>
                  {pages === null ? (
                    <small>Recherche des pages qui l'utilisent…</small>
                  ) : pages.length ? (
                    <>
                      <small>
                        {pages.length} page{pages.length > 1 ? "s l'utilisent" : " l'utilise"} — elle{pages.length > 1 ? "s" : ""} ne change{pages.length > 1 ? "nt" : ""} pas ; seuls les prochains ajouts prendront cette version :
                      </small>
                      <ul className="atl-savemenu__pages">
                        {pages.map((p) => (
                          <li key={p.name}>
                            {p.title || p.name}
                            {p.name === pageName && <em> (cette page)</em>}
                            {p.projet && <small> · {p.projet}</small>}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <small>Aucune page ne l'utilise encore. Les prochains ajouts prendront cette version.</small>
                  )}
                  <div className="atl-savemenu__row">
                    <button type="button" onClick={() => setStep(null)} disabled={state?.busy}>
                      Retour
                    </button>
                    <button type="button" className="is-danger" disabled={state?.busy || pages === null} onClick={() => save("ecraser")}>
                      {state?.busy ? "Enregistrement…" : "Remplacer"}
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="atl-savemenu__choice"
                  disabled={!target}
                  onClick={askReplace}
                  title={target ? "" : "Section propre à cette page : pas d'original dans le catalogue"}
                >
                  <b>Remplacer l'originale{target && target !== section.id ? ` (${targetName})` : ""}</b>
                  <small>{target ? "La section du catalogue prend cette version." : "Section propre à cette page (venue d'un template) : pas d'originale dans le catalogue. Enregistre-la comme nouvelle section."}</small>
                </button>
              )}
            </div>
          )}

          {state?.done && <p className="atl-topbar__ok">{state.done}</p>}
          {state?.error && <p className="atl-topbar__error">{state.error}</p>}
        </div>,
        document.body,
      )}
    </div>
  );
}

// ---- Texte riche (comme Shopify) : gras, italique, souligné, lien ----
// Le texte garde la mise en forme d'origine (<span style>) ; seules les
// balises de mise en forme simples sont conservées.
const ALLOWED = /^(span|b|strong|i|em|u|a|br)$/i;
function cleanHtml(html) {
  const box = document.createElement("div");
  box.innerHTML = html.replace(/<div>/gi, "<br>").replace(/<\/div>/gi, "").replace(/&nbsp;/g, " ");
  const walk = (node) => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType !== 1) continue;
      walk(c);
      if (!ALLOWED.test(c.tagName)) c.replaceWith(...c.childNodes);
      else {
        for (const a of [...c.attributes]) if (!["style", "href"].includes(a.name)) c.removeAttribute(a.name);
        // Audit Gemini 3.3 (2026-11-30) : lien sûr seulement (pas de javascript: ni data:).
        const href = (c.getAttribute("href") ?? "").trim();
        if (c.hasAttribute("href") && !/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(href)) c.removeAttribute("href");
      }
    }
  };
  walk(box);
  return box.innerHTML.replace(/^(<br>)+|(<br>)+$/g, "").trim();
}

function RichText({ value, onChange }) {
  const ref = useRef(null);
  const last = useRef(null);
  useEffect(() => {
    // On ne réécrit la zone que si la valeur vient d'ailleurs (IA, annuler),
    // pour ne pas déplacer le curseur pendant la frappe.
    if (ref.current && value !== last.current) {
      ref.current.innerHTML = value ?? "";
      last.current = value;
    }
  }, [value]);
  const emit = () => {
    const html = cleanHtml(ref.current.innerHTML);
    last.current = html;
    onChange(html);
  };
  const cmd = (name, arg) => {
    ref.current.focus();
    document.execCommand(name, false, arg);
    emit();
  };
  const keep = (e) => e.preventDefault();
  return (
    <div className="atl-rte">
      <div className="atl-rte__bar">
        <button type="button" onMouseDown={keep} onClick={() => cmd("bold")} title="Gras">
          <b>B</b>
        </button>
        <button type="button" onMouseDown={keep} onClick={() => cmd("italic")} title="Italique">
          <i>I</i>
        </button>
        <button type="button" onMouseDown={keep} onClick={() => cmd("underline")} title="Souligné">
          <u>U</u>
        </button>
        <button type="button" onMouseDown={keep} onClick={() => {
          const url = prompt("Lien (https://… ou /products/…) :");
          if (url) cmd("createLink", url);
        }} title="Lien">
          🔗
        </button>
        <button type="button" onMouseDown={keep} onClick={() => cmd("removeFormat")} title="Retirer la mise en forme">
          ✕
        </button>
      </div>
      <div ref={ref} className="atl-rte__area" contentEditable suppressContentEditableWarning onInput={emit} />
    </div>
  );
}

// ---- Style d'un élément (comme Whitelabeler) : police, taille, graisse,
// interligne, couleur, alignement, masquer. Écrit dans le réglage « style » du
// bloc (CSS en ligne, après le style d'origine). ----
const parseStyle = (s) =>
  Object.fromEntries(
    String(s ?? "")
      .split(";")
      .map((p) => p.trim())
      .filter((p) => p.includes(":"))
      .map((p) => [p.slice(0, p.indexOf(":")).trim(), p.slice(p.indexOf(":") + 1).trim()]),
  );
const writeStyle = (d) =>
  Object.entries(d)
    .filter(([, v]) => v !== "" && v != null)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

function Seg({ value, options, onChange }) {
  return (
    <div className="atl-seg2">
      {options.map((o) => (
        <button key={o.value} type="button" className={value === o.value ? "is-on" : ""} onClick={() => onChange(value === o.value ? "" : o.value)} title={o.title ?? o.label}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Réglages d'une partie copiée : Design · Layout · Couleurs, et l'IA ----
function CopySectionSettings({ item, onBack, onChange, onAiTexts, onAiDesign, onValues, onOpen, onMoveNode, onDelete }) {
  const [tab, setTab] = useState("design");
  const section = byId[item.type];
  const props = normalizeProps(section, item.props);
  const [name, variant] = (section.meta.label ?? section.id).split(" — ");
  const set = (k, v) => onChange({ ...props, [k]: v });
  const root = canvasFrame()?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(item.props.id)}"] [class^="atl-"]`);
  const cs = root ? root.ownerDocument.defaultView.getComputedStyle(root) : null;
  const roles = editableSettings(section.schema.settings).filter((s) => s.id.startsWith("role_"));
  return (
    <div className="atl-insp__panel">
      <PanelHead onBack={onBack} title={name} sub={familyOf(section).label} onDelete={onDelete} saveItem={item} />
      <AnatomieSection section={section} />
      {/* Section qui est une FAQ (sa racine) : ses questions, modifiables ici. */}
      {section.meta.arbre?.kind === "faq" && <GroupContents node={{ kind: "faq", children: treeForItem(item) }} onChange={onValues} onOpen={onOpen} onMove={onMoveNode} />}
      <div className="atl-tabs2">
        {[
          ["design", "Design"],
          ["layout", "Layout"],
          ["couleurs", "Couleurs"],
        ].map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? "is-on" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "design" && <CarrouselPanel section={section} props={props} el={root?.closest("[data-atl-id]")} onChange={onChange} onAiDesign={onAiDesign} />}
      {tab === "design" && (
        <div className="atl-style">
          {/* Le fond se règle plus bas (« Fond de la section » : couleurs du
              style, autre couleur, dégradé, image). Un ancien réglage reste
              visible ici pour pouvoir le retirer. */}
          {props.fond_section && (
            <div className="atl-style__row">
              <span>Ancien fond</span>
              <span className="atl-style__color">
                <code>{props.fond_section}</code>
                <button type="button" onClick={() => set("fond_section", "")} title="Retirer">
                  ↺
                </button>
              </span>
            </div>
          )}
          <p className="atl-style__title">Marges</p>
          <div className="atl-style__two">
            <label>
              <span>Haut</span>
              <span className="atl-style__px">
                <input type="number" min="0" max="400" value={props.marge_haut ?? ""} placeholder={cs ? Math.round(parseFloat(cs.paddingTop)) : ""} onChange={(e) => set("marge_haut", e.target.value)} />
                px
              </span>
            </label>
            <label>
              <span>Bas</span>
              <span className="atl-style__px">
                <input type="number" min="0" max="400" value={props.marge_bas ?? ""} placeholder={cs ? Math.round(parseFloat(cs.paddingBottom)) : ""} onChange={(e) => set("marge_bas", e.target.value)} />
                px
              </span>
            </label>
          </div>
        </div>
      )}
      {tab === "design" && <StyleEditor key={item.props.id} kind="section" targets={["section"]} props={props} onChangeProps={onChange} el={root} />}
      {tab === "layout" && (
        <div className="atl-style">
          <p className="atl-style__title">Largeur du contenu</p>
          <Seg
            value={props.largeur ?? ""}
            options={[
              { value: "", label: "D'origine" },
              { value: "large", label: "Large" },
              { value: "etroite", label: "Étroite" },
            ]}
            onChange={(v) => set("largeur", v)}
          />
          <p className="atl-insp__hint">L'ordre des éléments se change en les glissant dans l'arbre, ou avec Monter / Descendre.</p>
        </div>
      )}
      {tab === "couleurs" && <FieldList settings={roles} meta={section.meta} values={props} onChange={onChange} />}

      <button type="button" className="atl-aibtn-wide" onClick={onAiTexts}>
        ✨ Retravailler avec l'IA…
        <small>Textes, images ou design de la section</small>
      </button>
    </div>
  );
}

// ---- Section refaite par l'IA → nouvelle section de l'atelier ----
// Le HTML rendu par l'IA devient un gabarit Liquid : chaque texte et chaque
// image devient un emplacement modifiable (comme les copies de page).
const INLINE_TAGS = /^(SPAN|B|STRONG|I|EM|U|A|BR|SMALL|SUP|SUB|MARK)$/;
function htmlToSection(html, css, id, rootClass, label, page) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) throw new Error("L'IA n'a pas rendu de HTML exploitable.");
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

// ---- Barre flottante sur l'élément choisi (comme Whitelabeler) ----
// Glisser une section dans l'aperçu : on suit la souris sur toute la fenêtre
// (l'aperçu de Puck ne reçoit pas la souris), une ligne montre où elle ira,
// l'aperçu défile près des bords ; au relâchement, la section est déplacée.
// Glisser un élément dans l'aperçu (2026-11-19) : parmi ses frères du même
// bloc (comme dans Structure). Ligne bleue horizontale si les frères sont
// les uns sous les autres, verticale s'ils sont côte à côte.
function startNodeDrag(e, sectionId, node, siblings, onMoveNode) {
  e.preventDefault();
  e.stopPropagation();
  const frame = canvasFrame();
  if (!frame) return;
  const doc = frame.contentDocument;
  const others = siblings.filter((n) => n !== node && !(node.key ? n.key === node.key : n.id === node.id));
  if (!others.length) return;
  const shield = document.createElement("div");
  shield.className = "atl-dragshield";
  const line = document.createElement("div");
  line.className = "atl-dropline";
  document.body.append(shield, line);
  const self = domOf(sectionId, node);
  if (self) self.style.setProperty("opacity", "0.45");
  let target = null;
  let timer = null;
  const rects = () => {
    const fr = frame.getBoundingClientRect();
    const z = fr.width / frame.offsetWidth || 1;
    return others
      .map((n) => {
        const el = domOf(sectionId, n);
        const r = el?.getBoundingClientRect();
        return r && r.width && r.height ? { n, l: fr.left + r.left * z, t: fr.top + r.top * z, r: fr.left + r.right * z, b: fr.top + r.bottom * z } : null;
      })
      .filter(Boolean);
  };
  // Côte à côte : les frères partagent à peu près la même hauteur de ligne.
  const first = rects();
  const all = self ? [...first, (() => { const fr = frame.getBoundingClientRect(); const z = fr.width / frame.offsetWidth || 1; const r = self.getBoundingClientRect(); return { t: fr.top + r.top * z, b: fr.top + r.bottom * z }; })()] : first;
  const minH = Math.min(...all.map((x) => x.b - x.t));
  const row = all.length > 1 && Math.max(...all.map((x) => x.t)) - Math.min(...all.map((x) => x.t)) < minH / 2;
  const where = (cx, cy) => {
    let best = null;
    for (const x of rects()) {
      const after = row ? cx > (x.l + x.r) / 2 : cy > (x.t + x.b) / 2;
      const edge = row ? (after ? x.r : x.l) : after ? x.b : x.t;
      const d = Math.abs((row ? cx : cy) - edge) + (row ? Math.max(0, x.t - cy, cy - x.b) : Math.max(0, x.l - cx, cx - x.r)) * 0.5;
      if (!best || d < best.d) best = { d, n: x.n, after, x, edge };
    }
    if (!best) return null;
    if (row) Object.assign(line.style, { left: `${best.edge - 2}px`, top: `${best.x.t}px`, width: "4px", height: `${best.x.b - best.x.t}px` });
    else Object.assign(line.style, { left: `${best.x.l}px`, top: `${best.edge - 2}px`, width: `${best.x.r - best.x.l}px`, height: "" });
    return best;
  };
  const onMove = (ev) => {
    target = where(ev.clientX, ev.clientY);
    const fr = frame.getBoundingClientRect();
    clearInterval(timer);
    const dir = ev.clientY < fr.top + 60 ? -1 : ev.clientY > fr.bottom - 60 ? 1 : 0;
    if (dir) timer = setInterval(() => (doc.defaultView.scrollBy(0, dir * 30), (target = where(ev.clientX, ev.clientY))), 30);
  };
  const onUp = () => {
    clearInterval(timer);
    shield.remove();
    line.remove();
    if (self) self.style.removeProperty("opacity");
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    if (target) onMoveNode(sectionId, node, target.n, target.after);
  };
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
}

function startSectionDrag(e, sectionId, onMoveSection) {
  e.preventDefault();
  const frame = canvasFrame();
  if (!frame) return;
  const doc = frame.contentDocument;
  const shield = document.createElement("div");
  shield.className = "atl-dragshield";
  const line = document.createElement("div");
  line.className = "atl-dropline";
  document.body.append(shield, line);
  let target = null;
  let timer = null;
  const where = (clientY) => {
    const fr = frame.getBoundingClientRect();
    const scale = fr.width / frame.offsetWidth || 1;
    const y = (clientY - fr.top) / scale;
    const secs = [...doc.querySelectorAll("[data-atl-id]")].filter((el) => !el.parentElement.closest("[data-atl-id]"));
    let best = null;
    for (const el of secs) {
      const r = el.getBoundingClientRect();
      if (!r.height) continue;
      const after = y > r.top + r.height / 2;
      const edge = after ? r.bottom : r.top;
      const d = Math.abs(y - edge);
      if (!best || d < best.d) best = { d, id: el.dataset.atlId, after, edge };
    }
    if (!best) return null;
    line.style.top = `${fr.top + best.edge * scale - 2}px`;
    line.style.left = `${fr.left}px`;
    line.style.width = `${fr.width}px`;
    return best;
  };
  const onMove = (ev) => {
    target = where(ev.clientY);
    const fr = frame.getBoundingClientRect();
    clearInterval(timer);
    const dir = ev.clientY < fr.top + 60 ? -1 : ev.clientY > fr.bottom - 60 ? 1 : 0;
    if (dir) timer = setInterval(() => (doc.defaultView.scrollBy(0, dir * 40), (target = where(ev.clientY))), 30);
  };
  const onUp = () => {
    clearInterval(timer);
    shield.remove();
    line.remove();
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    if (target && target.id !== sectionId) onMoveSection(sectionId, target.id, target.after);
  };
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
}

// Poignée de hauteur (2026-11-19) : bande en bas de la section choisie ;
// la tirer change sa hauteur (min-height de la section, tous les écrans).
// Pendant le geste, l'aperçu change en direct ; au lâcher, la valeur est
// écrite dans atl_styles.section. Double-clic : hauteur d'origine.
// Poignées d'un élément (2026-11-22) : bords et coin pour la taille,
// poignée ✥ pour le déplacer librement. Pointillés quand un bord, ou le
// milieu, s'aligne sur un élément voisin ou sur la section (aimantation à
// 6 px). Écrit dans atl_styles : width / height (et min-height pour un
// texte), translate pour le déplacement. Double-clic sur une poignée :
// retour à l'origine.
function ElementFrame({ sectionId, node, onCommit }) {
  const [box, setBox] = useState(null);
  const [info, setInfo] = useState(null);
  const [guides, setGuides] = useState([]);
  const dragRef = useRef(null);
  const isImg = !node.group && isImageType(node.type);
  useEffect(() => {
    let raf;
    const tick = () => {
      const frame = canvasFrame();
      const el = domOf(sectionId, node);
      if (frame && el) {
        const fr = frame.getBoundingClientRect();
        const z = fr.width / frame.offsetWidth || 1;
        const r = el.getBoundingClientRect();
        const next = r.width && r.height ? { l: Math.round(fr.left + r.left * z), t: Math.round(fr.top + r.top * z), w: Math.round(r.width * z), h: Math.round(r.height * z), clip: { t: fr.top, b: fr.bottom } } : null;
        setBox((b) => (b && next && b.l === next.l && b.t === next.t && b.w === next.w && b.h === next.h ? b : next));
      } else setBox(null);
      raf = requestAnimationFrame(tick);
    };
    tick();
    const timer = setInterval(tick, 150);
    return () => (cancelAnimationFrame(raf), clearInterval(timer));
  }, [sectionId, node.key, node.gid]);

  const start = (mode) => (e) => {
    const frame = canvasFrame();
    const el = domOf(sectionId, node);
    const sec = frame?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sectionId)}"]`);
    if (!frame || !el || !sec) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const fr = frame.getBoundingClientRect();
    const z = fr.width / frame.offsetWidth || 1;
    const scr = (r) => ({ l: fr.left + r.left * z, t: fr.top + r.top * z, r: fr.left + r.right * z, b: fr.top + r.bottom * z });
    const me = scr(el.getBoundingClientRect());
    // Repères : les autres éléments et groupes de la section, et la section.
    const others = [...sec.querySelectorAll("[data-atl-slot],[data-atl-group]")].filter((x) => x !== el && !x.contains(el) && !el.contains(x) && x.getBoundingClientRect().width > 0);
    const rects = [...others.map((x) => scr(x.getBoundingClientRect())), scr(sec.getBoundingClientRect())];
    const xs = rects.flatMap((r) => [r.l, r.r, (r.l + r.r) / 2]);
    const ys = rects.flatMap((r) => [r.t, r.b, (r.t + r.b) / 2]);
    const cs = getComputedStyle(el);
    const tr = (cs.translate && cs.translate !== "none" ? cs.translate : "0px 0px").split(/\s+/).map((v) => parseFloat(v) || 0);
    dragRef.current = { mode, x: e.clientX, y: e.clientY, z, el, me, xs, ys, sec: scr(sec.getBoundingClientRect()), w0: el.offsetWidth, h0: el.offsetHeight, tx0: tr[0], ty0: tr[1] ?? 0, ratio: el.offsetWidth / Math.max(1, el.offsetHeight), shift: e.shiftKey, saved: ["width", "height", "min-height", "translate", "max-width", "flex"].map((k) => [k, el.style.getPropertyValue(k), el.style.getPropertyPriority(k)]) };
  };
  const SNAP = 6;
  const near = (v, list) => {
    let best = null;
    for (const c of list) {
      const d = c - v;
      if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c };
    }
    return best;
  };
  const move = (e) => {
    const d = dragRef.current;
    if (!d) return;
    let dx = e.clientX - d.x;
    let dy = e.clientY - d.y;
    const lines = [];
    const vline = (x) => lines.push({ v: true, x, t: d.sec.t, b: d.sec.b });
    const hline = (y) => lines.push({ v: false, y, l: d.sec.l, r: d.sec.r });
    if (d.mode === "move") {
      const cx = [d.me.l + dx, d.me.r + dx, (d.me.l + d.me.r) / 2 + dx].map((v) => near(v, d.xs)).filter(Boolean).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
      const cy = [d.me.t + dy, d.me.b + dy, (d.me.t + d.me.b) / 2 + dy].map((v) => near(v, d.ys)).filter(Boolean).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
      if (cx) (dx += cx.d), vline(cx.at);
      if (cy) (dy += cy.d), hline(cy.at);
      const tx = Math.round(d.tx0 + dx / d.z);
      const ty = Math.round(d.ty0 + dy / d.z);
      d.el.style.setProperty("translate", `${tx}px ${ty}px`, "important");
      d.out = { translate: tx || ty ? `${tx}px ${ty}px` : "" };
      setInfo(`${tx >= 0 ? "+" : ""}${tx} · ${ty >= 0 ? "+" : ""}${ty} px`);
    } else {
      const wide = d.mode === "r" || d.mode === "rb";
      const tall = d.mode === "b" || d.mode === "rb";
      if (wide) {
        const c = near(d.me.r + dx, d.xs);
        if (c) (dx += c.d), vline(c.at);
      }
      if (tall) {
        const c = near(d.me.b + dy, d.ys);
        if (c) (dy += c.d), hline(c.at);
      }
      let w = Math.max(20, Math.round(d.w0 + dx / d.z));
      let h = Math.max(16, Math.round(d.h0 + dy / d.z));
      // Coin d'une image : proportions gardées (Maj : libres).
      if (d.mode === "rb" && isImg && !e.shiftKey) h = Math.round(w / d.ratio);
      const out = {};
      if (wide) {
        d.el.style.setProperty("width", `${w}px`, "important");
        d.el.style.setProperty("max-width", "none", "important");
        d.el.style.setProperty("flex", "none", "important");
        Object.assign(out, { width: `${w}px`, "max-width": "none", flex: "none" });
      }
      if (tall) {
        const k = isImg ? "height" : "min-height";
        d.el.style.setProperty(k, `${h}px`, "important");
        out[k] = `${h}px`;
        if (isImg) out["object-fit"] = "cover";
      }
      d.out = out;
      setInfo(`${wide ? w : d.w0} × ${tall ? h : d.h0} px`);
    }
    setGuides(lines);
  };
  const up = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setGuides([]);
    setInfo(null);
    if (!d) return;
    for (const [k, v, prio] of d.saved) v ? d.el.style.setProperty(k, v, prio) : d.el.style.removeProperty(k);
    if (d.out && Object.keys(d.out).length) onCommit(d.out);
  };
  const reset = (mode) => () => onCommit(mode === "move" ? { translate: "" } : mode === "b" ? { height: "", "min-height": "", "object-fit": "" } : { width: "", "max-width": "", flex: "", ...(mode === "rb" ? { height: "", "min-height": "", "object-fit": "" } : {}) });
  if (!box) return null;
  const h = (mode, cls, title) => <div className={`atl-ef__h atl-ef__h--${cls}`} onPointerDown={start(mode)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={reset(mode)} title={title} />;
  return createPortal(
    <>
      <div className="atl-ef" style={{ left: box.l, top: box.t, width: box.w, height: box.h }}>
        {h("r", "r", "Tirer pour changer la largeur · double-clic : largeur d'origine")}
        {h("b", "b", isImg ? "Tirer pour changer la hauteur · double-clic : hauteur d'origine" : "Tirer pour changer la hauteur minimale · double-clic : d'origine")}
        {h("rb", "rb", isImg ? "Tirer pour agrandir (proportions gardées, Maj : libres) · double-clic : taille d'origine" : "Tirer pour changer largeur et hauteur · double-clic : taille d'origine")}
        <div className="atl-ef__move" onPointerDown={start("move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={reset("move")} title="Tirer pour déplacer l'élément · double-clic : place d'origine">
          ✥
        </div>
        {info && <span className="atl-ef__info">{info}</span>}
      </div>
      {guides.map((g, i) => (g.v ? <div key={i} className="atl-guide atl-guide--v" style={{ left: g.x, top: g.t, height: g.b - g.t }} /> : <div key={i} className="atl-guide atl-guide--h" style={{ top: g.y, left: g.l, width: g.r - g.l }} />))}
    </>,
    document.body,
  );
}

// Hauteur d'une section tirée à la poignée (2026-12-17).
// Plus haute que son contenu : hauteur minimale, sur tous les écrans.
// Moins haute : on rogne le vide du haut et du bas, sans jamais couper le
// contenu. Avant, seule la hauteur minimale était écrite : réduire ne faisait
// rien. Le vide n'est pas le même sur téléphone : la réduction ne vaut que pour
// l'écran affiché (« d » ou « m »).
const ROGNE = ["margin-top", "margin-bottom", "clip-path"];
const rogneCss = ({ haut, bas, mt, mb }) => ({ "margin-top": `${mt - haut}px`, "margin-bottom": `${mb - bas}px`, "clip-path": `inset(${haut}px 0px ${bas}px 0px)` });

// r : null (hauteur d'origine), { h } (agrandir) ou { rogne, ecran } (réduire).
function withSectionHeight(atlStyles, r) {
  const styles = structuredClone(atlStyles ?? {});
  const sec = (styles.section ??= {});
  const base = (dev) => ((sec[dev] ??= {}).base ??= {});
  const rogne = (dev) => Boolean(sec[dev]?.base?.["clip-path"]);
  const sansRogne = (dev) => rogne(dev) && ROGNE.forEach((p) => delete sec[dev].base[p]);
  for (const dev of ["all", "d", "m"]) if (sec[dev]?.base && (!r || dev === "all" || dev === r.ecran)) delete sec[dev].base["min-height"];
  if (!r) ["d", "m"].forEach(sansRogne);
  else if (r.rogne) Object.assign(base(r.ecran), rogneCss(r.rogne));
  else {
    sansRogne(r.ecran);
    base(rogne(r.ecran === "d" ? "m" : "d") ? r.ecran : "all")["min-height"] = `${r.h}px`;
  }
  return styles;
}

// Vide (px) au-dessus et au-dessous de ce qui se voit dans la section : textes,
// images, et blocs avec un fond ou une bordure. Un fond qui prend toute la
// largeur de la section n'est pas un contenu.
function videDeSection(target) {
  const win = target.ownerDocument.defaultView;
  const t = target.getBoundingClientRect();
  let haut = Infinity;
  let bas = -Infinity;
  const voir = (r) => {
    if (r.width < 1 || r.height < 1) return;
    haut = Math.min(haut, r.top);
    bas = Math.max(bas, r.bottom);
  };
  const plage = target.ownerDocument.createRange();
  const visite = (el) => {
    const cs = win.getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0" || cs.position === "fixed") return;
    const r = el.getBoundingClientRect();
    const large = r.width >= t.width - 2;
    if (/^(img|svg|video|iframe|canvas|input|select|textarea|hr)$/i.test(el.tagName)) return voir(r);
    const fond = cs.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(cs.backgroundColor);
    if (!large && (fond || parseFloat(cs.borderTopWidth) || parseFloat(cs.borderBottomWidth))) voir(r);
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && !/^(style|script|template|noscript)$/i.test(n.tagName)) visite(n);
      else if (n.nodeType === 3 && n.data.trim()) (plage.selectNodeContents(n), [...plage.getClientRects()].forEach(voir));
    }
  };
  visite(target);
  if (bas < haut) return { haut: 0, bas: 0 };
  const marge = 8; // un peu d'air gardé autour du contenu
  return { haut: Math.max(0, Math.floor(haut - t.top - marge)), bas: Math.max(0, Math.floor(t.bottom - bas - marge)) };
}

function SectionResizer({ sectionId, type, minHeight, onCommit }) {
  const [box, setBox] = useState(null);
  const [drag, setDrag] = useState(null); // { h }
  const dragRef = useRef(null);
  const find = () => {
    const frame = canvasFrame();
    const root = frame?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sectionId)}"]`);
    const target = root?.querySelector(`.${CSS.escape(`atl-${type}`)}`) ?? root;
    return { frame, root, target };
  };
  useEffect(() => {
    let raf;
    const tick = () => {
      const { frame, root } = find();
      if (frame && root) {
        const fr = frame.getBoundingClientRect();
        const z = fr.width / frame.offsetWidth || 1;
        const r = root.getBoundingClientRect();
        const top = fr.top + r.top * z;
        const bottom = fr.top + r.bottom * z;
        // Bas de la section sous l'aperçu : la poignée reste au bas de l'aperçu.
        const at = Math.min(bottom, fr.bottom - 10);
        const next = bottom > fr.top + 20 && top < fr.bottom - 30 ? { top: Math.round(at - 7), left: Math.round(fr.left + r.left * z), width: Math.round(r.width * z) } : null;
        setBox((b) => (b?.top === next?.top && b?.left === next?.left && b?.width === next?.width ? b : next));
      } else setBox(null);
      raf = requestAnimationFrame(tick);
    };
    tick();
    const timer = setInterval(tick, 150); // si requestAnimationFrame est suspendu
    return () => (cancelAnimationFrame(raf), clearInterval(timer));
  }, [sectionId, type]);

  const down = (e) => {
    const { frame, root, target } = find();
    if (!frame || !target) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    const fr = frame.getBoundingClientRect();
    const z = fr.width / frame.offsetWidth || 1;
    const noms = ["min-height", ...ROGNE];
    const saved = noms.map((k) => [k, target.style.getPropertyValue(k), target.style.getPropertyPriority(k)]);
    const win = frame.contentWindow;
    const cs = win.getComputedStyle(target);
    // Rogné en ce moment (inset(haut 0 bas 0)), puis mesures sans nos réglages.
    const [ch = 0, cb = 0] = cs.clipPath.startsWith("inset(") ? ((v) => [v[0], v[2] ?? v[0]])(cs.clipPath.slice(6, -1).split(" ").map((x) => parseFloat(x) || 0)) : [];
    const h = target.offsetHeight - ch - cb;
    const mt = (parseFloat(cs.marginTop) || 0) + ch;
    const mb = (parseFloat(cs.marginBottom) || 0) + cb;
    if (minHeight) target.style.setProperty("min-height", "0px", "important");
    const naturel = target.offsetHeight;
    const vide = videDeSection(target);
    if (minHeight) target.style.setProperty("min-height", minHeight, "important");
    const cadre = root !== target ? { el: root, display: root.style.display } : null;
    if (cadre) root.style.display = "flow-root"; // la section suivante suit le geste
    dragRef.current = { y: e.clientY, h, z, target, cadre, saved, naturel, vide, mt, mb, ecran: win.innerWidth >= 750 ? "d" : "m" };
    setDrag({ h });
  };
  const move = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const min = Math.max(40, d.naturel - d.vide.haut - d.vide.bas);
    const voulu = Math.round(d.h + (e.clientY - d.y) / d.z);
    const h = Math.max(min, voulu);
    const pose = (decl) => Object.entries(decl).forEach(([k, v]) => d.target.style.setProperty(k, v, "important"));
    if (h < d.naturel) {
      // Autant en haut qu'en bas, tant qu'il reste du vide des deux côtés.
      const trop = d.naturel - h;
      const haut = Math.min(d.vide.haut, Math.max(Math.floor(trop / 2), trop - d.vide.bas));
      const rogne = { haut, bas: trop - haut, mt: d.mt, mb: d.mb };
      pose({ "min-height": "0px", ...rogneCss(rogne) });
      d.out = { rogne, ecran: d.ecran };
    } else {
      pose({ "min-height": `${h}px`, "margin-top": `${d.mt}px`, "margin-bottom": `${d.mb}px`, "clip-path": "none" });
      d.out = { h, ecran: d.ecran };
    }
    d.last = h;
    setDrag({ h, min: voulu < min });
  };
  const up = () => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!d) return;
    // Le style en ligne laisse la place à celui de la page (écrit ci-dessous).
    if (d.cadre) d.cadre.el.style.display = d.cadre.display;
    for (const [k, v, prio] of d.saved) v ? d.target.style.setProperty(k, v, prio) : d.target.style.removeProperty(k);
    if (d.out && Math.abs(d.last - d.h) >= 2) onCommit(d.out);
  };
  if (!box) return null;
  return createPortal(
    <div
      className={`atl-resizer${drag ? " is-drag" : ""}`}
      style={{ top: box.top, left: box.left, width: box.width }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => onCommit(null)}
      title="Tirer pour changer la hauteur de la section · double-clic : hauteur d'origine"
    >
      <span>{drag ? `${drag.h} px${drag.min ? " · minimum, le contenu touche" : ""}` : "⇕ Hauteur"}</span>
    </div>,
    document.body,
  );
}

function CanvasToolbar({ sel, node, label, onParent, onUp, onDown, onAi, onEdit, onHide, editing, onFormat, onMoveSection, onAddSection, onDragNode, onDuplicate, onAddBlock, onLevel }) {
  const [pos, setPos] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const barRef = useRef(null);
  // ▲ / ▼ (2026-11-18) : l'aperçu défile d'autant que la section (ou l'élément)
  // s'est déplacée ; elle reste au même endroit de l'écran, la barre aussi,
  // sous la souris : on peut cliquer plusieurs fois de suite.
  const keepInPlace = (fn) => () => {
    const frame = canvasFrame();
    const find = () => (node ? domOf(sel.sectionId, node) : frame?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sel.sectionId)}"]`));
    const before = find()?.getBoundingClientRect().top;
    fn();
    if (before == null || !frame) return;
    // Suivi minuté (1,5 s) : le rendu après le déplacement peut tarder.
    const t0 = Date.now();
    const fix = () => {
      const top = find()?.getBoundingClientRect().top;
      if (top != null && Math.abs(top - before) > 1) frame.contentWindow.scrollBy(0, top - before);
      if (Date.now() - t0 < 1500) setTimeout(fix, 16);
    };
    setTimeout(fix, 0);
  };
  useEffect(() => {
    let raf;
    const tick = () => {
      const frame = canvasFrame();
      const el = node ? domOf(sel.sectionId, node) : frame?.contentDocument.querySelector(`[data-atl-id="${CSS.escape(sel.sectionId)}"]`);
      if (frame && el) {
        const fr = frame.getBoundingClientRect();
        const scale = fr.width / frame.offsetWidth || 1;
        const r = el.getBoundingClientRect();
        const bw = (barRef.current?.offsetWidth ?? 320) + 16;
        const top = fr.top + r.top * scale;
        const bottom = fr.top + r.bottom * scale;
        // Écart (2026-11-22) : la barre ne doit pas cacher ce qu'on modifie
        // (poignées, bords, texte du dessus). Au-dessus avec 22 px d'écart ;
        // sans la place, en dessous ; sinon en haut de l'aperçu.
        const barH = barRef.current?.offsetHeight ?? 38;
        const GAP = node ? 34 : 16;
        const above = top - barH - GAP;
        const below = bottom + GAP;
        const visible = bottom > fr.top + 10 && top < fr.bottom - 10;
        // Ancrée en haut à droite de la section, toujours dans le canvas.
        // Panneau de droite visible en édition : la barre ne doit pas passer dessous.
        const sb = document.querySelector('[class*="Sidebar--right"]');
        const sbLeft = sb && document.documentElement.hasAttribute("data-atl-edit") ? sb.getBoundingClientRect().left : fr.right;
        const left = Math.min(Math.min(fr.right, sbLeft) - bw, Math.max(fr.left + 8, fr.left + (r.left + r.width) * scale - bw));
        // Sections conseillées (2026-12-24) : la barre ne cache jamais leur cadre ni
        // ses boutons. Première place libre : au-dessus, en dessous, au-dessus du
        // cadre conseillé qui précède, en haut de l'aperçu, dans la section.
        const cadres = [...frame.contentDocument.querySelectorAll(".atl-slot")]
          .map((x) => x.getBoundingClientRect())
          .filter((q) => q.width && fr.left + q.left * scale < left + bw && fr.left + q.right * scale > left)
          .map((q) => ({ haut: fr.top + q.top * scale, bas: fr.top + q.bottom * scale }));
        const dedans = (y) => y >= fr.top + 6 && y + barH <= fr.bottom - 6;
        const libre = (y) => dedans(y) && !cadres.some((c) => y < c.bas + 4 && y + barH > c.haut - 4);
        const avant = cadres.filter((c) => c.bas <= top + 4).sort((a, b) => b.bas - a.bas)[0];
        const places = [above, below, ...(avant ? [avant.haut - barH - 8] : []), fr.top + 6, Math.max(top, fr.top) + 8, bottom - barH - 8];
        const barTop = places.find(libre) ?? places.find(dedans) ?? fr.top + 6;
        // Barre noire de Puck (dupliquer, supprimer) à la même hauteur : à côté, pas dessus.
        const noire = [...frame.contentDocument.querySelectorAll('[class*="_ActionBar_"]')].map((x) => x.getBoundingClientRect()).find((q) => q.width && barTop < fr.top + q.bottom * scale + 4 && barTop + barH > fr.top + q.top * scale - 4);
        const next = visible
          ? {
              top: Math.round(barTop),
              left: Math.round(noire ? Math.max(fr.left + 8, Math.min(left, fr.left + noire.left * scale - bw + 8)) : left),
            }
          : null;
        // Seulement si la barre a bougé : sinon on redessinerait à chaque image.
        setPos((p) => (p?.top === next?.top && p?.left === next?.left ? p : next));
      } else setPos((p) => (p ? null : p));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [sel?.sectionId, sel?.key, sel?.group, node]);
  if (!pos) return null;
  const isText = node && !node.group && !isImageType(node.type);
  // Le zoom CSS dilate aussi les coordonnées inline : on divise par la
  // compensation de zoom pour rester ancrée à la section (voir App.jsx).
  const uiZoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--atl-ui-zoom")) || 1;
  return createPortal(
    <div ref={barRef} className="atl-float" style={{ top: pos.top / uiZoom, left: pos.left / uiZoom }} onMouseDown={(e) => e.preventDefault()}>
      <b>{label}</b>
      {editing ? (
        <>
          <button type="button" onClick={() => onFormat("bold")} title="Gras">
            <strong>B</strong>
          </button>
          <button type="button" onClick={() => onFormat("italic")} title="Italique">
            <i>I</i>
          </button>
          <button type="button" onClick={() => onFormat("underline")} title="Souligné">
            <u>U</u>
          </button>
          <button type="button" onClick={() => onFormat("link")} title="Lien">
            🔗
          </button>
          <button type="button" onClick={() => onFormat("done")} title="Terminer (Échap)">
            ✓
          </button>
        </>
      ) : (
        <>
          <button type="button" className="atl-float__add" onClick={onAddSection} title="Ajouter une section après celle-ci">
            ＋ Section
          </button>
          {node && (
            <button type="button" onClick={onParent} title="Sélectionner le parent">
              ⬆
            </button>
          )}
          {!node && (
            <button type="button" className="atl-float__grip" onMouseDown={(e) => startSectionDrag(e, sel.sectionId, onMoveSection)} title="Glisser pour déplacer la section">
              ⋮⋮
            </button>
          )}
          {node && onDragNode && (
            <button type="button" className="atl-float__grip" onMouseDown={onDragNode} title="Glisser pour déplacer l'élément (dans son bloc)">
              ⋮⋮
            </button>
          )}
          <button type="button" onClick={keepInPlace(onUp)} title="Monter">
            ▲
          </button>
          <button type="button" onClick={keepInPlace(onDown)} title="Descendre">
            ▼
          </button>
          {isText && (
            <button type="button" onClick={onEdit} title="Écrire dans la page (double-clic)">
              ✎
            </button>
          )}
          <button type="button" onClick={onAi} title="Retravailler avec l'IA">
            ✨
          </button>
          {node?.ajout && node.ajoutType === "titre" && onLevel && (
            <select className="atl-float__level" value={node.niveau ?? ""} onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()} onChange={(e) => onLevel(Number(e.target.value))} title="Niveau du titre">
              {!node.niveau && <option value="">H?</option>}
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  H{n}
                </option>
              ))}
            </select>
          )}
          {node && !node.group && onDuplicate && (
            <button type="button" onClick={onDuplicate} title="Dupliquer cet élément (la copie se place juste après)">
              ⧉
            </button>
          )}
          {node && onAddBlock && (
            <span className="atl-float__addwrap">
              <button type="button" className={addOpen ? "is-on" : ""} onClick={() => setAddOpen((x) => !x)} title="Ajouter un élément juste après">
                ＋ Élément
              </button>
              {addOpen && (
                <span className="atl-float__menu">
                  {[
                    ["titre", 1, "H1  Titre principal"],
                    ["titre", 2, "H2  Titre de section"],
                    ["titre", 3, "H3  Sous-titre"],
                    ["titre", 4, "H4  Petit titre"],
                    ["paragraphe", null, "¶  Paragraphe"],
                    ["image", null, "🖼  Image"],
                    ["video", null, "▶  Vidéo"],
                  ].map(([t, n, l]) => (
                    <button key={`${t}${n ?? ""}`} type="button" onClick={() => (setAddOpen(false), onAddBlock(t, n))}>
                      {l}
                    </button>
                  ))}
                </span>
              )}
            </span>
          )}
          {node && !node.group && (
            <button type="button" onClick={onHide} title="Masquer">
              👁
            </button>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}

// ---- Traduire toute la page en un clic (comme « Rewrite in another language ») ----
// Tous les textes de toutes les sections, section par section, par lots ;
// mise en forme et longueur gardées. Ctrl+Z annule section par section.
const LANGUES = [
  { value: "français du Québec", label: "Français (Québec)" },
  { value: "français de France", label: "Français (France)" },
  { value: "anglais américain", label: "Anglais (États-Unis)" },
  { value: "espagnol", label: "Espagnol" },
  { value: "allemand", label: "Allemand" },
  { value: "italien", label: "Italien" },
  { value: "portugais du Brésil", label: "Portugais (Brésil)" },
  { value: "arabe", label: "Arabe" },
];

// Comme « Rewrite copy » de Whitelabeler : une seule fiche (marque + tout ce
// qu'on sait du produit) et toute la page est réécrite, longueur gardée pour
// chaque emplacement, mise en forme comprise. Par lots de 40 textes.
// ---- Fiche « Ma marque et mon produit » (⚙ Réglages de la page) ----
// Remplie une fois, reprise par tous les outils IA : réécrire la page,
// retravailler une section, Studio d'images (photos du produit, logo).
// Page d'un projet (2026-11-13, « Réglages » allégés) : produit, client visé
// et ce qu'on sait du produit viennent du projet (Fondations, Angles) et ne
// se saisissent plus ici ; seules les photos du produit et le logo restent.
// Texte « ce que tu sais du produit » tiré du projet, sans les notes
// [MANQUE] / [À VALIDER] (garde-fou : aucune preuve non validée).
export function infosFromProject(p) {
  const r = p?.fondations?.reponses ?? {};
  const clean = (v) =>
    String(Array.isArray(v) ? v.join(", ") : v ?? "")
      .split("\n")
      .filter((l) => !/\[(MANQUE|À VALIDER)/.test(l))
      .join("\n")
      .trim();
  return [p?.description && clean(p.description), r.role && `Bénéfices : ${clean(r.role)}`, r.ingredients && `Composition : ${clean(r.ingredients)}`, r.usage && `Utilisation : ${clean(r.usage)}`]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 6000);
}

// À l'ouverture d'une page de projet : remplit les champs que lisent les
// outils ✨ IA et le Studio (infos, produit, logo) depuis le projet. « infos »
// n'est réécrit que s'il est vide ou déjà rempli automatiquement (infosAuto).
// Le client visé (profil) n'est jamais touché : c'est celui de l'angle.
export function ProjectBrandSync() {
  const getPuck = useGetPuck();
  useEffect(() => {
    const root = getPuck().appState.data.root?.props ?? {};
    if (!root.projet) return;
    fetch(`/api/projects/${encodeURIComponent(root.projet)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => {
        if (!p) return;
        const cur = getPuck().appState.data.root?.props ?? {};
        const patch = {};
        const infos = infosFromProject(p);
        if (infos && (!cur.infos || cur.infosAuto) && cur.infos !== infos) Object.assign(patch, { infos, infosAuto: true });
        if (p.produit && !cur.produit) patch.produit = p.produit;
        const logo = p.marque?.logos?.[0];
        if (logo && !cur.logo) patch.logo = logo;
        if (!Object.keys(patch).length) return;
        const { appState, dispatch } = getPuck();
        dispatch({ type: "replaceRoot", root: { ...appState.data.root, props: { ...appState.data.root.props, ...patch } } });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function BrandSheet({ root, onChange }) {
  const [busy, setBusy] = useState(false);
  const photos = Array.isArray(root.photos_produit) ? root.photos_produit : [];
  async function add(files, field) {
    setBusy(true);
    try {
      const urls = [];
      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        const dataUrl = await new Promise((ok) => {
          const r = new FileReader();
          r.onload = () => ok(r.result);
          r.readAsDataURL(file);
        });
        const res = await fetch(`/api/medias/${pageName}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, dataUrl }) });
        const body = await iaJson(res);
        urls.push(body.url);
      }
      if (field === "logo") onChange({ logo: urls[0] ?? root.logo ?? "" });
      else onChange({ photos_produit: [...photos, ...urls].slice(0, 8) });
    } catch (e) {
      alert(e.message);
    } finally {
      setBusy(false);
    }
  }
  const text = (key, label, ph, rows) => (
    <label className="atl-brand__field">
      <span>{label}</span>
      {rows ? (
        <textarea rows={rows} value={root[key] ?? ""} placeholder={ph} onChange={(e) => onChange({ [key]: e.target.value })} />
      ) : (
        <input value={root[key] ?? ""} placeholder={ph} onChange={(e) => onChange({ [key]: e.target.value })} />
      )}
    </label>
  );
  const fromProject = Boolean(root.projet);
  return (
    <div className="atl-brand">
      <p className="atl-brand__title">{fromProject ? "Marque et produit · du projet" : "Ma marque et mon produit"}</p>
      {fromProject ? (
        <>
          <p className="atl-brand__hint">Se modifient dans le projet (Fondations, Angles, Marque & design). Tous les outils ✨ IA s'en servent.</p>
          <dl className="atl-brand__ro">
            <dt>Produit</dt>
            <dd>{root.produit || "—"}</dd>
            <dt>Client visé</dt>
            <dd>
              {root.profil || "—"} <small>(celui de l'angle de cette page)</small>
            </dd>
            <dt>Ce que tu sais du produit</dt>
            <dd className="is-long">{root.infos ? (root.infos.length > 360 ? `${root.infos.slice(0, 360)}…` : root.infos) : "Remplis les Fondations du projet."}</dd>
          </dl>
          <a className="atl-brand__link" href={`/catalogue.html#projet-${root.projet}`}>
            Modifier dans le projet →
          </a>
        </>
      ) : (
        <>
          <p className="atl-brand__hint">Rempli une fois : tous les outils ✨ IA s'en servent.</p>
          {text("marque", "Marque", "ex. Clearflow")}
          {text("produit", "Produit", "ex. Crème au collagène")}
          {text("profil", "Client visé", "ex. Femmes de 35-50 ans, peau sèche")}
          {text("infos", "Ce que tu sais du produit", "Page fournisseur, bénéfices, ingrédients, prix, garanties…", 5)}
        </>
      )}
      <div className="atl-brand__field">
        <span>Photos du produit {busy && "· envoi…"}</span>
        <div className="atl-brand__imgs">
          {photos.map((u) => (
            <button key={u} type="button" title="Retirer" onClick={() => onChange({ photos_produit: photos.filter((x) => x !== u) })}>
              <img src={u} alt="" />
            </button>
          ))}
          <label className="atl-brand__add" title="Ajouter des photos">
            +
            <input type="file" accept="image/*" multiple hidden onChange={(e) => add([...e.target.files], "photos")} />
          </label>
        </div>
      </div>
      <div className="atl-brand__field">
        <span>Logo</span>
        <div className="atl-brand__imgs">
          {root.logo && (
            <button type="button" title="Retirer" onClick={() => onChange({ logo: "" })}>
              <img src={root.logo} alt="" />
            </button>
          )}
          {!root.logo && (
            <label className="atl-brand__add" title="Ajouter le logo">
              +
              <input type="file" accept="image/*" hidden onChange={(e) => add([...e.target.files], "logo")} />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- Outils IA de toute la page (menu ✨ IA du rail de gauche) ----
// Propositions IA avant application (audit « Ensuite », 2026-11-17) : les
// outils de page (Réécrire, Décliner, Remplir depuis les Fondations, Traduire)
// ne touchent plus la page ; leurs textes s'ajoutent ici, section par section,
// avant → après. On coche ce qu'on garde, puis « Appliquer » (une étape,
// Ctrl+Z). Une erreur en cours de route ne laisse plus une page à moitié
// réécrite : rien n'est écrit sans validation.
const shorten = (t, n = 90) => (t.length > n ? `${t.slice(0, n)}…` : t);
function ProposalReview({ content, proposals, onApply, onReject }) {
  const [off, setOff] = useState(() => new Set());
  const [open, setOpen] = useState(null);
  const rows = Object.keys(proposals)
    .map((id) => {
      const item = content.find((c) => c.props.id === id);
      if (!item) return null;
      const blocs = Object.fromEntries((item.props.blocks_element ?? []).map((b) => [b.slot, b]));
      const old = { ...Object.fromEntries(Object.entries(blocs).map(([k, b]) => [k, b.text])), ...Object.fromEntries(aiTargets(item).texts.map((t) => [t.id, t.text])) };
      // Liens et ancre aussi (2026-12-01) : une section où seuls les liens changent n'est plus oubliée.
      const changes = Object.entries(proposals[id]).flatMap(([k, v]) => {
        if (k === "@props") return Object.entries(v ?? {}).map(([pk, pv]) => ({ k: `@${pk}`, avant: pk === "atl_ancre" ? `ancre : ${item.props[pk] || "aucune"}` : String(item.props[pk] ?? ""), apres: pk === "atl_ancre" ? `ancre de section « #${pv} » (les boutons y descendent)` : String(pv) }));
        const out = [];
        if (v?.text != null && plain(v.text) !== plain(old[k] ?? "")) out.push({ k, avant: plain(old[k] ?? ""), apres: plain(v.text) });
        if (v?.link != null && v.link !== (blocs[k]?.link ?? "")) out.push({ k: `${k}:lien`, avant: `lien : ${blocs[k]?.link || "aucun"}`, apres: v.link ? `lien : ${v.link}` : "lien retiré (à relier)" });
        return out;
      });
      return { id, index: content.indexOf(item), name: (byId[item.type]?.meta?.label ?? item.type).split(" — ")[0], changes };
    })
    .filter((r) => r && r.changes.length)
    .sort((a, b) => a.index - b.index);
  if (!rows.length) return null;
  const chosen = rows.filter((r) => !off.has(r.id));
  const toggle = (id) => setOff((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  return (
    <div className="atl-prop">
      <p className="atl-prop__title">
        Propositions : {rows.length} section(s), {rows.reduce((n, r) => n + r.changes.length, 0)} texte(s) · <b>rien n'est encore dans la page</b>
      </p>
      <div className="atl-prop__bar">
        <button type="button" onClick={() => setOff(new Set())}>
          Tout cocher
        </button>
        <button type="button" onClick={() => setOff(new Set(rows.map((r) => r.id)))}>
          Tout décocher
        </button>
      </div>
      <ul className="atl-prop__list">
        {rows.map((r) => (
          <li key={r.id} className={off.has(r.id) ? "is-off" : ""}>
            <div className="atl-prop__head">
              <label>
                <input type="checkbox" checked={!off.has(r.id)} onChange={() => toggle(r.id)} />
                <b>
                  {r.index + 1}. {r.name}
                </b>
                <small>{r.changes.length} texte(s)</small>
              </label>
              <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)}>
                {open === r.id ? "Masquer" : "Voir tout"}
              </button>
              <button type="button" onClick={() => scrollCanvasTo(r.id)} title="Voir la section dans la page">
                ↗
              </button>
            </div>
            {(open === r.id ? r.changes : r.changes.slice(0, 1)).map((c) => (
              <div key={c.k} className="atl-prop__diff">
                <del>{open === r.id ? c.avant || "(vide)" : shorten(c.avant || "(vide)")}</del>
                <ins>{open === r.id ? c.apres : shorten(c.apres)}</ins>
              </div>
            ))}
          </li>
        ))}
      </ul>
      <div className="atl-prop__actions">
        <button type="button" className="atl-aibox__go" disabled={!chosen.length} onClick={() => onApply(Object.fromEntries(chosen.map((r) => [r.id, proposals[r.id]])))}>
          Appliquer {chosen.length} section(s)
        </button>
        <button type="button" className="atl-prop__reject" onClick={onReject}>
          Tout rejeter
        </button>
      </div>
    </div>
  );
}

function PageAiDialog({ tool, content, root, onApplyMany, onRoot, onAdaptAll, onUndoAll, onClose: close }) {
  const [state, setState] = useState(null);
  const [proposals, setProposals] = useState({});
  const [applied, setApplied] = useState(null);
  const onApply = (id, values) => setProposals((p) => ({ ...p, [id]: { ...(p[id] ?? {}), ...values } }));
  const pending = Object.keys(proposals).length;
  const onClose = () => {
    if (pending && !confirm("Fermer sans appliquer les propositions ? Elles seront perdues.")) return;
    close();
  };
  const titles = { reecrire: "✍️ Réécrire pour mon produit", traduire: "🌐 Traduire la page", adapter: "🎨 Adapter toute la page à son style", auditer: "🔍 Auditer la page", decliner: "🎯 Décliner pour cet angle", fondations: "📐 Remplir depuis les Fondations", claude: "✍️ Écrire la page" };
  return createPortal(
    <div className="atl-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && !state?.busy && onClose()}>
      <div className="atl-modal__panel atl-aidlg">
        <header className="atl-modal__head">
          <h2>{titles[tool] ?? "✨ IA"}</h2>
          <button type="button" className="atl-modal__close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </header>
        <div className="atl-aidlg__body">
          {tool === "reecrire" && <RewritePage content={content} root={root} onApply={onApply} onRoot={onRoot} />}
          {tool === "decliner" && <DeclinePage content={content} root={root} onApply={onApply} />}
          {tool === "fondations" && <FillFromFoundations content={content} root={root} onApply={onApply} />}
          {tool === "claude" && <ClaudeWritePage content={content} root={root} onApply={onApply} onLangue={(code) => onRoot({ langue: code })} />}
          {tool === "auditer" && <AuditPage content={content} root={root} onClose={onClose} />}
          {tool === "traduire" && <TranslatePage content={content} root={root} onApply={onApply} onLangue={(code) => onRoot({ langue: code })} />}
          {pending > 0 && (
            <ProposalReview
              content={content}
              proposals={proposals}
              onApply={(map) => {
                onApplyMany(map);
                setApplied(Object.keys(map).length);
                setProposals((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !map[id])));
              }}
              onReject={() => (setProposals({}), setApplied(null))}
            />
          )}
          {applied != null && <p className="atl-topbar__ok">✓ {applied} section(s) appliquée(s) dans la page. Ctrl+Z pour annuler.</p>}
          {tool === "adapter" && (
            <div className="atl-aibox">
              <p className="atl-aibox__hint">
                Chaque section ({content.length}) est redessinée avec la palette, les polices, les espacements et les boutons de la page, en gardant ses textes et ses images. Utile quand la page mélange des sections venues de templates différents. Compte 30 à 90 s par section ; une copie de sécurité est faite avant (Historique).
              </p>
              <button
                type="button"
                className="atl-aibox__go"
                disabled={state?.busy}
                onClick={async () => {
                  if (!confirm(`Redessiner les ${content.length} sections de la page ?`)) return;
                  setState({ busy: true, step: "" });
                  try {
                    const replacements = await onAdaptAll((step) => setState({ busy: true, step }));
                    setState({ adapted: replacements });
                  } catch (e) {
                    setState({ error: e.message });
                  }
                }}
              >
                {state?.busy ? "Adaptation en cours…" : "Adapter toute la page"}
              </button>
              {state?.busy && <p className="atl-aidlg__step">{state.step}</p>}
              {state?.error && <p className="atl-topbar__error">{state.error}</p>}
              {state?.adapted && (
                <p className="atl-topbar__ok">
                  Page adaptée, sans rechargement (enregistrement automatique).{" "}
                  {onUndoAll && (
                    <button type="button" className="atl-aidlg__undo" onClick={() => (onUndoAll(state.adapted), setState({ undone: true }))}>
                      ↶ Revenir à avant
                    </button>
                  )}
                </p>
              )}
              {state?.undone && <p className="atl-topbar__ok">Sections d'avant remises en place.</p>}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---- Auditer la page : grille du skill (Score de vente local + IA) ----
function AuditPage({ content, root, onClose }) {
  const getPuck = useGetPuck();
  const [state, setState] = useState(null);
  async function run() {
    setState({ busy: true });
    try {
      const data = getPuck().appState.data;
      const score = scorePage(data, byId);
      // Page d'un projet : l'audit juge aussi la fidélité aux Fondations
      // (2026-11-10) ; il lui faut alors plus de texte par section.
      const project = root.projet
        ? await fetch(`/api/projects/${encodeURIComponent(root.projet)}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : null;
      const fondations = project?.fondations?.message?.promesse ? fondationsPourAudit(project, root.pageType ?? "") : null;
      // Le contrôle local (chiffres absents des Fondations) est donné à l'IA :
      // elle ne peut pas passer à côté d'un prix ou d'un nombre d'avis resté
      // du site d'origine.
      if (fondations) {
        const loc = localFidelity(data, byId, project);
        fondations.chiffresHorsFondations = loc.chiffres.slice(0, 30).map((c) => ({ valeur: c.valeur, extrait: c.extrait, sectionId: c.sectionId }));
        fondations.affirmationsHorsFondations = loc.affirmations.slice(0, 30).map((c) => ({ valeur: c.valeur, sorte: c.sorte, extrait: c.extrait, sectionId: c.sectionId }));
      }
      const sectionsOut = data.content.map((item) => {
        const section = byId[item.type];
        const texts = aiTargets(item).texts.map((t) => ({ role: t.role ?? "", text: plain(t.text).slice(0, fondations ? 260 : 160) })).filter((t) => t.text);
        const important = [...texts.filter((t) => /Titre|Bouton/.test(t.role)), ...texts.filter((t) => !/Titre|Bouton/.test(t.role))].slice(0, fondations ? 24 : 10);
        return { id: item.props.id, famille: section?.meta.family ?? "", nom: (section?.meta.label ?? item.type).split(" — ")[0], textes: important };
      });
      const page = {
        type: root.pageType ?? "",
        fiche: { marque: root.marque ?? "", produit: root.produit ?? "", profil: root.profil ?? "", infos: String(root.infos ?? "").slice(0, 3000), pageAchat: root.pageAchat ?? "" },
        score: score.type
          ? {
              note: score.score,
              sectionsManquantes: score.missing.map((m) => ({ section: m.rule.families?.join(" ou ") ?? m.rule.label, ou: m.where, pourquoi: m.rule.why })),
              croyances: score.beliefs.map((b) => ({ n: b.n, croyance: b.label, installee: b.ok })),
              textesAReprendre: score.texts.map((t) => ({ texte: t.text, section: t.name, probleme: t.fix })),
            }
          : null,
        sections: sectionsOut,
        ...(fondations ? { fondations } : {}),
      };
      const res = await fetch("/api/ia/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setState({ result: body });
    } catch (e) {
      setState({ error: e.message });
    }
  }
  const go = (sectionId) => {
    if (!sectionId) return;
    const index = getPuck().appState.data.content.findIndex((c) => c.props.id === sectionId);
    if (index < 0) return;
    getPuck().dispatch({ type: "setUi", ui: { itemSelector: { index, zone: ROOT_ZONE } } });
    onClose();
    setTimeout(() => scrollCanvasTo(sectionId), 100);
  };
  const r = state?.result;
  return (
    <div className="atl-audit">
      {!r && (
        <div className="atl-aibox">
          <p className="atl-aibox__hint">
            L'IA passe la page à la grille de la méthode (5 croyances, règle des 5 secondes, confiance, circulation, bloc d'achat), vérifie
            sa fidélité aux Fondations du projet (promesse, mécanisme, preuves, objections, offre, affirmations sans preuve) et liste
            les gains rapides, les changements à fort impact et des titres et boutons prêts à coller. Environ 30 s, un appel OpenAI.
          </p>
          <button type="button" className="atl-aibox__go" disabled={state?.busy} onClick={run}>
            {state?.busy ? "Audit en cours…" : "Auditer la page"}
          </button>
          {state?.error && <p className="atl-topbar__error">{state.error}</p>}
        </div>
      )}
      {r && (
        <>
          <p className="atl-audit__verdict">{r.verdict}</p>
          {r.fondations && (
            <>
              <h4>Fidélité aux Fondations{r.fondations.note != null ? ` · ${r.fondations.note} / 100` : ""}</h4>
              <ul className="atl-audit__list">
                {(r.fondations.points ?? []).map((p, i) => (
                  <li key={i}>
                    <b className={`atl-audit__state is-${p.etat === "ok" ? "ok" : p.etat === "absente" || p.etat === "ecart" ? "absente" : "faible"}`}>{p.etat === "ok" ? "✓" : "!"}</b> <b>{p.critere} :</b> {p.comment}{" "}
                    {p.ou && <small>{p.ou}</small>}
                    {p.sectionId && content.some((c) => c.props.id === p.sectionId) && (
                      <button type="button" className="atl-linkbtn" onClick={() => go(p.sectionId)}>
                        voir
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {r.fondations.nonAutorise?.length > 0 && (
                <>
                  <h4>Affirmations sans preuve dans les Fondations</h4>
                  <ul className="atl-audit__list">
                    {r.fondations.nonAutorise.map((n, i) => (
                      <li key={i}>
                        « {n.texte} » <small>{n.pourquoi}</small>
                        {n.sectionId && content.some((c) => c.props.id === n.sectionId) && (
                          <button type="button" className="atl-linkbtn" onClick={() => go(n.sectionId)}>
                            voir
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          {r.croyances?.length > 0 && (
            <>
              <h4>Les 5 croyances</h4>
              <ul className="atl-audit__list">
                {r.croyances.map((c) => (
                  <li key={c.n}>
                    <b className={`atl-audit__state is-${c.etat}`}>{c.n}</b> {c.comment}
                  </li>
                ))}
              </ul>
            </>
          )}
          {r.gainsRapides?.length > 0 && (
            <>
              <h4>Gains rapides</h4>
              <ul className="atl-audit__list">
                {r.gainsRapides.map((g, i) => (
                  <li key={i}>
                    {g.quoi} <small>{g.ou}</small>
                    {g.sectionId && content.some((c) => c.props.id === g.sectionId) && (
                      <button type="button" className="atl-linkbtn" onClick={() => go(g.sectionId)}>
                        voir
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {r.fortImpact?.length > 0 && (
            <>
              <h4>Changements à fort impact</h4>
              <ul className="atl-audit__list">
                {r.fortImpact.map((g, i) => (
                  <li key={i}>
                    <b>{g.quoi}</b> <small>{g.pourquoi} — {g.ou}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {[
            ["Titres à essayer", r.titres],
            ["Boutons à essayer", r.boutons],
            ["Tests A/B", r.tests],
          ].map(([title, list]) =>
            list?.length ? (
              <div key={title}>
                <h4>{title}</h4>
                <ul className="atl-audit__list">
                  {list.map((t, i) => (
                    <li key={i}>
                      {t}
                      {title !== "Tests A/B" && (
                        <button type="button" className="atl-linkbtn" onClick={() => navigator.clipboard?.writeText(t)} title="Copier">
                          copier
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          <button type="button" className="atl-aibox__go" onClick={run} disabled={state?.busy}>
            {state?.busy ? "Audit en cours…" : "Refaire l'audit"}
          </button>
        </>
      )}
    </div>
  );
}

function RewritePage({ content, root, onApply, onRoot }) {
  const [form, setForm] = useState({ marque: root.marque ?? "", infos: root.infos ?? "" });
  const [state, setState] = useState(null);
  async function run() {
    if (!form.infos.trim() && !root.produit) return setState({ error: "Colle d'abord ce que tu sais du produit." });
    const jobs = content.map((item) => ({ id: item.props.id, texts: byId[item.type] ? aiTargets(item).texts : [] })).filter((j) => j.texts.length);
    const total = jobs.reduce((n, j) => n + j.texts.length, 0);
    if (!total) return setState({ error: "Aucun texte à réécrire." });
    if (!confirm(`Réécrire les ${total} textes de la page pour ${form.marque || root.produit || "ton produit"} ?`)) return;
    // Ce qui est tapé ici complète la fiche « Ma marque et mon produit ».
    if (form.marque !== (root.marque ?? "") || form.infos !== (root.infos ?? "")) onRoot?.({ marque: form.marque, infos: form.infos });
    // Listicle ou page d'accueil d'un projet (une seule page pour tous les
    // angles, 2026-11-09) : les angles cochés dans le projet vont dans le
    // contexte ; dans un listicle, chaque raison porte un angle.
    let anglesCtx = null;
    let anglesPrompt = "";
    if (root.projet && (root.pageType === "listicle" || root.pageType === "accueil")) {
      const project = await fetch(`/api/projects/${encodeURIComponent(root.projet)}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      const chosen = (project?.angles ?? []).filter((a) => a.choisi);
      if (chosen.length) {
        anglesCtx = chosen.map((a, i) => ({ rang: i + 1, angle: a.titre ?? "", avatar: a.avatar ?? "", douleur: a.douleur ?? "", promesse: a.promesse ?? "" }));
        anglesPrompt =
          root.pageType === "listicle"
            ? " Cette page est un listicle qui sert TOUS les angles du contexte : chaque raison numérotée porte un angle, dans l'ordre (raison 1 = angle de rang 1, raison 2 = rang 2…), en parlant à son avatar, de sa douleur et en menant vers sa promesse. Repère le numéro de la raison dans le texte ou dans son titre. S'il y a plus de raisons que d'angles, les raisons en plus parlent du mécanisme, de l'offre ou de la garantie. Le titre principal et l'introduction restent généraux (ils annoncent les raisons pour tous)."
            : " Cette page d'accueil sert TOUS les angles du contexte : le titre et l'ouverture portent le message central du produit ; les angles apparaissent comme les profils que le produit aide (blocs « Pour qui », bénéfices, avis), sans en privilégier un.";
      }
    }
    let done = 0;
    try {
      for (const job of jobs) {
        for (let i = 0; i < job.texts.length; i += 40) {
          const batch = job.texts.slice(i, i + 40);
          setState({ busy: true, step: `${done} / ${total} textes réécrits…` });
          const res = await fetch("/api/ia/textes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page: pageName, // coût imputé au projet de la page (plafond, audit Gemini 1.3)
              savoir: true, // le serveur ajoute ce que le projet sait du produit
              items: batch,
              prompt:
                "Réécris chaque texte pour MON produit et MA marque (voir contexte), en gardant le rôle du texte dans la page (titre, accroche, liste, avis, bouton…), sa longueur et ses balises de mise en forme. Remplace tout nom de marque, de produit, prix ou chiffre de la page d'origine par les miens ; si une information manque, reste général plutôt que d'inventer." + anglesPrompt + " " + consigneLangue(root),
              contexte: { marque: form.marque || "", produit: root.produit ?? "", profilClient: anglesCtx ? "tous les angles" : root.profil ?? "", infosProduit: form.infos.slice(0, 8000), typeDePage: root.pageType ?? "", ...(anglesCtx ? { angles: anglesCtx } : {}) },
            }),
          });
          const body = await iaJson(res);
          onApply(job.id, Object.fromEntries(body.items.map((x) => [x.id, { text: x.text }])));
          done += batch.length;
        }
      }
      setState({ done: `${done} textes réécrits. Vérifie les propositions ci-dessous, puis applique celles que tu gardes.` });
    } catch (e) {
      setState({ error: `${e.message} (${done} / ${total} déjà réécrits)` });
    }
  }
  return (
    <div className="atl-aibox">
      <p className="atl-aibox__title">✍️ Réécrire pour mon produit</p>
      <p className="atl-aibox__hint">Tous les textes de la page, consignes entre crochets comprises, réécrits pour ta marque et ton produit, chacun à sa longueur. Repris de la fiche « Ma marque et mon produit » (⚙ Réglages de la page).</p>
      <input value={form.marque} onChange={(e) => setForm({ ...form, marque: e.target.value })} placeholder="Nom de ta marque" disabled={state?.busy} />
      <textarea rows={5} value={form.infos} onChange={(e) => setForm({ ...form, infos: e.target.value })} placeholder={`Ce que tu sais de ${root.produit || "ton produit"}…`} disabled={state?.busy} />
      <button type="button" className="atl-aibox__go" disabled={state?.busy} onClick={run}>
        {state?.busy ? "Réécriture en cours…" : "Réécrire toute la page"}
      </button>
      {state?.busy && <p className="atl-aidlg__step">{state.step}</p>}
      {state?.done && <p className="atl-topbar__ok">{state.done}</p>}
      {state?.error && <p className="atl-topbar__error">{state.error}</p>}
    </div>
  );
}

// ---- Écrire avec Claude (2026-12-10) ----
// Claude Code sur le serveur, avec les skills Impact Conversion (copy rules,
// guides par format). Toute la page (ou les sections cochées) en une fois :
// le texte reste cohérent d'une section à l'autre. Les textes arrivent en
// propositions, comme les autres outils de page : rien n'est écrit sans
// validation. Pris sur le forfait Claude de l'utilisateur.
const IC_FORMATS = [
  ["", "Auto (from the page type)"],
  ["long-form", "Long-form"],
  ["advertorial", "Advertorial"],
  ["editorial", "Editorial"],
  ["listicle", "Listicle"],
  ["pdp-style", "PDP-style"],
  ["vsl", "VSL"],
  ["quiz", "Quiz"],
];
const IC_STADES = [
  ["", "Auto (from the Fondations brief)"],
  ["Unaware", "Unaware"],
  ["Problem-aware", "Problem-aware"],
  ["Solution-aware", "Solution-aware"],
];
const formatDuType = (t) => ({ advertorial: "advertorial", listicle: "listicle", produit: "pdp-style", landing: "long-form" })[t] ?? "";
const langueClaude = (root) => (langueOf(root).code === "fr" ? "French" : "American English");
const estNav = (item) => {
  const label = byId[item.type]?.meta?.label ?? item.type;
  return ["entete", "pied-de-page"].includes(byId[item.type]?.meta?.family) || /^(header|footer|en-?t[êe]te|pied de page|menu)/i.test(label);
};

function ClaudeWritePage({ content, root, onApply, onLangue }) {
  const [format, setFormat] = useState(() => formatDuType(root.pageType));
  const [stade, setStade] = useState("");
  const [consigne, setConsigne] = useState("");
  const [off, setOff] = useState(() => new Set(content.filter(estNav).map((i) => i.props.id)));
  const [state, setState] = useState(null);
  // Plan Jeffrey + Arsh (étape 1), relu par l'utilisateur avant l'écriture (étape 2).
  const [angles, setAngles] = useState([]);
  const [savoir, setSavoir] = useState([]); // ce que l'IA sait du produit (2026-12-16)
  const [angle, setAngle] = useState("");
  // Angle : seulement pour la landing (2026-12-18) ; les autres types puisent dans tous les angles.
  const parAngle = declineParAngle(root.pageType || "landing");
  // Plan gardé par page (lot 5, 2026-12-18) : il survit à la fermeture de la fenêtre ;
  // empreinte = état des Fondations, de l'offre et des angles quand il a été fait.
  const [plan, setPlan] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`atl-claude-plan-${pageName}`) ?? "null");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (plan) localStorage.setItem(`atl-claude-plan-${pageName}`, JSON.stringify(plan));
      else localStorage.removeItem(`atl-claude-plan-${pageName}`);
    } catch {}
  }, [plan]);
  const [empreinte, setEmpreinte] = useState("");
  // Contrôles de « Remplir depuis les Fondations » (lot 4) : chiffres et preuves connus du projet.
  const [infoProjet, setInfoProjet] = useState(null);
  useEffect(() => {
    pageRole(pageName, root).then(setInfoProjet).catch(() => {});
  }, [root.projet]);
  const [imgs, setImgs] = useState(null); // étape 3 : briefs d'images par Claude
  const cadres = useMemo(() => originalPhotoTargets(content), [content]);
  useEffect(() => {
    if (!root.projet) return;
    fetch("/api/ia/claude-angles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projet: root.projet }) })
      .then((r) => (r.ok ? r.json() : { angles: [] }))
      .then((b) => {
        setAngles(Array.isArray(b.angles) ? b.angles : []);
        setSavoir(Array.isArray(b.savoir) ? b.savoir : []);
        setEmpreinte(b.empreinte ?? "");
      })
      .catch(() => {});
  }, [root.projet]);
  const rows = content
    .map((item, i) => ({ item, i, label: (byId[item.type]?.meta?.label ?? item.type).split(" — ")[0], nom: nomSansModele(byId[item.type], plan, item.props.id, i === 0), texts: byId[item.type] ? aiTargets(item).texts.filter((t) => /[\p{L}\d]/u.test(plain(t.text))) : [] })) // étoiles et ✓ : pas à écrire
    .filter((r) => r.texts.length);
  const chosen = rows.filter((r) => !off.has(r.item.props.id));
  const total = chosen.reduce((n, r) => n + r.texts.length, 0);
  // Réglages du plan : s'ils changent après coup, le plan n'est plus valable.
  const cleDuPlan = JSON.stringify([format, stade, angle, consigne.trim(), chosen.map((r) => r.item.props.id)]);
  const planFondations = !!plan && !!empreinte && !!plan.empreinte && plan.empreinte !== empreinte;
  const planLangue = !!plan?.langue && plan.langue !== langueOf(root).code; // plan fait pour l'autre langue
  const planPerime = !!plan && (plan.cle !== cleDuPlan || planFondations || planLangue);
  const toggle = (id) => setOff((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const contexte = () => ({ brand: root.marque ?? "", product: root.produit ?? "", buyer_profile: root.profil ?? "", product_notes: String(root.infos ?? "").slice(0, 8000) });
  const sansFaits = () => !root.projet && !String(root.infos ?? "").trim();
  // Il manque l'essentiel : la page serait vague. On prévient, tu décides.
  const manqueSavoir = savoir.filter((x) => x.essentiel && !x.ok);
  const savoirOk = () => !manqueSavoir.length || confirm(`Claude ne connaît pas encore tout sur ce produit. Il manque :\n\n${manqueSavoir.map((x) => `• ${x.nom} (${x.ou})`).join("\n")}\n\nLa page sera plus vague, avec des trous à remplir. Le mieux : compléter le projet d'abord (« Tout préparer par l'IA »), puis valider.\n\nContinuer quand même ?`);
  async function planRun() {
    if (!total) return setState({ error: "Coche au moins une section qui a des textes." });
    if (sansFaits()) return setState({ error: "Cette page n'est liée à aucun projet et la fiche « Ma marque et mon produit » est vide : Claude n'aurait aucun fait sur ton produit." });
    if (!savoirOk()) return;
    setState({ busy: true, step: "Claude prépare le plan avec la méthode Jeffrey + Arsh : angle, mécanisme, croyances, rôle de chaque section (1 à 4 min)…" });
    try {
      const res = await fetch("/api/ia/claude-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: pageName,
          projet: root.projet ?? "",
          typeDePage: root.pageType ?? "",
          format,
          stade,
          langue: langueClaude(root),
          angle: parAngle ? angle : "",
          consigne: consigne.trim(),
          contexte: contexte(),
          sections: chosen.map((r) => ({ id: r.item.props.id, nom: r.label, textes: r.texts.map((t) => ({ texte: t.text, role: t.role || undefined })) })),
        }),
      });
      const body = await iaJson(res);
      setPlan({ ...body.plan, cout: body.cout, cle: cleDuPlan, langue: langueOf(root).code, empreinte: body.empreinte ?? "", le: new Date().toISOString() });
      setState(null);
    } catch (e) {
      setState({ error: e.message });
    }
  }
  async function imagesRun() {
    if (!cadres.length) return setState({ error: "Aucune image d'origine à refaire dans cette page (elles sont peut-être déjà remplacées)." });
    if (sansFaits()) return setState({ error: "Cette page n'est liée à aucun projet et la fiche « Ma marque et mon produit » est vide : Claude n'aurait aucun fait sur ton produit." });
    setState({ busy: true, step: `Claude regarde les ${cadres.length} images d'origine et écrit un brief pour chacune (1 à 3 min)…` });
    try {
      const parId = new Map(content.map((it) => [it.props.id, it]));
      const res = await fetch("/api/ia/claude-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: pageName,
          projet: root.projet ?? "",
          typeDePage: root.pageType ?? "",
          ...(plan && !planPerime && { plan: { ...plan, cout: undefined, cle: undefined } }),
          images: cadres.map((t) => {
            const it = parId.get(t.sectionId);
            return { key: t.key, source: t.source, sectionId: t.sectionId, section: t.sectionLabel, slot: t.settingLabel, textes: it && byId[it.type] ? aiTargets(it).texts.slice(0, 4).map((x) => x.text) : [] };
          }),
        }),
      });
      const body = await iaJson(res);
      setImgs(body);
      setState(null);
    } catch (e) {
      setState({ error: e.message });
    }
  }
  // Studio d'images ouvert avec les briefs de Claude ; les cadres « preuve » décochés.
  function ouvrirStudio() {
    const items = imgs?.items ?? [];
    const briefs = Object.fromEntries(items.map((x) => [x.key, x.kind === "proof" ? `PREUVE À FOURNIR (ne pas générer) : ${x.brief}` : x.brief]));
    try {
      localStorage.setItem(`atl-claude-images-${pageName}`, JSON.stringify({ at: Date.now(), briefs, preuves: items.filter((x) => x.kind === "proof").map((x) => x.key) }));
    } catch {}
    window.dispatchEvent(new Event("atl-open-studio"));
  }
  async function run(avecPlan) {
    if (!total) return setState({ error: "Coche au moins une section qui a des textes." });
    if (sansFaits()) return setState({ error: "Cette page n'est liée à aucun projet et la fiche « Ma marque et mon produit » est vide : Claude n'aurait aucun fait sur ton produit." });
    if (!avecPlan && !savoirOk()) return;
    if (!confirm(`Claude va écrire ${total} textes en ${langueOf(root).nom}, dans ${chosen.length} section(s)${avecPlan ? ", en suivant le plan" : ""}.\n\nCompte 2 à 8 minutes. C'est pris sur ton forfait Claude.\nRien n'est mis dans la page avant que tu coches les propositions.`)) return;
    const ref = new Map();
    const sections = chosen.map((r) => {
      const avis = avisDeSection(r.texts, r.label);
      return {
        id: r.item.props.id,
        nom: r.label,
        textes: r.texts.map((t, k) => {
          const id = `t${ref.size}`;
          ref.set(id, { sec: r.item.props.id, tid: t.id, nom: r.nom, texte: t.text });
          return { id, texte: t.text, role: avis(t) ? "customer review: verbatim from facts.json or a placeholder" : t.role || undefined };
        }),
      };
    });
    setState({ busy: true, step: "Claude lit le skill et les faits du projet, puis écrit la page (2 à 8 min)…" });
    try {
      const res = await fetch("/api/ia/claude-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: pageName,
          projet: root.projet ?? "",
          typeDePage: root.pageType ?? "",
          format,
          stade,
          langue: langueClaude(root),
          consigne: consigne.trim(),
          contexte: contexte(),
          sections,
          ...(avecPlan && plan && !planPerime && { plan: { ...plan, cout: undefined, cle: undefined } }),
        }),
      });
      const body = await iaJson(res);
      // Lot 4 (2026-12-18) : garde-fous de « Remplir depuis les Fondations » : un chiffre
      // qui engage ou une preuve forte absents du projet ne passent pas, quoi qu'ait écrit Claude.
      const known = infoProjet?.project ? knownNumbers(infoProjet.project, root) : null;
      const claims = infoProjet?.project ? knownClaims(infoProjet.project, root) : null;
      const bloques = [];
      const recus = new Set();
      const parSection = {};
      for (const x of Array.isArray(body.items) ? body.items : []) {
        const r = ref.get(x.id);
        if (!r) continue;
        recus.add(x.id);
        let text = x.text;
        const figure = known && hasUnknownFigure(text, known);
        const claim = !figure && claims && hasUnknownClaim(text, claims);
        if (figure || claim) {
          bloques.push(`${r.nom} : ${plain(text).slice(0, 200)}`);
          const mot = figure ? "[À compléter : chiffre absent des Fondations]" : "[À compléter : preuve absente des Fondations]";
          // Encadré en morceaux : seul le morceau fautif est retiré, la mise en page reste.
          const d = decouper(text);
          const faute = d?.morceaux.map((m) => (known && hasUnknownFigure(m.texte, known)) || (claims && hasUnknownClaim(m.texte, claims)));
          text = d ? d.assembler(faute.some(Boolean) ? faute.map((f) => (f ? "[À compléter]" : null)) : d.morceaux.map((_, k) => (k ? "" : mot))) : mot;
        }
        (parSection[r.sec] ??= {})[r.tid] = { text };
      }
      for (const [sec, vals] of Object.entries(parSection)) onApply(sec, vals);
      // Lot 5 : les textes que Claude n'a pas rendus restent tels quels ; on les montre.
      const sautes = [...ref].filter(([id]) => !recus.has(id)).map(([, r]) => `${r.nom} : ${plain(r.texte).slice(0, 90) || "(vide)"}`);
      setState({ done: { ...body, bloques, sautes } });
    } catch (e) {
      setState({ error: e.message });
    }
  }
  const d = state?.done;
  return (
    <div className="atl-aibox atl-claude">
      <p className="atl-aibox__title">✍️ Écrire la page</p>
      <p className="atl-aibox__hint">
        En deux temps, à partir des Fondations, de l'offre, des angles du projet et de la fiche « Ma marque et mon produit ». 1. Claude prépare le plan avec la méthode Jeffrey + Arsh ({parAngle ? "angle, " : ""}mécanisme, croyances, rôle de chaque section) : tu le relis. 2. Claude écrit les textes avec la méthode Impact Conversion en suivant ce plan. Un fait qui manque devient un trou à remplir comme [REVIEW COUNT] : rien n'est inventé.
      </p>
      {savoir.length > 0 && (
        <details className="atl-claude__savoir" open={manqueSavoir.length > 0}>
          <summary>Ce que l'IA sait de ton produit : {savoir.filter((x) => x.ok).length} sur {savoir.length}</summary>
          <ul>
            {savoir.map((x) => (
              <li key={x.id} className={x.ok ? "is-ok" : "is-manque"}>
                <b>{x.ok ? "✓" : "✗"} {x.nom}</b> : {x.detail}
                {!x.ok && <small> → {x.ou}</small>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <label className="atl-claude__angle atl-claude__langue">
        <span>Langue de la page</span>
        <select value={langueOf(root).code} onChange={(e) => onLangue?.(e.target.value)} disabled={state?.busy}>
          <option value="en">Anglais (américain)</option>
          <option value="fr">Français</option>
        </select>
        <small>Le plan reste en français pour que tu puisses le relire ; les textes seront dans cette langue.</small>
      </label>
      <div className="atl-claude__choix">
        <label>
          <span>Format</span>
          <select value={format} onChange={(e) => setFormat(e.target.value)} disabled={state?.busy}>
            {IC_FORMATS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Stage</span>
          <select value={stade} onChange={(e) => setStade(e.target.value)} disabled={state?.busy}>
            {IC_STADES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!parAngle && <p className="atl-aibox__hint">Pas d'angle pour ce type de page (seules les landings en ont) : le plan puise dans tous les angles, avatars, bénéfices et objections du projet.</p>}
      {parAngle && angles.length > 0 && (
        <label className="atl-claude__angle">
          <span>Angle</span>
          <select value={angle} onChange={(e) => setAngle(e.target.value)} disabled={state?.busy}>
            <option value="">Claude choisit (l'angle retenu du projet s'il y en a un)</option>
            {angles.map((a) => (
              <option key={a.id} value={a.titre}>
                {a.choisi ? "★ " : ""}
                {a.titre}
                {a.pageType ? ` · ${a.pageType}` : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      <textarea rows={2} value={consigne} onChange={(e) => setConsigne(e.target.value)} placeholder="Consigne en plus (facultatif) : ex. ton chaleureux, insister sur la garantie…" disabled={state?.busy} />
      <details className="atl-claude__sections">
        <summary>
          {chosen.length} / {rows.length} sections cochées · {total} textes
        </summary>
        <ul>
          {rows.map((r) => (
            <li key={r.item.props.id}>
              <label>
                <input type="checkbox" checked={!off.has(r.item.props.id)} onChange={() => toggle(r.item.props.id)} disabled={state?.busy} />
                {r.i + 1}. {r.nom} <small>({r.texts.length})</small>
              </label>
            </li>
          ))}
        </ul>
      </details>
      <button type="button" className={plan ? "atl-claude__alt" : "atl-aibox__go"} disabled={state?.busy || !total} onClick={planRun}>
        {plan ? "Refaire le plan" : "1. Préparer le plan (Jeffrey + Arsh)"}
      </button>
      {plan && <ClaudePlan plan={plan} rows={rows} />}
      {planPerime && <p className="atl-topbar__error">{planLangue ? "Tu as changé la langue de la page depuis ce plan : refais le plan avant d'écrire." : planFondations ? "Les Fondations, l'offre ou les angles du projet ont changé depuis ce plan : refais le plan avant d'écrire." : "Tu as changé les sections, le format, le stade, l'angle ou la consigne depuis ce plan : refais le plan avant d'écrire."}</p>}
      {plan && (
        <button type="button" className="atl-aibox__go" disabled={state?.busy || !total || planPerime} onClick={() => run(true)}>
          {state?.busy ? "Claude travaille…" : `2. Écrire ${total} textes avec ce plan (Impact Conversion)`}
        </button>
      )}
      {!plan && (
        <button type="button" className="atl-claude__alt" disabled={state?.busy || !total} onClick={() => run(false)}>
          Écrire sans plan (Impact Conversion seul)
        </button>
      )}
      <button type="button" className="atl-claude__alt" disabled={state?.busy || !cadres.length} onClick={imagesRun} title="Claude écrit un brief par image d'après le plan, puis le Studio d'images les refait avec les photos de ton produit">
        {imgs ? "Refaire les briefs d'images" : `3. Images : briefs par Claude pour ${cadres.length} image${cadres.length > 1 ? "s" : ""}, puis Studio`}
      </button>
      {imgs && (
        <div className="atl-claude__plan">
          <p className="atl-claude__plantitre">Images : {imgs.items.filter((x) => x.kind !== "proof").length} à générer, {imgs.items.filter((x) => x.kind === "proof").length} preuves à fournir par toi</p>
          <ul className="atl-claude__plansec">
            {imgs.items.map((x) => {
              const c = cadres.find((t) => t.key === x.key);
              return (
                <li key={x.key}>
                  <b>{c ? `${c.sectionLabel} · ${c.settingLabel}` : x.key}</b> {x.kind === "proof" ? <em>(preuve : à fournir, pas générée)</em> : <small>({x.kind})</small>} : {x.why || x.brief}
                </li>
              );
            })}
          </ul>
          <p className="atl-claude__cout">
            Briefs : {imgs.cout?.duree_s ?? "?"} s · {imgs.cout?.usd ?? "?"} $ au prix catalogue. La génération se fait ensuite dans le Studio, avec les photos de ton produit (coût de l'image selon le modèle choisi).
          </p>
          <button type="button" className="atl-aibox__go" onClick={ouvrirStudio}>
            Ouvrir le Studio d'images avec ces briefs
          </button>
        </div>
      )}
      {state?.busy && <p className="atl-aidlg__step">{state.step}</p>}
      {state?.error && <p className="atl-topbar__error">{state.error}</p>}
      {d && (
        <div className="atl-claude__bilan">
          <p className="atl-topbar__ok">
            {d.items.length} textes écrits ({d.skill}, {d.stade}){d.manquants ? ` · ${d.manquants} sans proposition` : ""}. Vérifie les propositions ci-dessous, puis applique celles que tu gardes.
          </p>
          <p className="atl-claude__cout">
            Durée {d.cout?.duree_s ?? "?"} s · {d.cout?.usd ?? "?"} $ au prix catalogue (pris sur ton forfait) · {d.cout?.modele}
          </p>
          {[
            ["Bloqués : chiffre ou preuve absents du projet (ce que Claude avait écrit)", d.bloques],
            ["Sautés par Claude : restés tels quels", d.sautes],
            ["Trous à remplir", d.aRemplir],
            ["Affirmations qui demandent une preuve", d.aProuver],
            ["Ce que Claude a supposé", d.hypotheses],
          ].map(([t, l]) =>
            l?.length ? (
              <details key={t}>
                <summary>
                  {t} ({l.length})
                </summary>
                <ul>
                  {l.map((x, i) => (
                    <li key={i}>{String(x)}</li>
                  ))}
                </ul>
              </details>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

// Nom d'une section dans « Écrire la page » (2026-12-24) : celui du plan de Claude, sinon son rôle.
// Jamais le titre gardé du template : il parle du produit d'un autre.
const ROLES_DU_TITRE = [
  [/faq|frequently|questions/i, "Questions fréquentes"],
  [/reviews?\b|testimonial|stories|customers? sa(y|id)|(women|men|people|customers) who/i, "Avis clients"],
  [/specialist|expert|doctor|physio|dermatolog/i, "Avis d'expert"],
  [/guarantee|risk|money.?back|refund|for \d+ days/i, "Garantie"],
  [/\bvs\b|versus|compar/i, "Comparatif"],
  [/how it works|how to|steps?\b/i, "Mode d'emploi"],
  [/ingredient|what.s inside|included/i, "Contenu du produit"],
];
function nomSansModele(section, plan, id, premiere = false) {
  const duPlan = plan?.sections?.find((x) => x.section_id === id)?.name;
  if (duPlan) return duPlan;
  const f = section ? familyOf(section) : null;
  if (f && !["article", "autres"].includes(f.id)) return f.label;
  if (premiere) return "Haut de page";
  const titre = String(section?.meta?.label ?? "").split(" — ")[0];
  return ROLES_DU_TITRE.find(([re]) => re.test(titre))?.[1] ?? "Section";
}

// Plan Jeffrey + Arsh affiché pour relecture avant l'écriture.
function ClaudePlan({ plan, rows }) {
  const nomDe = new Map(rows.map((r) => [r.item.props.id, `${r.i + 1}. ${r.nom}`]));
  const liste = (titre, l) =>
    l?.length ? (
      <details>
        <summary>
          {titre} ({l.length})
        </summary>
        <ul>
          {l.map((x, i) => (
            <li key={i}>{typeof x === "string" ? x : `${x.objection} → ${x.answer}`}</li>
          ))}
        </ul>
      </details>
    ) : null;
  return (
    <div className="atl-claude__plan">
      <p className="atl-claude__plantitre">Plan à relire</p>
      {plan.angle?.title && (
        <p>
          <b>Angle :</b> {plan.angle.title}
          {plan.angle.why && <small> — {plan.angle.why}</small>}
        </p>
      )}
      {plan.stage && (
        <p>
          <b>Stade :</b> {plan.stage}
        </p>
      )}
      {plan.big_idea && (
        <p>
          <b>Grande idée :</b> {plan.big_idea}
        </p>
      )}
      {(plan.mechanism?.name || plan.mechanism?.ump) && (
        <p>
          <b>Mécanisme{plan.mechanism.name ? ` « ${plan.mechanism.name} »` : ""} :</b> pourquoi ça a échoué avant : {plan.mechanism.ump} · pourquoi ça marche : {plan.mechanism.ums}
        </p>
      )}
      {plan.beliefs?.length > 0 && (
        <>
          <p>
            <b>Croyances à installer, dans l'ordre :</b>
          </p>
          <ol>
            {plan.beliefs.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ol>
        </>
      )}
      <details open>
        <summary>Rôle de chaque section ({plan.sections.length})</summary>
        <ul className="atl-claude__plansec">
          {plan.sections.map((x) => (
            <li key={x.section_id}>
              <b>{nomDe.get(x.section_id) ?? x.section_id}</b> : {x.job}
              {x.key_message && <> — {x.key_message}</>}
              {x.proof_needed && <small> (preuve à fournir : {x.proof_needed})</small>}
            </li>
          ))}
        </ul>
      </details>
      {liste("Douleurs", plan.pains)}
      {liste("Promesses", plan.promises)}
      {liste("Objections et réponses", plan.objections)}
      {liste("Mots à utiliser", plan.language_use)}
      {liste("Mots à éviter", plan.language_avoid)}
      {liste("Ce qui manque dans les faits", plan.missing)}
      <p className="atl-claude__cout">
        Plan : {plan.cout?.duree_s ?? "?"} s · {plan.cout?.usd ?? "?"} $ au prix catalogue. Pas d'accord avec le plan ? Change l'angle ou la consigne, puis « Refaire le plan ».
      </p>
    </div>
  );
}

// Titres par Claude (skill headline-writer) pour UN texte choisi, et la banque
// de titres Impact Conversion (gratuite : lecture du fichier du skill).
let banqueCache = null;
function ClaudeTitres({ texte, sousTitre = null, root, busy, onPick }) {
  const [state, setState] = useState(null);
  const [banque, setBanque] = useState(null);
  const [filtre, setFiltre] = useState("hero:Problem-aware");
  async function proposer() {
    setState({ busy: true });
    try {
      const res = await fetch("/api/ia/claude-titres", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: pageName, projet: root.projet ?? "", typeDePage: root.pageType ?? "", langue: langueClaude(root), texte: plain(texte.text), role: texte.role ?? "", sousTitre: sousTitre ? plain(sousTitre.text) : "", contexte: { brand: root.marque ?? "", product: root.produit ?? "", product_notes: String(root.infos ?? "").slice(0, 4000) } }),
      });
      const body = await iaJson(res);
      setState({ options: body.options ?? [], cout: body.cout });
    } catch (e) {
      setState({ error: e.message });
    }
  }
  async function ouvrirBanque() {
    if (banque) return setBanque(null);
    try {
      banqueCache ??= await fetch("/api/ia/claude-banque", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(iaJson);
      setBanque(banqueCache);
    } catch (e) {
      setState({ error: e.message });
    }
  }
  const lignes = banque ? [...banque.titres, ...banque.formules] : [];
  const groupes = [...new Set(lignes.map((l) => `${l.type}:${l.stage_or_section}`))];
  const vus = new Set();
  const montrees = lignes.filter((l) => `${l.type}:${l.stage_or_section}` === filtre && !vus.has(l.formula) && vus.add(l.formula));
  const off = busy || state?.busy;
  return (
    <div className="atl-ctitres">
      <div className="atl-ctitres__bar">
        <button type="button" onClick={proposer} disabled={off}>
          {state?.busy ? "Claude cherche des titres (≈ 1 min)…" : `💡 5 titres par Claude pour « ${plain(texte.text).slice(0, 40)}${plain(texte.text).length > 40 ? "…" : ""} »`}
        </button>
        <button type="button" onClick={ouvrirBanque} disabled={off}>
          📚 {banque ? "Fermer la banque" : "Banque de titres"}
        </button>
      </div>
      {state?.error && <p className="atl-topbar__error">{state.error}</p>}
      {state?.options && (
        <ul className="atl-ctitres__opts">
          {state.options.map((o, i) => (
            <li key={i}>
              <button type="button" onClick={() => onPick(o.text, o.subhead)} title={sousTitre && o.subhead ? "Mettre ce titre et son sous-titre dans la page" : "Mettre ce titre dans la page"}>
                <b>{o.text}</b>
                {o.subhead && <span>{sousTitre ? "Sous-titre : " : ""}{o.subhead}</span>}
                <small>
                  {o.score != null ? `Score ${o.score} · ` : ""}
                  {o.why}
                </small>
              </button>
            </li>
          ))}
          {sousTitre && <li className="atl-claude__cout">Un clic remplace le titre et le sous-titre « {plain(sousTitre.text).slice(0, 60)}{plain(sousTitre.text).length > 60 ? "…" : ""} ».</li>}
          {state.cout && <li className="atl-claude__cout">{state.cout.usd} $ au prix catalogue (pris sur ton forfait)</li>}
        </ul>
      )}
      {banque && (
        <div className="atl-ctitres__banque">
          <select value={filtre} onChange={(e) => setFiltre(e.target.value)}>
            {groupes.map((g) => (
              <option key={g} value={g}>
                {g.replace(":", " · ")}
              </option>
            ))}
          </select>
          <ul>
            {montrees.map((l, i) => (
              <li key={i}>
                <b>{l.formula}</b>
                <span>
                  {l.example_from_pack} <small>({l.angle}{l.template ? ` · IC ${l.template}` : ""})</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---- Remplir depuis les Fondations (2026-11-10) ----
// Chaque section de la page reçoit le contenu validé dans les Fondations du
// projet pour ce type de page (fondations.contenus, partie 9). Le lien se fait
// par la famille de la section (la même détection que le Page Score). On coche
// les sections à remplir : une seule, quelques-unes ou toute la page. Sur une
// page d'angle, les zones d'angle reçoivent aussi la carte de l'angle.
// Une information marquée « [MANQUE …] » ou « [À VALIDER …] » dans les
// Fondations n'est pas utilisable : la ligne (ou le morceau séparé par « · »)
// qui porte la marque n'est pas envoyé à l'IA. Retirer seulement la marque
// ferait passer un chiffre non validé pour un fait (essai du 2026-11-10 :
// « 4,9/5 sur 115 avis [À VALIDER] » écrit comme une vraie note).
const NOTE_FD = DEBUT_MARQUE; // fondations-etat.js : mêmes marques partout
// Une ligne faite seulement d'une marque « [À VALIDER …] » porte sur tout le
// champ (ex. « vérifier que ces avis portent bien sur ce produit ») : le champ
// entier attend alors la validation de l'utilisateur.
const CHAMP_A_VALIDER = CHAMP_EN_ATTENTE;
const sansNotes = (v) =>
  CHAMP_A_VALIDER.test(String(v ?? "")) ? "" :
  String(v ?? "")
    .split(/\r?\n/)
    .map((line) =>
      line
        .split(" · ")
        .filter((part) => !NOTE_FD.test(part))
        .join(" · ")
        .replace(/[ \t]+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");

// Avis clients glissés dans une section mixte (essai du 2026-11-27 : l'IA avait
// réécrit les avis du concurrent en faux avis) : repérés texte par texte.
const sansBalises = (t) => String(t ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
function genreAvis(t) {
  const s = sansBalises(t);
  if (/verified (purchase|buyer|customer)|achat vérifié|acheteur vérifié|avis vérifié/i.test(s) && s.length < 80) return "signature";
  if (/^[A-ZÀ-Ý][a-zà-ÿ]+(?: [A-ZÀ-Ý][a-zà-ÿ]*\.?)?\s*[·•|]\s*\S/.test(s) && s.length < 60) return "signature";
  if (/^[“"«„]/.test(s) && s.length > 30) return "citation";
  return null;
}
// Audit F06 (2026-11-30) : un avis SANS guillemets passait. Dans une section
// qui contient déjà un avis repéré (signature, citation) ou dont le nom / les
// emplacements parlent d'avis, un texte long à la première personne du
// singulier (« I », « my », « j'ai », « mon »…) est aussi mis de côté.
const PREMIERE_PERSONNE = /(?<!\p{L})(?:i|i'm|i’m|i've|i’ve|my|me|myself|j'ai|j’ai|je|j'|j’|mon|ma|mes|moi)(?!\p{L})/iu;
const MOT_AVIS = /review|testimonial|temoign|témoign|avis|quote|citation/i;
function avisDeSection(tous, label) {
  const deja = tous.some((x) => genreAvis(x.text));
  const nomAvis = MOT_AVIS.test(String(label ?? ""));
  return (x) => {
    const g = genreAvis(x.text);
    if (g) return g;
    const s = sansBalises(x.text);
    if (s.length < 40) return null;
    if (MOT_AVIS.test(String(x.id ?? "")) || MOT_AVIS.test(String(x.role ?? ""))) return "citation";
    if ((deja || nomAvis) && PREMIERE_PERSONNE.test(s)) return "citation";
    return null;
  };
}
const CONSIGNE_AVIS = { citation: "[À REMPLACER : avis client réel, tel qu'il a été écrit]", signature: "[Prénom du client · achat vérifié]" };

// Plan de remplissage (2026-12-01) : pour chaque section, son rôle, ce qui
// ira dedans, la preuve qu'elle exige, les restes du concurrent et l'action.
const PLAN_PREUVE_CLES = { avis: ["avis"], etude: ["etude", "clinique"], expert: ["expert"], presse: ["presse"], chiffres: ["chiffres"], "avant-apres": ["avantApres"], certification: ["certification", "labels"], origine: ["origine"] };
const planALaPreuve = (preuves, p) =>
  (PLAN_PREUVE_CLES[p] ?? [p]).some((k) => {
    const v = preuves?.[k];
    return v && (typeof v !== "object" || (v.oui && String(v.detail ?? "").trim()));
  });
const PLAN_SOURCES = {
  hero: "promesse du message central",
  "fiche-produit": "fiche d'offre (prix, packs)",
  packs: "fiche d'offre (packs)",
  offre: "fiche d'offre (offre)",
  garantie: "garantie de la fiche d'offre",
  livraison: "livraison de la fiche d'offre",
  bonus: "bonus de la fiche d'offre",
  faq: "objections du message central",
  solution: "mécanisme choisi",
  probleme: "douleurs de la recherche client",
};
const PLAN_ACTIONS = {
  ecrire: ["✍ Écrire", "is-ok"],
  avis: ["⭐ Tes avis à placer", "is-warn"],
  neutraliser: ["⊘ Neutraliser", "is-warn"],
  garder: ["= Garder", "is-muted"],
  rien: ["— Rien à écrire", "is-muted"],
};
// Éléments gardés quand on neutralise une section (libellés d'interface).
const GARDER_ELEMENT = /^(Bouton|Menu|Compteur|Mention|Lien)/i;
// Sections sans contenu dans les Fondations (lot 3, 2026-12-18).
const SANS_TITRE_LISIBLE = new Set(["autres", "article", "entete", "pied-de-page", "bandeaux"]);
const LOREM = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation".split(" ");
function loremDe(html) {
  const n = Math.max(3, String(html ?? "").replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean).length);
  const mots = Array.from({ length: n }, (_, i) => LOREM[i % LOREM.length]);
  return mots.join(" ").replace(/^./, (c) => c.toUpperCase()) + ".";
}
// Finitions du remplissage (2026-12-01) : liens vers le site d'origine, textes
// d'interface, nombres annoncés dans un titre.
const LIEN_EXTERNE = /^(https?:)?\/\/|^\/(?!\/)|^mailto:|^tel:|^www\./i;
const ROLES_ACHAT = ["fiche-produit", "packs", "offre"];
const SANS_LETTRE = /^[\d\s:.,;%$€£+\-–—/|·•*#()!?×x]*$/i;
const PROMPT_INTERFACE =
  "Adapte ces textes d'interface de la page (menus, boutons, libellés, mentions, compte à rebours, pied de page, en-tête) pour NOTRE marque : traduis-les dans la langue demandée. Remplace tout nom de marque ou de produit de la page d'origine par la marque du contexte (s'il n'y en a pas, retire-le). Un compte de réseau social (@…), un e-mail, une adresse web ou un numéro de téléphone devient « [À renseigner] ». Un texte qui porte une information sur le produit ou l'univers d'origine (ingrédient, bénéfice, chiffre, promesse, avis, catégorie de produits comme « Supplements » ou « Skincare ») devient une consigne courte entre crochets, par exemple « [À écrire : catégorie de produits] ». Garde la longueur et les balises de mise en forme. N'invente rien, n'ajoute aucune promesse. ";
const MOTS_NOMBRES = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10 };
const ANNONCE_NOMBRE = /(\b\d{1,2}\b|\b(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|two|three|four|five|seven|eight|nine|ten)\b)(\s+(?:étapes?|raisons?|bénéfices?|avantages?|conseils?|façons?|astuces?|gestes?|points?|ingrédients?|secrets?|signes?|steps?|reasons?|benefits?|ways?))/i;
// Remplace le nombre annoncé dans le texte visible seulement (jamais dans une balise).
function corrigerNombre(html, n) {
  let fait = false;
  return String(html)
    .split(/(<[^>]+>)/)
    .map((part) => {
      if (fait || part.startsWith("<")) return part;
      return part.replace(ANNONCE_NOMBRE, (m, nb, suite) => ((fait = true), `${n}${suite}`));
    })
    .join("");
}

function FillFromFoundations({ content, root, onApply }) {
  const [neutr, setNeutr] = useState(true);
  const [info, setInfo] = useState(null);
  const [picked, setPicked] = useState(null);
  const [state, setState] = useState(null);
  useEffect(() => {
    pageRole(pageName, root)
      .then(setInfo)
      .catch((e) => setInfo({ error: e.message }));
  }, [root.projet]);
  const type = root.pageType ?? "";
  const fd = info?.project?.fondations ?? {};
  const rows = content.map((item, i) => {
    const label = byId[item.type]?.meta?.label ?? byId[item.type]?.schema?.name ?? item.type;
    // En-tête et pied de page : jamais remplis (dans une copie de page, leurs
    // liens de menu ressemblent à des titres de sections et trompent la détection).
    const nav = ["entete", "pied-de-page"].includes(byId[item.type]?.meta?.family) || /^(header|footer|en-?t[êe]te|pied de page|menu)/i.test(label);
    const all = info?.project && !nav ? briefPourSection(type, item, i, byId, fd.contenus) : [];
    // Règles dures (2026-11-10, après un essai où l'IA a réécrit de faux avis) :
    // 1. les avis clients ne sont jamais écrits par l'IA (à placer à la main) ;
    // 2. un contenu encore marqué [À VALIDER] ou [MANQUE] n'est pas envoyé.
    const briefs = all
      .filter((b) => b.key !== "temoignages")
      .map((b) => ({ ...b, champs: b.champs.map((c) => ({ ...c, valeur: sansNotes(c.valeur) })).filter((c) => c.valeur) }))
      .filter((b) => b.champs.length);
    const pourquoi = briefs.length ? "" : !all.length ? "" : all.every((b) => b.key === "temoignages") ? "avis clients : à placer à la main, jamais écrits par l'IA" : "contenu encore marqué [À VALIDER] ou [MANQUE] dans les Fondations";
    const tous = byId[item.type] ? aiTargets(item).texts : [];
    const genre = avisDeSection(tous, label);
    const avis = tous.filter((x) => genre(x)).map((x) => ({ ...x, genre: genre(x) }));
    const texts = tous.filter((x) => !genre(x));
    const sec = byId[item.type];
    const anat = sec?.meta?.anatomie ?? null;
    const role = sec ? familyOf(sec) : null;
    const preuve = anat?.preuve && anat.preuve !== "aucune" ? anat.preuve : null;
    const preuveOk = preuve ? planALaPreuve(fd.reponses?.preuves, preuve) : true;
    const sources = [...new Set([PLAN_SOURCES[anat?.role ?? role?.id], PLAN_SOURCES[anat?.role2], ...briefs.map((b) => b.label)].filter(Boolean))];
    const estAvis = (anat?.role ?? role?.id) === "temoignages";
    const action = nav ? "garder" : briefs.length && texts.length ? "ecrire" : estAvis || (!texts.length && avis.length) ? "avis" : !texts.length ? "rien" : "neutraliser";
    return { id: item.props.id, item, label: String(label).split(" — ")[0], nav, briefs, pourquoi, texts, avis, role, anat, preuve, preuveOk, sources, action };
  });
  const plan = {
    ecrire: rows.filter((r) => r.action === "ecrire").length,
    neutraliser: rows.filter((r) => r.action === "neutraliser").length,
    avis: rows.reduce((n, r) => n + r.avis.length, 0),
    preuves: [...new Set(rows.filter((r) => r.preuve && !r.preuveOk).map((r) => r.preuve))],
    concurrent: rows.reduce((n, r) => n + (r.anat?.concurrent?.length ?? 0), 0),
    sansAnalyse: rows.filter((r) => !r.anat && !r.nav).length,
    liens: rows.reduce((n, r) => n + (r.item.props.blocks_element ?? []).filter((b) => LIEN_EXTERNE.test(String(b.link ?? ""))).length, 0),
    nav: rows.filter((r) => r.nav).length,
  };
  // Nombres connus du projet : tout chiffre « qui engage » écrit par l'IA et
  // absent de cette liste est remplacé par une consigne entre crochets.
  const known = info?.project ? knownNumbers(info.project, root) : new Set();
  const ready = rows.filter((r) => r.briefs.length && r.texts.length);
  const chosen = picked ?? new Set(ready.map((r) => r.id));
  const toggle = (id) => {
    const next = new Set(chosen);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };
  const message = fd.message ?? {};
  const mecaChoisi = (fd.mecanismes ?? []).find((m) => m.id === fd.mecanismeChoisi?.id) ?? null;
  const angle = info?.angle ?? null;

  async function run() {
    const jobs = ready.filter((r) => chosen.has(r.id));
    const total = jobs.reduce((n, j) => n + j.texts.length, 0);
    const aNeutraliser = neutr ? rows.filter((r) => r.action === "neutraliser" || (r.action === "avis" && r.texts.length + r.avis.length)) : [];
    if (!total && !aNeutraliser.length) return setState({ error: "Coche au moins une section." });
    if (!confirm(`Remplir ${jobs.length} section(s) (${total} textes) avec le contenu des Fondations${aNeutraliser.length ? `, et neutraliser ${aNeutraliser.length} section(s) sans contenu prévu (leurs textes du concurrent sont remplacés, sans IA : un titre qui dit à quoi sert la section, du lorem ipsum dans le reste)` : ""} ? Les textes actuels seront remplacés (Ctrl+Z pour annuler).`)) return;
    // Suivi de ce qui est posé (finitions : textes encore d'origine, nombres).
    const poses = {};
    const poser = (id, vals) => {
      onApply(id, vals);
      poses[id] = { ...(poses[id] ?? {}), ...vals };
    };
    // Sections sans contenu dans les Fondations : plus de texte du concurrent
    // laissé tel quel ; une consigne visible à la place (gratuit, sans IA).
    let neutralises = 0;
    for (const r of aNeutraliser) {
      const vals = {};
      let titreFait = false;
      for (const x of r.texts) {
        if (GARDER_ELEMENT.test(x.role ?? "")) continue;
        // Lot 3 (2026-12-18) : le premier titre dit à quoi sert la section (sa famille),
        // le reste devient du lorem ipsum de même longueur ; jamais de lorem dans un titre.
        const titreLisible = r.role && !SANS_TITRE_LISIBLE.has(r.role.id) ? r.role.label : "";
        if (/^titre/i.test(x.role ?? "") && titreLisible && !titreFait) { vals[x.id] = { text: titreLisible }; titreFait = true; }
        else if (/^titre/i.test(x.role ?? "")) vals[x.id] = { text: `[${x.role} — ${titreLisible || "à écrire"}]` };
        else vals[x.id] = { text: loremDe(x.text) };
        neutralises++;
      }
      if (r.avis?.length) for (const x of r.avis) vals[x.id] = { text: CONSIGNE_AVIS[x.genre ?? "citation"] };
      if (Object.keys(vals).length) poser(r.id, vals);
    }
    let done = 0;
    let guarded = 0;
    let avisMis = 0;
    try {
      for (const job of jobs) {
        // Avis d'origine : jamais réécrits par l'IA, remplacés par une consigne visible.
        if (job.avis?.length) {
          poser(job.id, Object.fromEntries(job.avis.map((x) => [x.id, { text: CONSIGNE_AVIS[x.genre ?? genreAvis(x.text) ?? "citation"] }])));
          avisMis += job.avis.length;
        }
        const enAngle = angle && isAngleZone(job.item);
        const contexte = {
          marque: root.marque ?? "",
          produit: root.produit ?? "",
          typeDePage: root.pageType ?? "",
          section: job.briefs.map((b) => ({ section: b.label, role: b.why, contenu: Object.fromEntries(b.champs.map((c) => [c.label, c.valeur])) })),
          messageCentral: {
            promesse: message.promesse ?? "",
            mecanisme: message.mecanisme ?? "",
            preuves: (message.preuves ?? []).filter(Boolean),
            objections: (message.objections ?? []).filter((o) => o?.objection),
          },
          ...(enAngle ? { angle: { titre: angle.titre, avatar: angle.avatar, douleur: angle.douleur, promesse: angle.promesse } } : {}),
          // Lot 3 (2026-11-18) : offre de la fiche, mécanisme choisi, brief.
          ...(info?.project?.offreFiche ? { offre: resumeFiche(info.project.offreFiche) } : {}),
          ...(fd.mecanismeChoisi?.aucun ? { mecanismeChoisi: { aucun: true, consigne: "Pas de mécanisme : le produit se vend par son usage, son design ou son offre. N'invente aucune explication scientifique." } } : {}),
          ...(mecaChoisi ? { mecanismeChoisi: { nom: mecaChoisi.nom, probleme: mecaChoisi.ump, solution: mecaChoisi.ums, hypothese: mecaChoisi.statut !== "etaye", interdits: mecaChoisi.interdits } } : {}),
          ...(fd.brief && Object.keys(fd.brief).length ? { briefCampagne: { avatar: fd.brief.avatar, situation: fd.brief.situation, conscience: fd.brief.conscience, trafic: fd.brief.trafic, promessePub: fd.brief.promessePub, action: fd.brief.action } } : {}),
        };
        for (let i = 0; i < job.texts.length; i += 40) {
          const batch = job.texts.slice(i, i + 40);
          setState({ busy: true, step: `${done} / ${total} textes écrits…` });
          const res = await fetch("/api/ia/textes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page: pageName, // coût imputé au projet de la page (plafond)
              items: batch,
              prompt:
                "Écris chaque texte de cette section à partir du BRIEF du contexte (« section » → « contenu ») : c'est le contenu validé dans les Fondations du projet pour cette section de la page. Répartis ce contenu dans les textes selon leur rôle (titre, sous-titre, liste, avis, bouton…), en gardant la longueur de chaque texte et ses balises de mise en forme. N'ajoute aucune information, aucun chiffre, aucune preuve ni aucun avis absent du brief, du message central ou de l'offre (fiche d'offre ; un mécanisme marqué « hypothese » ne se présente jamais comme prouvé). Un passage du brief entre crochets (« [MANQUE … ] », « [À VALIDER … ] ») n'est pas une information : ne le recopie pas et n'invente rien à la place ; à cet endroit, reste général. Ne recopie pas les notes destinées à l'équipe (« coché d'avance », « en petit dessous », « ne pas écrire… »). Garde les signes † et * des allégations. La page d'origine vend UN AUTRE produit, d'une autre marque : n'en garde aucun nom de marque ou de produit, aucun prix, aucune monnaie, aucun chiffre, aucun avis, aucun ingrédient, aucun animal ni aucune promesse. Avis clients : recopie chaque avis du brief mot pour mot, avec son auteur, un avis par emplacement ; ne mélange pas deux avis, ne les complète pas, n'en crée pas ; n'écris ni « achat vérifié », ni note moyenne, ni nombre d'avis, ni répartition par étoiles si le brief ne les donne pas. S'il y a moins de contenu que de textes : un texte en trop qui est un simple libellé (« Quantité », « Voir plus », un intertitre neutre) est adapté au produit ; un texte en trop qui portait une information de la page d'origine (nom, prix, chiffre, avis, promesse, caractéristique) devient une consigne courte entre crochets qui dit quoi écrire, par exemple « [Avis client à ajouter] », « [Prix à compléter] », « [Bénéfice à compléter] ». Mieux vaut une consigne entre crochets qu'une information non prouvée. Si un titre annonce un nombre (« 3 étapes », « 5 raisons »), il doit être égal au nombre d'éléments que tu écris dans la section." +
                (enAngle ? " Cette section est une zone d'angle : parle à l'avatar de l'angle du contexte, de sa douleur, vers sa promesse, sans contredire le brief." : "") +
                " " +
                consigneLangue(root),
              contexte,
            }),
          });
          const body = await iaJson(res);
          // Garde-fou : un chiffre qui engage (prix, %, durée, nombre d'avis…)
          // absent du projet ne passe pas, quoi qu'ait écrit l'IA.
          const safe = body.items.map((x) => {
            const figure = hasUnknownFigure(x.text, known);
            // Affirmation forte sans preuve (label, étude, médecin, presse,
            // classement) : bloquée comme un chiffre inventé (2026-11-17).
            const claim = !figure && info?.project && hasUnknownClaim(x.text, knownClaims(info.project, root));
            if (!figure && !claim) return x;
            guarded++;
            return { ...x, text: figure ? "[À compléter : chiffre absent des Fondations]" : "[À compléter : preuve absente des Fondations]" };
          });
          poser(job.id, Object.fromEntries(safe.map((x) => [x.id, { text: x.text }])));
          done += batch.length;
        }
      }

      // ---- Finitions (2026-12-01) ----
      const typePage = root.pageType ?? "";
      const preVente = ["advertorial", "listicle", "comparatif"].includes(typePage);
      const cibleAchat = preVente ? (/^https?:\/\//.test(String(root.pageAchat ?? "")) ? root.pageAchat : "") : "#offre";
      const achat = rows.find((r) => !r.nav && ROLES_ACHAT.includes(r.anat?.role ?? r.role?.id));
      let liens = 0;
      let aRelier = 0;
      let alts = 0;
      let adaptes = 0;
      let nombres = 0;
      // 1. Descriptions des images d'origine (texte alternatif) et 2. liens vers le site d'origine.
      for (const r of rows) {
        const types = Object.fromEntries((byId[r.item.type]?.meta?.arbre ? leavesOf(treeForItem(r.item)) : []).map((l) => [l.key, l.type]));
        const vals = {};
        for (const b of r.item.props.blocks_element ?? []) {
          if (isImageType(types[b.slot] ?? "") && plain(b.text ?? "") && !plain(b.text).startsWith("[") && (!b.image || /\/imports\//.test(String(b.image)))) {
            vals[b.slot] = { ...(vals[b.slot] ?? {}), text: `[Image à remplacer — ${r.label}]` };
            alts++;
          }
          const lien = String(b.link ?? "");
          if (lien && LIEN_EXTERNE.test(lien)) {
            const n = !r.nav && r !== achat ? cibleAchat : "";
            vals[b.slot] = { ...(vals[b.slot] ?? {}), link: n };
            if (n) liens++;
            else aRelier++;
          }
        }
        if (Object.keys(vals).length) poser(r.id, vals);
      }
      if (achat && cibleAchat === "#offre" && liens && !achat.item.props.atl_ancre) poser(achat.id, { "@props": { atl_ancre: "offre" } });
      // 3. Textes que rien n'a changés (en-tête, pied de page, libellés courts) : adaptés par l'IA.
      const encoreOrigine = (r) => {
        const p = poses[r.id] ?? {};
        return (byId[r.item.type] ? aiTargets(r.item).texts : []).filter((x) => {
          const t = plain(x.text);
          if (!t || t.startsWith("[") || SANS_LETTRE.test(t)) return false;
          return !p[x.id] || plain(p[x.id].text ?? "") === t;
        });
      };
      for (const r of rows) {
        const restants = encoreOrigine(r);
        for (let i = 0; i < restants.length; i += 40) {
          const batch = restants.slice(i, i + 40);
          setState({ busy: true, step: `Interface : « ${r.label} »…` });
          const res = await fetch("/api/ia/textes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ page: pageName, items: batch, prompt: PROMPT_INTERFACE + consigneLangue(root), contexte: { marque: root.marque ?? "", produit: root.produit ?? "", section: r.label, typeDePage: typePage } }),
          });
          const body = await iaJson(res);
          const avant = Object.fromEntries(batch.map((x) => [x.id, plain(x.text)]));
          const changes = body.items
            .map((x) => (hasUnknownFigure(x.text, known) ? { ...x, text: "[À compléter : chiffre absent des Fondations]" } : x))
            .filter((x) => avant[x.id] != null && plain(x.text) !== avant[x.id]);
          if (changes.length) poser(r.id, Object.fromEntries(changes.map((x) => [x.id, { text: x.text }])));
          adaptes += changes.length;
        }
      }
      // 4. Nombre annoncé dans un titre (« 3 étapes ») = nombre d'éléments numérotés de la section.
      for (const r of rows) {
        const p = poses[r.id] ?? {};
        const textes = (byId[r.item.type] ? aiTargets(r.item).texts : []).map((x) => ({ id: x.id, t: p[x.id]?.text ?? x.text }));
        const numeros = new Set(textes.map((x) => /^\s*(\d{1,2})[.)]\s/.exec(plain(x.t))?.[1]).filter(Boolean));
        if (numeros.size < 2) continue;
        const vals = {};
        for (const x of textes) {
          const m = ANNONCE_NOMBRE.exec(plain(x.t));
          if (!m) continue;
          const n = /^\d+$/.test(m[1]) ? Number(m[1]) : MOTS_NOMBRES[m[1].toLowerCase()];
          if (n && n !== numeros.size) vals[x.id] = { text: corrigerNombre(x.t, numeros.size) };
        }
        if (Object.keys(vals).length) {
          poser(r.id, vals);
          nombres += Object.keys(vals).length;
        }
      }
      setState({
        done: `${liens || aRelier ? `Liens : ${liens} relié(s) ${cibleAchat === "#offre" ? "au bloc d'achat (#offre)" : "à la page d'achat"}${aRelier ? `, ${aRelier} retiré(s) à relier (en-tête, pied de page, bloc d'achat${preVente && !cibleAchat ? ", page d'achat non réglée" : ""})` : ""}. ` : ""}${alts ? `${alts} description(s) d'image d'origine neutralisée(s). ` : ""}${adaptes ? `${adaptes} texte(s) d'interface adapté(s) (langue, marque, comptes). ` : ""}${nombres ? `${nombres} nombre(s) annoncé(s) recalé(s) sur la section. ` : ""}${neutralises ? `${neutralises} texte(s) du concurrent neutralisé(s) dans ${aNeutraliser.length} section(s) sans contenu prévu. ` : ""}${avisMis ? `${avisMis} texte(s) d'avis clients mis de côté (consigne « À REMPLACER » : place tes vrais avis à la main). ` : ""}${done} textes écrits depuis les Fondations${guarded ? `, dont ${guarded} remplacé(s) par une consigne entre crochets (chiffre ou preuve absents des Fondations)` : ""}. Vérifie avec l'outil Couverture → Fidélité aux Fondations. Vérifie les propositions ci-dessous, puis applique celles que tu gardes.`,
      });
    } catch (e) {
      setState({ error: `${e.message} (${done} / ${total} déjà écrits)` });
    }
  }

  if (!info) return <p className="atl-aibox__hint">Chargement du projet…</p>;
  if (info.error || !info.project) return <p className="atl-topbar__error">{info.error ?? "Cette page n'est rattachée à aucun projet : pas de Fondations à reprendre."}</p>;
  const typeLabel = pageTypeById[type]?.label ?? "type non réglé";
  return (
    <div className="atl-aibox">
      <p className="atl-aibox__title">📐 Remplir depuis les Fondations</p>
      <p className="atl-aibox__hint">
        Chaque section cochée reçoit le contenu préparé dans les Fondations du projet « {info.project.nom} » pour ce type de page ({typeLabel}), partie 9. Rien n'est inventé : ce qui est marqué [MANQUE] n'est pas écrit.
        {angle ? ` Page de l'angle « ${angle.titre} » : ses zones d'angle parlent à cet avatar.` : ""}
      </p>
      {!TYPES_CONTENU.includes(type) && <p className="atl-topbar__error">Ce type de page ({typeLabel}) n'a pas de carte dans les Fondations. Règle le type de page (⚙ Réglages de la page).</p>}
      {TYPES_CONTENU.includes(type) && !ready.length && (
        <p className="atl-topbar__error">Aucune section de cette page n'a de contenu prêt : remplis d'abord la carte « {typeLabel} » dans les Fondations du projet (partie 9).</p>
      )}
      <div className="atl-plan__resume">
        <b>Plan de la page</b> (gratuit, rien n'est encore écrit) : {plan.ecrire} section(s) à écrire depuis les Fondations · {plan.neutraliser} sans contenu prévu (à neutraliser)
        {plan.avis ? ` · ${plan.avis} avis clients à remplacer par tes vrais avis` : ""}
        {plan.preuves.length ? ` · preuves exigées que tu n'as pas : ${plan.preuves.join(", ")}` : ""}
        {plan.concurrent ? ` · ${plan.concurrent} élément(s) du concurrent repérés` : ""}
        {plan.sansAnalyse ? ` · ${plan.sansAnalyse} section(s) sans analyse IA (rôle deviné d'après les mots)` : ""}
        <br />
        Finitions : {plan.liens ? `${plan.liens} lien(s) vers le site d'origine reliés au bloc d'achat${["advertorial", "listicle", "comparatif"].includes(type) ? " (page d'achat)" : ""} ou retirés · ` : ""}descriptions des images d'origine neutralisées · en-tête, pied de page et libellés non traduits adaptés par l'IA (langue, marque, comptes) · nombres annoncés dans les titres recalés.
      </div>
      <ul className="atl-fill atl-plan">
        {rows.map((r, i) => {
          const ok = r.briefs.length && r.texts.length;
          const [libAction, clsAction] = PLAN_ACTIONS[r.action];
          return (
            <li key={r.id} className={ok ? "" : "is-off"}>
              <label>
                <input type="checkbox" disabled={!ok || state?.busy} checked={Boolean(ok) && chosen.has(r.id)} onChange={() => toggle(r.id)} />
                <span>
                  <b>
                    {i + 1}. {r.label} <em className={`atl-plan__action ${clsAction}`}>{libAction}</em>
                  </b>
                  <small>
                    {r.role ? `Rôle : ${r.role.label}` : ""}
                    {r.action === "ecrire" ? ` · reçoit : ${r.sources.join(" + ")} · ${r.texts.length} texte(s)` : ""}
                    {r.action === "neutraliser" ? ` · rien dans les Fondations pour cette section : ${r.texts.length} texte(s) du concurrent seront remplacés (titre de la section + lorem ipsum)` : ""}
                    {r.action === "garder" ? " · en-tête ou pied de page : laissé tel quel, à vérifier" : ""}
                    {r.action === "rien" ? " · pas de texte" : ""}
                    {r.action === "avis" ? " · section d'avis : ses avis du concurrent deviennent « À REMPLACER : avis client réel » ; place tes vrais avis à la main (jamais écrits par l'IA)" : ""}
                  </small>
                  {r.preuve && <small className={r.preuveOk ? "atl-plan__ok" : "atl-plan__warn"}>{r.preuveOk ? `Exige ${PREUVE_NOM[r.preuve] ?? r.preuve} : présent dans tes Fondations` : `Exige ${PREUVE_NOM[r.preuve] ?? r.preuve} : absent de tes Fondations (rien ne sera inventé, consignes à la place)`}</small>}
                  {r.avis.length > 0 && r.action !== "avis" && <small className="atl-plan__warn">{r.avis.length} avis du concurrent : remplacés par « À REMPLACER : avis client réel »</small>}
                  {r.anat?.concurrent?.length > 0 && <small className="atl-plan__conc">Concurrent à retirer : {r.anat.concurrent.join(" · ")}</small>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {plan.neutraliser > 0 && (
        <label className="atl-plan__neutr">
          <input type="checkbox" checked={neutr} onChange={(e) => setNeutr(e.target.checked)} /> Neutraliser aussi les {plan.neutraliser} section(s) sans contenu prévu (consignes à la place des textes du concurrent, sans IA)
        </label>
      )}
      {ready.length > 0 && (
        <p className="atl-aibox__hint">
          <button type="button" className="atl-linkbtn" onClick={() => setPicked(new Set(ready.map((r) => r.id)))}>
            tout cocher
          </button>{" "}
          ·{" "}
          <button type="button" className="atl-linkbtn" onClick={() => setPicked(new Set())}>
            tout décocher
          </button>
        </p>
      )}
      <button type="button" className="atl-aibox__go" disabled={state?.busy || (!ready.some((r) => chosen.has(r.id)) && !(neutr && plan.neutraliser))} onClick={run}>
        {state?.busy ? "Écriture en cours…" : `Remplir ${ready.filter((r) => chosen.has(r.id)).length} section(s)${neutr && plan.neutraliser ? ` + neutraliser ${plan.neutraliser}` : ""}`}
      </button>
      {state?.busy && <p className="atl-aidlg__step">{state.step}</p>}
      {state?.done && <p className="atl-topbar__ok">{state.done}</p>}
      {state?.error && <p className="atl-topbar__error">{state.error}</p>}
    </div>
  );
}

// ---- Décliner pour cet angle : seules les zones d'angle sont réécrites ----
// (sections marquées « Angle » dans Structure ; le socle ne bouge pas). Brief :
// la carte de l'angle (avatar, douleur, promesse) + le message central des
// Fondations du projet.
function DeclinePage({ content, root, onApply }) {
  const [info, setInfo] = useState(null);
  const [angleId, setAngleId] = useState("");
  const [state, setState] = useState(null);
  useEffect(() => {
    pageRole(pageName, root)
      .then((r) => {
        setInfo(r);
        setAngleId(r.angle?.id ?? "");
      })
      .catch((e) => setInfo({ error: e.message }));
  }, [root.projet]);
  const angles = (info?.project?.angles ?? []).filter((a) => a.choisi);
  const angle = angles.find((a) => a.id === angleId);
  const zones = content.filter(isAngleZone);
  const message = info?.project?.fondations?.message ?? {};

  async function run() {
    if (!angle) return setState({ error: "Choisis l'angle de cette page." });
    let items = zones;
    // Page copiée avant le marquage de la mère : on reprend ses zones.
    if (!items.length && info.motherName && info.motherName !== pageName) {
      const mother = await getPage(info.motherName).catch(() => null);
      const ids = mother ? zonesFromMother(content, mother.content ?? []) : new Set();
      items = content.filter((it) => ids.has(it.props.id));
    }
    if (!items.length) return setState({ error: "Aucune zone d'angle : marque-les d'abord dans Structure (bouton Socle / Angle de chaque section)." });
    const jobs = items.map((item) => ({ id: item.props.id, texts: byId[item.type] ? aiTargets(item).texts : [] })).filter((j) => j.texts.length);
    const total = jobs.reduce((n, j) => n + j.texts.length, 0);
    if (!total) return setState({ error: "Aucun texte dans les zones d'angle." });
    if (!confirm(`Décliner les ${total} textes des ${jobs.length} zones d'angle pour « ${angle.titre} » ? Le socle ne change pas.`)) return;
    const contexte = {
      marque: root.marque ?? "",
      produit: root.produit ?? "",
      typeDePage: root.pageType ?? "",
      infosProduit: (root.infos ?? "").slice(0, 6000),
      angle: { titre: angle.titre, lentille: angle.lentille, avatar: angle.avatar, douleur: angle.douleur, promesse: angle.promesse },
      messageCentral: {
        promesse: message.promesse ?? "",
        mecanisme: message.mecanisme ?? "",
        preuves: (message.preuves ?? []).filter(Boolean),
        objections: (message.objections ?? []).filter((o) => o?.objection),
      },
    };
    let done = 0;
    try {
      for (const job of jobs) {
        for (let i = 0; i < job.texts.length; i += 40) {
          const batch = job.texts.slice(i, i + 40);
          setState({ busy: true, step: `${done} / ${total} textes déclinés…` });
          const res = await fetch("/api/ia/textes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page: pageName, // coût imputé au projet de la page (plafond, audit Gemini 1.3)
              savoir: true,
              items: batch,
              prompt:
                "Décline chaque texte pour l'ANGLE du contexte. Ces textes sont les zones d'angle de la page (titre, accroche, ouverture, problème, bénéfices, avis mis en avant, boutons) : parle directement à l'avatar de l'angle et à sa douleur, et mène vers la promesse de l'angle, en restant fidèle au message central (même produit, même mécanisme, même offre). Garde le rôle du texte dans la page, sa longueur et ses balises de mise en forme. Ne change ni les prix, ni l'offre, ni la garantie, ni les chiffres ; n'invente aucune preuve, étude ou avis. " +
                consigneLangue(root),
              contexte,
            }),
          });
          const body = await iaJson(res);
          onApply(job.id, Object.fromEntries(body.items.map((x) => [x.id, { text: x.text }])));
          done += batch.length;
        }
      }
      setState({ done: `${done} textes déclinés pour « ${angle.titre} ». Vérifie les propositions ci-dessous, puis applique celles que tu gardes.` });
    } catch (e) {
      setState({ error: `${e.message} (${done} / ${total} déjà déclinés)` });
    }
  }

  if (!info) return <p className="atl-aibox__hint">Chargement du projet…</p>;
  if (info.error || !info.project) return <p className="atl-topbar__error">{info.error ?? "Cette page n'est rattachée à aucun projet : pas d'angle à décliner."}</p>;
  return (
    <div className="atl-aibox">
      <p className="atl-aibox__title">🎯 Décliner pour cet angle</p>
      <p className="atl-aibox__hint">
        Réécrit seulement les zones d'angle ({zones.length || "à reprendre de la page mère"}) : hero, ouverture, problème, bénéfices, avis mis en avant, boutons. Le socle (offre, preuves, garantie, FAQ, bloc d'achat) ne change pas. Brief : la carte de l'angle et le message central des Fondations.
      </p>
      {info.role === "mere" && <p className="atl-topbar__error">C'est la page mère : décliner la réécrit pour un autre angle. En général, on décline plutôt ses copies (pages d'angle).</p>}
      <select value={angleId} onChange={(e) => setAngleId(e.target.value)} disabled={state?.busy}>
        <option value="">— Choisir l'angle —</option>
        {angles.map((a) => (
          <option key={a.id} value={a.id}>
            {a.titre}
            {a.page === pageName ? " (cette page)" : ""}
          </option>
        ))}
      </select>
      {angle && (
        <p className="atl-aibox__hint">
          {angle.avatar && <><b>Avatar :</b> {angle.avatar}<br /></>}
          {angle.douleur && <><b>Douleur :</b> {angle.douleur}<br /></>}
          {angle.promesse && <><b>Promesse :</b> {angle.promesse}</>}
        </p>
      )}
      {!message.promesse && <p className="atl-aibox__hint">Message central vide dans les Fondations : la déclinaison sera moins précise.</p>}
      <button type="button" className="atl-aibox__go" disabled={state?.busy || !angle} onClick={run}>
        {state?.busy ? "Déclinaison en cours…" : "Décliner les zones d'angle"}
      </button>
      {state?.busy && <p className="atl-aidlg__step">{state.step}</p>}
      {state?.done && <p className="atl-topbar__ok">{state.done}</p>}
      {state?.error && <p className="atl-topbar__error">{state.error}</p>}
    </div>
  );
}

function TranslatePage({ content, root, onApply, onLangue }) {
  // Par défaut : l'autre langue que celle de la page.
  const [langue, setLangue] = useState(langueOf(root).code === "en" ? "français du Québec" : "anglais américain");
  const [state, setState] = useState(null);
  async function run() {
    const jobs = content.map((item) => ({ id: item.props.id, texts: byId[item.type] ? aiTargets(item).texts : [] })).filter((j) => j.texts.length);
    const total = jobs.reduce((n, j) => n + j.texts.length, 0);
    if (!total) return setState({ error: "Aucun texte à traduire." });
    if (!confirm(`Traduire les ${total} textes de la page en ${langue} ?`)) return;
    let done = 0;
    try {
      for (const job of jobs) {
        for (let i = 0; i < job.texts.length; i += 40) {
          const batch = job.texts.slice(i, i + 40);
          setState({ busy: true, step: `${done} / ${total} textes traduits…` });
          const res = await fetch("/api/ia/textes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              page: pageName, // coût imputé au projet de la page (plafond, audit Gemini 1.3)
              items: batch,
              regles: false, // une traduction ne réécrit pas : pas de règles de copy
              prompt: `Traduis chaque texte en ${langue}, de façon naturelle et vendeuse pour une page de vente (pas mot à mot). Garde les chiffres, les noms de marque et de produit, les balises de mise en forme, et une longueur proche de l'original.`,
              contexte: { produit: root.produit ?? "", typeDePage: root.pageType ?? "" },
            }),
          });
          const body = await iaJson(res);
          onApply(job.id, Object.fromEntries(body.items.map((x) => [x.id, { text: x.text }])));
          done += batch.length;
        }
      }
      if (/^(anglais|français)/.test(langue)) onLangue?.(langue.startsWith("anglais") ? "en" : "fr");
      setState({ done: `${done} textes traduits en ${langue}. Vérifie les propositions ci-dessous, puis applique celles que tu gardes.` });
    } catch (e) {
      setState({ error: `${e.message} (${done} / ${total} déjà traduits)` });
    }
  }
  return (
    <div className="atl-aibox">
      <p className="atl-aibox__title">🌐 Traduire la page</p>
      <p className="atl-aibox__hint">Tous les textes de la page, dans une autre langue, en gardant la mise en forme et la longueur.</p>
      <select value={langue} onChange={(e) => setLangue(e.target.value)} disabled={state?.busy}>
        {LANGUES.map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </select>
      <button type="button" className="atl-aibox__go" disabled={state?.busy} onClick={run}>
        {state?.busy ? "Traduction en cours…" : "Traduire toute la page"}
      </button>
      {state?.busy && <p className="atl-aidlg__step">{state.step}</p>}
      {state?.done && <p className="atl-topbar__ok">{state.done}</p>}
      {state?.error && <p className="atl-topbar__error">{state.error}</p>}
    </div>
  );
}
