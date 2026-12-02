import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createUsePuck, useGetPuck } from "@puckeditor/core";
import { FAMILIES, familyOf } from "./engine/families.js";
import { ensureFull, sections, sectionsIndex } from "./engine/sections.js";
import { applyDesign } from "./engine/design.js";
import { designById } from "./engine/designs.js";
import { hasDesignRoles } from "./engine/recolor.js";

const sectionsById = sectionsIndex;
import { IconCollapse, IconExpand } from "./icons.jsx";
import { pushRecent, toggleFavori, traitsOf, useGalleryPrefs } from "./gallery-prefs.js";
import { croquisFor, dataUrlOf } from "./stylet-ui.jsx";

export const ROOT_ZONE = "root:default-zone";
const byId = sectionsIndex;
export const usePuckSelect = createUsePuck();

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

// Recherche d'une section (2026-11-16) : nom, famille (anglais + description
// en français), site d'origine et identifiant ; sans accents ni majuscules ;
// tous les mots doivent se trouver.
const fold = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function matchesSearch(section, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const f = familyOf(section);
  const hay = fold([section.meta.label, section.schema?.name, f.label, f.hint, f.id, hostOf(section.meta.source?.url), section.id].join(" "));
  return words.every((w) => hay.includes(w));
}

// Classement : la famille qui correspond d'abord (« garantie » → Guarantee),
// puis le nom de la section, puis le reste (site d'origine, identifiant).
export function searchSections(list, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const rank = (s) => {
    const f = familyOf(s);
    const fam = fold([f.label, f.hint, f.id].join(" "));
    const name = fold(s.meta.label ?? s.schema?.name);
    return words.reduce((n, w) => n + (fam.includes(w) ? 4 : 0) + (name.split(" — ")[0].includes(w) ? 2 : name.includes(w) ? 1 : 0), 0);
  };
  return list
    .filter((s) => matchesSearch(s, query))
    .map((s) => [rank(s), s])
    .sort((a, b) => b[0] - a[0])
    .map(([, s]) => s);
}

export function Thumb({ section, large = false }) {
  return (
    <span className={`atl-thumb${large ? " atl-thumb--large" : ""}`}>
      {section?.thumbnail ? (
        <img src={section.thumbnail} alt="" loading="lazy" />
      ) : (
        <span className="atl-thumb__empty">Pas de miniature</span>
      )}
    </span>
  );
}

// Fait défiler l'aperçu jusqu'à la section (identifiée par son id Puck).
// L'aperçu de Puck est une iframe de hauteur fixe dont la page défile à
// l'intérieur : on fait défiler sa fenêtre jusqu'à la section.
export function scrollCanvasTo(id) {
  for (const frame of document.querySelectorAll("iframe")) {
    const el = frame.contentDocument?.querySelector(`[data-atl-id="${CSS.escape(id)}"]`);
    if (!el) continue;
    const win = frame.contentWindow;
    win.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + win.scrollY - 20), behavior: "smooth" });
    return;
  }
}

// Onglets « Sections / Ajouter / Score » en haut de la colonne de gauche (remplacent
// la barre d'icônes verticale de Puck, masquée en CSS).
export function PanelTabs() {
  const current = usePuckSelect((s) => s.appState.ui.plugin?.current ?? "blocks");
  const dispatch = usePuckSelect((s) => s.dispatch);
  const tabs = [
    { name: "blocks", label: "Sections" },
    { name: "outline", label: "+ Ajouter" },
    { name: "score", label: "Couverture de la structure conseillée" },
  ];
  return (
    <div className="atl-panel-tabs" role="tablist">
      {tabs.map((t) => (
        <button
          type="button"
          role="tab"
          key={t.name}
          aria-selected={current === t.name}
          className={current === t.name ? "is-on" : ""}
          onClick={() => dispatch({ type: "setUi", ui: { plugin: { current: t.name } } })}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// Colonne de gauche : uniquement les sections de la page ouverte.
export function PageSections() {
  const content = usePuckSelect((s) => s.appState.data.content);
  const selectedId = usePuckSelect((s) => s.selectedItem?.props?.id ?? null);
  const dispatch = usePuckSelect((s) => s.dispatch);
  const listRef = useRef(null);

  // Section choisie dans l'aperçu : on la montre aussi dans la liste.
  useEffect(() => {
    if (!selectedId) return;
    listRef.current
      ?.querySelector(`[data-item="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [selectedId]);

  function select(index, id) {
    dispatch({ type: "setUi", ui: { itemSelector: { index, zone: ROOT_ZONE } } });
    setTimeout(() => scrollCanvasTo(id), 60);
  }

  function move(index, delta, id) {
    const to = index + delta;
    if (to < 0 || to >= content.length) return;
    dispatch({ type: "reorder", sourceIndex: index, destinationIndex: to, destinationZone: ROOT_ZONE });
    dispatch({ type: "setUi", ui: { itemSelector: { index: to, zone: ROOT_ZONE } } });
    setTimeout(() => scrollCanvasTo(id), 60);
  }

  return (
    <div className="atl-page-sections" ref={listRef}>
      <PanelTabs />
      <div className="atl-page-sections__head">
        <span>Sections de la page</span>
        <em>{content.length}</em>
      </div>
      {content.length === 0 && <p className="atl-page-sections__empty">Page vide. Ajoute une première section.</p>}
      <ol>
        {content.map((item, index) => {
          const section = byId[item.type];
          const id = item.props.id;
          const active = id === selectedId;
          return (
            <li key={id} data-item={id} className={active ? "is-active" : ""}>
              <button type="button" className="atl-page-sections__item" onClick={() => select(index, id)}>
                <Thumb section={section} />
                <span className="atl-page-sections__label">
                  <b>{index + 1}</b> {section?.meta.label?.split(" — ")[0] ?? item.type}
                </span>
              </button>
              <span className="atl-page-sections__tools">
                <button type="button" title="Monter" disabled={index === 0} onClick={() => move(index, -1, id)}>
                  ↑
                </button>
                <button type="button" title="Descendre" disabled={index === content.length - 1} onClick={() => move(index, 1, id)}>
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="atl-page-sections__add">
        <AddSectionButton variant="block" />
      </div>
    </div>
  );
}

// Bouton « Plein écran » : masque les panneaux de gauche et de droite et la
// barre du haut ; Échap ou le même bouton pour revenir.
export function FullscreenButton() {
  const getPuck = useGetPuck();
  const [on, setOn] = useState(false);

  function toggle(next) {
    getPuck().dispatch({ type: "setUi", ui: { leftSideBarVisible: !next, rightSideBarVisible: !next } });
    document.body.classList.toggle("atl-fullscreen", next);
    setOn(next);
  }

  useEffect(() => {
    if (!on) return;
    const onKey = (e) => e.key === "Escape" && toggle(false);
    window.addEventListener("keydown", onKey);
    // Échap pressé alors que le curseur est dans l'aperçu (iframe).
    const frames = [...document.querySelectorAll("iframe")];
    frames.forEach((f) => f.contentWindow?.addEventListener("keydown", onKey));
    return () => {
      window.removeEventListener("keydown", onKey);
      frames.forEach((f) => f.contentWindow?.removeEventListener("keydown", onKey));
    };
  }, [on]);

  // Le bouton se place dans la barre de l'aperçu (tailles d'écran, zoom) de
  // Puck, qui n'a pas d'emplacement prévu : on attend qu'elle existe.
  const [slot, setSlot] = useState(null);
  useEffect(() => {
    const find = () => document.querySelector('[class*="ViewportControls-actionsInner"]');
    if (find()) return setSlot(find());
    const obs = new MutationObserver(() => find() && (setSlot(find()), obs.disconnect()));
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  const button = (
    <>
      <span className="atl-viewport-divider" />
      <button type="button" className={`atl-viewport-btn${on ? " is-on" : ""}`} onClick={() => toggle(!on)} title={on ? "Quitter le plein écran (Échap)" : "Voir le site en plein écran"}>
        {on ? <IconCollapse /> : <IconExpand />}
        {on ? "Quitter" : "Plein écran"}
      </button>
    </>
  );
  return slot ? createPortal(button, slot) : null;
}

// Sections proposées (non masquées), regroupées par famille.
function groupedSections() {
  const grouped = Object.fromEntries(FAMILIES.map((f) => [f.id, []]));
  for (const s of sections.filter((x) => x.meta.status !== "masquee" && !x.meta.pageSpecific)) (grouped[familyOf(s).id] ??= []).push(s);
  return grouped;
}

// Insère une section après la section sélectionnée (ou en fin de page),
// la sélectionne et fait défiler l'aperçu jusqu'à elle.
// Section ajoutée sans rôles de couleur (import Kimi, Whitelabeler…) : ses
// couleurs pas encore connues de la page rejoignent la table de recoloration
// (root.props.atl_recolor, engine/recolor.js, 2026-12-01). Seulement si la page
// suit déjà son design de cette façon, ou si cette section est la seule sans
// rôles : sinon la nouvelle section ne ressemblerait plus aux autres.
function mergeRecolor(getPuck, page, addedId) {
  const extra = page?.root?.props?.atl_recolor?.map;
  if (!extra || !Object.keys(extra).length) return;
  const { appState, dispatch } = getPuck();
  const props = appState.data.root?.props ?? {};
  const current = props.atl_recolor;
  const autres = appState.data.content.some((it) => it.props?.id !== addedId && sectionsById[it.type] && !hasDesignRoles(sectionsById[it.type]));
  if (!current && autres) return;
  const map = { ...extra, ...(current?.map ?? {}) };
  dispatch({ type: "replaceRoot", root: { ...appState.data.root, props: { ...props, atl_recolor: { design: current?.design ?? props.design ?? null, map } } } });
}

export async function insertSection(getPuck, type) {
  await ensureFull([type]);
  const { appState, selectedItem, getSelectorForId, dispatch } = getPuck();
  const selector = selectedItem ? getSelectorForId(selectedItem.props.id) : null;
  const index = selector && selector.zone === ROOT_ZONE ? selector.index + 1 : appState.data.content.length;
  dispatch({ type: "insert", componentType: type, destinationIndex: index, destinationZone: ROOT_ZONE });
  // La page a un design.md : la section ajoutée prend tout de suite ses couleurs
  // (rôles déclarés dans meta.designRoles) ; les polices viennent déjà de la page.
  const design = designById[appState.data.root?.props?.design];
  const added = getPuck().appState.data.content[index];
  if (design && added) {
    const { page } = applyDesign({ root: {}, content: [added] }, design, sectionsById);
    dispatch({ type: "replace", destinationIndex: index, destinationZone: ROOT_ZONE, data: page.content[0] });
    mergeRecolor(getPuck, page, added.props.id);
  }
  dispatch({ type: "setUi", ui: { itemSelector: { index, zone: ROOT_ZONE } } });
  setTimeout(() => {
    const added = getPuck().appState.data.content[index];
    if (added) scrollCanvasTo(added.props.id);
  }, 150);
}

// Onglet « Ajouter » de la colonne de gauche : familles, puis modèles.
export function LibraryPanel() {
  const getPuck = useGetPuck();
  const hasSelection = usePuckSelect((s) => !!s.selectedItem);
  const [family, setFamily] = useState(null);
  const grouped = groupedSections();
  const current = family ? FAMILIES.find((f) => f.id === family) : null;

  return (
    <div className="atl-library">
      <PanelTabs />
      <div className="atl-page-sections__head">
        {current ? (
          <button type="button" className="atl-library__back" onClick={() => setFamily(null)}>
            ← Familles
          </button>
        ) : (
          <span>Ajouter une section</span>
        )}
      </div>
      <p className="atl-library__where">{hasSelection ? "Ajout après la section sélectionnée" : "Ajout à la fin de la page"}</p>
      {!current ? (
        <ul className="atl-library__families">
          {FAMILIES.map((f) => {
            const n = grouped[f.id]?.length ?? 0;
            return (
              <li key={f.id}>
                <button type="button" disabled={!n} onClick={() => setFamily(f.id)}>
                  <span>{f.label}</span>
                  <em>{n}</em>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <p className="atl-library__title">{current.label}</p>
          <ol className="atl-library__variants">
            {grouped[current.id].map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => insertSection(getPuck, s.id)} title="Ajouter à la page">
                  <Thumb section={s} />
                  <span>{s.meta.label?.split(" — ")[1] ?? s.meta.label}</span>
                  <small>{hostOf(s.meta.source?.url) ?? "Modèle de base"}</small>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

// Bouton « + Ajouter une section » : familles, puis variantes de la famille.
// Carte d'un modèle dans la galerie : clic = ajouter ; ★ = favori.
const FILTRES = [
  ["tous", "Tous"],
  ["favoris", "★ Favoris"],
  ["image", "Avec image"],
  ["sansimage", "Sans image"],
  ["accordeon", "Questions / accordéon"],
];
function VariantCard({ section: s, sub, fav, onPick, onFav }) {
  return (
    <div
      role="button"
      tabIndex={0}
      className="atl-variant"
      onClick={onPick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick())}
    >
      <button
        type="button"
        className={`atl-variant__fav${fav ? " is-on" : ""}`}
        aria-pressed={fav}
        title={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
        onClick={(e) => (e.stopPropagation(), onFav())}
      >
        {fav ? "★" : "☆"}
      </button>
      <Thumb section={s} large />
      <strong>{s.meta.label ?? s.schema.name}</strong>
      <span className="atl-family__count">{sub}</span>
    </div>
  );
}

export function AddSectionButton({ variant = "header" }) {
  const getPuck = useGetPuck();
  const [open, setOpen] = useState(false);
  // Favoris, récents et filtres de la galerie (2026-11-17).
  const prefs = useGalleryPrefs();
  const [filtre, setFiltre] = useState("tous");
  const [family, setFamily] = useState(null);
  const [where, setWhere] = useState({ index: 0, afterSelected: false, custom: false });
  const [query, setQuery] = useState("");
  // Section depuis une image ou un croquis (2026-11-18).
  const [fromImg, setFromImg] = useState(null); // { image, precisions, busy, error }
  const [croquis, setCroquis] = useState([]);
  useEffect(() => {
    if (open) croquisFor(null).then(setCroquis);
  }, [open]);
  const pickFile = (file) => {
    if (!file || !file.type.startsWith("image/")) return;
    const r = new FileReader();
    r.onload = () => setFromImg({ image: r.result, precisions: "" });
    r.readAsDataURL(file);
  };
  async function createFromImage() {
    setFromImg((f) => ({ ...f, busy: true, error: null }));
    try {
      const { createSectionFromImage } = await import("./inspector-ui.jsx");
      // La fenêtre reste ouverte (« Création en cours… ») jusqu'à la section posée.
      await createSectionFromImage(getPuck, where.index, fromImg.image, fromImg.precisions.trim());
      setFromImg(null);
      close();
    } catch (e) {
      setFromImg((f) => ({ ...f, busy: false, error: e.message }));
    }
  }

  const grouped = Object.fromEntries(FAMILIES.map((f) => [f.id, []]));
  // Les sections masquées dans le catalogue ne sont pas proposées.
  for (const s of sections.filter((x) => x.meta.status !== "masquee")) (grouped[familyOf(s).id] ??= []).push(s);

  function openDialog() {
    const { appState, selectedItem, getSelectorForId } = getPuck();
    const selector = selectedItem ? getSelectorForId(selectedItem.props.id) : null;
    const afterSelected = !!selector && selector.zone === ROOT_ZONE;
    setWhere({ index: afterSelected ? selector.index + 1 : appState.data.content.length, afterSelected, custom: false });
    setOpen(true);
  }

  // Ouverture depuis l'aperçu : la barre flottante « ＋ Section » et les
  // sillons entre sections envoient atl-add-section avec { index }.
  useEffect(() => {
    const on = (e) => {
      const index = Number(e.detail?.index);
      const { appState } = getPuck();
      setWhere({ index: Number.isFinite(index) ? Math.max(0, Math.min(index, appState.data.content.length)) : appState.data.content.length, afterSelected: false, custom: true });
      // Depuis le stylet (2026-11-19) : le croquis est déjà choisi.
      if (e.detail?.image) setFromImg({ image: e.detail.image, precisions: "" });
      setOpen(true);
    };
    window.addEventListener("atl-add-section", on);
    return () => window.removeEventListener("atl-add-section", on);
  }, []);

  function close() {
    setOpen(false);
    setFromImg((f) => (f?.busy ? f : null));
    setFamily(null);
    setQuery("");
    setFiltre("tous");
  }

  function insert(id) {
    pushRecent(id);
    const { appState, dispatch } = getPuck();
    dispatch({ type: "insert", componentType: id, destinationIndex: where.index, destinationZone: ROOT_ZONE });
    // Même règle que insertSection : la section ajoutée adopte le design de la
    // page (code couleur via les rôles ; les polices viennent déjà de la page).
    const design = designById[appState.data.root?.props?.design];
    const added = getPuck().appState.data.content[where.index];
    if (design && added) {
      const { page } = applyDesign({ root: {}, content: [added] }, design, sectionsById);
      dispatch({ type: "replace", destinationIndex: where.index, destinationZone: ROOT_ZONE, data: page.content[0] });
    mergeRecolor(getPuck, page, added.props.id);
    }
    dispatch({ type: "setUi", ui: { itemSelector: { index: where.index, zone: ROOT_ZONE } } });
    close();
    setTimeout(() => {
      const added = getPuck().appState.data.content[where.index];
      if (added) scrollCanvasTo(added.props.id);
    }, 120);
  }

  const current = family ? FAMILIES.find((f) => f.id === family) : null;
  // Recherche : dans la famille ouverte, sinon dans toutes.
  const found = query.trim() ? searchSections(current ? grouped[current.id] ?? [] : Object.values(grouped).flat(), query) : null;
  const passe = (s) =>
    filtre === "tous" ||
    (filtre === "favoris" && prefs.favoris.includes(s.id)) ||
    (filtre === "image" && traitsOf(s).image) ||
    (filtre === "sansimage" && !traitsOf(s).image) ||
    (filtre === "accordeon" && traitsOf(s).accordeon);
  const visibleSection = (id) => sectionsById[id] && sectionsById[id].meta.status !== "masquee";
  const favoris = prefs.favoris.filter(visibleSection).map((id) => sectionsById[id]);
  const recents = prefs.recents.filter(visibleSection).map((id) => sectionsById[id]);
  const card = (s, sub) => <VariantCard key={s.id} section={s} sub={sub} fav={prefs.favoris.includes(s.id)} onPick={() => insert(s.id)} onFav={() => toggleFavori(s.id)} />;
  const filtres = (
    <div className="atl-modal__filters" role="radiogroup" aria-label="Filtrer les modèles">
      {FILTRES.map(([id, label]) => (
        <button key={id} type="button" role="radio" aria-checked={filtre === id} className={filtre === id ? "is-on" : ""} onClick={() => setFiltre(id)}>
          {label}
        </button>
      ))}
    </div>
  );
  const shownFound = found ? found.filter(passe) : null;
  const shownFamily = current ? (grouped[current.id] ?? []).filter(passe) : [];

  return (
    <>
      {variant !== "hidden" && (
        <button type="button" className={variant === "block" ? "atl-add-btn atl-add-btn--block" : "atl-add-btn"} onClick={openDialog}>
          + Ajouter une section
        </button>
      )}
      {open &&
        createPortal(
          <div className="atl-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && close()}>
            <div className="atl-modal__panel">
              <header className="atl-modal__head">
                {current ? (
                  <button type="button" className="atl-modal__back" onClick={() => setFamily(null)}>
                    ← Familles
                  </button>
                ) : null}
                <h2>{current ? current.label : "Ajouter une section"}</h2>
                <input
                  className="atl-modal__search"
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={current ? `Chercher dans ${current.label}…` : "Chercher : faq, avis, garantie, nom d'un site…"}
                  aria-label="Chercher une section"
                />
                <span className="atl-modal__where">
                  {where.custom ? "Sera ajoutée à cet emplacement" : where.afterSelected ? "Sera ajoutée après la section sélectionnée" : "Sera ajoutée à la fin de la page"}
                </span>
                <button type="button" className="atl-modal__close" onClick={close} aria-label="Fermer">
                  ×
                </button>
              </header>

              {(found || current) && filtres}
              {found ? (
                shownFound.length ? (
                  <div className="atl-modal__grid">
                    {shownFound.slice(0, 120).map((s) => card(s, `${familyOf(s).label}${hostOf(s.meta.source?.url) ? ` · ${hostOf(s.meta.source.url)}` : ""}`))}
                    {shownFound.length > 120 && <p className="atl-modal__more">{shownFound.length - 120} autres : précise la recherche.</p>}
                  </div>
                ) : (
                  <p className="atl-modal__none">Aucune section ne correspond{filtre !== "tous" ? " avec ce filtre" : ""} à « {query} ».</p>
                )
              ) : !current ? (
                <>
                {/* Depuis une image ou un croquis (2026-11-18) : l'IA crée la section. */}
                <div className="atl-fromimg">
                  {!fromImg ? (
                    <>
                      <div className="atl-fromimg__text">
                        <strong>🖼 Créer à partir d'une image ou d'un croquis</strong>
                        <span>Une capture d'un site, une photo, un dessin : l'IA en fait une section (30 à 90 s).</span>
                      </div>
                      <label className="atl-fromimg__pick">
                        Choisir une image sur l'ordinateur…
                        <input type="file" accept="image/*" hidden onChange={(e) => pickFile(e.target.files[0])} />
                      </label>
                      {croquis.length > 0 && (
                        <div className="atl-fromimg__croquis">
                          <span>ou un de tes croquis :</span>
                          {croquis.slice(0, 8).map((c) => (
                            <button key={c.url} type="button" onClick={async () => setFromImg({ image: await dataUrlOf(c.url), precisions: "" })} title={c.le ? new Date(c.le).toLocaleString() : ""}>
                              <img src={c.url} alt="" />
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="atl-fromimg__ready">
                      <img src={fromImg.image} alt="" />
                      <div>
                        <strong>Nouvelle section d'après cette image</strong>
                        <textarea rows={2} placeholder="Précisions (facultatif) : ex. 3 colonnes, fond sombre, garde seulement le haut…" value={fromImg.precisions} onChange={(e) => setFromImg({ ...fromImg, precisions: e.target.value })} />
                        <div className="atl-fromimg__actions">
                          <button type="button" onClick={() => setFromImg(null)} disabled={fromImg.busy}>
                            Changer d'image
                          </button>
                          <button type="button" className="atl-fromimg__go" onClick={createFromImage} disabled={fromImg.busy}>
                            {fromImg.busy ? "Création en cours…" : "Créer la section"}
                          </button>
                        </div>
                        {fromImg.error && <span className="atl-fromimg__err">{fromImg.error}</span>}
                      </div>
                    </div>
                  )}
                </div>
                {/* Favoris et derniers modèles ajoutés, avant les familles. */}
                {favoris.length > 0 && (
                  <div className="atl-modal__strip">
                    <p className="atl-modal__striptitle">★ Tes favoris</p>
                    <div className="atl-modal__grid atl-modal__grid--strip">{favoris.map((s) => card(s, familyOf(s).label))}</div>
                  </div>
                )}
                {recents.length > 0 && (
                  <div className="atl-modal__strip">
                    <p className="atl-modal__striptitle">Ajoutés récemment</p>
                    <div className="atl-modal__grid atl-modal__grid--strip">{recents.slice(0, 8).map((s) => card(s, familyOf(s).label))}</div>
                  </div>
                )}
                <div className="atl-modal__grid atl-modal__grid--families">
                  {FAMILIES.map((f) => {
                    const list = grouped[f.id] ?? [];
                    return (
                      <button
                        type="button"
                        key={f.id}
                        className={`atl-family${list.length ? "" : " atl-family--empty"}`}
                        disabled={!list.length}
                        onClick={() => setFamily(f.id)}
                      >
                        <Thumb section={list[0]} />
                        <strong>{f.label}</strong>
                        <span className="atl-family__count">
                          {list.length
                            ? `${list.length} modèle${list.length > 1 ? "s" : ""}`
                            : "Aucun modèle — à ajouter depuis le catalogue"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                </>
              ) : shownFamily.length ? (
                <div className="atl-modal__grid">
                  {shownFamily.map((s) => card(s, hostOf(s.meta.source?.url) ? `Inspirée de ${hostOf(s.meta.source.url)}` : "Modèle de base"))}
                </div>
              ) : (
                <p className="atl-modal__none">Aucun modèle de cette famille avec ce filtre.</p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

// En-tête du panneau de droite quand une section est sélectionnée : son nom,
// sa famille, et les actions (monter, descendre, dupliquer, supprimer).
export function FieldsPanel({ children, itemSelector }) {
  const getPuck = useGetPuck();
  const content = usePuckSelect((s) => s.appState.data.content);
  const selected = usePuckSelect((s) => s.selectedItem);
  const inRoot = itemSelector && itemSelector.zone === ROOT_ZONE;
  const index = inRoot ? itemSelector.index : -1;
  const section = selected ? byId[selected.type] : null;

  function run(action, nextIndex) {
    const { dispatch } = getPuck();
    dispatch(action);
    if (nextIndex === null) return dispatch({ type: "setUi", ui: { itemSelector: null } });
    dispatch({ type: "setUi", ui: { itemSelector: { index: nextIndex, zone: ROOT_ZONE } } });
    setTimeout(() => {
      const item = getPuck().appState.data.content[nextIndex];
      if (item) scrollCanvasTo(item.props.id);
    }, 80);
  }

  if (!section || !inRoot) return <>{children}</>;
  const [name, variant] = (section.meta.label ?? section.id).split(" — ");
  return (
    <div className="atl-fields">
      <div className="atl-fields__head">
        <Thumb section={section} />
        <div className="atl-fields__title">
          <b>{name}</b>
          <small>
            {familyOf(section).label}
            {variant ? ` · ${variant}` : ""}
          </small>
        </div>
        <div className="atl-fields__actions">
          <button type="button" title="Monter" disabled={index === 0} onClick={() => run({ type: "reorder", sourceIndex: index, destinationIndex: index - 1, destinationZone: ROOT_ZONE }, index - 1)}>
            ↑
          </button>
          <button
            type="button"
            title="Descendre"
            disabled={index === content.length - 1}
            onClick={() => run({ type: "reorder", sourceIndex: index, destinationIndex: index + 1, destinationZone: ROOT_ZONE }, index + 1)}
          >
            ↓
          </button>
          <button type="button" title="Dupliquer" onClick={() => run({ type: "duplicate", sourceIndex: index, sourceZone: ROOT_ZONE }, index + 1)}>
            ⧉
          </button>
          <button
            type="button"
            title="Supprimer la section"
            className="is-danger"
            onClick={() => confirm(`Supprimer la section « ${name} » de la page ?`) && run({ type: "remove", index, zone: ROOT_ZONE }, null)}
          >
            🗑
          </button>
        </div>
      </div>
      {children}
      <button
        type="button"
        className="atl-fields__remove"
        onClick={() => confirm(`Supprimer la section « ${name} » de la page ?`) && run({ type: "remove", index, zone: ROOT_ZONE }, null)}
      >
        Supprimer la section
      </button>
    </div>
  );
}


// Panneau de droite (2026-11-18) : il ne s'ouvre plus tout seul quand on
// choisit une section ou un élément ; la languette ◂ / ▸ l'ouvre et le ferme
// (classe atl-rp-open sur <html>). « Réglages de la section » et « Modifier »
// du clic droit l'ouvrent aussi (événement atl-rp-open).
export function RightPanelTab() {
  const [open, setOpen] = useState(() => document.documentElement.classList.contains("atl-rp-open"));
  const [right, setRight] = useState(0);
  useEffect(() => {
    document.documentElement.classList.toggle("atl-rp-open", open);
    // La languette se cale sur la largeur réelle du panneau.
    const sb = document.querySelector('[class*="Sidebar--right"]');
    setRight(open && sb ? sb.offsetWidth : 0);
  }, [open]);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("atl-rp-open", on);
    return () => window.removeEventListener("atl-rp-open", on);
  }, []);
  return createPortal(
    <button type="button" className="atl-rp-tab" style={{ right }} onClick={() => setOpen(!open)} title={open ? "Fermer le panneau de droite" : "Ouvrir le panneau de droite (réglages)"} aria-label="Panneau de droite">
      {open ? "▸" : "◂"}
    </button>,
    document.body,
  );
}


// Retour au même endroit après un rechargement (2026-11-19). Avant chaque
// rechargement (F5, « Recharger », design appliqué…) : position dans l'aperçu
// et section choisie, pour cette page. Après une section créée ou refaite
// par l'IA (rechargement de secours) : cette section, prioritaire
// (« goto », écrit par inspector-ui.jsx). Au chargement : on y revient et la
// section est choisie de nouveau.
const RETOUR_KEY = "atl-retour";
const retourPage = new URLSearchParams(location.search).get("page");
function previewWin() {
  for (const f of document.querySelectorAll("iframe")) if (f.contentDocument?.querySelector("[data-atl-id]")) return f;
  return null;
}
export function RetourPosition() {
  const getPuck = useGetPuck();
  useEffect(() => {
    if (!retourPage) return;
    // Dernière position connue, relevée en continu : au moment du départ,
    // l'aperçu peut déjà être démonté (sa position serait 0).
    const last = { y: null, section: null };
    const track = setInterval(() => {
      try {
        const win = previewWin()?.contentWindow;
        if (win) last.y = win.scrollY;
        const { appState } = getPuck();
        const i = appState.ui.itemSelector?.zone === ROOT_ZONE ? appState.ui.itemSelector.index : null;
        last.section = i != null ? appState.data.content[i]?.props.id ?? null : null;
      } catch {}
    }, 400);
    const save = () => {
      try {
        const old = JSON.parse(sessionStorage.getItem(RETOUR_KEY) ?? "null");
        if (old?.goto && old.page === retourPage && Date.now() - old.le < 15000) return;
        if (last.y == null) return;
        sessionStorage.setItem(RETOUR_KEY, JSON.stringify({ page: retourPage, y: last.y, section: last.section, le: Date.now() }));
      } catch {}
    };
    window.addEventListener("pagehide", save);
    window.addEventListener("beforeunload", save);
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(RETOUR_KEY) ?? "null");
    } catch {}
    const timers = [];
    if (saved && saved.page === retourPage && Date.now() - saved.le < 10 * 60 * 1000) {
      let touched = false;
      let selected = false;
      const go = () => {
        const frame = previewWin();
        const win = frame?.contentWindow;
        if (!win) return false;
        if (!win.__atlRetourHooked) {
          win.__atlRetourHooked = true;
          ["wheel", "mousedown", "keydown", "touchstart"].forEach((ev) => win.addEventListener(ev, () => (touched = true), { passive: true }));
        }
        if (touched) return true;
        const el = saved.section && frame.contentDocument.querySelector(`[data-atl-id="${CSS.escape(saved.section)}"]`);
        if (saved.goto && el) win.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + win.scrollY - 20) });
        else if (typeof saved.y === "number") win.scrollTo({ top: saved.y });
        if (!selected && saved.section) {
          const { appState, dispatch } = getPuck();
          const index = appState.data.content.findIndex((c) => c.props.id === saved.section);
          if (index >= 0) {
            dispatch({ type: "setUi", ui: { itemSelector: { index, zone: ROOT_ZONE } } });
            selected = true;
          }
        }
        return true;
      };
      // Plusieurs passages : l'aperçu se monte, puis les images décalent la page.
      last.y = typeof saved.y === "number" ? saved.y : null;
      for (const t of [500, 1000, 1800, 3000, 4500, 6500]) timers.push(setTimeout(go, t));
      timers.push(setTimeout(() => sessionStorage.removeItem(RETOUR_KEY), 7000));
    }
    return () => {
      clearInterval(track);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("beforeunload", save);
      timers.forEach(clearTimeout);
    };
  }, []);
  return null;
}
