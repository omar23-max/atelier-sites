// Projets et templates, partagés par l'atelier et le catalogue.
//
// Projet : un produit ou une gamme qu'on lance (projets/<id>.json). Ses pages
// (accueil, page produit, landings, à propos…) portent `root.props.projet`.
// Template : un site ou une page importé (imports/<nom>/) ; sa page « mirror »
// sert de point de départ aux pages des projets.
import { pageTypeById } from "./engine/page-types.js";
import { placeholderContent } from "./engine/placeholders.js";
import { sectionsIndex } from "./engine/sections.js";

export const slug = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export const NAME = /^[a-z0-9][a-z0-9-]*$/;

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Erreur");
  return data;
}

// Noms déjà portés par une page supprimée, et date des captures (2026-12-24).
let anciensNoms = new Set();
export const capturesPages = new Map(); // page → { captureLe, modifieLe } en ms
export async function listPages() {
  const [liste, anciens] = await Promise.all([api("GET", "/api/pages?details=1"), api("GET", "/api/pages?anciens=1").catch(() => null)]);
  if (anciens) anciensNoms = new Set([...anciens, ...liste.map((p) => p.name)]);
  for (const p of liste) capturesPages.set(p.name, { captureLe: p.captureLe ?? 0, modifieLe: Date.parse(p.modifieLe) || 0 });
  return liste;
}

// Renommer une page (2026-11-30) : « page de la marque X » → « marque Y ».
// Change le nom affiché partout (titre de la page + nomPage) ; l'adresse
// (?page=…) reste la même, pour ne casser ni les liens, ni les médias, ni
// l'historique. Renvoie le nouveau nom, ou null si annulé.
export async function renommerPage(name, actuel = "") {
  const saisi = window.prompt("Nouveau nom de la page\n(ex. « Page produit — marque Y »)\n\nL'adresse de la page ne change pas.", actuel);
  const nom = saisi?.trim();
  if (!nom || nom === actuel) return null;
  const lu = await fetch(`/api/pages/${name}`);
  if (!lu.ok) throw new Error("Page introuvable.");
  const rev = lu.headers.get("ETag");
  const page = await lu.json();
  page.root = { ...page.root, props: { ...page.root?.props, title: nom, nomPage: nom } };
  const res = await fetch(`/api/pages/${name}`, { method: "PUT", headers: { "Content-Type": "application/json", ...(rev ? { "If-Match": rev } : {}) }, body: JSON.stringify(page) });
  if (res.status === 409) throw new Error("La page a été modifiée ailleurs entre-temps : recharge puis recommence.");
  if (!res.ok) throw new Error("Le nouveau nom n'a pas pu être enregistré.");
  return nom;
}
export const listProjects = () => api("GET", "/api/projects");
// Archiver (true) ou remettre en cours (false) : rien n'est supprimé ni déplacé.
export const archiverProjet = (id, archiver) => api("POST", `/api/projects/${id}/archive`, { archiver });
// Projets proposés dans les listes : sans les archivés, sauf celui déjà choisi.
export const projetsActifs = (projets, garder = null) => (projets ?? []).filter((p) => !p.archiveLe || p.id === garder);
// Templates rangés par score de vente, du plus haut au plus faible (2026-11-09) :
// partout où on les liste (catalogue, « Partir de… », nouveau projet).
const scoreOf = (t) => (typeof t?.propositions?.score === "number" ? t.propositions.score : -1);
export const listTemplates = () => api("GET", "/api/templates").then((list) => [...list].sort((a, b) => scoreOf(b) - scoreOf(a)));
export const templateScore = scoreOf;
export const listMedias = (page) => api("GET", `/api/medias/${page}`);
export const getPage = (name) => api("GET", `/api/pages/${name}`);

// Nouveau produit d'un projet : ses pages prennent le nouveau nom (produit et
// titre « Produit — Type — angle »). Un titre retouché à la main garde sa fin :
// seul l'ancien nom du produit, en tête, est remplacé. Renvoie le nombre de pages.
export async function renameProductInPages(names, oldProduit, newProduit) {
  let n = 0;
  for (const name of names) {
    const page = await getPage(name);
    const props = page.root?.props ?? {};
    const type = pageTypeById[props.pageType];
    const built = [newProduit, type?.label, props.profil].filter(Boolean).join(" — ");
    const title = String(props.title ?? "");
    const nextTitle = oldProduit && title.startsWith(oldProduit) ? newProduit + title.slice(oldProduit.length) : built;
    page.root = { ...page.root, props: { ...props, produit: newProduit, title: nextTitle } };
    await api("PUT", `/api/pages/${name}`, page);
    n++;
  }
  return n;
}
// Une page reliée à un angle prend son nom comme profil, et son titre
// « Produit — Type — angle » suit (la fin d'un titre retouché est remplacée
// seulement si elle était l'ancien profil).
export async function setPageProfile(name, profil) {
  const page = await getPage(name);
  const props = page.root?.props ?? {};
  if (props.profil === profil) return false;
  const old = String(props.profil ?? "");
  const title = String(props.title ?? "");
  const built = [props.produit, pageTypeById[props.pageType]?.label, profil].filter(Boolean).join(" — ");
  const nextTitle = old && title.endsWith(old) ? title.slice(0, title.length - old.length) + profil : built;
  page.root = { ...page.root, props: { ...props, profil, title: nextTitle } };
  await api("PUT", `/api/pages/${name}`, page);
  return true;
}
export const saveProject = (project) => api("PUT", `/api/projects/${project.id}`, project);

// Crée une page. source = nom d'une page à copier (page d'un projet ou page
// mirror d'un template) : mêmes sections, même design, même import d'origine.
// Empreinte du contenu d'une page : sert à savoir si elle a été modifiée dans
// l'éditeur depuis sa création (ou depuis le dernier changement d'origine).
export function empreinte(content = []) {
  const s = JSON.stringify(content ?? []);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return `${s.length}-${(h >>> 0).toString(36)}`;
}

// Origine d'une page (2026-11-08) : root.props.origine = { type: "vide" |
// "template" | "page" | "lien", source, url, le, empreinte }.
// vierge : sans les textes ni les images d'origine (consignes « [ Titre H2 — 7 mots ] », images vides).
export async function createPage({ name, projet = "", produit = "", pageType, profil = "", pageAchat = "", source = "", origine = null, vierge = false }, existing = []) {
  if (!pageType) throw new Error("Choisis le type de page.");
  if (!projet) throw new Error("Une page appartient toujours à un projet : choisis-le ou crée-le.");
  if (!NAME.test(name)) throw new Error("Nom de page invalide : minuscules, chiffres et tirets.");
  if (existing.some((p) => p.name === name)) throw new Error(`La page « ${name} » existe déjà.`);
  let page = { root: { props: {} }, content: [] };
  if (source) page = await getPage(source);
  if (vierge && page.content?.length) page.content = placeholderContent(page.content, sectionsIndex);
  const type = pageTypeById[pageType];
  page.root = {
    ...page.root,
    props: {
      ...page.root?.props,
      title: [produit, type.label, profil].filter(Boolean).join(" — "),
      pageType,
      projet,
      produit,
      profil,
      pageAchat: type.achat ? "" : pageAchat,
      ...(origine ? { origine: { ...origine, ...(vierge ? { vierge: true } : {}), le: new Date().toISOString(), empreinte: empreinte(page.content) } } : {}),
    },
  };
  await api("PUT", `/api/pages/${name}`, page);
  oublierPlan(name);
  return name;
}

// Plan et briefs de Claude gardés dans le navigateur sous le nom de la page :
// faits pour l'ancien template, ils partent quand la page en change.
function oublierPlan(name) {
  try {
    for (const k of ["atl-claude-plan-", "atl-claude-images-"]) localStorage.removeItem(k + name);
  } catch {}
}

// Changer l'origine d'une page : son contenu est remplacé (copie de sécurité
// avant, dans l'Historique). « template » / « page » : reprend la page source
// (mirrorIntoPage garde titre, projet, produit, type) ; « vide » et « lien » :
// page vidée (le lien est rempli ensuite par la demande d'import).
export async function changePageOrigin(name, { type, source = "", url = "" }) {
  if (type === "template" || type === "page") await mirrorIntoPage(name, source);
  else await api("POST", `/api/pages/${name}/snapshot`).catch(() => {});
  const page = await getPage(name);
  if (type === "vide" || type === "lien") (page.content = []), oublierPlan(name);
  page.root = {
    ...page.root,
    props: { ...page.root?.props, origine: { type, source, url, le: new Date().toISOString(), empreinte: empreinte(page.content) } },
  };
  await api("PUT", `/api/pages/${name}`, page);
}

// « Miroring dans la page actuelle » : la page reprend toutes les sections, le
// design et l'import d'origine du template, et garde son projet, son titre,
// son produit et son type. Copie de sécurité avant (Historique).
export async function mirrorIntoPage(name, source, { vierge = false } = {}) {
  const [page, tpl] = await Promise.all([getPage(name), getPage(source)]);
  const own = page.root?.props ?? {};
  await api("POST", `/api/pages/${name}/snapshot`).catch(() => {});
  const next = {
    ...tpl,
    // Miroring sans textes ni images d'origine (2026-11-17) : mise en page et
    // design du template, consignes à la place des textes, images vides.
    content: vierge ? placeholderContent(tpl.content ?? [], sectionsIndex) : tpl.content,
    root: {
      ...tpl.root,
      props: { ...tpl.root?.props, ...Object.fromEntries(["title", "projet", "produit", "profil", "pageType", "pageAchat", "langue"].filter((k) => own[k]).map((k) => [k, own[k]])) },
    },
  };
  await api("PUT", `/api/pages/${name}`, next);
  oublierPlan(name);
  return next.content?.length ?? 0;
}

// Nom de fichier proposé pour une page de projet.
export const pageNameFor = (projet, pageType, profil) => slug([projet, pageType, profil].filter(Boolean).join(" "));

// Nom libre pour une nouvelle page : « …-landing », sinon « …-landing-2 »,
// « -3 »… (plusieurs pages du même type dans un projet, une par angle).
// Un nom de page supprimée n'est jamais repris : sa capture et son plan reviendraient avec.
export function uniquePageName(base, existing = []) {
  const taken = new Set([...anciensNoms, ...existing.map((p) => p.name ?? p.info?.name)]);
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  return name;
}

// Corbeille commune : kind = pages, projets, designs, templates, demandes.
export const trashItem = (kind, id) => api("POST", `/api/corbeille/${kind}/${id}`);
export const listBin = () => api("GET", "/api/corbeille");
export const restoreBin = (kind, entry) => api("POST", `/api/corbeille/${kind}/${entry}/restore`);

// Message d'alerte avant de supprimer, avec ce qui part en même temps.
export function confirmDelete(what, details = []) {
  const lines = [`Supprimer ${what} ?`, "", ...details, "", "Tout part dans la corbeille du catalogue et reste restaurable."];
  return confirm(lines.filter((l, i) => l || i < lines.length - 1).join("\n"));
}
