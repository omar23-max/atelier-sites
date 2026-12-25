import { useEffect, useMemo, useState } from "react";
import { WorkspaceSwitch } from "../workspace-switch.jsx";
import { createPage, uniquePageName } from "../projects.js";
import { catalogueSections as allSections, sections as everySection, useFull } from "../engine/sections.js";
import { FAMILIES, familyOf } from "../engine/families.js";
import { defaultPropsFor, renderSectionHtml } from "../engine/render.js";
import { applyDesign } from "../engine/design.js";
import { Enrichir, METHODS } from "./Enrichir.jsx";
import { DesignsView } from "./Designs.jsx";
import { designById, designs } from "../engine/designs.js";
import { HoverPreviewProvider } from "./hover.jsx";
import { OriginBar, originLabel, templateOf, useOrigins } from "./origins.jsx";
import { CarteInfos, Menu, TemplatesView } from "./Templates.jsx";
import { PageSelect, Viewer } from "./Viewer.jsx";
import { ProjectDetail, ProjectsView } from "./Projets.jsx";
import { PagesView } from "./Pages.jsx";
import { ComptesView } from "./Comptes.jsx";
if (location.hash === "#agents") location.replace(`/agents.html${location.search}`);
import { confirmDelete, listPages, listProjects, listTemplates, templateScore } from "../projects.js";
import { PAGE_TYPES } from "../engine/page-types.js";

// Libellés courts du menu « Templates par type ».
const TYPE_MENU = { produit: "Pages produit", offre: "Pages d'offre", collection: "Pages collection", landing: "Landing pages", accueil: "Pages d'accueil", advertorial: "Advertorials", listicle: "Listicles", comparatif: "Pages comparatif", autre: "Autres pages" };

// Date d'un nom de corbeille (20261021-000105, en heure UTC) → heure locale.
const stampDate = (s) => {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(String(s ?? ""));
  if (!m) return s;
  return new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" });
};

// Résultat d'une demande (correctif 2026-12-04) : une phrase, ou un bloc de détails
// (template, fidélité, réserves…) écrit au traitement. Un bloc affiché tel quel
// faisait planter toute la vue Demandes (page blanche).
const LIBELLES_RESULTAT = { template: "template", page: "page", methode: "méthode", fidelite: "fidélité", sectionsCatalogue: "sections au catalogue", sectionsTemplate: "sections du template", anatomie: "anatomie", reserves: "réserves" };
function texteResultat(v) {
  if (v == null) return "";
  if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) return v.map(texteResultat).join(" ; ");
  return Object.entries(v)
    .filter(([, x]) => x != null && x !== "")
    .map(([k, x]) => `${LIBELLES_RESULTAT[k] ?? k} : ${typeof x === "object" ? texteResultat(x) : x}`)
    .join(" · ");
}
const BIN_KINDS = { pages: "Page", projets: "Projet", templates: "Template", designs: "Design", demandes: "Demande" };

// Ouvert depuis l'atelier avec ?page=<nom> : la page à laquelle appliquer un design.
// Page courante : celle d'où l'on vient (?page=), sinon la dernière ouverte dans l'atelier.
const targetPage = new URLSearchParams(location.search).get("page") ?? (() => { try { return localStorage.getItem("atl-last-page"); } catch { return null; } })();

const IMPORT = /@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/g;

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

const statusOf = (s) => s.meta.status ?? "visible";

function previewDocument(section) {
  const imports = [...new Set(section.css.match(IMPORT) ?? [])].join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
${imports}
html, body { margin: 0; background: #fff; }
${section.css.replace(IMPORT, "")}
</style></head><body>${renderSectionHtml(section, {}, "apercu")}</body></html>`;
}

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

// Ajoute une section à la fin d'une page (la page courante par défaut ; copie
// de sécurité avant), aux couleurs de son design.md comme le « + » de l'atelier.
export async function addToCurrentPage(section, pageName = targetPage) {
  const url = `/api/pages/${encodeURIComponent(pageName)}`;
  const page = await api("GET", url);
  let item = { type: section.id, props: { ...defaultPropsFor(section), id: `${section.id}-${Date.now().toString(36)}` } };
  const design = designById[page.root?.props?.design];
  if (design) item = applyDesign({ root: {}, content: [item] }, design, Object.fromEntries(everySection.map((x) => [x.id, x]))).page.content[0];
  await api("POST", `${url}/snapshot`).catch(() => {});
  await api("PUT", url, { ...page, content: [...(page.content ?? []), item] });
  return item.props.id;
}

// Bouton principal de la carte, comme « Utiliser ce template » : ajouter à la
// page ouverte ; sans page ouverte, ou pour une autre page : l'aperçu.
function AddToPageButton({ section, onMessage, onChoose }) {
  const [busy, setBusy] = useState(false);
  if (!targetPage)
    return (
      <div className="cat-tpl__use">
        <button type="button" className="cat-tpl__primary" onClick={onChoose} title="Choisir la page qui reçoit la section">
          + Ajouter à une page…
        </button>
      </div>
    );
  return (
    <div className="cat-tpl__use">
      <button
        type="button"
        className="cat-tpl__primary"
        disabled={busy}
        title={`Ajouter à la fin de « ${targetPage} ». Pour une autre page, clique sur l'image.`}
        onClick={async () => {
          setBusy(true);
          try {
            const id = await addToCurrentPage(section);
            // La page s'ouvre tout de suite, sur la section ajoutée (sélectionnée).
            onMessage?.({ text: `« ${section.meta.label ?? section.id} » ajoutée à « ${targetPage} ». Ouverture de la page…` });
            location.href = `/?page=${encodeURIComponent(targetPage)}&section=${encodeURIComponent(id)}`;
          } catch (e) {
            onMessage?.({ error: true, text: `Échec : ${e.message}` });
            setBusy(false);
          }
        }}
      >
        {busy ? "Ajout…" : "+ Ajouter à la page"}
      </button>
    </div>
  );
}

// Aperçu d'une section en grand, comme celui des templates : section
// précédente / suivante (flèches du clavier aussi), ordinateur ou mobile,
// masquer, supprimer, et « Ajouter à » une page choisie (la page ouverte par
// défaut). On reste dans l'aperçu après l'ajout pour continuer à parcourir.
function SectionViewer({ section, position, onPrev, onNext, onClose, onStatus, onTrash, page, onPage }) {
  const sourceUrl = useSourceUrl(section);
  const hidden = statusOf(section) === "masquee";
  const [device, setDevice] = useState("desktop");
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const boxWidth = Math.min(1280, window.innerWidth * 0.92) - 28;
  const width = device === "desktop" ? 1440 : 390;
  const scale = device === "desktop" ? boxWidth / 1440 : 1;
  const full = useFull(section); // arrivée en version légère : complétée ici
  const doc = useMemo(() => (full ? previewDocument(full) : "<p style='font:14px system-ui;padding:20px'>Chargement…</p>"), [full]);
  const [height, setHeight] = useState(600);
  useEffect(() => setNotice(null), [section.id]);

  async function add() {
    if (!page) return setNotice({ error: true, text: "Choisis d'abord la page qui reçoit la section." });
    setBusy(true);
    try {
      const id = await addToCurrentPage(section, page);
      oublierUsages();
      setNotice({ text: `« ${section.meta.label ?? section.id} » ajoutée à la fin de « ${page} ».`, href: `/?page=${encodeURIComponent(page)}&section=${encodeURIComponent(id)}` });
    } catch (e) {
      setNotice({ error: true, text: `Échec : ${e.message}` });
    } finally {
      setBusy(false);
    }
  }

  const actions = (
    <>
      <span className="cat-seg cat-pv__seg">
        <button type="button" className={device === "desktop" ? "is-on" : ""} onClick={() => setDevice("desktop")}>
          Ordinateur
        </button>
        <button type="button" className={device === "mobile" ? "is-on" : ""} onClick={() => setDevice("mobile")}>
          Mobile
        </button>
      </span>
      <button type="button" className="cat-pv__btn" onClick={() => onStatus(section, hidden ? "visible" : "masquee")} title={hidden ? "Proposer de nouveau cette section dans l'atelier" : "Ne plus la proposer dans l'atelier (les pages qui l'utilisent ne changent pas)"}>
        {hidden ? "Afficher" : "Masquer"}
      </button>
      <button type="button" className="cat-pv__btn is-danger" onClick={() => onTrash(section)}>
        Supprimer
      </button>
      <span className="cat-pv__add">
        <PageSelect value={page} onChange={onPage} placeholder="Ajouter à…" />
        <button type="button" className="cat-pv__btn is-primary" disabled={busy || !page} onClick={add} title={page ? `Ajouter à la fin de « ${page} »` : "Choisis la page"}>
          {busy ? "Ajout…" : "+ Ajouter"}
        </button>
      </span>
    </>
  );
  return (
    <Viewer
      title={section.meta.label ?? section.schema.name}
      subtitle={`${familyOf(section).label}${hidden ? " · masquée" : ""}${sourceUrl ? ` · ${hostOf(sourceUrl)}` : ""}`}
      position={position}
      onPrev={onPrev}
      onNext={onNext}
      onClose={onClose}
      actions={actions}
      notice={notice}
    >
      <div className="cat-viewer__frame" style={{ width: width * scale, height: height * scale }}>
        <iframe
          title="Aperçu"
          srcDoc={doc}
          style={{ width, height, border: 0, transform: `scale(${scale})`, transformOrigin: "top left" }}
          onLoad={(e) => setHeight(Math.max(200, e.currentTarget.contentDocument.documentElement.scrollHeight))}
        />
      </div>
      {section.meta.source?.note && <p className="cat-note">{section.meta.source.note}</p>}
      <UsageSection id={section.id} />
    </Viewer>
  );
}

// Entrée du menu de gauche qui se déplie (Sections, Templates).
function NavGroup({ label, count, active, open, onToggle, children }) {
  return (
    <>
      <button type="button" className={`cat-nav__group${active ? " is-active" : ""}${open ? " is-open" : ""}`} aria-expanded={open} onClick={onToggle}>
        <span>
          <i aria-hidden="true">›</i> {label}
        </span>
        <em>{count}</em>
      </button>
      {open && <div className="cat-nav__sub">{children}</div>}
    </>
  );
}

// Site d'origine d'une section : le sien, sinon celui du template d'où elle
// vient (la plupart des sections importées n'ont pas gardé leur adresse).
let templateUrls = null;
let templateUrlsLoading = null;
function useSourceUrl(section) {
  const own = section.meta.source?.url;
  const [, redraw] = useState(0);
  useEffect(() => {
    if (own || templateUrls) return;
    templateUrlsLoading ??= listTemplates()
      .then((list) => (templateUrls = Object.fromEntries(list.filter((t) => t.url).map((t) => [t.id, t.url]))))
      .catch(() => (templateUrls = {}));
    let alive = true;
    templateUrlsLoading.then(() => alive && redraw((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [own]);
  return own || templateUrls?.[templateOf(section.id)] || null;
}

// Carte d'une section, comme celle d'un template : l'image entière qu'on fait
// défiler (clic = aperçu en grand), la famille posée dessus, un menu ⋯ pour
// masquer ou supprimer ; titre et site sur une ligne, pastilles ; une seule
// action principale (▾ pour l'ajouter à une autre page).
function SectionCard({ section, onPreview, onStatus, onTrash, onMessage }) {
  const sourceUrl = useSourceUrl(section);
  const hidden = statusOf(section) === "masquee";
  const { originOf } = useOrigins(); // origine (Replo, Whitelabeler…) du template d'où vient la section
  const host = hostOf(sourceUrl);
  const open = () => onPreview(section);
  return (
    <article className={`cat-card cat-tpl cat-sec${hidden ? " is-hidden" : ""}`}>
      <div className="cat-tpl__media">
        <div className="cat-tpl__thumb cat-card__scroll is-clickable" role="button" tabIndex={0} title="Voir l'aperçu" onClick={open} onKeyDown={(e) => e.key === "Enter" && open()}>
          {section.thumbnail ? <img src={section.thumbnail} alt="" loading="lazy" /> : <span>Pas de miniature</span>}
        </div>
        <Menu
          className="cat-tpl__more"
          label="Plus d'actions"
          icon="⋯"
          items={[
            sourceUrl && { label: "Voir le site d'origine", href: sourceUrl },
            { label: hidden ? "Afficher dans l'atelier" : "Masquer de l'atelier", action: () => onStatus(section, hidden ? "visible" : "masquee") },
            { label: "Supprimer", danger: true, action: () => onTrash(section) },
          ]}
        />
      </div>
      <div className="cat-tpl__body">
        <span className="cat-tpl__line">
          <strong className="cat-tpl__title" title={section.meta.label ?? section.schema.name}>
            {section.meta.label ?? section.schema.name}
          </strong>
          <span className="cat-tpl__meta">
            {host ? (
              <a href={sourceUrl} target="_blank" rel="noreferrer noopener" title={sourceUrl}>
                {host} ↗
              </a>
            ) : originOf(section.id) === "whitelabeler" ? (
              "Whitelabeler"
            ) : (
              "Modèle de base"
            )}
          </span>
        </span>
        <CarteInfos items={[<b>{familyOf(section).label}</b>, originLabel(originOf(section.id))]} />
        <div className="cat-tpl__pills">
          {hidden && <span className="cat-tpl__pill">Masquée</span>}
          {section.errors.length > 0 && <span className="cat-tpl__pill is-bad">À corriger</span>}
          {section.meta.audit && (
            <span className="cat-tpl__pill is-bad" title={section.meta.audit.raisons.join(" · ")}>
              ⚠ {section.meta.audit.raisons[0]}
            </span>
          )}
        </div>
      </div>
      <div className="cat-tpl__actions">
        <AddToPageButton section={section} onMessage={onMessage} onChoose={open} />
      </div>
    </article>
  );
}

// Pages qui utilisent une section (lot 7) : lu une fois par ouverture du catalogue.
// Relu au plus toutes les 30 s, et tout de suite après un ajout à une page.
let usagesPromesse = null;
let usagesLe = 0;
const lireUsages = () => {
  if (!usagesPromesse || Date.now() - usagesLe > 30000) {
    usagesLe = Date.now();
    usagesPromesse = fetch("/api/usages-sections").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }
  return usagesPromesse;
};
const oublierUsages = () => (usagesPromesse = null);
function UsageSection({ id }) {
  const [u, setU] = useState(undefined);
  useEffect(() => {
    let off = false;
    lireUsages().then((d) => !off && setU(d ? d[id] ?? [] : null));
    return () => {
      off = true;
    };
  }, [id]);
  if (u === undefined) return null;
  if (u === null) return <p className="cat-note">Pages qui l'utilisent : impossible de les lire pour l'instant.</p>;
  return (
    <p className="cat-note cat-usage">
      {u.length ? (
        <>
          Utilisée dans {u.length} page{u.length > 1 ? "s" : ""} :{" "}
          {u.slice(0, 12).map((p, i) => (
            <span key={p}>
              {i ? ", " : ""}
              <a href={`/?page=${encodeURIComponent(p)}`} target="_blank" rel="noopener noreferrer">
                {p}
              </a>
            </span>
          ))}
          {u.length > 12 ? ` et ${u.length - 12} autre(s)` : ""}
        </>
      ) : (
        "Utilisée dans aucune page pour l'instant."
      )}
    </p>
  );
}

// Recherche dans tout le catalogue (lot 7) : résultats rangés par type, chacun menant à son écran habituel.
function RechercheGlobale({ q, trouvees, total, cardProps, onView }) {
  const [tpl, setTpl] = useState(null);
  const [pgs, setPgs] = useState(null);
  useEffect(() => {
    listTemplates().then(setTpl).catch(() => setTpl([]));
    listPages().then(setPgs).catch(() => setPgs([]));
  }, []);
  const mots = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const ok = (...champs) => mots.length > 0 && mots.every((w) => champs.join(" ").toLowerCase().includes(w));
  const t = (tpl ?? []).filter((x) => ok(x.id, x.nom, x.url, x.type));
  const p = (pgs ?? []).map((x) => (typeof x === "string" ? { name: x } : x)).filter((x) => ok(x.name, x.type, x.produit, x.projet));
  const d = designs.filter((x) => ok(x.id, x.name, x.nom, x.label, x.description));
  if (!mots.length) return <div className="cat-empty">Tape un mot dans « Chercher dans tout le catalogue » (menu de gauche).</div>;
  return (
    <>
      <h1>Recherche : « {q.trim()} »</h1>
      <p className="cat-lead">
        {total} section(s) · {tpl ? t.length : "…"} template(s) · {pgs ? p.length : "…"} page(s) · {d.length} design(s).
      </p>
      <h2 className="cat-h2">Sections {total > trouvees.length ? `(les ${trouvees.length} premières sur ${total})` : `(${total})`}</h2>
      {trouvees.length ? (
        <div className="cat-grid">
          {trouvees.map((s) => (
            <SectionCard key={s.id} section={s} {...cardProps} />
          ))}
        </div>
      ) : (
        <p className="cat-muted">Aucune section.</p>
      )}
      <h2 className="cat-h2">Templates ({tpl ? t.length : "…"})</h2>
      {t.length ? (
        <ul className="cat-res">
          {t.slice(0, 60).map((x) => (
            <li key={x.id}>
              <b>{x.nom ?? x.id}</b> <span className="cat-muted">{x.url ? hostOf(x.url) : ""}</span>{" "}
              <button type="button" className="cat-link" onClick={() => onView("templates")}>
                Voir dans Templates
              </button>
            </li>
          ))}
        </ul>
      ) : (
        tpl && <p className="cat-muted">Aucun template.</p>
      )}
      <h2 className="cat-h2">Pages ({pgs ? p.length : "…"})</h2>
      {p.length ? (
        <ul className="cat-res">
          {p.slice(0, 60).map((x) => (
            <li key={x.name}>
              <b>{x.name}</b> <span className="cat-muted">{[x.type, x.produit].filter(Boolean).join(" · ")}</span>{" "}
              <a className="cat-link" href={`/?page=${encodeURIComponent(x.name)}`}>
                Ouvrir
              </a>
            </li>
          ))}
        </ul>
      ) : (
        pgs && <p className="cat-muted">Aucune page.</p>
      )}
      <h2 className="cat-h2">Designs ({d.length})</h2>
      {d.length ? (
        <ul className="cat-res">
          {d.map((x) => (
            <li key={x.id}>
              <b>{x.name ?? x.nom ?? x.label ?? x.id}</b>{" "}
              <button type="button" className="cat-link" onClick={() => onView("designs")}>
                Voir dans Designs
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cat-muted">Aucun design.</p>
      )}
    </>
  );
}

export default function Catalogue() {
  const [view, setView] = useState(() => location.hash.slice(1) || (location.search.includes("page=") ? "designs" : "tout"));
  // Projets et un projet ouvert : plein écran, sans le menu de gauche du
  // catalogue (2026-11-22) ; on y vient par « Projets » dans le menu du haut.
  const dansProjets = view === "projets" || view.startsWith("projet-");
  // Fiche d'un projet ouverte (2026-11-24) : Studio et Canvas s'ouvrent sur une
  // page DE CE PROJET (avant : la dernière page ouverte, souvent d'un autre
  // projet, et les créations partaient dans ses médias). Projet sans page :
  // une page de travail vide est créée pour lui.
  const projetOuvert = view.startsWith("projet-") ? view.slice(7) : null;
  const [pagesProjet, setPagesProjet] = useState(null);
  useEffect(() => {
    setPagesProjet(null);
    if (!projetOuvert) return;
    listPages()
      .then((l) => setPagesProjet((Array.isArray(l) ? l : []).filter((x) => x.projet === projetOuvert)))
      .catch(() => setPagesProjet([]));
  }, [projetOuvert]);
  const pageDuProjet = pagesProjet?.length ? (pagesProjet.find((x) => x.name === targetPage) ?? pagesProjet[0]).name : null;
  // Le projet ouvert devient le projet courant de tous les espaces (2026-11-24) :
  // page mémorisée et ?page= de l'adresse = une page de CE projet (Recherche,
  // Agents army, Studio, Canvas et « Reprendre ma page » la suivent). Projet
  // sans page : plus de page d'un autre projet en mémoire.
  useEffect(() => {
    if (!projetOuvert || pagesProjet === null) return;
    try {
      if (pageDuProjet) localStorage.setItem("atl-last-page", pageDuProjet);
      else localStorage.removeItem("atl-last-page");
    } catch {}
    const q = new URLSearchParams(location.search);
    if (pageDuProjet) q.set("page", pageDuProjet);
    else q.delete("page");
    const s = q.toString();
    history.replaceState(null, "", `${location.pathname}${s ? `?${s}` : ""}${location.hash}`);
    fetch(`/api/projects/${projetOuvert}/opened`, { method: "POST" }).catch(() => {});
  }, [projetOuvert, pagesProjet, pageDuProjet]);
  const pageCourante = projetOuvert ? pageDuProjet : targetPage;
  async function ouvrirPageDeTravail(espace = "canvas") {
    if (pagesProjet === null) return;
    try {
      const projets = await listProjects();
      const pj = (Array.isArray(projets) ? projets : []).find((x) => x.id === projetOuvert) ?? {};
      const toutes = await listPages();
      const name = uniquePageName(`${projetOuvert}-atelier`, toutes);
      await createPage({ name, projet: projetOuvert, produit: pj.produit || pj.nom || "", pageType: "autre", profil: "Atelier (tableaux et créations)" }, toutes);
      location.href = espace === "page" ? `/?page=${encodeURIComponent(name)}` : espace === "canvas" ? `/canvas.html?page=${encodeURIComponent(name)}` : `/?page=${encodeURIComponent(name)}&ouvrir=${espace}`;
    } catch (e) {
      alert(`Impossible de préparer la page de travail du projet : ${e.message}`);
    }
  }
  // « Aller vers le Canvas » depuis les Fondations (2026-12-04) : même chemin que le bouton Canvas du haut.
  useEffect(() => {
    const aller = () => (pageCourante ? (location.href = `/canvas.html?page=${encodeURIComponent(pageCourante)}`) : ouvrirPageDeTravail("canvas"));
    window.addEventListener("atl-ouvrir-canvas", aller);
    return () => window.removeEventListener("atl-ouvrir-canvas", aller);
  });
  const [query, setQuery] = useState("");
  const [gq, setGq] = useState(""); // recherche dans tout le catalogue (lot 7)
  // Menu replié sur écran étroit ; refermé à chaque changement de vue.
  const [navOpen, setNavOpen] = useState(false);
  const [origin, setOrigin] = useState("");
  // Cartes affichées par famille (vue d'une famille : 48, puis +48).
  const [moreBy, setMoreBy] = useState({});
  const [toCheck, setToCheck] = useState(false); // sections signalées par scripts/audit-sections.mjs
  const { originOf } = useOrigins();
  // Aperçu ouvert (id) et page qui reçoit les sections (la page ouverte par défaut).
  const [previewId, setPreviewId] = useState(null);
  const [addTarget, setAddTarget] = useState(targetPage ?? "");
  const [statusOverride, setStatusOverride] = useState({});
  const [trashed, setTrashed] = useState([]);
  const [requests, setRequests] = useState([]);
  const [trash, setTrash] = useState([]);
  const [bin, setBin] = useState([]);
  const [message, setMessage] = useState(null);
  // Arrivée depuis une page supprimée (page-disparue.js).
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const nom = q.get("disparue");
    if (!nom) return;
    q.delete("disparue");
    history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`);
    setMessage({ error: true, text: `La page « ${nom} » n'existe plus. Choisis une autre page dans cette liste, ou regarde dans la Corbeille.` });
  }, []);
  const [tplScores, setTplScores] = useState([]); // [id du template, score de vente], ids les plus longs d'abord
  // Le message (« Enregistré », erreurs…) s'affiche en bas de l'écran, visible
  // même quand on a défilé, et disparaît seul (2026-11-08).
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), message.error ? 9000 : 4000);
    return () => clearTimeout(t);
  }, [message]);

  const sections = allSections
    .filter((s) => !trashed.includes(s.id))
    .map((s) => (statusOverride[s.id] ? { ...s, meta: { ...s.meta, status: statusOverride[s.id] } } : s));

  const refresh = () => {
    // Nombres affichés dans le menu : projets, pages, templates.
    Promise.all([listProjects(), listPages(), listTemplates()])
      .then(([p, pg, t]) =>
        (setTplScores(t.map((x) => [x.id, templateScore(x)]).sort((a, b) => b[0].length - a[0].length)),
        setCounts({
          projets: p.filter((x) => !x.archiveLe).length,
          pages: pg.filter((p) => p.projet).length,
          templates: t.length,
          ic: t.filter((tp) => tp.ic).length,
          parType: Object.fromEntries(PAGE_TYPES.map((x) => [x.id, t.filter((tp) => tp.pageType === x.id).length])),
        })),
      )
      .catch(() => {});
    api("GET", "/api/requests").then(setRequests).catch(() => {});
    api("GET", "/api/trash").then(setTrash).catch(() => {});
    api("GET", "/api/corbeille").then(setBin).catch(() => {});
  };
  const [counts, setCounts] = useState({});
  // Recompté à chaque changement de vue : une création ou une suppression s'y voit tout de suite.
  useEffect(refresh, [view]);
  // Liens vers une vue (#templates, #projet-<id>…) depuis l'atelier ou ailleurs.
  useEffect(() => {
    const onHash = () => setView(location.hash.slice(1) || "tout");
    window.addEventListener("hashchange", onHash);
    // Bouton « retour » du navigateur (2026-12-10) : quand l adresse a aussi changé
    // de paramètres (étape du projet), Chrome n envoie que « popstate ».
    window.addEventListener("popstate", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onHash);
    };
  }, []);
  useEffect(() => {
    location.hash = view;
    setNavOpen(false);
    window.scrollTo(0, 0);
  }, [view]);

  const grouped = Object.fromEntries(FAMILIES.map((f) => [f.id, []]));
  for (const s of sections) (grouped[familyOf(s).id] ??= []).push(s);
  // Sections rangées par le score de vente du template dont elles viennent
  // (2026-11-09) : l'id d'une section commence par celui de son import
  // (« replo-dr-squatch-landing-sec-3 »). Sans template (Whitelabeler, faites
  // à la main…) : à la fin, dans leur ordre habituel.
  const sectionScore = (s) => tplScores.find(([id]) => s.id.startsWith(`${id}-`))?.[1] ?? -1;
  for (const list of Object.values(grouped)) {
    const score = new Map(list.map((s) => [s.id, sectionScore(s)]));
    list.sort((a, b) => score.get(b.id) - score.get(a.id));
  }

  const q = query.trim().toLowerCase();
  // Recherche : nom, fonction, famille, site et template d'origine, mots du
  // contenu ; filtre : origine (Daydreamer Excel, Whitelabeler…).
  const matches = (s) =>
    (!toCheck || s.meta.audit) &&
    (!origin || originOf(s.id) === origin) &&
    (!q ||
      q.split(/\s+/).every((w) =>
        [s.id, s.meta.label, s.meta.fonction, s.schema.name, s.meta.source?.url, familyOf(s).label, originLabel(originOf(s.id)), s.meta.family]
          .join(" ")
          .toLowerCase()
          .includes(w),
      ));

  const pending = requests.filter((r) => r.statut !== "traitée").length;
  // Vue Demandes ouverte : l'état se relit toutes les 8 s (traitement par Claude).
  useEffect(() => {
    if (view !== "demandes") return;
    const timer = setInterval(() => api("GET", "/api/requests").then(setRequests).catch(() => {}), 8000);
    return () => clearInterval(timer);
  }, [view]);
  const filledFamilies = FAMILIES.filter((f) => grouped[f.id]?.length).length;

  async function changeStatus(section, status) {
    try {
      await api("PUT", `/api/sections/${section.id}/status`, { status });
      setStatusOverride((o) => ({ ...o, [section.id]: status }));
      setMessage({ text: status === "masquee" ? "Section masquée : elle n'est plus proposée dans l'atelier." : "Section de nouveau visible dans l'atelier." });
    } catch (e) {
      setMessage({ error: true, text: e.message });
    }
  }

  async function trashSection(section) {
    // Avant de supprimer : les pages qui l'utilisent (pages de projets d'abord).
    let used = [];
    try {
      used = await api("GET", `/api/sections/${section.id}/pages`);
    } catch {
      used = null;
    }
    const name = `« ${section.meta.label ?? section.id} »`;
    const lines = [];
    if (used === null) lines.push("⚠ Impossible de vérifier quelles pages l'utilisent.");
    else if (used.length) {
      const sorted = [...used].sort((a, b) => Number(!a.projet) - Number(!b.projet));
      lines.push(
        `⚠ ATTENTION : ${used.length} page(s) utilisent cette section. Elle disparaîtra de :`,
        ...sorted.slice(0, 12).map((p) => `  • ${p.title || p.name}${p.projet ? ` (projet ${p.projet})` : " (template ou page sans projet)"}`),
        ...(sorted.length > 12 ? [`  • … et ${sorted.length - 12} autre(s)`] : []),
        "",
        "Pour la retirer du catalogue sans casser ces pages, choisis plutôt « Masquer ».",
      );
    } else lines.push("Aucune page ne l'utilise.");
    if (!confirm([`Supprimer ${name} ?`, "", ...lines, "", "Elle part dans la corbeille et reste restaurable."].join("\n"))) return false;
    try {
      await api("POST", `/api/sections/${section.id}/trash`);
      setTrashed((t) => [...t, section.id]);
      setMessage({ text: "Section déplacée dans la corbeille." });
      refresh();
      return true;
    } catch (e) {
      setMessage({ error: true, text: e.message });
      return false;
    }
  }

  // Corbeille : éléments cochés pour la suppression définitive
  // (« kind/entry » ; « sections/<nom> » pour la corbeille des sections).
  const [checked, setChecked] = useState(() => new Set());
  const allKeys = [...bin.map((b) => `${b.kind}/${b.entry}`), ...trash.map((t) => `sections/${t.trash}`)];
  const toggleChecked = (key) =>
    setChecked((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  async function purge() {
    const keys = [...checked].filter((k) => allKeys.includes(k));
    if (!keys.length) return;
    const names = keys.map((k) => {
      const b = bin.find((x) => `${x.kind}/${x.entry}` === k);
      const t = trash.find((x) => `sections/${x.trash}` === k);
      return `• ${b ? `${BIN_KINDS[b.kind]} — ${b.label}` : `Section — ${t?.label ?? k}`}`;
    });
    const shown = names.length > 15 ? [...names.slice(0, 15), `… et ${names.length - 15} autre(s)`] : names;
    if (!confirm(`Supprimer définitivement ${keys.length} élément(s) ?\n\n${shown.join("\n")}\n\nIls ne pourront plus être restaurés.`)) return;
    try {
      const items = keys.map((k) => ({ kind: k.split("/")[0], entry: k.slice(k.indexOf("/") + 1) }));
      const r = await api("POST", "/api/corbeille/purge", { items });
      setChecked(new Set());
      setMessage({ text: `${r.supprimes} élément(s) supprimé(s) définitivement.` });
      refresh();
    } catch (e) {
      setMessage({ error: true, text: `Échec : ${e.message}` });
    }
  }

  // Demandes cochées (vue Demandes) : envoyées ensemble à la corbeille.
  const [reqChecked, setReqChecked] = useState(() => new Set());
  const reqKeys = requests.map((r) => r.dossier);
  const reqDone = requests.filter((r) => r.statut === "traitée").map((r) => r.dossier);
  const toggleReq = (key) =>
    setReqChecked((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  async function removeRequests() {
    const keys = [...reqChecked].filter((k) => reqKeys.includes(k));
    if (!keys.length) return;
    const waiting = requests.filter((r) => keys.includes(r.dossier) && r.statut !== "traitée").length;
    const lines = [`${keys.length} demande(s) iront dans la corbeille (restaurables depuis la Corbeille).`];
    if (waiting) lines.push(`Dont ${waiting} pas encore traitée(s) : elle(s) ne le sera(ont) pas.`);
    if (!confirm(lines.join("\n\n"))) return;
    let ok = 0;
    for (const k of keys) {
      try {
        await api("POST", `/api/corbeille/demandes/${k.replace(/^demandes\//, "")}`);
        ok++;
      } catch (e) {
        setMessage({ error: true, text: `Échec pour ${k} : ${e.message}` });
      }
    }
    setReqChecked(new Set());
    if (ok) setMessage({ text: `${ok} demande(s) déplacée(s) dans la corbeille.` });
    refresh();
  }

  // Corbeille commune (pages, projets, templates, designs, demandes).
  async function binRemove(kind, id, what, details) {
    if (!confirmDelete(what, details)) return;
    try {
      await api("POST", `/api/corbeille/${kind}/${id}`);
      setMessage({ text: "Déplacé dans la corbeille." });
      refresh();
    } catch (e) {
      setMessage({ error: true, text: `Échec : ${e.message}` });
    }
  }
  async function binRestore(b) {
    try {
      await api("POST", `/api/corbeille/${b.kind}/${b.entry}/restore`);
      setMessage({ text: `« ${b.label} » restauré.` });
      // Un design restauré doit être relu par le catalogue.
      if (b.kind === "designs") return setTimeout(() => location.reload(), 700);
      refresh();
    } catch (e) {
      setMessage({ error: true, text: `Échec : ${e.message}` });
    }
  }

  async function restore(item) {
    try {
      await api("POST", `/api/trash/${item.trash}/restore`);
      setMessage({ text: "Section restaurée. La page va se recharger." });
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      setMessage({ error: true, text: e.message });
    }
  }

  // Recherche dans tout le catalogue (lot 7) : mêmes champs que la recherche des sections.
  const gqs = gq.trim().toLowerCase();
  const matchGlobal = (s) => Boolean(gqs) && gqs.split(/\s+/).every((w) => [s.id, s.meta.label, s.meta.fonction, s.schema.name, s.meta.source?.url, familyOf(s).label, originLabel(originOf(s.id)), s.meta.family].join(" ").toLowerCase().includes(w));
  const cardProps = { onPreview: (s) => setPreviewId(s.id), onStatus: changeStatus, onTrash: trashSection, onMessage: setMessage };
  const currentFamily = FAMILIES.find((f) => f.id === view);
  // Sections affichées, dans l'ordre de la page (filtres compris) : l'aperçu circule dedans.
  const visibleSections =
    view === "chercher" ? sections.filter(matchGlobal).slice(0, 120) : view === "tout" ? FAMILIES.flatMap((f) => (grouped[f.id] ?? []).filter(matches)) : currentFamily ? (grouped[currentFamily.id] ?? []).filter(matches) : [];
  const previewIndex = visibleSections.findIndex((s) => s.id === previewId);
  const previewed = previewIndex >= 0 ? visibleSections[previewIndex] : null;
  // Menu de gauche : un seul sous-menu ouvert, celui de la vue affichée.
  const inSections = view === "tout" || Boolean(currentFamily);
  // 2026-11-24 : à l ouverture du catalogue, sous-menus fermés (demande de
  // l utilisateur) ; ils s ouvrent seulement quand une famille ou un groupe
  // de templates précis est affiché.
  const sousVueTemplates = view !== "templates" && view.startsWith("templates");
  const [openGroup, setOpenGroup] = useState(() => (currentFamily ? "sections" : sousVueTemplates ? "templates" : null));
  useEffect(() => {
    if (currentFamily) setOpenGroup("sections");
    else if (sousVueTemplates) setOpenGroup("templates");
  }, [view, Boolean(currentFamily), sousVueTemplates]);
  // Clic sur le titre : ouvre le sous-menu (et sa vue « tout »), ou le referme.
  const toggleGroup = (group, allView) => {
    if (openGroup === group) return setOpenGroup(null);
    setOpenGroup(group);
    setView(allView);
  };

  // Filtres des sections (2026-11-09), les mêmes sur « Toutes les sections » et
  // sur une famille : recherche et Origine (le type de section se choisit dans
  // le menu de gauche ; la ligne « Type » a été retirée à la demande). En JSX
  // simple (pas un composant) : la recherche garde le curseur pendant la frappe.
  const sectionFilters = (
    <div className="cat-filters">
      <input className="cat-search" placeholder="Rechercher une section : nom, fonction (avis, FAQ…), site ou template d'origine, mot-clé…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <OriginBar ids={(currentFamily ? grouped[currentFamily.id] ?? [] : sections).map((s) => s.id)} value={origin} onChange={setOrigin}>
        {sections.some((s) => s.meta.audit) && (
          <button type="button" className={`cat-check${toCheck ? " is-on" : ""}`} onClick={() => setToCheck(!toCheck)} title="Sections trop hautes, qui débordent, excentrées, presque vides ou avec des images manquantes">
            ⚠ À revoir <em>{sections.filter((s) => s.meta.audit).length}</em>
          </button>
        )}
      </OriginBar>
    </div>
  );
  // Titre en fil : Sections › origine › type de section. « Sections » enlève
  // les deux filtres ; l'origine ramène à toutes les sections de cette origine.
  const sectionsPath = (
    <h1 className="cat-path">
      {currentFamily || origin ? (
        <button type="button" onClick={() => (setOrigin(""), setView("tout"))}>Sections</button>
      ) : (
        <span>Sections</span>
      )}
      {origin && (
        <>
          <i>›</i>
          {currentFamily ? <button type="button" onClick={() => setView("tout")}>{originLabel(origin)}</button> : <span>{originLabel(origin)}</span>}
        </>
      )}
      {currentFamily && (
        <>
          <i>›</i>
          <span>{currentFamily.label}</span>
        </>
      )}
    </h1>
  );

  // « Toutes les sections » (overview) : les 8 premiers modèles de chaque
  // famille, puis « Voir les N » qui ouvre la famille (filtres gardés). Dans
  // une famille : 48 cartes, puis « Afficher 48 de plus ». Avant : 2 014
  // cartes et 38 000 éléments d'un coup (audit design 2026-11-09).
  function FamilyBlock({ family, overview = false }) {
    // (moreBy : voir l'état « cartes affichées par famille » plus haut)
    // Sections masquées à la fin : les premières cartes montrées sont celles
    // proposées dans l'atelier.
    const matching = (grouped[family.id] ?? []).filter(matches);
    const list = [...matching.filter((s) => s.meta.status !== "masquee"), ...matching.filter((s) => s.meta.status === "masquee")];
    const step = overview ? 8 : 48;
    // Nombre affiché gardé par le Catalogue (FamilyBlock est recréé à chaque
    // rendu : un état local repartirait de zéro).
    const shownCount = overview ? step : (moreBy[family.id] ?? step);
    const setShownCount = (f) => setMoreBy((m) => ({ ...m, [family.id]: f(shownCount) }));
    if ((q || origin || toCheck) && list.length === 0) return null;
    const shownList = list.slice(0, shownCount);
    const rest = list.length - shownList.length;
    return (
      <section className="cat-panel cat-family">
        <div className="cat-panel__head">
          <h2>{family.label}</h2>
          <span className="cat-badge cat-badge--grey">
            {list.length} modèle{list.length > 1 ? "s" : ""}
          </span>
          <span className="cat-muted cat-panel__hint">{family.hint}</span>
        </div>
        {list.length ? (
          <>
            <div className="cat-grid">
              {shownList.map((s) => (
                <SectionCard key={s.id} section={s} {...cardProps} />
              ))}
            </div>
            {rest > 0 && (
              <div className="cat-more">
                {overview ? (
                  <button type="button" className="cat-more__btn" onClick={() => setView(family.id)}>
                    Voir les {list.length} modèles « {family.label} »
                  </button>
                ) : (
                  <button type="button" className="cat-more__btn" onClick={() => setShownCount((n) => n + step)}>
                    Afficher {Math.min(step, rest)} de plus <em>{rest} restant{rest > 1 ? "s" : ""}</em>
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="cat-empty">
            Aucun modèle pour l'instant.{" "}
            <button type="button" className="cat-link" onClick={() => setView("enrichir")}>
              Enrichir cette famille
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <HoverPreviewProvider>
    <div className="cat">
      <header className="cat-top">
        <div className="cat-top__brand">
          <span className="cat-logo">A</span>
          <strong>Atelier — Catalogue</strong>
          <span className="cat-badge cat-badge--blue">Local</span>
        </div>
        {/* Au premier accès (aucune page mémorisée), « Ouvrir l'atelier » menait
            à / qui renvoie ici : on propose de choisir une page (audit, 2026-11-17). */}
        {pageCourante ? (
          <a className="cat-btn cat-btn--ghost cat-top__back" href={`/?page=${encodeURIComponent(pageCourante)}`} title={pageCourante}>
            {projetOuvert ? "← Ouvrir la page du projet" : "← Reprendre ma page"}
          </a>
        ) : (
          <button type="button" className="cat-btn cat-btn--ghost cat-top__back" onClick={() => setView("pages")}>
            Choisir une page à ouvrir
          </button>
        )}
        {/* Même menu que le Studio et le Canvas (2026-11-17). */}
        <WorkspaceSwitch current={dansProjets ? "projets" : "catalogue"} page={projetOuvert ? pageDuProjet : targetPage} onNoPage={projetOuvert ? ouvrirPageDeTravail : () => setView("pages")} />
        {/* Écran étroit (tablette, téléphone) : le menu se replie derrière ce
            bouton au lieu de s'étaler au-dessus du contenu (2026-11-10). */}
        <button type="button" className="cat-menu-toggle" hidden={dansProjets} aria-expanded={navOpen} aria-controls="cat-nav" onClick={() => setNavOpen((o) => !o)}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d={navOpen ? "M5 5l10 10M15 5L5 15" : "M3 6h14M3 10h14M3 14h14"} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          Menu
        </button>
      </header>

      <div className={`cat-layout${dansProjets ? " cat-layout--plein" : ""}`}>
        <nav className={`cat-nav${navOpen ? " is-open" : ""}`} id="cat-nav" hidden={dansProjets}>
          <input type="search" className="cat-nav__search" value={gq} onChange={(e) => { setGq(e.target.value); if (e.target.value.trim() && view !== "chercher") setView("chercher"); }} placeholder="Chercher dans tout le catalogue" aria-label="Chercher dans tout le catalogue" />
          <p className="cat-nav__title cat-nav__title--first">PROJETS</p>
          <button type="button" className={view === "projets" || view.startsWith("projet-") ? "is-on" : ""} onClick={() => setView("projets")}>
            Projets <em>{counts.projets ?? "…"}</em>
          </button>
          <p className="cat-nav__title">PARCOURIR</p>
          {/* Ordre (2026-12-10) : Templates avant Sections. */}
          {/* Templates : sous-menu « Tous les templates » puis chaque type de page. */}
          <NavGroup
            label="Templates"
            count={counts.templates ?? "…"}
            active={view.startsWith("templates")}
            open={openGroup === "templates"}
            onToggle={() => toggleGroup("templates", "templates")}
          >
            <button type="button" className={view === "templates" ? "is-on" : ""} onClick={() => setView("templates")}>
              Tous les templates <em>{counts.templates ?? "…"}</em>
            </button>
            {counts.ic > 0 && (
              <button type="button" className={view === "templates-ic" ? "is-on" : ""} onClick={() => setView("templates-ic")}>
                Impact Conversion <em>{counts.ic}</em>
              </button>
            )}
            {PAGE_TYPES.map((t) => {
              const n = counts.parType?.[t.id] ?? 0;
              return (
                <button
                  type="button"
                  key={t.id}
                  className={`${view === `templates-${t.id}` ? "is-on" : ""}${n ? "" : " is-empty"}`}
                  onClick={() => setView(`templates-${t.id}`)}
                >
                  {TYPE_MENU[t.id] ?? t.label} <em>{n}</em>
                </button>
              );
            })}
          </NavGroup>
          {/* Sections : sous-menu « Toutes les sections » puis chaque famille. */}
          <NavGroup
            label="Sections"
            count={sections.length}
            active={inSections}
            open={openGroup === "sections"}
            onToggle={() => toggleGroup("sections", "tout")}
          >
            <button type="button" className={view === "tout" ? "is-on" : ""} onClick={() => setView("tout")}>
              Toutes les sections <em>{sections.length}</em>
            </button>
            {FAMILIES.map((f) => (
              <button
                type="button"
                key={f.id}
                className={`${view === f.id ? "is-on" : ""}${grouped[f.id]?.length ? "" : " is-empty"}`}
                onClick={() => setView(f.id)}
              >
                {f.label} <em>{grouped[f.id]?.length ?? 0}</em>
              </button>
            ))}
          </NavGroup>
          <button type="button" className={view === "pages" ? "is-on" : ""} onClick={() => setView("pages")}>
            Pages <em>{counts.pages ?? "…"}</em>
          </button>
          <button type="button" className={view === "designs" ? "is-on" : ""} onClick={() => setView("designs")}>
            Designs (design.md) <em>{designs.length}</em>
          </button>
          {/* Agents army : sorti du menu du haut (2026-12-24). */}
          <p className="cat-nav__title">AGENTS IA</p>
          <button type="button" title="Tous tes agents Whitelabeler, rangés par tâche" onClick={() => (location.href = `/agents.html${targetPage ? `?page=${encodeURIComponent(targetPage)}` : ""}`)}>
            Agents army
          </button>
          <p className="cat-nav__title">IMPORTER ET DEMANDER</p>
          <button type="button" className={view === "enrichir" ? "is-on" : ""} onClick={() => setView("enrichir")}>
            Nouvel import
          </button>
          <button type="button" className={view === "demandes" ? "is-on" : ""} onClick={() => setView("demandes")}>
            Demandes à Claude (imports compris) {pending > 0 && <em className="cat-dot">{pending}</em>}
          </button>
          <p className="cat-nav__title">GÉRER</p>
          <button type="button" className={view === "corbeille" ? "is-on" : ""} onClick={() => setView("corbeille")}>
            Corbeille <em>{trash.length + bin.length}</em>
          </button>
          <button type="button" className={view === "comptes" ? "is-on" : ""} onClick={() => setView("comptes")}>
            Comptes
          </button>
        </nav>

        <main className="cat-main">
          {message && (
            <div className={`cat-flash${message.error ? " is-error" : ""}`} role="status" aria-live="polite" onClick={() => setMessage(null)}>
              {message.error ? "⚠ " : "✓ "}
              {message.text}
            </div>
          )}

          {view === "tout" && (
            <>
              <div className="cat-intro">
              {sectionsPath}
              <p className="cat-lead">
                Toutes tes sections, rangées par famille. Ce qui est visible ici est proposé dans l'atelier (« + Ajouter »). Les
                designs (fichiers design.md) sont dans{" "}
                <button type="button" className="cat-link" onClick={() => setView("designs")}>
                  Designs
                </button>
                .
              </p>
              {/* Chiffres et « Ajouter » dans une seule carte (2026-11-09). */}
              <section className="cat-overview">
                <div className="cat-overview__stats">
                  <span><b>{sections.length}</b> sections</span>
                  <span><b>{filledFamilies} / {FAMILIES.length}</b> familles remplies</span>
                  <span className={pending ? "is-pending" : ""}><b>{pending}</b> demande{pending > 1 ? "s" : ""} en attente</span>
                </div>
                <div className="cat-overview__add">
                  <span>Ajouter au catalogue</span>
                  {METHODS.map((m) => (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => {
                        setView("enrichir");
                        setTimeout(() => document.getElementById(`m-${m.id}`)?.scrollIntoView({ behavior: "smooth" }), 50);
                      }}
                    >
                      + {m.short}
                    </button>
                  ))}
                </div>
                <p className="cat-muted">Chaque demande est enregistrée ; je la traite quand tu me dis « traite les demandes du catalogue ».</p>
              </section>
              </div>
              {sectionFilters}
              {FAMILIES.filter((f) => grouped[f.id]?.length || !(q || origin || toCheck)).map((f) => (
                <FamilyBlock key={f.id} family={f} overview />
              ))}
            </>
          )}

          {currentFamily && (
            <>
              {sectionsPath}
              <p className="cat-lead">{currentFamily.hint}</p>
              {sectionFilters}
              <FamilyBlock family={currentFamily} />
            </>
          )}

          {view === "chercher" && <RechercheGlobale q={gq} trouvees={visibleSections} total={gqs ? sections.filter(matchGlobal).length : 0} cardProps={cardProps} onView={setView} />}
          {view === "designs" && <DesignsView targetPage={targetPage} onMessage={setMessage} />}
          {(view === "templates" || view.startsWith("templates-")) && (
            <TemplatesView key={view} typeLabels={TYPE_MENU} initialOrigin={view === "templates-ic" ? "impact-conversion" : ""} initialType={view.startsWith("templates-") && view !== "templates-ic" ? view.slice(10) : "tous"} onMessage={(m) => (setMessage(m), refresh())} />
          )}
          {view === "pages" && <PagesView onOpenProject={(id) => setView(`projet-${id}`)} onMessage={(m) => (setMessage(m), refresh())} />}
          {view === "projets" && <ProjectsView onOpen={(id) => setView(`projet-${id}`)} onMessage={(m) => (setMessage(m), refresh())} />}
          {view.startsWith("projet-") && <ProjectDetail id={view.slice(7)} onBack={() => setView("projets")} onMessage={(m) => (setMessage(m), refresh())} />}

          {view === "enrichir" && (
            <Enrichir
              onSent={(dossier) => {
                setMessage({ text: `Demande enregistrée (${dossier}). Dis-moi « traite les demandes du catalogue » pour que je m'en occupe.` });
                refresh();
                setView("demandes");
              }}
              onError={(text) => setMessage({ error: true, text })}
            />
          )}

          {view === "demandes" && (
            <>
              <h1>Demandes</h1>
              <p className="cat-lead">Ce que tu as demandé à Claude. La liste se met à jour toute seule.</p>
              {pending > 0 && (
                <div className="cat-nextstep">
                  <b>{pending} demande(s) en attente de Claude.</b> Prochaine étape : écris-lui « traite les demandes du catalogue ».
                </div>
              )}
              {requests.length === 0 ? (
                <div className="cat-empty">Aucune demande pour l'instant.</div>
              ) : (
                <>
                <div className="cat-binbar">
                  <label>
                    <input
                      type="checkbox"
                      checked={reqChecked.size > 0 && reqChecked.size === reqKeys.length}
                      ref={(el) => el && (el.indeterminate = reqChecked.size > 0 && reqChecked.size < reqKeys.length)}
                      onChange={(e) => setReqChecked(new Set(e.target.checked ? reqKeys : []))}
                    />
                    Tout cocher
                  </label>
                  <button type="button" className="cat-btn" style={{ marginLeft: 0 }} disabled={!reqDone.length} onClick={() => setReqChecked(new Set(reqDone))}>
                    Cocher les traitées ({reqDone.length})
                  </button>
                  <span className="cat-muted">{reqChecked.size ? `${reqChecked.size} demande(s) cochée(s)` : `${reqKeys.length} demande(s)`}</span>
                  <button type="button" className="cat-btn cat-btn--danger" disabled={!reqChecked.size} onClick={removeRequests}>
                    Supprimer{reqChecked.size ? ` (${reqChecked.size})` : ""}
                  </button>
                </div>
                <div className="cat-list">
                  {requests.map((r) => {
                    const method = METHODS.find((m) => m.id === r.type);
                    return (
                      <article key={r.dossier} className={`cat-request${reqChecked.has(r.dossier) ? " is-checked" : ""}`}>
                        <input type="checkbox" className="cat-bincheck" aria-label="Cocher cette demande" checked={reqChecked.has(r.dossier)} onChange={() => toggleReq(r.dossier)} />
                        <div>
                          <strong>{method?.title ?? { textes: "Réécrire les textes d'une page", images: "Studio d'images", fondations: "Fondations du projet", auditdesign: "Audit du design d'une page" }[r.type] ?? r.type}{r.page ? ` — ${r.page}` : ""}</strong>
                          <span className="cat-muted">
                            {new Date(r.creeLe).toLocaleString("fr-CA")} · {r.famille ? FAMILIES.find((f) => f.id === r.famille)?.label : "famille au choix"}
                          </span>
                          {r.url && <span className="cat-muted">{r.url}</span>}
                          {r.sections && <span>Sections : {r.sections}</span>}
                          {r.consignes && <span>{r.consignes}</span>}
                          {r.images?.length > 0 && <span className="cat-muted">{r.images.length} capture(s) jointe(s)</span>}
                          {r.resultat && <span className="cat-muted">Résultat : {texteResultat(r.resultat)}</span>}
                          {/* État et prochaine étape (2026-11-17). */}
                          {r.statut === "en cours" && r.progression && (
                            <span className="cat-request__step">
                              {r.progression.total ? `${r.progression.faites ?? 0} / ${r.progression.total} · ` : ""}
                              {r.progression.etat ?? "en cours"}
                            </span>
                          )}
                          {(r.erreur || r.progression?.erreur) && <span className="cat-request__err">Échec : {r.erreur || r.progression.erreur}. À reprendre : demande à Claude de relancer cette demande.</span>}
                          {r.statut !== "traitée" && r.statut !== "en cours" && !r.erreur && <span className="cat-request__step">Prochaine étape : dis à Claude « traite les demandes du catalogue ».</span>}
                        </div>
                        <span className="cat-request__side">
                          <span className={`cat-badge ${r.erreur || r.progression?.erreur ? "cat-badge--red" : r.statut === "traitée" ? "cat-badge--green" : r.statut === "en cours" ? "cat-badge--blue" : "cat-badge--amber"}`}>
                            {r.erreur || r.progression?.erreur ? "À reprendre" : r.statut === "traitée" ? "Traitée" : r.statut === "en cours" ? "Claude y travaille" : "En attente de Claude"}
                          </span>
                          <button
                            type="button"
                            className="cat-btn cat-btn--danger"
                            onClick={() =>
                              binRemove(
                                "demandes",
                                r.dossier.replace(/^demandes\//, ""),
                                "cette demande",
                                [
                                  `${method?.title ?? r.type}${r.page ? ` — ${r.page}` : ""} (${r.statut})`,
                                  r.statut !== "traitée" ? "Elle n'a pas encore été traitée : elle ne le sera pas." : "",
                                  r.page && r.statut !== "traitée" ? `La page « ${r.page} » reste, vide, dans son projet.` : "",
                                ].filter(Boolean),
                              )
                            }
                          >
                            Supprimer
                          </button>
                        </span>
                      </article>
                    );
                  })}
                </div>
                </>
              )}
            </>
          )}

          {view === "comptes" && <ComptesView onMessage={setMessage} />}
          {view === "corbeille" && (
            <>
              <h1>Corbeille</h1>
              <p className="cat-lead">
                Tout ce qui a été supprimé du catalogue : projets (avec leurs pages), pages, templates, designs, demandes et sections. Restaure ce
                que tu veux, ou coche des éléments pour les supprimer définitivement.
              </p>
              {(bin.length > 0 || trash.length > 0) && (
                <div className="cat-binbar">
                  <label>
                    <input
                      type="checkbox"
                      checked={allKeys.length > 0 && checked.size === allKeys.length}
                      ref={(el) => el && (el.indeterminate = checked.size > 0 && checked.size < allKeys.length)}
                      onChange={(e) => setChecked(new Set(e.target.checked ? allKeys : []))}
                    />
                    Tout cocher
                  </label>
                  <span className="cat-muted">{checked.size ? `${checked.size} élément(s) coché(s)` : `${allKeys.length} élément(s)`}</span>
                  <button type="button" className="cat-btn cat-btn--danger" disabled={!checked.size} onClick={purge}>
                    Supprimer définitivement{checked.size ? ` (${checked.size})` : ""}
                  </button>
                </div>
              )}
              {bin.length > 0 && (
                <div className="cat-list" style={{ marginBottom: 18 }}>
                  {bin.map((b) => (
                    <article key={`${b.kind}/${b.entry}`} className={`cat-request${checked.has(`${b.kind}/${b.entry}`) ? " is-checked" : ""}`}>
                      <input type="checkbox" className="cat-bincheck" aria-label={`Cocher « ${b.label} »`} checked={checked.has(`${b.kind}/${b.entry}`)} onChange={() => toggleChecked(`${b.kind}/${b.entry}`)} />
                      <div>
                        <strong>
                          <span className="cat-badge cat-badge--grey">{BIN_KINDS[b.kind]}</span> {b.label}
                        </strong>
                        <span className="cat-muted">
                          {b.id} · supprimé le {stampDate(b.when)}
                          {b.kind === "projets" ? " · restaurer le projet ramène aussi ses pages" : ""}
                        </span>
                      </div>
                      <button type="button" className="cat-btn cat-btn--ghost" onClick={() => binRestore(b)}>
                        Restaurer
                      </button>
                    </article>
                  ))}
                </div>
              )}
              {trash.length > 0 && <h2 className="cat-subtitle">Sections</h2>}
              {trash.length === 0 && bin.length === 0 ? (
                <div className="cat-empty">Rien n'a été supprimé.</div>
              ) : trash.length === 0 ? null : (
                <div className="cat-list">
                  {trash.map((t) => (
                    <article key={t.trash} className={`cat-request${checked.has(`sections/${t.trash}`) ? " is-checked" : ""}`}>
                      <input type="checkbox" className="cat-bincheck" aria-label={`Cocher « ${t.label} »`} checked={checked.has(`sections/${t.trash}`)} onChange={() => toggleChecked(`sections/${t.trash}`)} />
                      <div>
                        <strong>{t.label}</strong>
                        <span className="cat-muted">Supprimée le {stampDate(t.trash.split("__")[1])}</span>
                      </div>
                      <button type="button" className="cat-btn cat-btn--ghost" onClick={() => restore(t)}>
                        Restaurer
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {previewed && (
        <SectionViewer
          section={previewed}
          position={`${previewIndex + 1} / ${visibleSections.length}`}
          onPrev={previewIndex > 0 ? () => setPreviewId(visibleSections[previewIndex - 1].id) : null}
          onNext={previewIndex < visibleSections.length - 1 ? () => setPreviewId(visibleSections[previewIndex + 1].id) : null}
          onClose={() => setPreviewId(null)}
          onStatus={changeStatus}
          onTrash={async (s) => {
            const next = visibleSections[previewIndex + 1] ?? visibleSections[previewIndex - 1] ?? null;
            if (await trashSection(s)) setPreviewId(next?.id ?? null);
          }}
          page={addTarget}
          onPage={setAddTarget}
        />
      )}
    </div>
    </HoverPreviewProvider>
  );
}
