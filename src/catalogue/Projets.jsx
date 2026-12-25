import { SuiviFiche, suivreFiche } from "./SuiviFiche.jsx";
import { useEffect, useRef, useState } from "react";
import { sections } from "../engine/sections.js";
import { normalizeProps } from "../engine/render.js";
import { PAGE_TYPES, declineParAngle, pageTypeById } from "../engine/page-types.js";
import { familiesOf, scorePage } from "../engine/page-score.js";
import { blueprintOf, briefPourSection } from "../engine/page-blueprints.js";
import { originalPhotoTargets } from "../engine/photos.js";
import { pageTexts, estTexteVisible } from "../engine/texts.js";
import { archiverProjet, changePageOrigin, confirmDelete, createPage, empreinte, getPage, listMedias, listPages, listProjects, listTemplates, pageNameFor, renameProductInPages, renommerPage, saveProject, trashItem, uniquePageName } from "../projects.js";
import { NewProjectDialog, isUrl, pageMenuGroups, requestImport } from "../pages-ui.jsx";
import { BrandTab, CreativesTab, OfferTab, PublicationTab, projectDesignOf } from "./ProjectExtras.jsx";
import { MediathequeProjet } from "./Mediatheque.jsx";
import { FoundationsTab, PROJECT_MENU, ProjectMenu } from "./Fondations.jsx";
import { RechercheLieu } from "./RechercheLieu.jsx";
import { LIEUX } from "../engine/recherche-lieux.js";
import { Proprio } from "../comptes.jsx";
import { BandeProjet, EspacePages, ONGLETS_FD, OngletsFd, PagesTextesOnglets, ProjetMenuUX, TitreEtape, VueEnsemble, numerosVariantes, skinActif } from "./ProjetUX.jsx";
// Numéro de la prochaine variante d'un type sans page mère (2026-12-17).
const prochaineVariante = (pages, project, type) => Math.max(0, ...numerosVariantes(pages, project, type).values()) + 1;
import { MargeTab, PublicitesTab, ValidationTab } from "./Validation.jsx";
import { AnglesTab } from "./Angles.jsx";
import { SourcePicker } from "./SourcePicker.jsx";
import { ResultsTab } from "./ResultsTab.jsx";

const byId = Object.fromEntries(sections.map((s) => [s.id, s]));
// Audit T2 (2026-11-16) : un enregistrement refusé lève une erreur marquée
// « shown » (le message est déjà affiché) ; elle arrête l'appelant (pas de
// « succès », pas de demande lancée après) sans polluer la console.
if (typeof window !== "undefined" && !window.__atlShownErrors) {
  window.__atlShownErrors = true;
  window.addEventListener("unhandledrejection", (e) => e.reason?.shown && e.preventDefault());
}
const isBrief = (t) => /^\s*\[[^\]]+\]\s*$/.test(t) || /\[[^\]]*\d+[^\]]*mots?[^\]]*\]/i.test(t);

const withDefaults = (page) => ({
  ...page,
  content: (page.content ?? []).map((item) => (byId[item.type] ? { ...item, props: normalizeProps(byId[item.type], item.props) } : item)),
});

// Supprimer un projet : il part dans la corbeille avec toutes ses pages (une
// page n'existe jamais hors projet). Restaurer le projet les ramène.
async function deleteProject(project, pages, onDone, onMessage) {
  const details = [`Projet « ${project.nom} »`];
  if (pages.length) details.push(`Ses ${pages.length} page(s) partent avec lui :`, ...pages.map((p) => `• ${p.title ?? p.name}`));
  details.push("Les templates, sections et designs du catalogue ne sont pas touchés.");
  if (!confirmDelete("ce projet", details)) return;
  try {
    await trashItem("projets", project.id);
    onDone();
  } catch (e) {
    onMessage({ error: true, text: e.message });
  }
}

// Archiver un projet (2026-12-19) : il quitte la liste et les menus, rien n'est supprimé ;
// « Remettre en cours » le ramène tel quel.
async function basculerArchive(project, archiver, onDone, onMessage) {
  try {
    await archiverProjet(project.id, archiver);
    onMessage({ text: archiver ? `Projet « ${project.nom} » archivé. Tu le retrouves en bas de la page Projets.` : `Projet « ${project.nom} » remis en cours.` });
    onDone();
  } catch (e) {
    onMessage({ error: true, text: e.message });
  }
}
const dateArchive = (d) => new Date(d).toLocaleDateString("fr-CA", { dateStyle: "long" });

// ---- Liste des projets ----
export function ProjectsView({ onOpen, onMessage }) {
  const [projects, setProjects] = useState(null);
  const [pages, setPages] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [creating, setCreating] = useState(false);

  const load = () => {
    listProjects().then(setProjects).catch(() => setProjects([]));
    listPages().then(setPages).catch(() => {});
    listTemplates().then(setTemplates).catch(() => {});
  };
  useEffect(load, []);
  const actifs = (projects ?? []).filter((p) => !p.archiveLe);
  const archives = (projects ?? []).filter((p) => p.archiveLe).sort((a, b) => b.archiveLe.localeCompare(a.archiveLe));

  return (
    <>
      <div className="cat-title-row">
        <h1>Projets</h1>
        <button type="button" className="cat-btn" onClick={() => setCreating(true)}>
          + Nouveau projet
        </button>
      </div>
      <p className="cat-lead">
        Un projet par produit ou gamme lancé : ses pages (accueil, page produit, landings, à propos…), ses images d'origine et modifiées,
        ses textes d'origine et corrigés, sa marque, ses créatives, son offre et l'état de publication.
      </p>
      {!projects ? (
        <p className="cat-muted">Chargement…</p>
      ) : projects.length === 0 ? (
        <div className="cat-empty">Aucun projet pour l'instant. Crée le premier avec « + Nouveau projet ».</div>
      ) : (
        <div className="cat-grid">
          {actifs.map((p) => {
            const own = pages.filter((x) => x.projet === p.id);
            return (
              <article key={p.id} className="cat-card cat-project" onClick={() => onOpen(p.id)}>
                <div className="cat-card__body">
                  {/* Le clic sur la carte ouvre le projet ; le stylo et son champ, non. */}
                  <span onClick={(e) => e.stopPropagation()}>
                    <ProjectName
                      name={p.nom}
                      small
                      onRename={async (nom) => {
                        try {
                          await saveProject({ ...p, nom });
                          onMessage({ text: `Projet renommé « ${nom} ».` });
                          load();
                        } catch (e) {
                          onMessage({ error: true, text: e.message });
                        }
                      }}
                    />
                  </span>
                  <Proprio sorte="projet" id={p.id} court />
                  {p.produit && <span className="cat-muted cat-card__meta">{typeof p.produit === "string" ? p.produit : p.produit?.nom ?? ""}</span>}
                  {p.description && <span className="cat-muted cat-card__meta">{p.description}</span>}
                  <div className="cat-card__badges">
                    <span className="cat-badge cat-badge--blue">{own.length} page(s)</span>
                    {own.map((x) => (
                      <span key={x.name} className="cat-badge cat-badge--grey">
                        {pageTypeById[x.pageType]?.label ?? x.name}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="cat-card__actions">
                  <button
                    type="button"
                    className="cat-btn cat-btn--ghost"
                    title="Ranger ce projet de côté : rien n'est supprimé, tu le remets en cours quand tu veux"
                    onClick={(e) => {
                      e.stopPropagation();
                      basculerArchive(p, true, load, onMessage);
                    }}
                  >
                    Archiver
                  </button>
                  <button
                    type="button"
                    className="cat-btn cat-btn--danger"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteProject(p, own, () => (onMessage({ text: `Projet « ${p.nom} » déplacé dans la corbeille.` }), load()), onMessage);
                    }}
                  >
                    Supprimer
                  </button>
                  <button type="button" className="cat-btn">
                    Ouvrir le projet
                  </button>
                </div>
              </article>
            );
          })}
          <button type="button" className="cat-card cat-project cat-project--nouveau" onClick={() => setCreating(true)}>
            <span aria-hidden="true">+</span>
            <b>Nouveau projet</b>
            <small>un produit ou une gamme</small>
          </button>
        </div>
      )}
      {archives.length > 0 && (
        <section className="cat-archives" aria-labelledby="cat-archives-titre">
          <h2 id="cat-archives-titre">Projets archivés ({archives.length})</h2>
          <p className="cat-muted">Rangés de côté avec toutes leurs pages, images et Fondations. Remets-les en cours quand tu veux.</p>
          <ul>
            {archives.map((p) => {
              const n = pages.filter((x) => x.projet === p.id).length;
              return (
                <li key={p.id}>
                  <div>
                    <b>{p.nom}</b>
                    <small className="cat-muted">
                      {n} page{n > 1 ? "s" : ""} · archivé le {dateArchive(p.archiveLe)}
                    </small>
                  </div>
                  <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onOpen(p.id)}>
                    Consulter
                  </button>
                  <button type="button" className="cat-btn" onClick={() => basculerArchive(p, false, load, onMessage)}>
                    Remettre en cours
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {creating && (
        <NewProjectDialog
          pages={pages}
          projects={projects ?? []}
          templates={templates}
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            onMessage({ text: "Projet créé." });
            onOpen(id);
          }}
        />
      )}
    </>
  );
}

// ---- Détail d'un projet ----
// Menu du projet (2026-11-08) : les étapes ① → ⑥ (ProjectProgress) sont le menu
// principal ; en dessous, une petite ligne de ressources du projet. Plus de
// doublons : l'offre est dans Fondations, la publication est une étape, les
// images et les textes ont chacun un seul onglet (d'origine / modifiés).
const RESSOURCES = [
  { id: "marque", label: "Marque & design" },
  { id: "images", label: "Médias" },
  { id: "textes", label: "Textes" },
];
const OLD_TABS = { fondations: "produit", offre: "preuves", "images-origine": "images", "images-modifiees": "images", "textes-origine": "textes", "textes-corriges": "textes" };
// Menu unique (2026-11-22) : étapes des Fondations → sous-étape du questionnaire.
const FD_STEP = Object.fromEntries(PROJECT_MENU.filter((m) => m.fd != null).map((m) => [m.id, m.fd]));

// Nom du projet avec un stylo ✎ pour le modifier sur place (Entrée = enregistrer,
// Échap = annuler). Seul le nom change : l'identifiant et les pages restent.
function ProjectName({ name, onRename, small }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const start = () => (setValue(name), setEditing(true));
  const save = async () => {
    const nom = value.trim();
    setEditing(false);
    if (nom && nom !== name) await onRename(nom);
  };
  if (!editing)
  {
    const Tag = small ? "strong" : "h1";
    return (
      <Tag className={`cat-project-name${small ? " is-small" : ""}`}>
        {name}
        <button type="button" className={`cat-rename${small ? " is-small" : ""}`} onClick={start} title="Modifier le nom du projet" aria-label="Modifier le nom du projet">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M11.2 2.6l2.2 2.2-7.6 7.6-2.9.7.7-2.9z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </button>
      </Tag>
    );
  }
  return (
    <form className={`cat-project-name is-editing${small ? " is-small" : ""}`} onSubmit={(e) => (e.preventDefault(), save())}>
      <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} aria-label="Nom du projet" />
      <button type="submit" className="cat-btn">
        Enregistrer
      </button>
      <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setEditing(false)}>
        Annuler
      </button>
    </form>
  );
}

// Produit du projet avec un stylo ✎ (Entrée = enregistrer, Échap = annuler).
// Le changer met aussi à jour le produit et le titre des pages du projet.
function ProjectProduct({ value, onSave }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const save = async () => {
    setEditing(false);
    const produit = text.trim();
    if (produit !== value) await onSave(produit);
  };
  if (!editing)
    return (
      <span className="cat-project-product">
        {value || <i className="cat-muted">Produit à définir</i>}
        <button type="button" className="cat-rename is-small" onClick={() => (setText(value), setEditing(true))} title="Modifier le produit du projet" aria-label="Modifier le produit du projet">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M11.2 2.6l2.2 2.2-7.6 7.6-2.9.7.7-2.9z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </button>
      </span>
    );
  return (
    <form className="cat-project-product is-editing" onSubmit={(e) => (e.preventDefault(), save())}>
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} aria-label="Produit du projet" placeholder="Nom du produit" />
      <button type="submit" className="cat-btn">
        Enregistrer
      </button>
      <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setEditing(false)}>
        Annuler
      </button>
    </form>
  );
}

// Étapes fusionnées (2026-11-27) : validation → Produit et faisabilité ; preuves → Clients et preuves.
const ANCIENNES_ETAPES = { validation: "produit", preuves: "recherche" };
export function ProjectDetail({ id, onBack, onMessage }) {
  const [project, setProject] = useState(null);
  const [pages, setPages] = useState(null); // [{ info, data, score, medias, origin }]
  const [allPages, setAllPages] = useState([]);
  const [templates, setTemplates] = useState([]);
  // Étape ouverte gardée dans l'adresse (?etape=…, 2026-11-25) : un
  // rafraîchissement ramène sur la même étape du projet.
  const allerRef = useRef(null);
  useEffect(() => {
    const f = (e) => allerRef.current?.(e.detail);
    window.addEventListener("atl-aller", f);
    return () => window.removeEventListener("atl-aller", f);
  }, []);
  const [ongletFd, setOngletFd] = useState({}); // onglet choisi dans Dossier produit / Offre (refonte, lot 3)
  const [decisionsFd, setDecisionsFd] = useState(null); // place de l'écran Décisions IA (refonte, lot 3)
  const [enteteFd, setEnteteFd] = useState(null); // place de l'en-tête des Fondations, au-dessus du menu
  const [tab, setTabBrut] = useState(() => {
    // Anciennes étapes (avant les 5 étapes, 2026-11-27) → leur nouvelle place.
    const e = ANCIENNES_ETAPES[new URLSearchParams(location.search).get("etape")] ?? new URLSearchParams(location.search).get("etape");
    return e && /^[a-z]+$/.test(e) ? e : null;
  });
  const setTab = (t0) => {
    const t = ANCIENNES_ETAPES[t0] ?? t0;
    setTabBrut(t);
    try {
      const q = new URLSearchParams(location.search);
      if (t) q.set("etape", t);
      else q.delete("etape");
      history.replaceState(history.state, "", `${location.pathname}?${q}${location.hash}`);
    } catch {}
  };
  // En quittant le projet (liste, autre projet) : l étape ne suit pas.
  useEffect(
    () => () => {
      try {
        const q = new URLSearchParams(location.search);
        q.delete("etape");
        history.replaceState(history.state, "", `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`);
      } catch {}
    },
    [],
  );

  // La fiche produit d'abord (2026-12-12) : ses nouveautés rejoignent le projet avant l'affichage.
  const [suivi, setSuivi] = useState(null);
  const load = async () => {
    try {
      const s = await Promise.race([suivreFiche(id).catch(() => null), new Promise((ok) => setTimeout(ok, 6000))]);
      if (s) setSuivi(s);
      const neuf = (s?.fiches ?? []).map((f) => f.ajoute).filter(Boolean).join(", ");
      if (neuf) onMessage({ text: `La fiche a avancé. Ajouté au projet : ${neuf}.` });
      const [projects, list, tpl] = await Promise.all([listProjects(), listPages(), listTemplates()]);
      setProject(projects.find((p) => p.id === id) ?? null);
      setAllPages(list);
      setTemplates(tpl);
      const own = list.filter((p) => p.projet === id);
      const full = await Promise.all(
        own.map(async (info) => {
          const data = withDefaults(await getPage(info.name));
          const medias = await listMedias(info.name).catch(() => []);
          // Textes d'origine : ce que la capture du site importé a relevé.
          let origin = null;
          if (info.importSource) {
            // Les copies au design identique n'ont pas de capture.json : le
            // serveur renvoie alors la page HTML de l'atelier, pas du JSON.
            const res = await fetch(`/imports/${info.importSource}/capture.json`);
            if (res.ok && /json/.test(res.headers.get("content-type") ?? "")) origin = (await res.json()).views?.desktop?.sections ?? null;
          }
          // Copies au design identique : les textes d'origine sont ceux de la
          // page du template (pages/<template>.json), jamais modifiée.
          let originData = null;
          if (!origin && info.importSource && info.importSource !== info.name) {
            const tplPage = await getPage(info.importSource).catch(() => null);
            if (tplPage?.content) originData = withDefaults(tplPage);
          }
          return { info, data, score: scorePage(data, byId), medias, origin, originData };
        }),
      );
      setPages(full);
    } catch (e) {
      onMessage({ error: true, text: e.message });
    }
  };
  useEffect(() => {
    load();
    // Retour sur l'onglet du catalogue (après une modification dans
    // l'atelier) : couverture et pages relues (2026-11-17).
    const onBack = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onBack);
    return () => document.removeEventListener("visibilitychange", onBack);
  }, [id]);

  // Enregistre une partie de la fiche (marque, créatives, offre, publication).
  // Enregistre une partie du projet. En cas d'échec (lecture, refus du
  // serveur, connexion coupée) : message d'erreur, puis l'erreur est relancée
  // pour que l'appelant n'affiche pas de succès ni ne continue (audit T2).
  // Révision (audit ChatGPT F01, 2026-11-17) : l'écriture porte l'empreinte
  // de la version lue (If-Match). Si le projet a changé entre-temps : avec
  // opts.rev (les Fondations, qui fusionnent elles-mêmes), erreur code 409
  // rendue à l'appelant ; sinon (nom, marque…) relecture et nouvel essai.
  async function saveProjectPatch(patch, silent, opts = {}) {
    const fail = (text, code) => {
      if (code !== 409) onMessage({ error: true, text });
      const e = new Error(text);
      e.shown = code !== 409;
      e.code = code;
      throw e;
    };
    try {
      for (let essai = 0; essai < 3; essai++) {
        const res = await fetch(`/api/projects/${id}`);
        if (!res.ok) fail("Non enregistré : le projet n'a pas pu être relu. Réessaie dans un instant.");
        const current = await res.json();
        const rev = opts.rev ?? res.headers.get("ETag");
        const save = await fetch(`/api/projects/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...(rev ? { "If-Match": rev } : {}) },
          body: JSON.stringify({ ...current, ...patch }),
        });
        if (save.status === 409) {
          if (opts.rev) fail("Le projet a été modifié ailleurs entre-temps.", 409);
          continue;
        }
        const body = await save.json().catch(() => ({}));
        if (!save.ok) fail(`Non enregistré : ${body.error ?? `refus du serveur (${save.status})`}.`);
        const saved = { ...current, ...patch, ...(body.fondations ? { fondations: body.fondations } : {}) };
        setProject(saved);
        if (!silent) onMessage({ text: "Fiche du projet enregistrée." });
        return saved;
      }
      fail("Non enregistré : le projet change sans arrêt ailleurs (autre onglet ?). Réessaie dans un instant.");
    } catch (e) {
      if (e.shown || e.code === 409) throw e;
      fail("Non enregistré : la connexion avec l'atelier est coupée. Vérifie ta connexion puis réessaie.");
    }
  }

  if (!pages) return <p className="cat-muted">Chargement du projet…</p>;
  if (!project) return <div className="cat-empty">Projet introuvable.</div>;
  // Onglet d'ouverture : l'étape en cours (Fondations, puis Angles, puis Pages).
  const currentTab =
    OLD_TABS[tab] ?? tab ?? (skinActif() ? "resume" : null) ?? (project.fondations?.statut !== "validée" ? "produit" : (project.angles ?? []).some((a) => a.choisi) ? "pages" : "angles");
  const menuIndex = PROJECT_MENU.findIndex((m) => m.id === currentTab);
  const ux = skinActif();
  allerRef.current = ({ page, onglet }) => {
    setTab(page);
    setOngletFd((o) => ({ ...o, [page]: onglet }));
  };
  const ongletActif = ux && ONGLETS_FD[currentTab] ? ongletFd[currentTab] ?? ONGLETS_FD[currentTab][0][0] : undefined;
  // Étape précédente / suivante (2026-11-25) : on remonte en haut de la nouvelle étape.
  const navOf = (i) => (PROJECT_MENU[i] ? { label: PROJECT_MENU[i].label, go: () => (setTab(PROJECT_MENU[i].id), window.scrollTo({ top: 0, behavior: "smooth" })) } : null);
  const navPrec = navOf(menuIndex - 1);
  const navSuiv = navOf(menuIndex + 1);

  const enteteProjet = (
    <>
      <button type="button" className="cat-link" onClick={onBack}>
        ← Tous les projets
      </button>
      <div className="cat-title-row">
        <ProjectName
          name={project.nom}
          onRename={async (nom) => {
            const ancien = project.nom;
            await saveProjectPatch({ nom }, true);
            // Projet sans produit précisé (2026-11-24) : ses pages portaient le nom
            // du projet comme produit (titres, Studio, agents) ; elles suivent.
            let n = 0;
            if (!project.produit) {
              try {
                n = await renameProductInPages(pages.map((p) => p.info.name), ancien, nom);
                load();
              } catch {}
            }
            onMessage({ text: `Projet renommé « ${nom} »${n ? ` — ${n} page(s) mise(s) à jour` : ""}.` });
          }}
        />
        {!project.archiveLe && (
          <button type="button" className="cat-btn cat-btn--ghost" title="Ranger ce projet de côté : rien n'est supprimé" onClick={() => basculerArchive(project, true, onBack, onMessage)}>
            Archiver le projet
          </button>
        )}
        <button
          type="button"
          className="cat-btn cat-btn--danger"
          onClick={() =>
            deleteProject(project, pages.map((p) => p.info), () => (onMessage({ text: `Projet « ${project.nom} » déplacé dans la corbeille.` }), onBack()), onMessage)
          }
        >
          Supprimer le projet
        </button>
      </div>
      <div className="cat-lead cat-project-lead">
        <ProjectProduct
          value={project.produit ?? ""}
          onSave={async (produit) => {
            const old = project.produit ?? "";
            await saveProjectPatch({ produit }, true);
            try {
              // Les pages du projet prennent le nouveau nom (produit et titre).
              const n = await renameProductInPages(pages.map((p) => p.info.name), old, produit || project.nom);
              onMessage({ text: `Produit du projet : « ${produit || project.nom} »${n ? ` — ${n} page(s) mise(s) à jour` : ""}.` });
              load();
            } catch (e) {
              onMessage({ error: true, text: `Produit enregistré, mais pages non mises à jour : ${e.message}` });
            }
          }}
        />
        {project.description ? ` · ${project.description}` : ""} · créé le{" "}
        {new Date(project.creeLe).toLocaleDateString("fr-CA", { dateStyle: "long" })}
      </div>
    </>
  );
  return (
    <>
      {project.archiveLe && (
        <div className="cat-archive-bandeau" role="status">
          <span>Ce projet est archivé depuis le {dateArchive(project.archiveLe)}.</span>
          <button type="button" className="cat-btn" onClick={() => basculerArchive(project, false, load, onMessage)}>
            Remettre en cours
          </button>
        </div>
      )}
      {ux ? <BandeProjet project={project} onBack={onBack} onGo={setTab} /> : enteteProjet}
      {/* En-tête des Fondations (explication, statut, dépense) : au-dessus du menu (2026-12-04). */}
      {/* Refonte, lot 2 (2026-12-07) : menu à gauche Piloter / Préparer / Produire / Livrer
          avec le nouvel habillage ; sinon l'ancien menu en barre (rp-plain = sans effet). */}
      <div className={ux ? "rp-shell" : "rp-plain"}>
      {ux && <ProjetMenuUX project={project} pages={pages} onGo={setTab} current={currentTab} />}
      <div className={ux ? "rp-col" : "rp-plain"} data-og={ongletActif}>
      {ux && <TitreEtape project={project} current={currentTab} />}
      <div ref={setEnteteFd} className="cat-fd-entete" hidden={FD_STEP[currentTab] == null} />
      {!ux && <ProjectMenu project={project} pages={pages} onGo={setTab} current={currentTab} />}
      {ux && ["pages", "textes", "contenus"].includes(currentTab) && <PagesTextesOnglets current={currentTab} onGo={setTab} />}
      {(currentTab === "resume" || currentTab === "produit") && (
        <SuiviFiche
          projet={id}
          project={project}
          suivi={suivi}
          onSuivi={setSuivi}
          onMessage={onMessage}
          dossierOuvert={currentTab === "produit"}
          onChange={() => {
            load();
            window.dispatchEvent(new Event("atl:fiche-prise"));
          }}
        />
      )}
      {ux && currentTab === "resume" && <VueEnsemble project={project} pages={pages} onGo={setTab} />}
      {ux && currentTab === "resume" && <div className="rp-reglages">{enteteProjet}</div>}
      {ux && currentTab === "decisions" && <div ref={setDecisionsFd} className="rp-decisions" />}

      {/* Toujours monté (caché hors de ses étapes) : ce qui est tapé et pas
          encore enregistré reste là quand on passe par Marque, Médias… */}
      <div hidden={FD_STEP[currentTab] == null}>
        <FoundationsTab
          key={project.id}
          project={project}
          pages={pages}
          onSave={saveProjectPatch}
          onMessage={onMessage}
          offer={<OfferTab key={`o-${project.id}`} project={project} onSave={saveProjectPatch} onMessage={onMessage} />}
          step={FD_STEP[currentTab] ?? 0}
          onStep={(i) => setTab(PROJECT_MENU.find((m) => m.fd === i)?.id ?? "produit")}
          nav={{ prev: navOf(menuIndex - 1), next: navOf(menuIndex + 1) }}
          entete={enteteFd}
          decisions={ux && currentTab === "decisions" ? decisionsFd : null}
          onOnglet={(id) => setOngletFd((o) => ({ ...o, [currentTab]: id }))}
          onglets={ongletActif ? <OngletsFd page={currentTab} project={project} liste={ONGLETS_FD[currentTab]} actif={ongletActif} onChange={(id) => setOngletFd((o) => ({ ...o, [currentTab]: id }))} /> : null}
        />
      </div>
      {/* « Validation produit » (Product Validator) retirée de « Produit et faisabilité » (2026-12-04) : le produit est déjà validé dans la fiche produit. */}
      {(currentTab === "validation" || currentTab === "produit") && <div data-og="marge"><MargeTab key={`marge-${project.id}`} project={project} pages={pages} onSave={saveProjectPatch} /></div>}
      {false && <ValidationTab key={project.id} project={project} pages={pages} onSave={saveProjectPatch} onMessage={onMessage} />}
      {currentTab === "publicites" && <PublicitesTab key={project.id} project={project} pages={pages} />}
      {currentTab === "angles" && <div data-og="angles"><AnglesTab key={project.id} project={project} pages={pages} allPages={allPages} templates={templates} onSave={saveProjectPatch} onChanged={load} onMessage={onMessage} onGo={setTab} /></div>}
      {/* Ce que la fiche produit a trouvé sur le sujet de l'onglet (2026-12-20). */}
      {Object.keys(LIEUX).filter((k) => k.startsWith(`${currentTab}/`) && !["recherche/avatars", "angles/angles"].includes(k)).map((k) => <div key={k} data-og={k.split("/")[1]}><RechercheLieu project={project} lieu={k} /></div>)}
      {currentTab === "pages" && (ux ? <EspacePages project={project} pages={pages} allPages={allPages} onGo={setTab} onChanged={load} onSave={saveProjectPatch} onMessage={onMessage} gestion={<PagesTab compact project={project} pages={pages} allPages={allPages} templates={templates} onChanged={load} onMessage={onMessage} onSave={saveProjectPatch} />} /> : <PagesTab project={project} pages={pages} allPages={allPages} templates={templates} onChanged={load} onMessage={onMessage} onSave={saveProjectPatch} />)}
      {currentTab === "images" && <MediathequeProjet key={project.id} project={project} origine={[...new Set(pages.flatMap(({ data }) => originalPhotoTargets(data?.content ?? []).map((t) => t.source)))]} />}
      {currentTab === "images" && (
        <details className="cat-mt__old">
          <summary>Anciennes vues par page (photos d'origine, images modifiées)</summary>
          <TwoViews labels={["D'origine", "Modifiées"]} views={[<OriginalImagesTab key="o" pages={pages} />, <EditedImagesTab key="m" pages={pages} project={project} onMessage={onMessage} />]} />
        </details>
      )}
      {currentTab === "textes" && <TwoViews labels={["Tes textes", "Textes du template (référence)"]} views={[<EditedTextsTab key="c" pages={pages} />, <OriginalTextsTab key="o" pages={pages} />]} />}
      {currentTab === "marque" && <ProjectSummary project={project} pages={pages} />}
      {currentTab === "marque" && <BrandTab key={project.id} project={project} pages={pages} onSave={saveProjectPatch} onMessage={onMessage} />}
      {currentTab === "creatives" && <CreativesTab key={project.id} project={project} onSave={saveProjectPatch} onMessage={onMessage} />}
            {currentTab === "publication" && <PublicationTab project={project} pages={pages} onSave={saveProjectPatch} />}
      {currentTab === "resultats" && <ResultsTab project={project} pages={pages} onMessage={onMessage} />}
      {/* Bas de chaque étape hors Fondations (qui ont leur propre barre) : flèche vers l'étape suivante, avec son nom (2026-11-25). */}
      {/* Boutons Précédent / Suivant du bas retirés (2026-12-04) : le menu du haut suffit. */}
      </div>
      </div>
    </>
  );
}


// ---- Lot 3 : page mère automatique (2026-11-27) ----
// Plan du contenu d'abord (le type de page du brief et ses sections attendues),
// puis les templates de ce type classés selon ce plan ; tu choisis ; la page est
// créée et l'éditeur s'ouvre sur « Remplir depuis les Fondations ».
const PILOTES_LS = (type) => `atl-pilotes-${type}`;
// Modèles Impact Conversion (2026-12-10) : leur stade de conscience comparé à
// celui du brief (template-picker du pack, sans IA).
const STADES_IC = ["Unaware", "Problem-aware", "Solution-aware"];
const STADE_DU_BRIEF = { inconscient: "Unaware", probleme: "Problem-aware", solution: "Solution-aware", produit: "Solution-aware", pret: "Solution-aware" };
const STADE_FR = { Unaware: "inconscient du problème", "Problem-aware": "conscient du problème", "Solution-aware": "conscient des solutions" };
function PageMereAuto({ project, pages, allPages, templates, onSave, onMessage, typeFamille = null }) {
  const fd = project.fondations ?? {};
  // Brief vide (2026-12-12) : le type et la langue se choisissent ici, plus de « listicle » ni de français d'office.
  const [typeChoisi, setTypeChoisi] = useState("");
  const [langueChoisie, setLangueChoisie] = useState("");
  const type = typeFamille || fd.brief?.typePage || typeChoisi;
  // Landing seulement : page mère + pages d'angle. Ailleurs : une nouvelle variante.
  const variante = Boolean(type) && !declineParAngle(type);
  const numVariante = variante ? prochaineVariante(pages, project, type) : null;
  const langue = ["fr", "en"].includes(fd.brief?.langue) ? fd.brief.langue : langueChoisie;
  const typeLabel = type ? pageTypeById[type]?.label ?? type : "à choisir";
  const mere = project.meresParType?.[type];
  const mereExiste = !variante && mere && pages.some((p) => p.info.name === mere);
  const choisis = (project.angles ?? []).filter((a) => a.choisi);
  const [angleId, setAngleId] = useState(() => (choisis.find((a) => a.mere) ?? choisis[0])?.id ?? "");
  const [classement, setClassement] = useState(null); // [{ tpl, couverture, manque, pilote }]
  const [tous, setTous] = useState(false);
  const [busy, setBusy] = useState(null);
  const [pilotes, setPilotes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PILOTES_LS(type)) ?? "[]");
    } catch {
      return [];
    }
  });
  function choisirType(t) {
    setTypeChoisi(t);
    setClassement(null);
    try {
      setPilotes(JSON.parse(localStorage.getItem(PILOTES_LS(t)) ?? "[]"));
    } catch {
      setPilotes([]);
    }
  }
  const basculerPilote = (id) => {
    const l = pilotes.includes(id) ? pilotes.filter((x) => x !== id) : [...pilotes, id];
    setPilotes(l);
    localStorage.setItem(PILOTES_LS(type), JSON.stringify(l));
  };
  const plan = type ? blueprintOf(type) : [];
  const stadeBrief = STADE_DU_BRIEF[fd.brief?.conscience] ?? null;
  const fondationsOk = fd.statut === "validée" || fd.statut === "modifiée";
  // Classement avec l'anatomie des templates (2026-12-01) : preuves exigées
  // par le template comparées aux preuves cochées dans les Fondations,
  // templates mal découpés signalés, une phrase d'explication par template.
  const PREUVE_CLES = { avis: ["avis"], etude: ["etude", "clinique"], expert: ["expert"], presse: ["presse"], chiffres: ["chiffres"], "avant-apres": ["avantApres"], certification: ["certification", "labels"], origine: ["origine"] };
  const PREUVE_NOMS = { avis: "avis clients", etude: "étude", expert: "expert", presse: "presse", chiffres: "chiffres", "avant-apres": "avant/après", certification: "certification", origine: "origine des ingrédients" };
  const preuvesFd = fd.reponses?.preuves ?? {};
  const aLaPreuve = (p) => (PREUVE_CLES[p] ?? [p]).some((k) => {
    const v = preuvesFd[k];
    return v && (typeof v !== "object" || (v.oui && String(v.detail ?? "").trim()));
  });
  async function classer() {
    setBusy("classement");
    try {
      const candidats = templates.filter((t) => t.pageType === type && t.page);
      const total = plan.reduce((n, b) => n + (b.points ?? 1), 0) || 1;
      const out = [];
      for (const tpl of candidats) {
        const page = await getPage(tpl.page).catch(() => null);
        if (!page?.content?.length) continue;
        const familles = new Set(page.content.flatMap((item, i) => familiesOf(item, i, byId) ?? []));
        const couverts = plan.filter((b) => b.families.some((f) => familles.has(f)));
        const pts = couverts.reduce((n, b) => n + (b.points ?? 1), 0);
        // Une page en quelques blocs géants « couvre » tout mais se remplit mal
        // section par section : la note baisse quand elle a moins de blocs que le plan n'a de sections.
        const decoupage = Math.min(1, page.content.length / Math.max(4, Math.round(plan.length * 0.7)));
        const couverture = Math.round((pts / total) * 100);
        // Sections que « Remplir depuis les Fondations » saura vraiment écrire.
        const utiles = page.content.filter((item) => !["entete", "pied-de-page"].includes(byId[item.type]?.meta?.family));
        const remplissables = utiles.filter((item) => briefPourSection(type, item, page.content.indexOf(item), byId, fd.contenus).length).length;
        const ratio = utiles.length ? remplissables / utiles.length : 0;
        const anat = await fetch(`/api/anatomie/${tpl.page}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        let exigees = [];
        let preuvesManquantes = [];
        let malDecoupe = false;
        if (anat) {
          exigees = [...new Set((anat.sections ?? []).map((x) => x.preuve).filter((x) => x && x !== "aucune"))];
          preuvesManquantes = exigees.filter((x) => !aLaPreuve(x));
          const vides = page.content.filter((it) => !(it.props?.blocks_element ?? []).length && byId[it.type]?.meta?.pageSpecific).length;
          malDecoupe = vides > page.content.length * 0.4 || (anat.rapport?.elementsSansRole ?? 0) > 30 || (anat.sections ?? []).length > page.content.length;
        }
        let note = Math.round(couverture * decoupage * (0.4 + 0.6 * ratio));
        if (anat) note = Math.round(note * Math.max(0.3, 1 - 0.18 * preuvesManquantes.length) * (malDecoupe ? 0.3 : 1));
        // Impact Conversion : même stade que le brief = bonus, un cran d'écart = baisse.
        let ecartStade = null;
        if (tpl.ic && stadeBrief && STADES_IC.includes(tpl.ic.stage)) {
          ecartStade = Math.abs(STADES_IC.indexOf(tpl.ic.stage) - STADES_IC.indexOf(stadeBrief));
          note = Math.round(note * [1.25, 0.8, 0.55][ecartStade]);
        }
        out.push({ tpl, couverture, remplissables, utiles: utiles.length, note, manque: plan.filter((b) => !couverts.includes(b)).map((b) => b.label), sections: page.content.length, peuDecoupee: decoupage < 1, analyse: Boolean(anat), exigees, preuvesManquantes, malDecoupe, ecartStade });
      }
      // Adéquation au produit (2026-12-01) : un appel IA pour tous les templates
      // (ton, public, sections hors sujet). Note × (0,2 + 0,08 × adéquation).
      try {
        const avecNoms = [];
        for (const o of out) {
          const a = await fetch(`/api/anatomie/${o.tpl.page}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
          avecNoms.push({ id: o.tpl.id, nom: o.tpl.nom, sections: a ? a.sections.map((x) => x.nom) : [] });
        }
        const angle = choisis.find((x) => x.id === angleId);
        const r = await fetch("/api/ia/adequation-templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projet: project.id, produit: project.produit || project.nom, description: project.description ?? "", angle: angle ? `${angle.titre ?? ""} ${angle.promesse ?? ""}` : "", templates: avecNoms }),
        }).then((x) => x.json());
        for (const res of r.resultats ?? []) {
          const o = out.find((x) => x.tpl.id === res.id);
          if (!o) continue;
          o.adequation = Math.max(0, Math.min(10, Number(res.adequation) || 0));
          o.raison = res.raison;
          o.note = Math.round(o.note * (0.2 + 0.08 * o.adequation));
        }
      } catch (e) {
        onMessage?.({ error: true, text: `Adéquation au produit non vérifiée : ${e.message}` });
      }
      out.sort((a, b) => Number(pilotes.includes(b.tpl.id)) - Number(pilotes.includes(a.tpl.id)) || b.note - a.note || (b.tpl.photos ?? 0) - (a.tpl.photos ?? 0));
      setClassement(out);
    } finally {
      setBusy(null);
    }
  }
  async function creer(tpl) {
    const angle = choisis.find((a) => a.id === angleId) ?? null;
    if (!confirm(variante ? `Créer la Variante ${numVariante} « ${typeLabel} » à partir de « ${tpl.nom} » ? La page part vide (structure et design du template, sans ses textes ni ses images) ; l'original reste visible à côté dans l'éditeur. L'éditeur s'ouvrira ensuite sur « Écrire la page » : rien n'est écrit sans ton clic.` : `Créer la page mère « ${typeLabel} » à partir de « ${tpl.nom} »${angle ? ` (angle principal : « ${angle.titre} »)` : ""} ? L'éditeur s'ouvrira ensuite sur « Écrire la page » : rien n'est écrit sans ton clic.`)) return;
    setBusy(tpl.id);
    try {
      const name = uniquePageName(pageNameFor(project.id, type, variante ? `variante-${numVariante}` : "mere"), allPages);
      await createPage({ name, projet: project.id, produit: project.produit || project.nom, pageType: type, profil: variante ? `Variante ${numVariante}` : "Tous les angles", source: tpl.page, pageAchat: "", origine: { type: "template", source: tpl.page }, vierge: true }, allPages);
      // Langue du brief (sinon la page reste en anglais, langue par défaut des templates).
      const lu = await fetch(`/api/pages/${encodeURIComponent(name)}`);
      if (lu.ok) {
        const pg = await lu.json();
        pg.root = { ...(pg.root ?? {}), props: { ...(pg.root?.props ?? {}), langue } };
        await fetch(`/api/pages/${encodeURIComponent(name)}`, { method: "PUT", headers: { "Content-Type": "application/json", ...(lu.headers.get("ETag") ? { "If-Match": lu.headers.get("ETag") } : {}) }, body: JSON.stringify(pg) });
      }
      if (!variante) {
        const angles = (project.angles ?? []).map((a) => (a.id === angleId ? { ...a, mere: true, choisi: true, page: name, pageType: type } : a));
        await onSave({ meresParType: { ...(project.meresParType ?? {}), [type]: name }, angles }, true);
      }
      location.href = `/?page=${encodeURIComponent(name)}&remplir=claude`;
    } catch (e) {
      onMessage({ error: true, text: e.message });
      setBusy(null);
    }
  }
  const liste = classement ? (tous ? classement : classement.slice(0, 3)) : [];
  return (
    <section className="cat-panel cat-mereauto">
      <h3>{variante ? `✨ Créer la Variante ${numVariante} automatiquement` : "✨ Créer la page mère automatiquement"}</h3>
      {variante && <p className="cat-muted">Pas de page mère pour ce type : chaque page est une variante, qui sert tous les angles. Choisis un template, la variante est créée puis remplie depuis tes Fondations.</p>}
      {mereExiste ? (
        <p>
          Ta page mère « {typeLabel} » existe déjà : <a href={`/?page=${encodeURIComponent(mere)}`}>l'ouvrir</a> ·{" "}
          <a href={`/?page=${encodeURIComponent(mere)}&remplir=claude`}>l'écrire avec « Écrire la page »</a>.
        </p>
      ) : (
        <>
          <p className="cat-muted">
            {typeFamille ? "Type de cette famille" : fd.brief?.typePage ? "Type de page de ton brief" : "Type de page"} : <b>{typeLabel}</b>. L'atelier classe les templates de ce type selon les {type ? `${plan.length} ` : ""}sections que tes Fondations prévoient pour lui, tu choisis, puis la page est créée et l'éditeur
            s'ouvre sur « Écrire la page » (Claude prépare le plan, tu le relis, puis il écrit ; un chiffre ou une preuve absents des Fondations sont remplacés par une consigne).
          </p>
          {!fondationsOk && <p className="cat-flash">Valide d'abord tes Fondations : la page reprend leur contenu.</p>}
          {!typeFamille && !fd.brief?.typePage && (
            <label className="cat-field">
              <span>Type de page (ton brief ne le dit pas encore)</span>
              <select value={typeChoisi} onChange={(e) => choisirType(e.target.value)}>
                <option value="">À choisir</option>
                {PAGE_TYPES.filter((t) => t.id !== "autre").map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!fd.brief?.langue && (
            <label className="cat-field">
              <span>Langue de la page (ton brief ne le dit pas encore)</span>
              <select value={langueChoisie} onChange={(e) => setLangueChoisie(e.target.value)}>
                <option value="">À choisir</option>
                <option value="fr">Français</option>
                <option value="en">Anglais</option>
              </select>
            </label>
          )}
          {!variante && choisis.length > 0 && (
            <label className="cat-field">
              <span>Angle principal de la page mère</span>
              <select value={angleId} onChange={(e) => setAngleId(e.target.value)}>
                {choisis.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.titre}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="cat-actions">
            <button type="button" className="cat-btn" disabled={!fondationsOk || !type || busy === "classement"} onClick={classer}>
              {busy === "classement" ? "Classement…" : classement ? "Reclasser les templates" : "Classer les templates"}
            </button>
          </div>
          {classement && !classement.length && <p className="cat-muted">Aucun template de type « {typeLabel} » dans le catalogue.</p>}
          {liste.length > 0 && (
            <div className="cat-mereauto__grille">
              {liste.map(({ tpl, couverture, note, manque, sections, peuDecoupee, remplissables, utiles, analyse, exigees, preuvesManquantes, malDecoupe, adequation, raison, ecartStade }, i) => (
                <div key={tpl.id} className="cat-mereauto__carte">
                  {tpl.vignette && <img src={tpl.vignette} alt="" loading="lazy" />}
                  <b>
                    {i === 0 && !tous ? "Recommandé : " : ""}
                    {tpl.nom}
                  </b>
                  <small>
                    Note {note}/100 · couvre {couverture} % du plan · {remplissables}/{utiles} sections remplies automatiquement · {tpl.photos ?? 0} photos
                  </small>
                  {adequation != null && (
                    <small className={adequation >= 6 ? "cat-mereauto__ok" : "cat-mereauto__alerte"}>
                      Adapté à ton produit : {adequation}/10{raison ? ` — ${raison}` : ""}
                    </small>
                  )}
                  {tpl.ic && (
                    <>
                      <small className={ecartStade === 0 ? "cat-mereauto__ok" : ecartStade ? "cat-mereauto__alerte" : "cat-muted"}>
                        Impact Conversion IC {String(tpl.ic.num).padStart(2, "0")} · {tpl.ic.stage} · {tpl.ic.format}
                        {stadeBrief ? (ecartStade === 0 ? ` — même stade que ton brief (${STADE_FR[stadeBrief]})` : ` — ton brief vise un lecteur ${STADE_FR[stadeBrief]}`) : ""}
                      </small>
                      {tpl.ic.useWhen && <small className="cat-muted">À utiliser quand ta pub {tpl.ic.useWhen}</small>}
                      {tpl.ic.quiz && <small className="cat-mereauto__alerte">Quiz : la logique des questions est à vérifier après la création.</small>}
                    </>
                  )}
                  {malDecoupe && <small className="cat-mereauto__alerte">⚠ Mal découpé à l'import (sections vides ou une section géante) : à éviter pour un remplissage section par section.</small>}
                  {analyse && !malDecoupe && (
                    <small className={preuvesManquantes.length ? "cat-mereauto__alerte" : "cat-mereauto__ok"}>
                      {preuvesManquantes.length
                        ? `Exige des preuves que tu n'as pas : ${preuvesManquantes.map((x) => PREUVE_NOMS[x] ?? x).join(", ")} (sections à neutraliser ou à fournir).`
                        : exigees.length
                          ? `Tes Fondations couvrent les preuves qu'il exige (${exigees.map((x) => PREUVE_NOMS[x] ?? x).join(", ")}).`
                          : "N'exige aucune preuve particulière."}
                    </small>
                  )}
                  {!analyse && <small className="cat-muted">Pas encore analysé par l'IA : classement d'après les mots seulement.</small>}
                  {peuDecoupee && !malDecoupe && <small className="cat-muted">Peu de blocs : se remplit moins bien section par section.</small>}
                  {manque.length > 0 && <small className="cat-muted">Manque : {manque.slice(0, 4).join(", ")}{manque.length > 4 ? "…" : ""}</small>}
                  <span className="cat-mereauto__btns">
                    <button type="button" className="cat-btn" disabled={Boolean(busy) || !langue} title={langue ? undefined : "Choisis d'abord la langue de la page"} onClick={() => creer(tpl)}>
                      {busy === tpl.id ? "Création…" : variante ? `Créer la Variante ${numVariante}` : "Créer la page mère"}
                    </button>
                    <button type="button" className="cat-link" title="Un template pilote passe toujours en tête du classement" onClick={() => basculerPilote(tpl.id)}>
                      {pilotes.includes(tpl.id) ? "★ pilote" : "☆ en faire un pilote"}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
          {classement && classement.length > 3 && (
            <button type="button" className="cat-link" onClick={() => setTous((t) => !t)}>
              {tous ? "Voir seulement les 3 premiers" : `Voir les ${classement.length} templates`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// Repli (refonte, 2026-12-07) : dans le nouvel espace Pages & textes, la liste
// par type fait doublon avec les familles ; elle reste là, repliée, pour
// « Changer » l'origine d'une page.
function Repli({ actif, titre, children }) {
  return actif ? (
    <details className="rp-repli">
      <summary>{titre}</summary>
      {children}
    </details>
  ) : (
    <>{children}</>
  );
}

function PagesTab({ project, pages, allPages, templates, onChanged, onMessage, onSave, compact = false, typeInitial = null }) {
  // role : "mere:<id angle>" (page mère de ce type, pour cet angle), "mere"
  // (page mère sans angle), id d'un angle choisi dans l'onglet Angles (copie de
  // la mère), ou "" (page simple, profil libre). Le type de page et la page
  // mère de chaque type se choisissent ICI, pas dans l'onglet Angles (2026-11-08).
  // depuis : l'origine de la page (2026-11-08) : "page" (un template ou une de
  // mes pages, via SourcePicker), "lien" (URL à reproduire : demande d'import)
  // ou "vide" (page vide). Une page d'angle part par défaut d'une copie de la
  // page mère de son type. L'origine est enregistrée (root.props.origine) et
  // peut être changée ensuite (bouton « Changer » de la colonne Origine).
  const [form, setForm] = useState({ pageType: typeInitial || "produit", role: "mere", profil: "", source: "", depuis: "page", url: "", vierge: null });
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState([]);
  const [originFor, setOriginFor] = useState(null); // page dont on change l'origine
  useEffect(() => {
    fetch("/api/requests")
      .then((r) => r.json())
      .then(setRequests)
      .catch(() => {});
  }, [pages.length]);
  const buyPages = pages.filter((p) => pageTypeById[p.info.pageType]?.achat);
  const angles = project.angles ?? [];
  const pageNames = pages.map((p) => p.info.name);
  const motherOf = (type) => pageMenuGroups(pages.map((p) => p.info), project).find((g) => g.id === type)?.items.find((i) => i.mere)?.name ?? "";
  // Pas de page d'angle tant que le type n'a pas sa page mère.
  const hasMother = !!motherOf(form.pageType);
  // Angles cochés dans l'onglet Angles et encore sans page.
  const noPage = (a) => !a.page || !pageNames.includes(a.page);
  const freeAngles = angles.map((a, i) => ({ ...a, n: i + 1 })).filter((a) => a.choisi && noPage(a));
  // Origine d'une page : enregistrée à la création (root.props.origine), sinon
  // déduite (demande d'import avec lien, ou template d'import). « edited » :
  // la page a-t-elle été modifiée dans l'éditeur depuis (null = inconnu) ?
  const tplName = (s) => templates.find((t) => t.page === s || t.id === s)?.nom ?? s;
  const titleOfPage = (n) => allPages.find((p) => p.name === n)?.title ?? n;
  const reqOf = (name) => requests.find((r) => r.details?.page === name && r.url);
  function originOf({ info, data, originData }) {
    const o = data?.root?.props?.origine;
    const content = data?.content ?? [];
    if (o?.type) {
      const edited = o.empreinte ? empreinte(content) !== o.empreinte : null;
      const req = reqOf(info.name);
      if (o.type === "lien") return { type: o.type, label: `Lien : ${o.url}`, detail: req?.statut === "traitée" ? "importé" : req?.statut === "échec" ? "import échoué" : "import en cours", edited };
      if (o.type === "vide") return { type: o.type, label: "Page vide", edited };
      if (o.type === "page") return { type: o.type, label: `Copie de « ${titleOfPage(o.source)} »`, edited };
      return { type: "template", label: `Template : ${tplName(o.source)}`, edited };
    }
    const req = reqOf(info.name);
    if (req) return { type: "lien", label: `Lien : ${req.url}`, detail: req.statut === "traitée" ? "importé" : req.statut === "échec" ? "import échoué" : "import en cours", edited: null };
    if (info.importSource) {
      const edited = originData?.content ? JSON.stringify(content) !== JSON.stringify(originData.content) : null;
      return { type: "template", label: `Template : ${tplName(info.importSource)}`, edited };
    }
    return content.length ? { type: "?", label: "Inconnue", edited: null } : { type: "vide", label: "Page vide", edited: false };
  }
  const mereRoleOf = (role) => role === "mere" || role.startsWith("mere:");
  const isAngleRole = !mereRoleOf(form.role) && form.role !== "";
  // Vierge par défaut (2026-12-18) : un template d'une autre marque part sans ses textes ni
  // ses images ; une copie d'une page du projet garde son contenu. vierge: null = automatique.
  const sourceActuelle = form.source || (isAngleRole ? motherOf(form.pageType) : "");
  const viergeAuto = !!sourceActuelle && !pageNames.includes(sourceActuelle);
  // Choix par défaut, à chaque changement de type : sans page mère, la page
  // mère pour le premier angle coché ; avec, la page de ce premier angle.
  // Type sans pages d'angle (listicle, accueil, produit… : parAngle false) :
  // une seule page, qui sert tous les angles (2026-11-09).
  const parAngle = declineParAngle(form.pageType);
  useEffect(() => {
    const first = freeAngles[0]?.id;
    if (!parAngle) return setForm((f) => ({ ...f, role: "variante" }));
    setForm((f) => ({ ...f, role: hasMother ? (first ?? "") : first ? `mere:${first}` : "mere" }));
  }, [form.pageType, hasMother, freeAngles[0]?.id, parAngle]);

  async function add() {
    const mereRole = mereRoleOf(form.role);
    // page mère : pour l'angle choisi dans la liste (mere:<id>)
    const angle = angles.find((a) => a.id === (mereRole ? form.role.slice(5) : form.role));
    const estVariante = !parAngle && form.role === "variante";
    const numV = estVariante ? prochaineVariante(pages, project, form.pageType) : null;
    const profil = estVariante ? `Variante ${numV}` : !parAngle && mereRole ? "Tous les angles" : angle ? angle.titre : mereRole ? "" : form.profil.trim();
    const fromUrl = form.depuis === "lien";
    const blank = form.depuis === "vide";
    if (!parAngle && angle && !mereRole) return onMessage({ error: true, text: "Ce type de page ne se décline pas par angle : une seule page sert tous les angles." });
    if (!hasMother && !mereRole && angle) return onMessage({ error: true, text: "Crée d'abord la page mère de ce type : les angles en sont des copies." });
    if (fromUrl && !isUrl(form.url)) return onMessage({ error: true, text: "Indique le lien de la page à reproduire (https://…)." });
    // un angle part de la page mère de son type (copie), sauf autre choix
    const source = fromUrl || blank ? "" : form.source || (isAngleRole ? motherOf(form.pageType) : "");
    if (form.depuis === "page" && !source) return onMessage({ error: true, text: "Choisis le template ou la page de départ (ou « Page vide », ou « Lien »)." });
    const isTemplate = source && !pageNames.includes(source);
    const origine = fromUrl ? { type: "lien", url: form.url.trim() } : blank ? { type: "vide" } : { type: isTemplate ? "template" : "page", source };
    setBusy(true);
    try {
      const name = uniquePageName(pageNameFor(project.id, form.pageType, profil || (mereRole ? "mere" : "")), allPages);
      await createPage(
        {
          name,
          projet: project.id,
          produit: project.produit || project.nom,
          pageType: form.pageType,
          profil,
          source,
          pageAchat: buyPages[0]?.info.name ?? "",
          origine,
          vierge: form.depuis === "page" && (form.vierge ?? !!isTemplate),
        },
        allPages,
      );
      // Lien : la page est créée vide et une demande d'import la remplira
      // (imports un par un, par l'atelier).
      if (fromUrl) await requestImport({ url: form.url.trim(), projet: project.id, page: name, pageType: form.pageType });
      const linked = angle ? angles.map((a) => (a.id === angle.id ? { ...a, page: name, choisi: true, pageType: form.pageType } : a)) : null;
      if (mereRole) await onSave({ meresParType: { ...(project.meresParType ?? {}), [form.pageType]: name }, ...(linked ? { angles: linked } : {}) }, true);
      else if (linked) await onSave({ angles: linked }, true);
      setForm({ ...form, profil: "", source: "", url: "", vierge: null });
      const label = pageTypeById[form.pageType]?.label ?? form.pageType;
      onMessage({ text: estVariante && !fromUrl ? `Variante ${numV} « ${label} » ajoutée au projet.` : fromUrl ? `Page « ${label} » créée : l'atelier copie ${form.url.trim()} (5 à 15 minutes, suivi dans Catalogue › Imports et travaux).` : blank ? `Page vide « ${label} » ajoutée au projet.` : mereRole ? `Page mère « ${label} » ajoutée au projet${angle ? ` (angle « ${angle.titre} »)` : ""}.` : `Page ajoutée au projet${profil ? ` pour l'angle « ${profil} »` : ""}${source && source === motherOf(form.pageType) ? " (copie de la page mère)" : ""}.` });
      onChanged();
    } catch (e) {
      onMessage({ error: true, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageMereAuto key={`mereauto-${typeInitial ?? ""}`} project={project} pages={pages} allPages={allPages} templates={templates} onSave={onSave} onMessage={onMessage} typeFamille={typeInitial} />
      <Repli actif={compact} titre="Origine des pages (pour la changer)">
      <p className="cat-muted cat-pages__intro">
        Une page peut partir de trois origines : <b>un template</b> (ou une de tes pages, recopiée), <b>un lien</b> (la page d'un site,
        reproduite par Claude) ou <b>une page vide</b>. L'origine de chaque page est indiquée dans la colonne « Origine » ; « Changer » la
        remplace, mais efface alors le contenu de la page (une copie de sécurité est gardée dans son Historique).
      </p>
      {pages.length === 0 ? (
        <div className="cat-empty">Ce projet n'a pas encore de page.</div>
      ) : (
        // Une carte par type de page (même ordre que le menu « Page » de
        // l'éditeur) : fermée, elle montre la page mère ; ouverte, la mère (★)
        // puis les pages des angles, puis les autres pages du type.
        <>
          {/* En-tête des colonnes : dans chaque carte ouverte, juste au-dessus
              de ses pages (2026-11-22 ; avant, une seule fois au-dessus des
              cartes, décalé par rapport aux cartes fermées). */}
          {pageMenuGroups(pages.map((p) => p.info), project).map((g) => {
          const mother = g.items.find((i) => i.mere);
          const angles = g.items.filter((i) => i.angle && !i.mere).length;
          const byName = Object.fromEntries(pages.map((p) => [p.info.name, p]));
          return (
            <details key={g.id} className="cat-typecard">
              <summary>
                <span className="cat-typecard__title">{g.label}</span>
                <span className="cat-typecard__count">{g.items.length} page{g.items.length > 1 ? "s" : ""}</span>
                <span className="cat-typecard__mere">{declineParAngle(g.id) ? (mother ? `★ Mère : ${mother.detail}` : "Pas de page mère") : g.items.length ? `${g.items.length} variante${g.items.length > 1 ? "s" : ""}` : "Pas encore de page"}{angles ? ` · ${angles} angle${angles > 1 ? "s" : ""}` : ""}</span>
              </summary>
        <table className="cat-table">
          <thead className="cat-typecard__head">
            <tr>
              <th>Page</th>
              <th>Angle / profil client</th>
              <th>Origine</th>
              <th>Achat</th>
              <th title="Couverture de la structure conseillée (sections présentes, pas une note de vente)">Couverture</th>
              <th>Textes</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {g.items.map((item) => byName[item.name]).filter(Boolean).map((entry) => {
              const { info, data, score } = entry;
              const origin = originOf(entry);
              const type = pageTypeById[info.pageType];
              const texts = pageTexts(data);
              const briefs = texts.filter((t) => isBrief(t.text)).length;
              const item = g.items.find((i) => i.name === info.name);
              return (
                <tr key={info.name} className={item?.mere ? "is-mere" : ""}>
                  <td>
                    <b>{item?.mere ? (declineParAngle(g.id) ? `★ ${g.label} mère` : `★ ${g.label} · tous les angles`) : item?.angle ? `${g.label} angle` : type?.label ?? info.title}</b>
                    {info.nom && <span className="cat-page-nom">{info.nom}</span>}
                    <small className="cat-muted">{info.name}</small>
                  </td>
                  <td>{info.profil || <span className="cat-muted">—</span>}</td>
                  <td className="cat-origin">
                    <span className="cat-origin__label" title={origin.label}>
                      {origin.label}
                    </span>
                    {origin.detail && <small className="cat-muted">{origin.detail}</small>}
                    {origin.edited && <small className="cat-origin__edited">modifiée dans l'éditeur</small>}
                    <button type="button" className="cat-linkbtn" onClick={() => setOriginFor({ info, origin })}>
                      Changer
                    </button>
                  </td>
                  <td>{type ? (type.achat ? "Oui" : `Non → ${info.pageAchat || "à lier"}`) : "?"}</td>
                  <td>{score.type ? `${score.score} / 100` : "—"}</td>
                  <td>{briefs ? `${briefs} consigne(s) à remplir` : "Remplis"}</td>
                  <td className="cat-table__actions">
                    <a className="cat-btn cat-btn--ghost" href={`/?page=${info.name}`}>
                      Ouvrir
                    </a>
                    <a className="cat-btn cat-btn--ghost" href={`/?page=${encodeURIComponent(info.name)}&remplir=claude`} title="Ouvre la page avec « Écrire la page » déjà ouvert">
                      ✍️ Claude
                    </a>
                    <button
                      type="button"
                      className="cat-btn cat-btn--ghost"
                      title="Renommer cette page (l'adresse ne change pas)"
                      onClick={async () => {
                        try {
                          const nom = await renommerPage(info.name, info.nom || info.title);
                          if (nom) (onMessage({ text: `Page renommée « ${nom} ».` }), onChanged());
                        } catch (e) {
                          onMessage({ error: true, text: e.message });
                        }
                      }}
                    >
                      Renommer
                    </button>
                    <button
                      type="button"
                      className="cat-btn cat-btn--danger"
                      onClick={async () => {
                        const linked = pages.filter((p) => p.info.pageAchat === info.name).map((p) => `• ${p.info.title}`);
                        const details = [`« ${info.title} » du projet « ${project.nom} »`];
                        if (linked.length) details.push("Ces pages du projet renvoient vers elle pour l'achat :", ...linked);
                        if (!confirmDelete("cette page", details)) return;
                        try {
                          await trashItem("pages", info.name);
                          onMessage({ text: `Page « ${info.title} » déplacée dans la corbeille.` });
                          onChanged();
                        } catch (e) {
                          onMessage({ error: true, text: e.message });
                        }
                      }}
                    >
                      Supprimer
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
            </details>
          );
        })}
        </>
      )}
      </Repli>

      <section className="cat-panel" id="rp-ajout-page">
        <div className="cat-panel__head">
          <strong>Ajouter une page au projet</strong>
        </div>
        <div className="cat-use__row cat-addpage">
          <label className="cat-field">
            <span>Type</span>
            <select value={form.pageType} onChange={(e) => setForm({ ...form, pageType: e.target.value })}>
              {PAGE_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.achat ? "Achat" : "Pas d'achat"} · {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="cat-field">
            <span>{parAngle ? "Page mère ou angle" : "Variante"}</span>
            {!parAngle ? (
              <>
                <select value="variante" disabled>
                  <option value="variante">Nouvelle variante · Variante {prochaineVariante(pages, project, form.pageType)}</option>
                </select>
                <small className="cat-muted">
                  {form.pageType === "listicle"
                    ? "Pas de page mère pour un listicle : chaque page est une variante, où chaque angle choisi devient une raison."
                    : "Pas de page mère pour ce type : chaque page est une variante, qui sert tous les angles."}
                </small>
              </>
            ) : (
            <>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <optgroup label={hasMother ? "★ Page mère (remplace l'actuelle)" : "★ Page mère de ce type"}>
                {freeAngles.map((a) => (
                  <option key={`m${a.id}`} value={`mere:${a.id}`}>
                    ★ Page mère · Angle {a.n} · {a.titre}
                  </option>
                ))}
                <option value="mere">★ Page mère sans angle</option>
              </optgroup>
              {hasMother && freeAngles.length > 0 && (
                <optgroup label="Page d'angle (copie de la page mère)">
                  {freeAngles.map((a) => (
                    <option key={a.id} value={a.id}>
                      Angle {a.n} · {a.titre}
                    </option>
                  ))}
                </optgroup>
              )}
              <option value="">Autre (sans angle)</option>
            </select>
            {form.role === "" && <input value={form.profil} onChange={(e) => setForm({ ...form, profil: e.target.value })} placeholder="Profil client (facultatif)" />}
            {!hasMother && <small className="cat-muted">Pas encore de page mère pour ce type : choisis l'angle de la page mère. Les autres angles de ce type en seront des copies.</small>}
            {!freeAngles.length && <small className="cat-muted">Tous les angles cochés ont leur page : coche-en d'autres dans l'onglet Angles.</small>}
            </>
            )}
          </label>
          <div className="cat-field">
            <span>Partir de</span>
            {form.depuis === "lien" && <input type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://… page à reproduire" />}
            {form.depuis === "page" && (
              <SourcePicker value={form.source || (isAngleRole ? motherOf(form.pageType) : "")} onChange={(source) => setForm({ ...form, source, vierge: null })} templates={templates} pages={pages} pageType={form.pageType} noBlank />
            )}
            {form.depuis === "vide" && <div className="cat-addpage__vide">Page vide : tu la construis dans l'éditeur.</div>}
            <div className="cat-depuis" role="radiogroup" aria-label="Origine de la page">
              {[
                ["page", "Template ou page"],
                ["lien", "Lien"],
                ["vide", "Page vide"],
              ].map(([v, l]) => (
                <label key={v}>
                  <input type="radio" checked={form.depuis === v} onChange={() => setForm({ ...form, depuis: v })} /> {l}
                </label>
              ))}
            </div>
            {form.depuis === "page" && isAngleRole && !form.source && hasMother && <small className="cat-muted">{parAngle ? "Par défaut : copie de la page mère de ce type." : "Par défaut : copie de la première variante."}</small>}
            {form.depuis === "page" && (
              <label className="cat-use__vierge">
                <input type="checkbox" checked={form.vierge ?? viergeAuto} onChange={(e) => setForm({ ...form, vierge: e.target.checked })} />
                <span>
                  <b>Sans les textes ni les images d'origine</b>
                  <small>Coché d'office pour un template d'une autre marque. Les titres disent à quoi sert chaque section, les autres textes deviennent des consignes « [ Paragraphe — 20 mots ] », les images sont vides. L'original reste visible à côté dans l'éditeur.</small>
                </span>
              </label>
            )}
          </div>
          <button type="button" className="cat-btn" disabled={busy} onClick={add}>
            {busy ? "Création…" : "Ajouter"}
          </button>
        </div>
      </section>
      {originFor && (
        <OriginDialog
          info={originFor.info}
          origin={originFor.origin}
          templates={templates}
          pages={pages}
          onClose={() => setOriginFor(null)}
          onDone={(text) => {
            setOriginFor(null);
            onMessage({ text });
            onChanged();
          }}
          onError={(text) => onMessage({ error: true, text })}
        />
      )}
    </>
  );
}

// « Changer l'origine » d'une page : template / page, lien ou page vide. Le
// contenu actuel est remplacé ; si la page a été modifiée dans l'éditeur, on
// prévient que ces modifications seront perdues (copie dans l'Historique).
function OriginDialog({ info, origin, templates, pages, onClose, onDone, onError }) {
  const [depuis, setDepuis] = useState("page");
  const [source, setSource] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    if (depuis === "page" && !source) return onError("Choisis le template ou la page de départ.");
    if (depuis === "lien" && !isUrl(url)) return onError("Indique le lien de la page à reproduire (https://…).");
    const warn =
      origin.edited === false
        ? ""
        : origin.edited
          ? "\n\nCette page a été modifiée dans l'éditeur : ces modifications seront perdues."
          : "\n\nSi cette page a été modifiée dans l'éditeur, ces modifications seront perdues.";
    if (!confirm(`Remplacer tout le contenu de « ${info.title} » ?${warn}\n\nUne copie de sécurité est gardée dans l'Historique de la page.`)) return;
    setBusy(true);
    try {
      const isPage = pages.some((p) => p.info.name === source);
      const type = depuis === "lien" ? "lien" : depuis === "vide" ? "vide" : isPage ? "page" : "template";
      await changePageOrigin(info.name, { type, source: depuis === "page" ? source : "", url: depuis === "lien" ? url.trim() : "" });
      if (depuis === "lien") await requestImport({ url: url.trim(), projet: info.projet, page: info.name, pageType: info.pageType });
      onDone(
        depuis === "lien"
          ? `« ${info.title} » vidée : l'atelier copie ${url.trim()} (5 à 15 minutes, suivi dans Catalogue › Imports et travaux).`
          : depuis === "vide"
            ? `« ${info.title} » est maintenant une page vide.`
            : `« ${info.title} » reprend maintenant ${isPage ? "la page choisie" : "le template choisi"}.`,
      );
    } catch (e) {
      onError(e.message);
      setBusy(false);
    }
  }
  return (
    <div className="cat-modal" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="cat-modal__panel cat-origin-dlg">
        <header className="cat-modal__head">
          <div>
            <h2>Changer l'origine</h2>
            <p className="cat-muted">{info.title}</p>
          </div>
          <button type="button" className="cat-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </header>
        <p>
          Origine actuelle : <b>{origin.label}</b>
          {origin.detail ? ` (${origin.detail})` : ""}
        </p>
        {origin.edited !== false && (
          <p className="cat-origin__warn">
            {origin.edited
              ? "⚠ Cette page a été modifiée dans l'éditeur. Changer son origine remplace tout son contenu : ces modifications seront perdues."
              : "⚠ Changer l'origine remplace tout le contenu de la page. Si elle a été modifiée dans l'éditeur, ces modifications seront perdues."}{" "}
            Une copie de sécurité est gardée dans son Historique.
          </p>
        )}
        <div className="cat-depuis" role="radiogroup" aria-label="Nouvelle origine">
          {[
            ["page", "Template ou page"],
            ["lien", "Lien"],
            ["vide", "Page vide"],
          ].map(([v, l]) => (
            <label key={v}>
              <input type="radio" checked={depuis === v} onChange={() => setDepuis(v)} /> {l}
            </label>
          ))}
        </div>
        {depuis === "page" && <SourcePicker value={source} onChange={setSource} templates={templates} pages={pages.filter((p) => p.info.name !== info.name)} pageType={info.pageType} noBlank />}
        {depuis === "lien" && <input className="cat-origin-dlg__url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://… page à reproduire" />}
        {depuis === "vide" && <p className="cat-muted">La page sera vidée : tu la reconstruis dans l'éditeur.</p>}
        <div className="cat-actions">
          <button type="button" className="cat-btn cat-btn--ghost" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="button" className="cat-btn cat-btn--danger" onClick={run} disabled={busy}>
            {busy ? "Remplacement…" : "Remplacer le contenu"}
          </button>
        </div>
      </div>
    </div>
  );
}

function OriginalImagesTab({ pages }) {
  const blocks = pages.map(({ info, data }) => ({ info, targets: originalPhotoTargets(data.content) }));
  const total = blocks.reduce((n, b) => n + b.targets.length, 0);
  return (
    <>
      <p className="cat-muted">
        {total} photo(s) d'origine encore affichée(s) dans les pages du projet. Elles servent de repère et ne sont jamais publiées : refais-les
        avec le Studio d'images de l'atelier.
      </p>
      {blocks.map(({ info, targets }) =>
        targets.length ? (
          <section key={info.name} className="cat-panel">
            <div className="cat-panel__head">
              <strong>{info.title}</strong>
              <a className="cat-link" href={`/?page=${info.name}`}>
                Ouvrir la page
              </a>
            </div>
            <div className="cat-gallery">
              {targets.map((t) => (
                <figure key={t.key}>
                  <img src={t.source} alt="" loading="lazy" />
                  <figcaption>
                    {t.sectionLabel} · {t.settingLabel}
                    {t.blockType ? ` ${t.blockIndex + 1}` : ""}
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>
        ) : null,
      )}
    </>
  );
}

// « Modifiées » : les images et vidéos du projet (Studio, Canvas, ajoutées),
// une seule fois chacune (elles sont communes à toutes les pages du projet).
// Cocher puis « Mettre à la corbeille » : rien n'est effacé
// (corbeille/medias/, « Restaurer » plus bas). Un fichier encore utilisé
// dans une page ou un tableau du Canvas demande une confirmation.
const KIND_TITLE = { ia: "Créées par l'IA (Studio, Canvas)", televersee: "Téléversées", video: "Vidéos" };
function EditedImagesTab({ pages, project, onMessage }) {
  const [list, setList] = useState(null); // [{ url, kind }]
  const [checked, setChecked] = useState(() => new Set());
  const [bin, setBin] = useState([]);
  const [busy, setBusy] = useState(false);
  async function load() {
    const seen = new Map();
    for (const { info } of pages) {
      const l = await fetch(`/api/medias/${info.name}?detail=1`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      for (const m of l) if (!seen.has(m.url)) seen.set(m.url, /\.(mp4|webm|mov)$/i.test(m.url) ? { ...m, kind: "video" } : m);
    }
    setList([...seen.values()].reverse());
    const q = project?.id ? `projet=${encodeURIComponent(project.id)}` : "";
    setBin(await fetch(`/api/medias-corbeille?${q}`).then((r) => (r.ok ? r.json() : [])).catch(() => []));
  }
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages]);
  const toggle = (u) => setChecked((c) => (c.has(u) ? new Set([...c].filter((x) => x !== u)) : new Set([...c, u])));
  async function trash(force = false) {
    const urls = [...checked];
    if (!urls.length) return;
    setBusy(true);
    try {
      const r = await fetch("/api/medias-corbeille", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls, force }) }).then((x) => x.json());
      if (r.utilisees?.length) {
        const lines = r.utilisees.map((u) => `• ${u.url.split("/").pop()} : ${[u.pages.length ? `page(s) ${u.pages.join(", ")}` : "", u.tableaux.length ? `tableau(x) du Canvas ${u.tableaux.join(", ")}` : ""].filter(Boolean).join(" ; ")}`);
        if (confirm(`Ces fichiers sont encore utilisés :\n${lines.join("\n")}\n\nLes mettre quand même à la corbeille ? Leurs emplacements afficheront une image manquante (Restaurer les remet).`)) return trash(true);
        return;
      }
      onMessage({ text: `${r.deplacees} fichier(s) mis à la corbeille des images (récupérables plus bas).` });
      setChecked(new Set());
      load();
    } catch (e) {
      onMessage({ error: true, text: e.message });
    } finally {
      setBusy(false);
    }
  }
  async function restore(entrees) {
    const r = await fetch("/api/medias-corbeille/restaurer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entrees }) }).then((x) => x.json());
    onMessage({ text: `${r.restaurees} fichier(s) remis à leur place.` });
    load();
  }
  if (!list) return <p className="cat-muted">Chargement…</p>;
  const groups = ["ia", "televersee", "video"].map((k) => [k, list.filter((m) => (m.kind === "video" ? "video" : m.kind === "ia" ? "ia" : "televersee") === k)]).filter(([, l]) => l.length);
  return (
    <>
      <p className="cat-muted">
        {list.length} fichier(s) à toi, communs à toutes les pages du projet (medias/projets/&lt;projet&gt;/). Ce sont les mêmes que dans le Studio
        d'images et dans « Tes images » du Canvas. Les images d'origine restent à part, jamais modifiées.
      </p>
      {list.length > 0 && (
        <div className="cat-medias-bar">
          <label>
            <input
              type="checkbox"
              checked={checked.size > 0 && checked.size === list.length}
              ref={(el) => el && (el.indeterminate = checked.size > 0 && checked.size < list.length)}
              onChange={() => setChecked(checked.size === list.length ? new Set() : new Set(list.map((m) => m.url)))}
            />{" "}
            Tout cocher
          </label>
          <button type="button" className="cat-btn cat-btn--danger" disabled={!checked.size || busy} onClick={() => trash()}>
            {busy ? "Déplacement…" : `Mettre à la corbeille${checked.size ? ` (${checked.size})` : ""}`}
          </button>
        </div>
      )}
      {list.length === 0 && <div className="cat-empty">Aucune image ni vidéo à toi pour l'instant.</div>}
      {groups.map(([k, l]) => (
        <section key={k} className="cat-panel">
          <div className="cat-panel__head">
            <strong>
              {KIND_TITLE[k]} · {l.length}
            </strong>
          </div>
          <div className="cat-gallery">
            {l.map((m) => (
              <figure key={m.url} className={`cat-media${checked.has(m.url) ? " is-checked" : ""}`}>
                <label className="cat-media__check" title="Cocher">
                  <input type="checkbox" checked={checked.has(m.url)} onChange={() => toggle(m.url)} />
                </label>
                <a href={m.url} target="_blank" rel="noreferrer">
                  {m.kind === "video" ? <video src={m.url} muted preload="metadata" /> : <img src={m.url} alt="" loading="lazy" />}
                </a>
                <figcaption>{m.url.split("/").pop()}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
      {bin.length > 0 && (
        <details className="cat-panel cat-medias-bin">
          <summary>
            Corbeille des images · {bin.length} fichier(s)
            <button type="button" className="cat-btn cat-btn--ghost" onClick={(e) => (e.preventDefault(), restore(bin.map((b) => b.entree)))}>
              Tout restaurer
            </button>
          </summary>
          <div className="cat-gallery">
            {bin.map((b) => (
              <figure key={b.entree} className="cat-media">
                {/\.(mp4|webm|mov)$/i.test(b.url) ? <video src={b.apercu} muted preload="metadata" /> : <img src={b.apercu} alt="" loading="lazy" />}
                <figcaption>
                  {b.url.split("/").pop()}{" "}
                  <button type="button" className="cat-link" onClick={() => restore([b.entree])}>
                    Restaurer
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

// Textes d'une page rangés par section ({ clé: [textes] }).
// Textes lisibles (2026-12-06) : sans balises HTML, sans identifiants internes
// (s276, i274), sans « Image 0×0 », noms de fichiers ni libellés « Texte · … ».
function textesLisibles(data) {
  const out = [];
  for (const t of pageTexts(data).filter(estTexteVisible)) {
    const brut = String(t.text ?? "");
    if (/^(Texte|Lien) ·/.test(brut)) continue; // libellés en double du texte qui suit
    const text = brut
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    if (!text || /^[a-z]{1,3}\d+$/i.test(text) || /^Image \d+\s*[×x]\s*\d+$/i.test(text) || /^\S+\.(webp|png|jpe?g|gif|svg|avif|mp4|webm)$/i.test(text)) continue;
    out.push({ ...t, text });
  }
  return out;
}
function textsBySection(data) {
  const bySection = new Map();
  for (const t of textesLisibles(data)) {
    const key = t.path.split(".")[0];
    if (!bySection.has(key)) bySection.set(key, []);
    bySection.get(key).push(t);
  }
  return bySection;
}
const sectionName = (key) => {
  const [type] = key.split("#");
  return byId[type]?.meta.label?.split(" — ")[0] ?? type;
};

function OriginalTextsTab({ pages }) {
  const withOrigin = pages.filter((p) => p.origin);
  const withTemplate = pages.filter((p) => !p.origin && p.originData);
  return (
    <>
      <p className="cat-muted">
        Les textes du template, tels qu'ils ont été copiés à l'import : ils parlent du produit du site d'inspiration, pas du tien. Référence de structure seulement, rien n'est repris dans tes pages depuis ici.
      </p>
      {withOrigin.length === 0 && withTemplate.length === 0 && <div className="cat-empty">Aucune page de ce projet ne vient d'un template importé.</div>}
      {withTemplate.map(({ info, originData }) => (
        <section key={info.name} className="cat-panel">
          <div className="cat-panel__head">
            <strong>{info.title}</strong>
            <span className="cat-muted">depuis le template {info.importSource}</span>
          </div>
          {[...textsBySection(originData).entries()].map(([key, texts]) => (
            <details key={key} className="cat-texts">
              <summary>
                {sectionName(key)}
                <span className="cat-muted"> · {texts.length} texte(s)</span>
              </summary>
              <ul>
                {texts.map((t) => (
                  <li key={t.path}>{t.text}</li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      ))}
      {withOrigin.map(({ info, origin }) => (
        <section key={info.name} className="cat-panel">
          <div className="cat-panel__head">
            <strong>{info.title}</strong>
            <span className="cat-muted">depuis imports/{info.importSource}</span>
          </div>
          {origin.map((s) => (
            <details key={s.index} className="cat-texts">
              <summary>
                Section {String(s.index).padStart(2, "0")} — {s.headings?.[0]?.text ?? s.text.slice(0, 60)}
              </summary>
              <ul>
                {(s.headings ?? []).map((h, i) => (
                  <li key={`h${i}`}>
                    <b>{h.text}</b>
                  </li>
                ))}
                {(s.texts ?? []).map((t, i) => (
                  <li key={`t${i}`}>{t.text}</li>
                ))}
                {(s.buttons ?? []).map((b, i) => (
                  <li key={`b${i}`} className="cat-muted">
                    Bouton : {b.text}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      ))}
    </>
  );
}

function EditedTextsTab({ pages }) {
  return (
    <>
      <p className="cat-muted">
        Les textes actuels de tes pages. En gris, ceux qui sont encore ceux du site d'origine ; en orange, les consignes entre crochets pas
        encore remplies. Pour les réécrire : bouton « Réécrire les textes » de l'atelier.
      </p>
      {pages.map(({ info, data, originData }) => {
        const bySection = textsBySection(data);
        // Textes encore identiques à ceux du template d'origine.
        const originSet = new Set(originData ? textesLisibles(originData).map((t) => t.text.trim()) : []);
        const isOrigin = (t) => originSet.has(t.text.trim());
        const all = [...bySection.values()].flat();
        const left = all.filter(isOrigin).length;
        return (
          <section key={info.name} className="cat-panel">
            <div className="cat-panel__head">
              <strong>{info.title}</strong>
              <span>
                <a className="cat-link" href={`/?page=${info.name}`}>
                  Ouvrir la page
                </a>
                {" · "}
                <a className="cat-link" href={`/?page=${encodeURIComponent(info.name)}&remplir=claude`}>
                  ✍️ Écrire la page
                </a>
              </span>
            </div>
            {originData && (
              <p className={left ? "cat-texts__note is-todo" : "cat-texts__note is-done"}>
                {left === all.length
                  ? "Pas encore réécrite : tous les textes sont encore ceux du template, qui parle d'un autre produit. Pour les remplacer : « ✍️ Écrire la page » ci-dessus."
                  : left
                    ? `${all.length - left} texte(s) réécrit(s), ${left} encore ceux du template (un autre produit) : à remplacer avec ✨ IA → « Écrire la page ».`
                    : "Tous les textes ont été réécrits."}
              </p>
            )}
            {[...bySection.entries()].map(([key, texts]) => {
              const briefs = texts.filter((t) => isBrief(t.text)).length;
              const origin = texts.filter(isOrigin).length;
              return (
                <details key={key} className="cat-texts">
                  <summary>
                    {sectionName(key)}
                    <span className="cat-muted">
                      {" "}
                      · {briefs ? `${briefs} consigne(s) / ${texts.length}` : `${texts.length} texte(s)`}
                      {origin ? ` · ${origin} encore d'origine` : ""}
                    </span>
                  </summary>
                  <ul>
                    {texts.map((t) => (
                      <li key={t.path} className={isBrief(t.text) ? "is-brief" : isOrigin(t) ? "is-origin" : ""}>
                        {t.text}
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </section>
        );
      })}
    </>
  );
}

// Résumé en tête de fiche : design, produits Shopify, marque, créatives, offre, publication.
// Deux vues d'un même onglet (d'origine / modifiées), au choix.
function TwoViews({ labels, views }) {
  const [i, setI] = useState(0);
  return (
    <>
      <div className="cat-seg cat-twoviews">
        {labels.map((l, k) => (
          <button key={l} type="button" className={i === k ? "is-on" : ""} onClick={() => setI(k)}>
            {l}
          </button>
        ))}
      </div>
      {views[i]}
    </>
  );
}

// En-tête de « Marque & design » : design.md des pages et produit Shopify.
function ProjectSummary({ project, pages }) {
  const design = projectDesignOf(pages);
  const products = [...new Set(pages.flatMap((p) => (p.data?.content ?? []).map((c) => c.props?.product).filter(Boolean)))];
  const items = [
    ["Design", design ? `${design.id}.md` : "aucun"],
    ["Produit Shopify", products.length ? products.join(", ") : "aucun"],
  ];
  return (
    <div className="cat-summary">
      {items.map(([k, v]) => (
        <span key={k}>
          <small>{k}</small>
          <b>{v}</b>
        </span>
      ))}
    </div>
  );
}
