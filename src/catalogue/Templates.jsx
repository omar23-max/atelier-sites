import { useCallback, useEffect, useRef, useState } from "react";
import { sections } from "../engine/sections.js";
import { PAGE_TYPES, pageTypeById } from "../engine/page-types.js";
import { NAME, confirmDelete, createPage, listPages, listProjects, listTemplates, mirrorIntoPage, pageNameFor, projetsActifs, saveProject, slug, trashItem } from "../projects.js";
import { PagePreview, SourceLink } from "./hover.jsx";
import { OriginBar, originLabel, templateOf, useOrigins } from "./origins.jsx";

// Adresse d'origine ramenée à « hôte sans www + chemin sans / final ».
const sourceKey = (u) => {
  try {
    const x = new URL(u);
    return `${x.hostname.replace(/^www\./, "")}${x.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
};

// Index des sections par adresse d'origine, fait une seule fois : comparer
// chaque template aux 2 500 sections (1,5 million de comparaisons) gelait le
// catalogue au chargement.
let index = null;
const sectionIndex = () => {
  if (!index) {
    index = { bySource: new Map(), byId: new Map(), rank: new Map(), byTemplate: new Map() };
    sections.forEach((s, i) => {
      index.byId.set(s.id, s);
      index.rank.set(s, i);
      // « hard-chews-…-p3 » → template « hard-chews-… » (imports Kimi : sections sans adresse d'origine).
      const tpl = templateOf(s.id);
      if (tpl !== s.id) index.byTemplate.set(tpl, [...(index.byTemplate.get(tpl) ?? []), s]);
      const k = sourceKey(s.meta.source?.url);
      if (k) index.bySource.set(k, [...(index.bySource.get(k) ?? []), s]);
    });
  }
  return index;
};

// Sections du catalogue tirées de ce template : listées dans template.json, de
// même URL d'origine, ou nommées d'après lui (dans l'ordre du catalogue).
export const sectionsFromTemplate = (t) => {
  const { bySource, byId, rank, byTemplate } = sectionIndex();
  const found = new Set([...(bySource.get(sourceKey(t.url)) ?? []), ...(byTemplate.get(t.id) ?? [])]);
  for (const id of Array.isArray(t.sections) ? t.sections : []) byId.has(id) && found.add(byId.get(id));
  return [...found].sort((a, b) => rank.get(a) - rank.get(b));
};

// Page ouverte en dernier dans l'atelier (ou ?page=) : cible du miroring.
const currentPage = new URLSearchParams(location.search).get("page") ?? (() => {
  try {
    return localStorage.getItem("atl-last-page");
  } catch {
    return null;
  }
})();

async function mirrorHere(template, onMessage, vierge = false) {
  const question = `Miroring de « ${template.nom} » dans la page « ${currentPage} »${vierge ? ", sans ses textes ni ses images" : ""} ?\n\nToutes les sections de la page sont remplacées par celles du template (copie de sécurité dans l'Historique). La page garde son projet, son titre et son produit.${vierge ? "\n\nChaque texte devient une consigne « [ Titre H2 — 7 mots ] » et les emplacements d'image sont vides : la mise en page et le design restent." : ""}`;
  if (!confirm(question)) return;
  try {
    const n = await mirrorIntoPage(currentPage, template.page, { vierge });
    onMessage?.({ text: `${n} section(s) copiées dans « ${currentPage} ». Ouverture…` });
    location.href = `/?page=${encodeURIComponent(currentPage)}`;
  } catch (e) {
    onMessage?.({ error: true, text: `Échec : ${e.message}` });
  }
}

// « La page originale a-t-elle changé ? » : site en ligne contre la capture
// enregistrée (~40 s). Pas de re-vérification de la copie elle-même.
async function checkSite(template, onMessage, onChecked) {
  onMessage?.({ text: `Contrôle de ${template.url} en cours (~40 s)…` });
  try {
    const res = await fetch(`/api/verifier/${template.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ site: true }) });
    const r = await res.json();
    if (!res.ok || r.erreur) throw new Error(r.error ?? r.erreur);
    onChecked({ date: r.date, score: r.score, change: r.change, verdict: r.verdict });
    onMessage?.({
      text: `${template.nom} : ${r.verdict} (${r.score} / 100). ${r.textes}, ${r.images}, hauteur ${r.hauteur.ecart}.${r.change ? " Pour reprendre la nouvelle version : réimporter la page." : ""}`,
      error: r.change,
    });
  } catch (e) {
    onMessage?.({ error: true, text: `Contrôle impossible : ${e.message}` });
  }
}

// Petit menu (⋯ de l'aperçu, ▾ du bouton) : se ferme au clic ailleurs ou sur Échap.
export function Menu({ className, label, icon, items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className={`cat-menu ${className ?? ""}`} ref={ref}>
      <button
        type="button"
        className="cat-menu__trigger"
        aria-label={label}
        aria-expanded={open}
        title={label}
        onClick={(e) => (e.preventDefault(), e.stopPropagation(), setOpen(!open))}
      >
        {icon}
      </button>
      {open && (
        <div className="cat-menu__list" role="menu">
          {items.filter(Boolean).map((it) =>
            it.href ? (
              <a key={it.label} role="menuitem" href={it.href} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                {it.label}
              </a>
            ) : (
              <button key={it.label} type="button" role="menuitem" className={it.danger ? "is-danger" : ""} onClick={() => (setOpen(false), it.action())}>
                {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

// Titre court : le produit (« Burn2O (shot liquide) » → « Burn2O — shot
// liquide »), sinon le nom du template.
const shortTitle = (t) => {
  const p = String(t.produit ?? "").trim();
  if (!p) return t.nom;
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(p);
  return m ? `${m[1]} — ${m[2]}` : p;
};

// Niche affichée sur la carte : courte, en français (les imports en anglais
// disaient « Beauty », « Pet »…).
const NICHES = {
  "Alimentation et boissons": "Alimentation",
  Beauty: "Beauté",
  Pet: "Animaux",
  Home: "Maison",
  Apparel: "Vêtements",
  Supplement: "Compléments",
  "Compléments santé": "Compléments",
  "Soins de la peau": "Soins peau",
  "Soins et santé": "Santé",
};
export const nicheLabel = (n) => {
  const s = String(n ?? "").split(/\s+[—-]\s+/)[0].trim();
  return NICHES[s] ?? s;
};

// Titre de la carte (2026-12-23) : sans ce que la carte dit déjà dessous (type de
// page, « - Whitelabeler ») ni la marque répétée. Le nom complet reste dans l'info-bulle.
const lettres = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const cardTitle = (t) => {
  const nom = shortTitle(t)
    .replace(/\s+-\s+Whitelabeler$/i, "")
    .replace(/\s+—\s+(?:page )?(?:produit|offre|accueil|collection|landing|listicle|advertorial)$/i, "");
  const m = /^(.+?)\s+—\s+(?:Page [^(]+?|Landing[^(]*?|Listicle|Advertorial[^(]*?|Page)\s*\((.+)\)\s*$/.exec(nom);
  if (!m) return nom;
  const marque = lettres(m[1]);
  // « Produit – Marque » : la marque est déjà devant.
  let reste = m[2].replace(/[\s–—|·-]+$/, "").trim();
  const fin = /^(.+?)\s+[–—|·-]\s+([^–—|·]+)$/.exec(reste);
  if (fin && lettres(fin[2]) && (marque.includes(lettres(fin[2])) || lettres(fin[2]).includes(marque))) reste = fin[1].trim();
  const r = lettres(reste);
  if (!r || r === marque || /^(listicle|homepage|advertorial)$/.test(r)) return m[1];
  return r.startsWith(marque) ? reste : `${m[1]} — ${reste}`;
};
// Un mot du pack Impact Conversion (stade, format) n'est montré que si le titre ou le type ne le dit pas déjà.
const pasDeja = (mot, t, type) => mot && !lettres(shortTitle(t)).includes(lettres(mot)) && !lettres(type?.label).includes(lettres(mot)) && mot;

// Détails d'une carte en une ligne de texte (2026-12-23), à la place des pastilles.
export function CarteInfos({ items }) {
  return (
    <p className="cat-tpl__infos">
      {items.filter(Boolean).map((x, i) => (
        <span key={i}>{x}</span>
      ))}
    </p>
  );
}

// Carte d'un template : un aperçu (clic = ouvrir la page modifiable), un titre
// court, des pastilles, une seule action principale (avec ▾ pour remplacer la
// page ouverte) et un menu ⋯ pour les actions rares.
function TemplateCard({ template, onDelete, onMessage, onPreview }) {
  // Carte compacte : clic sur l'aperçu = aperçu en grand ; un seul bouton.
  // Origine (Replo, Whitelabeler…, remplie à l'import) et site d'origine affichés sur la carte.
  const { originOf } = useOrigins();
  const type = pageTypeById[template.pageType];
  const extracted = sectionsFromTemplate(template).length;
  const [check, setCheck] = useState(template.controleSite ?? null);
  const setPreview = () => onPreview(template);
  const host = (() => {
    try {
      return new URL(template.url).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  })();
  const props = template.propositions;
  const niche = nicheLabel(template.niche);
  return (
    <article className="cat-card cat-tpl">
      <div className="cat-tpl__media">
        {/* Page entière en version légère (carte.jpg, tirée de desktop.png), à faire défiler dans la carte ; la vignette en secours. */}
        <div
          className="cat-tpl__thumb cat-card__scroll is-clickable"
          role="button"
          tabIndex={0}
          title="Voir l'aperçu"
          onClick={() => (template.page || template.vignette) && setPreview(true)}
          onKeyDown={(e) => e.key === "Enter" && (template.page || template.vignette) && setPreview(true)}
        >
          {template.vignette ? (
            <img src={template.vignette.replace(/vignette.png$/, "carte.jpg")} decoding="async" alt="" loading="lazy" onError={(e) => e.currentTarget.src !== new URL(template.vignette, location.href).href && (e.currentTarget.src = template.vignette)} />
          ) : (
            <span>Pas de vignette</span>
          )}
        </div>
        <Menu
          className="cat-tpl__more"
          label="Plus d'actions"
          icon="⋯"
          items={[
            template.url && { label: "Voir l'original", href: `/api/original/${template.id}` },
            template.url && { label: "Vérifier si le site a changé", action: () => checkSite(template, onMessage, setCheck) },
            { label: "Supprimer", danger: true, action: () => onDelete(template) },
          ]}
        />
      </div>
      <div className="cat-tpl__body">
        {/* Titre et note de vente, puis le site, puis les détails en texte. */}
        <span className="cat-tpl__line">
          <strong className="cat-tpl__title is-clickable" title={template.nom} onClick={() => (template.page || template.vignette) && setPreview()}>
            {cardTitle(template)}
          </strong>
          {props && (
            <span className={`cat-tpl__note${props.score >= 80 ? " is-ok" : ""}`} title={props.manquantes.map((m) => `${m.section} (${m.ou}, +${m.gain} pts) : ${m.pourquoi}`).join("\n") || "Toutes les sections conseillées sont là"}>
              Vente {props.score}
            </span>
          )}
          <span className="cat-tpl__meta">
            {host ? (
              <a href={template.url} target="_blank" rel="noreferrer noopener" title={template.url}>
                {host} ↗
              </a>
            ) : (
              template.marque
            )}
          </span>
        </span>
        <CarteInfos
          items={[
            type && <b>{type.label}</b>,
            // Stade de conscience : déjà dans le titre des modèles Impact Conversion, pas répété.
            pasDeja(template.ic?.stage, template, type),
            pasDeja(template.ic?.format, template, type),
            template.ic ? template.ic.niche : niche,
            extracted > 0 && `${extracted} section${extracted > 1 ? "s" : ""}`,
            `${originLabel(originOf(template.id))}${template.ic ? ` ${String(template.ic.num).padStart(2, "0")}` : ""}`,
          ]}
        />
        {template.ic?.useWhen && <p className="cat-tpl__when" title={`Use when it ${template.ic.useWhen}`}>Use when it {template.ic.useWhen}</p>}
      </div>
    </article>
  );
}

// « Utiliser dans un projet » : la première question est « dans quel projet ? ».
// Projet existant, ou nouveau projet créé sur place (une page appartient
// toujours à un projet). La page est une copie de la page mirror du template.
const NEW = "__nouveau__";

function UseTemplate({ template, onClose, onMessage }) {
  const [projects, setProjects] = useState(null);
  const [pages, setPages] = useState([]);
  const [projet, setProjet] = useState("");
  const [nom, setNom] = useState("");
  const [produit, setProduit] = useState(template.produit ?? "");
  const [pageType, setPageType] = useState(template.pageType ?? "produit");
  const [profil, setProfil] = useState("");
  const [vierge, setVierge] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    listProjects()
      .then((p) => (setProjects(p), setProjet(p.length ? "" : NEW)))
      .catch(() => (setProjects([]), setProjet(NEW)));
    listPages().then(setPages).catch(() => {});
  }, []);
  const isNew = projet === NEW;
  const newId = slug(nom);

  async function create() {
    setError(null);
    if (!projet) return setError("Choisis le projet, ou crée-en un nouveau.");
    let id = projet;
    let project = projects.find((p) => p.id === projet);
    setBusy(true);
    try {
      if (isNew) {
        if (!nom.trim() || !NAME.test(newId)) throw new Error("Donne un nom au nouveau projet.");
        if (projects.some((p) => p.id === newId)) throw new Error(`Le projet « ${nom} » existe déjà : choisis-le dans la liste.`);
        project = { id: newId, nom: nom.trim(), produit: produit.trim(), description: "", creeLe: new Date().toISOString() };
        await saveProject(project);
        id = newId;
      }
      let name = pageNameFor(id, pageType, profil);
      for (let n = 2; pages.some((p) => p.name === name); n++) name = pageNameFor(id, pageType, `${profil} ${n}`);
      await createPage({ name, projet: id, produit: project?.produit || project?.nom || "", pageType, profil, source: template.page, vierge }, pages);
      location.href = `/?page=${name}`;
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="cat-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cat-modal__panel cat-use">
        <header className="cat-modal__head">
          <h2>Utiliser « {template.nom} »</h2>
          <button type="button" className="cat-close" onClick={onClose} style={{ marginLeft: "auto" }}>
            ×
          </button>
        </header>
        {!projects ? (
          <p className="cat-muted">Chargement des projets…</p>
        ) : (
          <div className="cat-use__form">
            <label className="cat-field">
              <span>Dans quel projet ?</span>
              <select value={projet} onChange={(e) => setProjet(e.target.value)} autoFocus>
                {projects.length > 0 && <option value="">— Choisir le projet —</option>}
                {projetsActifs(projects, projet).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom}
                    {p.produit ? ` · ${p.produit}` : ""}
                  </option>
                ))}
                <option value={NEW}>+ Créer un nouveau projet</option>
              </select>
            </label>
            {projects.length === 0 && <p className="cat-muted">Aucun projet pour l'instant : crée le premier ici.</p>}
            {isNew && (
              <>
                <label className="cat-field">
                  <span>Nom du nouveau projet</span>
                  <input value={nom} onChange={(e) => setNom(e.target.value)} placeholder="ex. Coussin cervical" />
                </label>
                <label className="cat-field">
                  <span>Produit</span>
                  <input value={produit} onChange={(e) => setProduit(e.target.value)} placeholder="Nom du produit vendu" />
                </label>
              </>
            )}
            <label className="cat-field">
              <span>Type de page</span>
              <select value={pageType} onChange={(e) => setPageType(e.target.value)}>
                {PAGE_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.achat ? "Achat" : "Pas d'achat"} · {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="cat-field">
              <span>Angle / profil client (facultatif)</span>
              <input value={profil} onChange={(e) => setProfil(e.target.value)} placeholder="ex. anti-rides, prix, femmes 45+" />
            </label>
            <label className="cat-use__vierge">
              <input type="checkbox" checked={vierge} onChange={(e) => setVierge(e.target.checked)} />
              <span>
                <b>Sans les textes ni les images d'origine</b>
                <small>Chaque texte devient une consigne « [ Titre H2 — 7 mots ] », les emplacements d'image sont vides.</small>
              </span>
            </label>
            <p className="cat-muted">
              La page reprend la mise en page et le design du template ;{" "}
              {vierge ? "tu remplis chaque emplacement." : "les photos et textes d'origine restent des repères à remplacer."} La version « Original » reste consultable depuis
              l'atelier (vue « Édition + originale »).
            </p>
            {error && <p className="cat-error">{error}</p>}
            <button type="button" className="cat-btn" disabled={busy || !projet} onClick={create}>
              {busy ? "Création…" : isNew ? "Créer le projet et la page" : "Créer la page et l'ouvrir"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function TemplatesView({ onMessage, initialType = "tous", initialOrigin = "", typeLabels = {} }) {
  const [templates, setTemplates] = useState(null);
  const [type, setType] = useState(initialType);
  const [origin, setOriginFilter] = useState(initialOrigin);
  // Modèles Impact Conversion : filtres du pack (stade de conscience, format, niche), en anglais.
  const [ic, setIc] = useState({ stage: "", format: "", niche: "" });
  const [q, setQ] = useState("");
  const { originOf } = useOrigins();
  const shown = (t) =>
    (type === "tous" || t.pageType === type) &&
    (!origin || originOf(t.id) === origin) &&
    (origin !== "impact-conversion" || ["stage", "format", "niche"].every((k) => !ic[k] || t.ic?.[k] === ic[k])) &&
    (!q.trim() || q.toLowerCase().split(/\s+/).every((w) => [t.id, t.nom, t.marque, t.niche, t.url, t.produit, originLabel(originOf(t.id)), t.ic?.useWhen, t.ic?.pageType, t.ic?.stage, t.ic?.format, t.ic?.angle].join(" ").toLowerCase().includes(w)));
  const [using, setUsing] = useState(null);
  // Aperçu ouvert : on circule dans les templates affichés (filtres compris).
  const [previewId, setPreviewId] = useState(null);
  const closePreview = useCallback(() => setPreviewId(null), []);
  const visible = (templates ?? []).filter(shown);
  const previewIndex = visible.findIndex((t) => t.id === previewId);
  const previewed = previewIndex >= 0 ? visible[previewIndex] : null;
  const load = () => listTemplates().then(setTemplates).catch(() => setTemplates([]));
  useEffect(() => {
    load();
  }, []);

  // Supprimer un template : son dossier d'import et sa page mirror partent dans
  // la corbeille ; ses sections et son design restent dans le catalogue.
  async function remove(t) {
    const kept = sectionsFromTemplate(t).length;
    const details = [`Template « ${t.nom} »`, "Partent avec lui : sa capture, ses photos d'origine découpées et sa page mirror."];
    details.push(`Restent dans le catalogue : ses ${kept} section(s)${t.design ? ` et ${t.design}.md` : ""}.`);
    details.push("Les pages de projet créées à partir de ce template ne sont pas touchées, mais leurs photos d'origine ne s'afficheront plus.");
    if (!confirmDelete("ce template", details)) return false;
    try {
      await trashItem("templates", t.id);
      onMessage({ text: `Template « ${t.nom} » déplacé dans la corbeille.` });
      load();
      return true;
    } catch (e) {
      onMessage({ error: true, text: e.message });
      return false;
    }
  }

  return (
    <>
      <h1 className="cat-h1-type">
        Templates
        {/* Le type affiché (menu de gauche ou onglet), à côté du titre. */}
        {/* Les filtres choisis (origine, type), à côté du titre. */}
        {origin && <span className="is-filter">{originLabel(origin)}</span>}
        {type !== "tous" && <span className="is-filter">{typeLabels[type] ?? pageTypeById[type]?.label ?? type}</span>}
      </h1>
      <p className="cat-lead">
        Chaque site ou page importé devient un template : la page reconstruite (« mirror »), ses sections ajoutées au catalogue, son
        design.md et ses photos d'origine découpées. Utilise-le comme point de départ d'une page de projet.
      </p>
      {!templates ? (
        <p className="cat-muted">Chargement…</p>
      ) : templates.length === 0 ? (
        <div className="cat-empty">Aucun template. Importe un site depuis « Importer une page ».</div>
      ) : (
        <>
          {/* Filtres rangés dans une seule carte (2026-11-09) : recherche, puis
              une ligne par filtre (Type, Origine), étiquettes alignées. */}
          <div className="cat-filters">
            <input className="cat-search" placeholder="Rechercher un template : marque, produit, niche, site…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="cat-origins" role="group" aria-label="Type">
              <span>Type</span>
              {[{ id: "tous", label: "Tous" }, ...PAGE_TYPES].map((t) => {
                const n = t.id === "tous" ? templates.length : templates.filter((x) => x.pageType === t.id).length;
                if (!n) return null;
                return (
                  <button key={t.id} type="button" className={type === t.id ? "is-on" : ""} onClick={() => setType(t.id)}>
                    {t.id === "tous" ? "Tous" : t.label} <em>{n}</em>
                  </button>
                );
              })}
            </div>
            <OriginBar ids={templates.map((t) => t.id)} value={origin} onChange={setOriginFilter} />
            {origin === "impact-conversion" && <IcFilters templates={templates.filter((t) => t.ic)} value={ic} onChange={setIc} />}
          </div>
        {templates.some(shown) ? (
          <div className="cat-grid">
            {templates.filter(shown).map((t) => (
              <TemplateCard key={t.id} template={t} onDelete={remove} onMessage={onMessage} onPreview={(x) => setPreviewId(x.id)} />
            ))}
          </div>
        ) : (
          <div className="cat-empty">
            Aucun template « {pageTypeById[type]?.label ?? type} » pour l'instant. Importe une page de ce type depuis « Enrichir le
            catalogue ».
          </div>
        )}
        </>
      )}
      {previewed && (
        <TemplatePreview
          key={previewed.id}
          template={previewed}
          position={`${previewIndex + 1} / ${visible.length}`}
          onPrev={previewIndex > 0 ? () => setPreviewId(visible[previewIndex - 1].id) : null}
          onNext={previewIndex < visible.length - 1 ? () => setPreviewId(visible[previewIndex + 1].id) : null}
          onClose={closePreview}
          onUse={() => (setPreviewId(null), setUsing(previewed))}
          onDelete={async () => {
            const next = visible[previewIndex + 1] ?? visible[previewIndex - 1] ?? null;
            if (await remove(previewed)) setPreviewId(next?.id ?? null);
          }}
          onMessage={onMessage}
        />
      )}
      {using && <UseTemplate template={using} onClose={() => setUsing(null)} onMessage={onMessage} />}
    </>
  );
}

// Filtres des modèles Impact Conversion : une ligne par critère du pack.
const IC_ORDER = { stage: ["Unaware", "Problem-aware", "Solution-aware"] };
function IcFilters({ templates, value, onChange }) {
  const rows = [
    ["stage", "Stage"],
    ["format", "Format"],
    ["niche", "Niche"],
  ];
  return rows.map(([k, label]) => {
    const counts = {};
    for (const t of templates) counts[t.ic[k]] = (counts[t.ic[k]] ?? 0) + 1;
    const keys = IC_ORDER[k] ? IC_ORDER[k].filter((x) => counts[x]) : Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    return (
      <div key={k} className="cat-origins" role="group" aria-label={label}>
        <span>{label}</span>
        <button type="button" className={!value[k] ? "is-on" : ""} onClick={() => onChange({ ...value, [k]: "" })}>
          All <em>{templates.length}</em>
        </button>
        {keys.map((x) => (
          <button key={x} type="button" className={value[k] === x ? "is-on" : ""} onClick={() => onChange({ ...value, [k]: value[k] === x ? "" : x })}>
            {x} <em>{counts[x]}</em>
          </button>
        ))}
      </div>
    );
  });
}

// Aperçu d'un template en grand, avec sa barre d'actions : template précédent /
// suivant (flèches du clavier aussi), supprimer, nouvelle page dans un projet,
// remplacer la page ouverte ; les sections se prennent en survolant la page.
function TemplatePreview({ template, position, onPrev, onNext, onClose, onUse, onDelete, onMessage }) {
  const site = (() => {
    try {
      return new URL(template.url).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  })();
  const canReplace = currentPage && template.page && currentPage !== template.page;
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.("input, textarea, select")) return;
      if (e.key === "ArrowLeft" && onPrev) (e.preventDefault(), onPrev());
      if (e.key === "ArrowRight" && onNext) (e.preventDefault(), onNext());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext]);
  const toolbar = (
    <>
      <div className="cat-pv__nav">
        {/* Flèches seules (2026-12-10) : le titre et la position passent dans l info-bulle. */}
        <button type="button" className="cat-pv__arrow" disabled={!onPrev} onClick={onPrev} title={`Template précédent (←) · ${shortTitle(template)} · ${position}`} aria-label="Template précédent">
          ←
        </button>
        <button type="button" className="cat-pv__arrow" disabled={!onNext} onClick={onNext} title={`Template suivant (→) · ${shortTitle(template)} · ${position}`} aria-label="Template suivant">
          →
        </button>
      </div>
      <div className="cat-pv__actions">
        {/* Site d'origine (2026-12-23), à côté des actions. */}
        {site && (
          <a className="cat-pv__site" href={template.url} target="_blank" rel="noreferrer noopener" title={`Ouvrir le site d'origine : ${template.url}`}>
            {site} ↗
          </a>
        )}
        <button type="button" className="cat-pv__btn is-danger" onClick={onDelete}>
          Supprimer
        </button>
        {canReplace && (
          <>
          <button type="button" className="cat-pv__btn" onClick={() => mirrorHere(template, onMessage, true)} title="Mise en page et design du template ; textes remplacés par des consignes, images vides">
            Remplacer, sans textes ni images d'origine
          </button>
          <button type="button" className="cat-pv__btn" onClick={() => mirrorHere(template, onMessage)} title={`Remplacer la page « ${currentPage} » par ce template`}>
            Remplacer la page ouverte
          </button>
          </>
        )}
        <button type="button" className="cat-pv__btn is-primary" disabled={!template.page} onClick={onUse} title="Créer une page avec ce template, dans un projet">
          Utiliser ce template
        </button>
      </div>
    </>
  );
  return (
    <PagePreview
      page={template.page}
      image={template.vignette?.replace(/vignette.png$/, "desktop.png")}
      title={template.nom}
      onClose={onClose}
      target={canReplace ? currentPage : null}
      toolbar={toolbar}
    />
  );
}
