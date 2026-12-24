// Refonte de la partie Projet, lot 2 (2026-12-07) : navigation « UX · espaces
// regroupés » de la maquette retenue. Menu à gauche Piloter / Préparer /
// Produire / Livrer, Vue d'ensemble et Décisions IA. Les écrans eux-mêmes ne
// changent pas : chaque entrée ouvre l'étape existante (mêmes identifiants
// ?etape=…). Actif avec le nouvel habillage ; ?v=ancien revient à l'ancien menu.
import { pagesARelire } from "../engine/avatars-projet.js";
import { cloneElement, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { etatsEtapes } from "./Fondations.jsx";
import { comptesAValider, lieuDuChamp } from "../engine/lieu-champ.js";
import { manquesFondations } from "../engine/fondations-etat.js";
export { ONGLETS_FD } from "../engine/onglets-fd.js";
import { CoutsPanneau } from "./Couts.jsx";
import { Proprio } from "../comptes.jsx";
import { declineParAngle, pageTypeById } from "../engine/page-types.js";
import { capturesPages, confirmDelete, createPage, pageNameFor, trashItem, uniquePageName } from "../projects.js";
import { pageMenuGroups } from "../pages-ui.jsx";
import { mapTexts, pageTexts, estTexteVisible } from "../engine/texts.js";

export const skinActif = () => typeof document !== "undefined" && document.documentElement.classList.contains("atl-skin");

// « Pages & textes » réunit les anciennes étapes Pages, Textes et Contenu des pages.
export const PAGES_TEXTES = ["pages", "textes", "contenus"];

export const UX_NAV = [
  ["Piloter", [
    { id: "resume", label: "Vue d'ensemble" },
    { id: "decisions", label: "Décisions IA" },
  ]],
  ["Préparer", [
    { id: "produit", label: "Dossier produit" },
    { id: "recherche", label: "Clients & preuves" },
    { id: "message", label: "Offre & message" },
    { id: "angles", label: "Angles & campagne" },
    { id: "marque", label: "Marque" },
  ]],
  ["Produire", [
    { id: "pages", label: "Pages & textes", groupe: PAGES_TEXTES },
    { id: "images", label: "Médias" },
    { id: "publicites", label: "Publicités" },
  ]],
  ["Livrer", [{ id: "publication", label: "Exports" }]],
];


// Le champ visé par une proposition d'agent → l'étape où on la relit.
export const etapeDuChamp = (champ) => lieuDuChamp(champ).page;

function Fenetre({ titre, onClose, children }) {
  return (
    <div className="cat-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cat-modal__panel rp-fenetre">
        <div className="rp-fenetre__tete">
          <h2>{titre}</h2>
          <button type="button" className="cat-btn cat-btn--ghost" onClick={onClose}>
            Fermer
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Ce qui manque sur la fiche, en toutes lettres sous « Fiche produit » (2026-12-20). Chaque ligne mène au bon endroit.
const PARTIE_FICHE = { variantes: "idees", angles: "angles", resume: "produit", infos: "infos" };
function ManqueFiche({ sid, lignes, facultatif, ancien, onGo }) {
  if (!lignes.length && !facultatif.length && !ancien) return null;
  const ligne = (e) => (
    <li key={e.cle}>
      <a href={`/recherche.html?agent=__sauves&fiche=${encodeURIComponent(sid)}&partie=${PARTIE_FICHE[e.cle] ?? "produit"}`} target="_blank" rel="noopener noreferrer">
        <b>{e.titre}</b> {e.pourquoi}
      </a>
    </li>
  );
  return (
    <div className="rp-manque">
      {(lignes.length > 0 || ancien) && (
        <>
          <p>À faire</p>
          <ul>
            {lignes.map(ligne)}
            {ancien && (
              <li>
                <button type="button" onClick={() => onGo("produit")}>
                  <b>Reprendre la fiche</b> ce projet ne reçoit pas encore ses nouveautés
                </button>
              </li>
            )}
          </ul>
        </>
      )}
      {facultatif.length > 0 && (
        <>
          <p>Facultatif</p>
          <ul>{facultatif.map(ligne)}</ul>
        </>
      )}
    </div>
  );
}

// Menu à gauche, comme le modèle : titres de rubrique en majuscules, en gras
// soulignés, liens resserrés, compteur sur Décisions IA. L'état de chaque
// étape reste dans l'infobulle (et dans la Vue d'ensemble).
export function ProjetMenuUX({ project, pages, current, onGo }) {
  const { st } = etatsEtapes(project, pages);
  const nbProposees = (project.fondations?.reponses?.brouillonsAgents ?? []).filter((b) => b.statut === "proposé").length;
  const nbValider = comptesAValider(project);
  // Ce qui manque pour valider les Fondations (2026-12-18) : chiffre rouge cerclé.
  const manques = project.fondations?.statut === "validée" ? {} : manquesFondations(project);
  // Fiche produit d'origine (2026-12-18) : lien en un clic + ce qui attend d'être refait dessus.
  const ficheSid = project.dossier?.produit?.sauvegarde ?? null;
  const ficheCid = project.dossier?.produit?.candidat ?? null;
  const [ficheEtat, setFicheEtat] = useState({ maj: [], facultatif: [] });
  const ficheAncienne = Boolean(project.dossier) && !(project.dossier.version >= 2);
  const ficheMaj = ficheEtat.maj;
  const nbFiche = ficheMaj.length + (ficheAncienne ? 1 : 0);
  useEffect(() => {
    if (!ficheSid && !ficheCid) return;
    const q = new URLSearchParams({ ...(ficheCid ? { cid: ficheCid } : {}), ...(ficheSid ? { sid: ficheSid } : {}) });
    let fini = false;
    const lire = () =>
      fetch(`/api/candidats/maj?${q}`)
        .then((r) => r.json())
        .then((d) => !fini && d.etapes && setFicheEtat({ maj: [...d.etapes.filter((e) => e.coche), ...(d.aRelire ?? [])], facultatif: d.etapes.filter((e) => !e.coche) }))
        .catch(() => {});
    lire();
    // Relu quand tu reviens de la fiche, ouverte dans un autre onglet : plus de chiffre périmé.
    const retour = () => document.visibilityState === "visible" && lire();
    document.addEventListener("visibilitychange", retour);
    return () => {
      fini = true;
      document.removeEventListener("visibilitychange", retour);
    };
  }, [ficheSid, ficheCid]);
  const lienFiche = ficheSid ? (
    <>
    <a className="rp-navbutton rp-navfiche" href={`/recherche.html?agent=__sauves&fiche=${encodeURIComponent(ficheSid)}`} target="_blank" rel="noopener noreferrer" title="Ouvrir la fiche produit (nouvel onglet)">
      <span>Fiche produit ↗</span>
      {nbFiche > 0 && <i className="rp-count is-valider">{nbFiche}</i>}
    </a>
    <ManqueFiche sid={ficheSid} lignes={ficheMaj} facultatif={ficheEtat.facultatif} ancien={ficheAncienne} onGo={onGo} />
    </>
  ) : null;
  const detailDe = (m) => {
    if (m.id === "decisions") return nbProposees ? `${nbProposees} à relire` : "rien à relire";
    if (m.groupe) return m.groupe.map((id) => st[id]?.[1]).filter(Boolean).join(" · ");
    return st[m.id]?.[1] ?? "";
  };
  return (
    <aside className="rp-side">
      <nav aria-label="Navigation du projet">
        {UX_NAV.map(([titre, items]) => (
          <div key={titre} className="rp-navgroup">
            <p className="rp-navgroup__titre">{titre}</p>
            {titre === "Préparer" && lienFiche}
            {items.map((m) => {
              const ici = m.groupe ? m.groupe.includes(current) : current === m.id;
              const detail = detailDe(m);
              return (
                <button key={m.id} type="button" className="rp-navbutton" aria-current={ici ? "page" : undefined} onClick={() => onGo(m.id)} title={detail ? `${m.label} : ${detail}` : m.label}>
                  <span>{m.label}</span>
                  {m.id === "decisions" && nbProposees > 0 && <i className="rp-count">{nbProposees}</i>}
                  {manques[m.id]?.length > 0 && <i className="rp-count is-manque" title={`Pour valider les Fondations, il manque : ${manques[m.id].join(", ")}`}>{manques[m.id].length}</i>}
                  {nbValider[m.id] > 0 && <i className="rp-count is-valider" title={`${nbValider[m.id]} chose(s) à valider sur cette page${m.id === "recherche" && nbValider.avatars ? ` (dont ${nbValider.avatars} avatar(s) à trier)` : ""}`}>{nbValider[m.id]}</i>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <p className="rp-side__pied">
        {project.nom?.split(/\s+/)[0] || "Projet"} · {pluriel(pages.length, "page")}
        <br />
        {pluriel((project.angles ?? []).length, "angle")} · {pluriel((project.angles ?? []).filter((a) => a.choisi).length, "retenu")}
      </p>
    </aside>
  );
}

// Nom lisible d'une étape (titre de l'écran).
export function nomEtape(id) {
  if (PAGES_TEXTES.includes(id)) return "Pages & textes";
  return UX_NAV.flatMap(([, l]) => l).find((m) => m.id === id)?.label ?? id;
}

// Bande fine du projet : nom à gauche, outils permanents à droite.
export function BandeProjet({ project, onBack, onGo }) {
  const [ouvert, setOuvert] = useState(null); // "depenses" | "fichiers"
  const chef = () => ouvrirChef(onGo);
  const rep = project.fondations?.reponses ?? {};
  const rapports = rep.rapportsAgents ?? [];
  const sources = project.dossier?.sources ?? [];
  const lien = (r, dl) =>
    (r.type === "fichier" ? `/api/candidats/fichier/${r.candidat}/${r.fichier}` : r.projet ? `/api/preparer/${r.projet}/rapport/${r.fichier}` : `/api/candidats/rapport/${r.candidat}/${r.fichier}`) + (dl ? "?telecharger" : "");
  return (
    <div className="rp-bande">
      <button type="button" className="rp-bande__retour" onClick={onBack} title="Tous les projets">
        ←
      </button>
      <b className="rp-bande__nom">{project.nom}</b>
      <Proprio sorte="projet" id={project.id} />
      <span className="rp-bande__outils">
        <button type="button" className="cat-btn cat-btn--ghost" onClick={chef}>
          Chef de projet IA
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setOuvert("depenses")}>
          Dépenses IA
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setOuvert("fichiers")}>
          Fichiers du projet
        </button>
      </span>
      {ouvert === "depenses" && (
        <Fenetre titre="Dépenses IA de ce projet" onClose={() => setOuvert(null)}>
          <CoutsPanneau cle={`projet-${project.id}`} titre="Dépense IA de ce projet" />
        </Fenetre>
      )}
      {ouvert === "fichiers" && (
        <Fenetre titre="Fichiers du projet" onClose={() => setOuvert(null)}>
          <h3>Rapports des agents ({rapports.length})</h3>
          {!rapports.length && <p className="cat-muted">Aucun rapport pour l'instant.</p>}
          <ul className="rp-fichiers">
            {rapports.map((r) => (
              <li key={r.id ?? r.fichier}>
                <a href={lien(r)} target="_blank" rel="noreferrer">
                  {r.agent ?? r.fichier}
                </a>
                <span className="cat-muted">{r.le ? new Date(r.le).toLocaleDateString("fr-CA", { dateStyle: "medium" }) : ""}</span>
                <a className="cat-link" href={lien(r, true)}>
                  télécharger
                </a>
              </li>
            ))}
          </ul>
          <h3>Sources du dossier produit ({sources.length})</h3>
          <ul className="rp-fichiers">
            {sources.map((s, i) => {
              const url = typeof s === "string" ? s : s.url ?? s.lien ?? "";
              const nom = typeof s === "string" ? s : s.titre ?? s.nom ?? url;
              return (
                <li key={i}>
                  {url ? (
                    <a href={url} target="_blank" rel="noreferrer">
                      {nom}
                    </a>
                  ) : (
                    <span>{nom}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="cat-muted">
            Images et vidéos :{" "}
            <button type="button" className="cat-link" onClick={() => (setOuvert(null), onGo("images"))}>
              ouvrir Médias
            </button>
          </p>
        </Fenetre>
      )}
    </div>
  );
}

// Titre de l'écran : fil d'Ariane, nom de l'étape en grand, état des Fondations.
export function TitreEtape({ project, current }) {
  const fd = project.fondations?.statut ?? "brouillon";
  const nbManques = fd === "validée" ? 0 : manquesFondations(project).total;
  const court = project.nom?.split(/\s+/)[0] || "Projet";
  return (
    <div className="rp-titre">
      <div>
        <p className="rp-crumb">{court} / Espace de travail</p>
        <h1>{{ resume: `${court}, du dossier aux pages.`, images: `Médias ${court}`, publication: "Exports HTML" }[current] ?? nomEtape(current)}</h1>
      </div>
      <span className={`rp-fdbadge is-${fd}`} title={fd === "validée" ? undefined : "Valide les Fondations depuis la barre du bas de Dossier produit, Clients & preuves, Offre & message ou Angles & campagne."}>
        Fondations · {fd === "brouillon" ? "non validées" : fd === "modifiée" ? "à revalider" : fd}
        {nbManques > 0 && ` · ${nbManques} manque${nbManques > 1 ? "nt" : ""}`}
      </span>
    </div>
  );
}

// Onglets de « Pages & textes » (en attendant l'espace complet du lot 4).
export function PagesTextesOnglets({ current, onGo }) {
  const l = [
    ["pages", "Pages"],
    ["textes", "Textes"],
    ["contenus", "Contenus préparés"],
  ];
  return (
    <div className="rp-onglets" role="tablist" aria-label="Pages & textes">
      {l.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={current === id} className={current === id ? "is-active" : ""} onClick={() => onGo(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// ---- Vue d'ensemble (lot 3, comme le modèle) : reprendre le projet, les
// 4 étapes de travail, lancer l'IA. Chaque ligne ouvre l'écran concerné.
const ETAPES_TRAVAIL = [
  ["1 · Valider", "Produit, clients, faits et preuves", "produit", ["produit", "recherche"]],
  ["2 · Décider", "Offre, mécanisme, message, angles, marque", "message", ["message", "angles", "marque"]],
  ["3 · Produire", "Contenus, textes, médias et publicités", "pages", ["contenus", "textes", "pages", "images", "publicites"]],
  ["4 · Exporter", "Contrôle et téléchargement HTML", "publication", ["publication"]],
];
// Écrans du menu de chaque étape (mêmes noms que le menu de gauche).
const ECRANS_PHASE = { "1 · Valider": ["produit", "recherche"], "2 · Décider": ["message", "angles", "marque"], "3 · Produire": ["pages", "images", "publicites"], "4 · Exporter": ["publication"] };
const ICONE = { done: "✓", doing: "◐", todo: "○", none: "" };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
export function ouvrirChef(onGo) {
  onGo("produit");
  setTimeout(() => window.dispatchEvent(new Event("atl-chef")), 300);
}
export function VueEnsemble({ project, pages, onGo }) {
  const { st, prochaine } = etatsEtapes(project, pages);
  const angles = project.angles ?? [];
  const retenus = angles.filter((a) => a.choisi).length;
  const props = project.fondations?.reponses?.brouillonsAgents ?? [];
  const aTrier = props.filter((b) => b.statut === "proposé").length;
  const types = [...new Set(pages.map((p) => pageTypeById[p.pageType ?? p.data?.root?.props?.pageType]?.label?.replace(/\s*\(.*?\)/g, "")).filter(Boolean))];
  const enMots = types.length <= 1 ? types.join("") : `${types.slice(0, -1).map((t, i) => (i ? t.toLowerCase() : t)).join(", ")} et ${types.at(-1).toLowerCase()}`;
  const libelle = (id) => UX_NAV.flatMap(([, l]) => l).find((m) => m.id === id || m.groupe?.includes(id))?.label ?? id;
  const nbValider = comptesAValider(project);
  const premiere = UX_NAV.flatMap(([, l]) => l).find((m) => nbValider[m.id]);
  const validation = () => {
    onGo("produit");
    setTimeout(() => document.querySelector(".cat-fd__bar")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  };
  return (
    <div className="rp-resume">
      <section className="cat-panel rp-carte">
        <h2>Reprendre le projet</h2>
        {premiere && (
          <div className="rp-ligne">
            <div>
              <b>{nbValider.total} {nbValider.total > 1 ? "textes écrits" : "texte écrit"} par l'IA à valider</b>
              <span>Page par page, en suivant le menu. Commence par « {premiere.label} ».</span>
            </div>
            <span className="cat-badge rp-attente">Décision en attente</span>
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo(premiere.id)}>
              Commencer
            </button>
          </div>
        )}
        <div className="rp-ligne">
          <div>
            <b>{pluriel(aTrier, "proposition")} à trier</b>
            <span>Le projet conserve les {props.length} propositions et leur historique.</span>
          </div>
          {aTrier > 0 && <span className="cat-badge rp-attente">Décision en attente</span>}
          <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo("decisions")}>
            Relire
          </button>
        </div>
        <div className="rp-ligne">
          <div>
            <b>
              {pluriel(angles.length, "angle")}, dont {pluriel(retenus, "retenu")}
            </b>
            <span>Les angles du projet et tous leurs champs.</span>
          </div>
          <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo("angles")}>
            Ouvrir les angles
          </button>
        </div>
        <div className="rp-ligne">
          <div>
            <b>{pluriel(pages.length, "page")} {pages.length > 1 ? "existantes" : "existante"}</b>
            <span>{types.length ? `${enMots}, avec leurs textes.` : "Aucune page pour l'instant."}</span>
          </div>
          <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo("pages")}>
            Ouvrir les pages
          </button>
        </div>
        {prochaine && (
          <div className="rp-ligne">
            <div>
              <b>Prochaine étape conseillée : {libelle(prochaine.id)}</b>
              <span>{st[prochaine.id]?.[1]}</span>
            </div>
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo(prochaine.id)}>
              Ouvrir
            </button>
          </div>
        )}
      </section>
      <section className="cat-panel rp-carte">
        <h2>Les étapes de travail</h2>
        <div className="rp-etapes4">
          {ETAPES_TRAVAIL.map(([n, t, id]) => {
            // Chaque écran du menu de l'étape, avec son nom du menu et son état (2026-12-09).
            const ecrans = (ECRANS_PHASE[n] ?? []).map((i) => UX_NAV.flatMap(([, l]) => l).find((m) => m.id === i)).filter(Boolean);
            return (
              <div key={n} className="rp-etapes4__phase">
                <button type="button" className="rp-etapes4__tete" onClick={() => onGo(id)}>
                  <span>{n}</span>
                  <b>{t}</b>
                </button>
                <ul className="rp-etapes4__ecrans">
                  {ecrans.map((m) => {
                    const detail = m.groupe ? m.groupe.map((i) => st[i]?.[1]).filter(Boolean).join(" · ") : st[m.id]?.[1];
                    return (
                      <li key={m.id}>
                        <button type="button" onClick={() => onGo(m.id)}>
                          <b>{m.label}</b>
                          {detail ? <small>{detail}</small> : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
      <section className="cat-panel rp-carte">
        <h2>Lancer l'IA et valider</h2>
        <p>
          Le Chef de projet prépare les étapes. Chaque espace propose aussi son lancement ciblé. Relire, accepter une proposition, enregistrer et valider les
          fondations restent des actions distinctes.
        </p>
        <div className="rp-lancer">
          <button type="button" className="cat-btn" onClick={() => ouvrirChef(onGo)}>
            Ouvrir le Chef de projet IA
          </button>
          <button type="button" className="cat-btn cat-btn--ghost" onClick={validation}>
            Voir la validation
          </button>
        </div>
      </section>
      <section className="cat-panel rp-carte">
        <h2>Toutes les étapes en détail</h2>
        <p className="cat-muted">
          {pluriel((project.fondations?.mecanismes ?? []).length, "piste")} de mécanisme · Fondations : {project.fondations?.statut ?? "brouillon"}. Clique sur une
          étape pour l'ouvrir.
        </p>
        <div className="rp-resume__groupes">
          {UX_NAV.filter(([t]) => t !== "Piloter").map(([titre, items]) => (
            <div key={titre}>
              <h3>{titre}</h3>
              <ul className="rp-resume__liste">
                {items
                  .flatMap((m) => (m.groupe ? m.groupe.map((id) => ({ id, label: { pages: "Pages", textes: "Textes", contenus: "Contenus préparés" }[id] })) : [m]))
                  .map((m) => {
                    const [etat, detail] = st[m.id] ?? ["none", ""];
                    return (
                      <li key={m.id} className={`is-${etat}`}>
                        <button type="button" onClick={() => onGo(m.id)}>
                          <i aria-hidden="true">{ICONE[etat] || "·"}</i>
                          <b>{m.label}</b>
                          <span>{detail}</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
// Décisions IA : l'écran vient de PropositionsAgents (Fondations.jsx, mode
// « decisions »), affiché ici par un portail, pour garder la vraie logique
// d'acceptation, d'annulation et l'enregistrement.

// Onglets à l'intérieur d'une étape (lot 3, comme le modèle). Ils masquent
// seulement les autres sections (attribut data-og) : rien n'est démonté, ce
// qui est tapé reste là d'un onglet à l'autre.
export function OngletsFd({ liste, actif, onChange, page = "", project = null }) {
  const nb = comptesAValider(project);
  const mq = project && project.fondations?.statut !== "validée" ? manquesFondations(project).onglets : {};
  return (
    <div className="rp-sousonglets" role="tablist">
      {liste.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={actif === id} className={actif === id ? "is-active" : ""} onClick={() => onChange(id)}>
          {label}
          {mq[`${page}/${id}`] > 0 && <i className="rp-count is-manque" title="Manque pour valider les Fondations">{mq[`${page}/${id}`]}</i>}
          {nb[`${page}/${id}`] > 0 && <i className="rp-count" title={`${nb[`${page}/${id}`]} chose(s) à valider${page === "recherche" && id === "resultats" && nb.avatars ? ` (dont ${nb.avatars} avatar(s) à trier)` : ""}`}>{nb[`${page}/${id}`]}</i>}
        </button>
      ))}
    </div>
  );
}

// ---- Pages & textes (lot 4, 2026-12-07, comme le modèle « Mes pages ») ----
// Familles de pages → pages d'une famille → une page : sa capture, ses textes
// (modifiables quand ce sont des textes simples) et les contenus préparés de
// son type. La gestion existante (ajout, origine, page mère) reste en dessous.
// Ordre d'affichage des familles (choisi par l'utilisateur le 2026-12-07) ; les autres types à la suite.
const FAMILLES_DE_BASE = ["landing", "listicle", "produit", "accueil", "advertorial"];
const rangFamille = (ty) => (FAMILLES_DE_BASE.includes(ty) ? FAMILLES_DE_BASE.indexOf(ty) : FAMILLES_DE_BASE.length);
const dansLOrdre = (types) => [...types].sort((a, b) => rangFamille(a) - rangFamille(b));
const vu = Date.now();
const vignette = (name, sorte, v = vu) => `/medias/_vignettes/${name}${sorte === "mobile" ? "-mobile.jpg" : sorte === "full" ? "-full.jpg" : ".png"}?v=${v}`;
// Téléphone (2026-12-08) : cadre aux proportions d'un vrai iPhone (écran 393 × 852),
// barre d'état et île ; dedans, la capture de la page en largeur mobile. Si elle
// n'existe pas encore, l'ancienne capture (ordinateur) sert en attendant.
// « large » : cadre ordinateur avec la capture pleine largeur.
// Capture téléphone absente (page ancienne, jamais réenregistrée) : demandée une
// fois au serveur, qui la fait en arrière-plan ; le cadre réessaie ensuite.
const capturesDemandees = new Set();
// Menus ☰ des cartes de page : un clic ailleurs les referme.
if (typeof document !== "undefined" && !window.__rpPagemenu) {
  window.__rpPagemenu = true;
  document.addEventListener("click", (e) => {
    document.querySelectorAll("details.rp-pagemenu[open]").forEach((d) => {
      if (!d.contains(e.target)) d.open = false;
    });
  });
}
function Telephone({ name, full = false, large = false, vide = "Aucune page dans cette famille" }) {
  const [essai, setEssai] = useState(0);
  const [tour, setTour] = useState(0);
  // Page changée depuis sa capture : on attend la nouvelle (une quinzaine de secondes), puis on l'affiche.
  const dates = capturesPages.get(name);
  const [prete, setPrete] = useState(0); // date d'une capture arrivée depuis l'ouverture
  const capture = Math.max(prete, dates?.captureLe ?? 0);
  const perimee = Boolean(name && dates?.captureLe && dates.modifieLe > capture && Date.now() - dates.modifieLe < 180000);
  useEffect(() => setPrete(0), [name]);
  useEffect(() => {
    if (!perimee) return;
    let n = 0;
    const t = setInterval(async () => {
      if (++n > 20) return clearInterval(t), setPrete(Date.now()); // jamais arrivée : on remontre l'ancienne
      const r = await fetch(`/api/pages/${encodeURIComponent(name)}/capture-mobile`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (r?.captureLe > dates.modifieLe) setTimeout(() => (setPrete(r.captureLe), setEssai(0)), large ? 5000 : 0); // la capture ordinateur suit celle du téléphone
    }, 4000);
    return () => clearInterval(t);
  }, [perimee, name, dates?.modifieLe]);
  useEffect(() => {
    setEssai(0);
    setTour(0);
  }, [name, large]);
  useEffect(() => {
    if (large || !name || essai === 0 || tour >= 4) return;
    if (!capturesDemandees.has(name)) {
      capturesDemandees.add(name);
      fetch(`/api/pages/${encodeURIComponent(name)}/capture-mobile`, { method: "POST" }).catch(() => {});
    }
    const t = setTimeout(() => {
      setTour((n) => n + 1);
      setEssai(0);
    }, 15000);
    return () => clearTimeout(t);
  }, [essai, tour, name, large]);
  const v = capture ? Math.round(capture) : vu;
  const sources = large ? [vignette(name, "full", v)] : [`${vignette(name, "mobile", v)}${tour ? `-${tour}` : ""}`, vignette(name, full ? "full" : null, v)];
  const src = name ? sources[essai] : null;
  const image = perimee ? (
    <span className="rp-tel__vide">Nouvelle image en préparation…</span>
  ) : src ? (
    <img key={src} src={src} alt="" loading="lazy" onError={() => setEssai((e) => e + 1)} />
  ) : (
    <span className="rp-tel__vide">{name ? "Image en préparation…" : vide}</span>
  );
  if (large) return <span className="rp-tel is-full">{image}</span>;
  return (
    <span className={`rp-tel rp-tel--vrai${full ? " is-full" : ""}`}>
      <span className="rp-tel__ecran">
        <span className="rp-tel__barre" aria-hidden="true">
          <b>9:41</b>
          <i className="rp-tel__ile" />
          <span className="rp-tel__icones">
            <svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
            <svg viewBox="0 0 16 12"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.3-1.3A10.6 10.6 0 0 0 8 .4 10.6 10.6 0 0 0 .5 3.4l1.3 1.3A8.8 8.8 0 0 1 8 2.2Zm0 3.6c1.4 0 2.7.5 3.7 1.5l1.3-1.3A7 7 0 0 0 8 4a7 7 0 0 0-5 2l1.3 1.3c1-1 2.3-1.5 3.7-1.5Zm0 3.6c-.5 0-1 .2-1.3.5L8 11.2l1.3-1.3c-.3-.3-.8-.5-1.3-.5Z" /></svg>
            <svg viewBox="0 0 27 12"><rect x=".5" y=".5" width="23" height="11" rx="3.2" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="20" height="8" rx="2" /><path d="M25 4v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2Z" opacity=".4" /></svg>
          </span>
        </span>
        <span className="rp-tel__page">{image}</span>
      </span>
    </span>
  );
}
const nettoyer = (brut) =>
  String(brut ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
function textesDe(data) {
  const out = [];
  for (const t of pageTexts(data ?? { content: [] }).filter(estTexteVisible)) {
    const brut = String(t.text ?? "");
    if (/^(Texte|Lien) ·/.test(brut)) continue;
    const lisible = nettoyer(brut);
    if (!lisible || /^[a-z]{1,3}\d+$/i.test(lisible) || /^Image \d+\s*[×x]\s*\d+$/i.test(lisible) || /^\S+\.(webp|png|jpe?g|gif|svg|avif|mp4|webm)$/i.test(lisible)) continue;
    // Modifiable ici seulement si c'est un texte simple (sans mise en forme HTML).
    out.push({ path: t.path, brut, lisible, simple: !/[<&]/.test(brut) });
  }
  return out;
}
// Variantes (2026-12-10) : même numéro sur les cartes, le menu de gauche et le
// titre de la page ouverte. La page « mère » d'une famille est la Variante 1 ;
// un profil « Variante N » garde son numéro ; les autres prennent les suivants.
export function numerosVariantes(pages, project, type) {
  const liste = pages.filter((p) => p.info.pageType === type);
  const mere = pageMenuGroups(pages.map((p) => p.info), project).find((g) => g.id === type)?.items.find((i) => i.mere)?.name ?? null;
  const ordre = [...liste].sort((x, y) => (x.info.name === mere ? -1 : y.info.name === mere ? 1 : 0));
  const numeros = new Map();
  for (const x of ordre) {
    const m = /^Variante (\d+)$/.exec(x.info.profil ?? "");
    if (m) numeros.set(x.info.name, Number(m[1]));
  }
  let suivant = 1;
  for (const x of ordre) {
    if (numeros.has(x.info.name)) continue;
    while ([...numeros.values()].includes(suivant)) suivant++;
    numeros.set(x.info.name, suivant);
  }
  return numeros;
}
const roleDe = (info, project, pages = null) => {
  const a = (project.angles ?? []).find((x) => x.page === info.name);
  if (pages && !declineParAngle(info.pageType)) return `Variante ${numerosVariantes(pages, project, info.pageType).get(info.name) ?? 1}${a ? ` · ${a.titre}` : ""}`;
  if (a?.mere) return `Mère · ${a.titre}`;
  if (a) return `Angle · ${a.titre}`;
  if (info.profil && info.profil !== "Tous les angles") return info.profil;
  return pageTypeById[info.pageType]?.parAngle ? "Page sans angle rattaché" : "Variante";
};

// ---- Menu de gauche quand une page est ouverte (2026-12-07) ----
// Remplace le menu du projet (un seul menu à gauche) : arborescence famille →
// page mère → angles de vente → page de l'angle, puis les pages sans angle.
// « Retour au menu du projet » ramène aux familles et au menu habituel.
function ArbrePages({ project, pages, actif, onOpen, onRetour }) {
  const [cible, setCible] = useState(null);
  useEffect(() => setCible(document.querySelector(".rp-side")), []);
  const groupes = pageMenuGroups(pages.map((p) => p.info), project);
  const angles = project.angles ?? [];
  const familles = dansLOrdre(new Set(pages.map((p) => p.info.pageType)));
  const item = (name, titre, sous) => (
    <button key={name} type="button" className={`rp-arbre__page${name === actif ? " is-on" : ""}`} onClick={() => onOpen(name)} title={name}>
      <b>{titre}</b>
      {sous && <small>{sous}</small>}
    </button>
  );
  const contenu = (
    <nav className="rp-arbre" aria-label="Pages du projet">
      <button type="button" className="rp-arbre__retour" onClick={onRetour}>
        ← Retour au menu du projet
      </button>
      <p className="rp-arbre__tete">Mes pages</p>
      {familles.map((ty) => {
        const liste = pages.filter((p) => p.info.pageType === ty);
        const noms = liste.map((p) => p.info.name);
        const mere = groupes.find((g) => g.id === ty)?.items.find((i) => i.mere)?.name ?? null;
        const parAngle = declineParAngle(ty);
        const existe = (n) => pages.some((p) => p.info.name === n);
        const avecPage = angles.map((a, i) => ({ a, i })).filter(({ a }) => (a.page && noms.includes(a.page)) || (parAngle && a.choisi && a.pageType === ty && !(a.page && existe(a.page))));
        const pris = new Set([mere, ...avecPage.map(({ a }) => a.page)]);
        const autres = liste.filter((p) => !pris.has(p.info.name));
        return (
          <section key={ty} className="rp-arbre__famille">
            <h4>{pageTypeById[ty]?.label ?? ty}</h4>
            {mere && item(mere, parAngle ? "Page mère" : roleDe(pages.find((p) => p.info.name === mere)?.info ?? { name: mere, pageType: ty }, project, pages), parAngle ? "Base commune des pages de ce type" : null)}
            {parAngle && !mere && <p className="rp-arbre__vide">Pas encore de page mère</p>}
            {avecPage.length > 0 && (
              <div className="rp-arbre__angles">
                <p className="rp-arbre__sous">Angles de vente</p>
                {avecPage.map(({ a, i }) => (
                  <div key={a.id} className="rp-arbre__angle">
                    <span className="rp-arbre__num">Angle {i + 1}</span>
                    <span className="rp-arbre__titre">{a.titre}</span>
                    <div className="rp-arbre__branche">{a.page && noms.includes(a.page) ? item(a.page, a.page === mere ? "Page mère (angle de base)" : "Page de l'angle", null) : <p className="rp-arbre__vide">Pas encore de page</p>}</div>
                  </div>
                ))}
              </div>
            )}
            {autres.length > 0 && (
              <div className="rp-arbre__angles">
                {(mere || avecPage.length > 0) && <p className="rp-arbre__sous">Autres pages</p>}
                {autres.map((p) => item(p.info.name, roleDe(p.info, project, pages), null))}
              </div>
            )}
          </section>
        );
      })}
    </nav>
  );
  return cible ? createPortal(contenu, cible) : <aside className="rp-pagevue__liste">{contenu}</aside>;
}

function PageContenu({ project, page, pages, onOpen, onChanged, onSale = null, onRetour = null }) {
  const { info, data } = page;
  const [vue, setVue] = useState("mobile");
  const [edits, setEdits] = useState({});
  const [etat, setEtat] = useState(null);
  const textes = textesDe(data);
  const nb = Object.keys(edits).filter((p) => edits[p] !== textes.find((t) => t.path === p)?.brut).length;
  const contenus = project.fondations?.contenus?.[info.pageType] ?? null;
  // Corrections pas encore enregistrées : on prévient avant de quitter (relecture lot 6).
  useEffect(() => {
    onSale?.(nb);
    if (!nb) return;
    const avertir = (e) => (e.preventDefault(), (e.returnValue = ""));
    window.addEventListener("beforeunload", avertir);
    return () => window.removeEventListener("beforeunload", avertir);
  }, [nb]);
  useEffect(() => () => onSale?.(0), []);
  // Après un enregistrement, la page rechargée contient les nouveaux textes :
  // on oublie les corrections déjà présentes dans la page (pas avant).
  useEffect(() => {
    setEdits((x) => Object.fromEntries(Object.entries(x).filter(([p, v]) => v !== textes.find((t) => t.path === p)?.brut)));
  }, [data]);
  async function enregistrer() {
    setEtat({ t: "Enregistrement…" });
    try {
      const r = await fetch(`/api/pages/${info.name}`);
      if (!r.ok) throw new Error(`lecture impossible (${r.status})`);
      const rev = r.headers.get("ETag");
      const cur = await r.json();
      const avant = Object.fromEntries(textes.map((t) => [t.path, t.brut]));
      let changes = 0;
      let conflits = 0;
      const next = mapTexts(cur, (text, path) => {
        if (!(path in edits) || edits[path] === avant[path]) return text;
        if (text !== avant[path]) return conflits++, text;
        return changes++, edits[path];
      });
      if (conflits) throw new Error(`${conflits} texte(s) ont changé ailleurs depuis l'ouverture : tes corrections sont gardées ici, recharge la page pour comparer`);
      if (!changes) throw new Error("ces textes ont changé ailleurs depuis l'ouverture : recharge la page");
      const snap = await fetch(`/api/pages/${info.name}/snapshot`, { method: "POST" });
      if (!snap.ok) throw new Error(`la copie de sécurité n'a pas pu être faite (${snap.status})`);
      const put = await fetch(`/api/pages/${info.name}`, { method: "PUT", headers: { "Content-Type": "application/json", ...(rev ? { "If-Match": rev } : {}) }, body: JSON.stringify(next) });
      if (put.status === 409) throw new Error("la page a été modifiée ailleurs (éditeur ouvert ?) : rien n'a été écrasé, recharge avant de recommencer");
      if (!put.ok) throw new Error(`erreur ${put.status}`);
      setEtat({ t: `${changes} texte(s) enregistré(s). Une copie de sécurité a été gardée dans l'historique de la page.`, ok: true });
      onChanged?.();
    } catch (e) {
      setEtat({ t: `Rien n'a été enregistré : ${e.message}.`, err: true });
    }
  }
  const familles = dansLOrdre(new Set(pages.map((p) => p.info.pageType)));
  return (
    <div className="rp-pagevue">
      <ArbrePages project={project} pages={pages} actif={info.name} onOpen={onOpen} onRetour={onRetour} />
      <div className="rp-pagevue__apercu">
        <div className="rp-onglets" role="tablist">
          {[
            ["mobile", "Cadre téléphone"],
            ["desktop", "Cadre large"],
          ].map(([id, l]) => (
            <button key={id} type="button" className={vue === id ? "is-active" : ""} onClick={() => setVue(id)}>
              {l}
            </button>
          ))}
        </div>
        <div className={`rp-pagevue__cadre is-${vue}`}>
          <Telephone name={info.name} full large={vue === "desktop"} />
        </div>
        <p className="cat-muted">{vue === "desktop" ? "Capture de la page en largeur ordinateur" : "Capture de la page sur un téléphone (390 px de large, comme un iPhone)"}, refaite à chaque enregistrement. Fais défiler pour la voir en entier.</p>
      </div>
      <div className="rp-pagevue__textes">
        <p className="rp-crumb">Contenu de cette page</p>
        <h2>{roleDe(info, project, pages)}</h2>
        <div className="rp-pagevue__actions">
          <a className="cat-btn cat-btn--ghost" href={`/?page=${encodeURIComponent(info.name)}`}>
            Ouvrir dans l'éditeur « Page » ↗
          </a>
          <a className="cat-btn cat-btn--ghost" href={`/?page=${encodeURIComponent(info.name)}&remplir=claude`} title="Ouvre la page dans l'éditeur avec « Écrire la page » déjà ouvert">
            ✍️ Écrire la page
          </a>
          <button type="button" className="cat-btn" disabled={!nb} onClick={enregistrer}>
            Enregistrer{nb ? ` (${nb})` : ""}
          </button>
        </div>
        {etat && <p className={`cat-flash${etat.err ? " is-error" : ""}`}>{etat.t}</p>}
        <p className="cat-muted">
          {textes.length} textes. Les textes simples se corrigent ici ; ceux qui ont une mise en forme (gras, liens…) se modifient dans l'éditeur. Pour réécrire toute la page : éditeur → ✨ IA → Textes.
        </p>
        <ol className="rp-pagevue__liste-textes">
          {textes.map((t, i) => (
            <li key={t.path}>
              <span className="rp-pagevue__num">Texte {i + 1}</span>
              {t.simple ? (
                <textarea rows={Math.min(6, Math.max(2, Math.ceil(t.lisible.length / 70)))} value={edits[t.path] ?? t.brut} onChange={(e) => setEdits((x) => ({ ...x, [t.path]: e.target.value }))} />
              ) : (
                <p className="rp-pagevue__fige" title="Texte avec mise en forme : à modifier dans l'éditeur">
                  {t.lisible}
                </p>
              )}
            </li>
          ))}
        </ol>
        <details className="rp-pagevue__contenus" open={!textes.length}>
          <summary>Contenus préparés pour ce type de page{contenus ? ` (${Object.keys(contenus).length} sections)` : " : aucun"}</summary>
          {contenus ? (
            Object.entries(contenus).map(([sec, champs]) => (
              <div key={sec} className="rp-pagevue__contenu">
                <b>{sec}</b>
                {typeof champs === "object" && champs ? (
                  Object.entries(champs).map(([k, v]) => (
                    <p key={k}>
                      <span className="cat-muted">{k} : </span>
                      {typeof v === "string" ? v : JSON.stringify(v)}
                    </p>
                  ))
                ) : (
                  <p>{String(champs)}</p>
                )}
              </div>
            ))
          ) : (
            <p className="cat-muted">Rien de préparé pour ce type de page : onglet « Contenus préparés ».</p>
          )}
        </details>
      </div>
    </div>
  );
}

export function EspacePages({ project, pages, allPages = [], onGo, onChanged, onSave, onMessage, gestion = null }) {
  const [ou, setOuBrut] = useState({ niveau: "familles" });
  const sale = useRef(0); // corrections non enregistrées dans la page ouverte
  const setOu = (x) => {
    if (sale.current && !window.confirm(`${sale.current} correction(s) ne sont pas enregistrées. Les abandonner ?`)) return;
    sale.current = 0;
    setOuBrut(x);
  };
  const [ajout, setAjout] = useState(false); // formulaire « Ajouter une page » ouvert
  useEffect(() => setAjout(false), [ou.niveau, ou.type]); // on referme en changeant de niveau ou de famille
  const types = [...new Set([...FAMILLES_DE_BASE, ...pages.map((p) => p.info.pageType)])];
  const de = (ty) => pages.filter((p) => p.info.pageType === ty);
  const page = ou.niveau === "page" ? pages.find((p) => p.info.name === ou.name) : null;
  const ajouter = () => setAjout((x) => !x);
  return (
    <div className="rp-espace">
      <div className="rp-espace__fil" hidden={ou.niveau === "familles"}>
        <button type="button" className="cat-link" onClick={() => setOu({ niveau: "familles" })}>
          Mes pages
        </button>
        {ou.type && (
          <>
            {" / "}
            <button type="button" className="cat-link" onClick={() => setOu({ niveau: "famille", type: ou.type })}>
              {pageTypeById[ou.type]?.label ?? ou.type}
            </button>
          </>
        )}
        {page && <span> / {page.info.title ?? page.info.name}</span>}
      </div>
      {ou.niveau === "familles" && (
        <>
          <div className="rp-espace__tete">
            <div>
              <h2>Vos pages, famille par famille.</h2>
              <p className="cat-muted">{pages.length} page(s) dans ce projet. Ouvre une famille pour voir ses pages, puis une page pour relire et corriger ses textes.</p>
              {(() => {
                const l = pagesARelire(project, pages);
                if (!l.length) return null;
                return (
                  <div className="cat-av__alerte rp-relire">
                    Les avatars ont changé : {l.length} page(s) à relire. Rien n'a été réécrit.
                    <ul>
                      {l.map((x) => (
                        <li key={x.name}>
                          <button type="button" className="cat-link" onClick={() => setOu({ niveau: "page", name: x.name, type: pages.find((p) => p.info.name === x.name)?.info.pageType })}>{x.nom}</button> : {x.raisons.join(" ; ")}.{" "}
                          <button type="button" className="cat-btn cat-btn--ghost rp-relire__ok" onClick={() => onSave?.({ pagesRelues: { ...(project.pagesRelues ?? {}), [x.name]: new Date().toISOString() } })}>Relue</button>
                        </li>
                      ))}
                    </ul>
                    {l.length > 1 && (
                      <button type="button" className="cat-btn rp-relire__ok" onClick={() => window.confirm(`Marquer les ${l.length} pages comme relues ?`) && onSave?.({ pagesRelues: { ...(project.pagesRelues ?? {}), ...Object.fromEntries(l.map((x) => [x.name, new Date().toISOString()])) } })}>
                        Tout est relu
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
            <button type="button" className={ajout ? "cat-btn" : "cat-btn cat-btn--ghost"} onClick={ajouter} aria-expanded={ajout}>
              {ajout ? "Fermer l'ajout" : "Ajouter une page"}
            </button>
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo("contenus")}>
              Contenus préparés
            </button>
          </div>
          {ajout && <div className="rp-ajout">{gestion}</div>}
          <div className="rp-familles is-ligne">
            {types.map((ty) => (
              <section key={ty} className="cat-panel rp-famille">
                <h3>
                  {pageTypeById[ty]?.label ?? ty}
                  {de(ty).length > 0 && <span className="rp-famille__nb"> ({de(ty).length} page{de(ty).length > 1 ? "s" : ""})</span>}
                </h3>
                <button type="button" className="cat-btn" onClick={() => setOu({ niveau: "famille", type: ty })}>
                  Ouvrir la famille
                </button>
                <Telephone name={de(ty)[0]?.info.name} />
              </section>
            ))}
          </div>
        </>
      )}
      {ou.niveau === "famille" && (
        <FamillePages
          project={project}
          type={ou.type}
          pages={pages}
          allPages={allPages}
          onOpen={(name) => setOu({ niveau: "page", type: ou.type, name })}
          onSave={onSave}
          onMessage={onMessage}
          onChanged={onChanged}
          ajoutOuvert={ajout}
          onAjout={ajouter}
          ajout={gestion ? cloneElement(gestion, { key: `ajout-${ou.type}`, typeInitial: ou.type }) : null}
        />
      )}
      {page && <PageContenu key={page.info.name} project={project} page={page} pages={pages} onSale={(n) => (sale.current = n)} onRetour={() => setOu({ niveau: "familles" })} onOpen={(name) => setOu({ niveau: "page", type: pages.find((p) => p.info.name === name)?.info.pageType, name })} onChanged={onChanged} />}
      {ou.niveau === "page" && !page && <p className="cat-muted">Cette page n'existe plus.</p>}
    </div>
  );
}

// ---- Une famille de pages (lot 5, 2026-12-07) : mère, angles, variantes ----
// Reprend le fonctionnement existant : la mère d'un type est meresParType[type]
// (sinon l'angle marqué « mère ») ; la page d'un angle est une copie de la mère
// rattachée à l'angle (angle.page). Rien de nouveau dans les données.
function FamillePages({ project, type, pages, allPages, onOpen, onSave, onMessage, onChanged, ajout = null, ajoutOuvert = false, onAjout = null }) {
  const [busy, setBusy] = useState(null);
  const [rattache, setRattache] = useState({}); // page → angle choisi
  const liste = pages.filter((p) => p.info.pageType === type);
  const groupe = pageMenuGroups(pages.map((p) => p.info), project).find((g) => g.id === type);
  const mere = groupe?.items.find((i) => i.mere)?.name ?? null;
  const parAngle = declineParAngle(type);
  const angles = project.angles ?? [];
  const noms = pages.map((p) => p.info.name);
  const angleDe = (name) => angles.find((a) => a.page === name);
  const sansPage = angles.filter((a) => a.choisi && (!a.page || !noms.includes(a.page)));
  // Angles pas encore retenus (2026-12-10) : visibles sur demande, « Retenir » les
  // coche comme dans « Angles & campagne » (ils passent alors dans la liste du dessus).
  const nonRetenus = angles.filter((a) => !a.choisi && !(a.page && noms.includes(a.page)));
  const [voirAutres, setVoirAutres] = useState(false);
  const retenir = (a) =>
    agir(`ret-${a.id}`, async () => {
      await onSave({ angles: angles.map((x) => (x.id === a.id ? { ...x, choisi: true } : x)) }, true);
      onMessage?.({ text: `Angle « ${a.titre} » retenu : tu peux maintenant créer sa page.` });
    });
  const aRattacher = liste.filter((p) => p.info.name !== mere && !angleDe(p.info.name));
  const label = pageTypeById[type]?.label ?? type;
  async function agir(cle, f) {
    setBusy(cle);
    try {
      await f();
      onChanged?.();
    } catch (e) {
      onMessage?.({ error: true, text: e.message });
    } finally {
      setBusy(null);
    }
  }
  const definirMere = (name) =>
    agir(`mere-${name}`, async () => {
      await onSave({ meresParType: { ...(project.meresParType ?? {}), [type]: name } }, true);
      onMessage?.({ text: `Page mère « ${label} » : ${name}.` });
    });
  const creerPourAngle = (a) =>
    agir(`angle-${a.id}`, async () => {
      if (!mere) throw new Error("Définis d'abord la page mère de ce type : la page d'un angle en est une copie.");
      const name = uniquePageName(pageNameFor(project.id, type, a.titre), allPages);
      await createPage({ name, projet: project.id, produit: project.produit || project.nom, pageType: type, profil: a.titre, source: mere, pageAchat: pages.find((x) => x.info.name === mere)?.info.pageAchat ?? "", origine: { type: "page", source: mere } }, allPages);
      await onSave({ angles: angles.map((x) => (x.id === a.id ? { ...x, page: name, choisi: true, pageType: type } : x)) }, true);
      onMessage?.({ text: `Page de base créée pour l'angle « ${a.titre} » (copie de la page mère).` });
    });
  const rattacher = (p) =>
    agir(`rat-${p.info.name}`, async () => {
      const a = angles.find((x) => x.id === rattache[p.info.name]);
      if (!a) throw new Error("Choisis l'angle de cette page.");
      await onSave({ angles: angles.map((x) => (x.id === a.id ? { ...x, page: p.info.name, choisi: true, pageType: type } : x)) }, true);
      onMessage?.({ text: `« ${p.info.name} » est maintenant la page de l'angle « ${a.titre} ».` });
    });
  // Supprimer (2026-12-10) : la page part dans la corbeille du catalogue (restaurable).
  const supprimer = (p) => {
    const n = p.info.name;
    const details = [`« ${p.info.title ?? n} » du projet « ${project.nom} »`];
    const a = angleDe(n);
    if (n === mere) details.push("C'est la page mère de cette famille.");
    if (a) details.push(`Elle est la page de l'angle « ${a.titre} ».`);
    const achat = pages.filter((x) => x.info.pageAchat === n).map((x) => `• ${x.info.title ?? x.info.name}`);
    if (achat.length) details.push("Ces pages renvoient vers elle pour l'achat :", ...achat);
    if (!confirmDelete("cette page", details)) return;
    agir(`sup-${n}`, async () => {
      await trashItem("pages", n);
      onMessage?.({ text: `Page « ${p.info.title ?? n} » déplacée dans la corbeille.` });
    });
  };
  // Variantes (2026-12-10) : hors types par angle (landing, offre, advertorial),
  // pas de page mère : chaque page est « Variante N », la première étant la 1.
  const numeros = numerosVariantes(pages, project, type);
  const varianteDe = (name) => `Variante ${numeros.get(name) ?? 1}`;
  const dupliquer = (p) =>
    agir(`dup-${p.info.name}`, async () => {
      if (!parAngle) {
        const k = Math.max(0, ...numeros.values()) + 1;
        const base = p.info.name.replace(/-(copie|v\d+)(-\d+)?$/, "");
        const name = uniquePageName(`${base}-v${k}`, allPages);
        await createPage({ name, projet: project.id, produit: project.produit || project.nom, pageType: type, profil: `Variante ${k}`, source: p.info.name, pageAchat: p.info.pageAchat ?? "", origine: { type: "page", source: p.info.name } }, allPages);
        onMessage?.({ text: `Variante ${k} créée (copie de ${varianteDe(p.info.name)}).` });
        return;
      }
      const name = uniquePageName(`${p.info.name}-copie`, allPages);
      await createPage({ name, projet: project.id, produit: project.produit || project.nom, pageType: type, profil: p.info.profil ? `${p.info.profil} (copie)` : "Copie", source: p.info.name, pageAchat: p.info.pageAchat ?? "", origine: { type: "page", source: p.info.name } }, allPages);
      onMessage?.({ text: `Copie créée : ${name}. Elle n'est rattachée à aucun angle.` });
    });
  const carte = (p) => {
    const n = p.info.name;
    const a = angleDe(n);
    // Menu déroulant (2026-12-10) : ☰ en haut à gauche du téléphone ; un clic
    // sur une action le referme.
    const fermer = (e) => {
      const d = e.currentTarget.closest("details");
      if (d) d.open = false;
    };
    return (
      <section key={n} className={`cat-panel rp-famille rp-pagecarte rp-pagecarte--menu${n === mere ? " is-mere" : ""}`}>
        <div className="rp-pagecarte__tel">
          <Telephone name={n} />
          <details className="rp-pagemenu">
            <summary aria-label="Actions de la page" title="Actions de la page">☰</summary>
            <div className="rp-pagemenu__liste" onClick={fermer}>
                <button type="button" className="cat-btn" onClick={() => onOpen(n)}>
                  Ouvrir ici
                </button>
                <a className="cat-btn cat-btn--ghost" href={`/?page=${encodeURIComponent(n)}`}>
                  Éditeur ↗
                </a>
                <a className="cat-btn cat-btn--ghost" href={`/?page=${encodeURIComponent(n)}&remplir=claude`} title="Ouvre la page dans l'éditeur avec « Écrire la page » déjà ouvert">
                  ✍️ Écrire la page
                </a>
                <button type="button" className="cat-btn cat-btn--ghost" disabled={busy != null} onClick={() => dupliquer(p)}>
                  {busy === `dup-${n}` ? "Copie…" : "Dupliquer"}
                </button>
              {parAngle && n !== mere && (
                <button type="button" className="cat-link" disabled={busy != null} onClick={() => definirMere(n)}>
                  Définir comme page mère
                </button>
              )}
              <button type="button" className="cat-btn cat-btn--ghost rp-pagemenu__sup" disabled={busy != null} onClick={() => supprimer(p)}>
                {busy === `sup-${n}` ? "Suppression…" : "Supprimer"}
              </button>
            </div>
          </details>
        </div>
        {/* Badge : page mère (types par angle) ou page d'angle ; ailleurs, des variantes numérotées. */}
        {((n === mere && parAngle) || a) && <span className={`cat-badge rp-etat ${n === mere ? "is-prérempli" : "is-accepté"}`}>{n === mere ? "Page mère" : "Page d'angle"}</span>}
        {parAngle ? (a?.titre || n !== mere) && <h3>{a?.titre ?? roleDe(p.info, project)}</h3> : <h3>{varianteDe(n)}{a?.titre ? ` · ${a.titre}` : ""}</h3>}
        <span className="rp-compte">{n}</span>
      </section>
    );
  };
  const ordonnees = [...liste].sort((x, y) => (x.info.name === mere ? -1 : y.info.name === mere ? 1 : 0));
  return (
    <>
      <div className="rp-famtete">
        <h2 className="rp-espace__titre">{label}</h2>
        {ajout && (
          <button type="button" className={ajoutOuvert ? "cat-btn" : "cat-btn cat-btn--ghost"} onClick={onAjout} aria-expanded={ajoutOuvert}>
            {ajoutOuvert ? "Fermer l'ajout" : `Ajouter une page « ${label} »`}
          </button>
        )}
      </div>
      <p className="cat-muted">
        {pageTypeById[type]?.hint}{" "}
        {parAngle
          ? "La page mère porte la structure commune ; la page de chaque angle en est une copie, adaptée à cet angle."
          : "Pas de page mère ici : chaque page est une variante (Variante 1, 2…). « Dupliquer » dans le menu ☰ crée la suivante."}
      </p>
      {ajoutOuvert && ajout && <div className="rp-ajout">{ajout}</div>}
      {parAngle && !mere && liste.length > 0 && (
        <p className="rp-info">Pas encore de page mère pour ce type : choisis-en une avec « Définir comme page mère » sous la page qui servira de base.</p>
      )}
      <div className="rp-familles">
        {ordonnees.map(carte)}
        {!liste.length && <p className="cat-muted">Aucune page dans cette famille. Ajoute-la depuis « Mes pages » → « Ajouter une page ».</p>}
      </div>
      {parAngle && (
        <section className="cat-panel rp-carte">
          <h2>Angles de vente</h2>
          {!sansPage.length && <p className="cat-muted">Tous les angles retenus ont leur page.</p>}
          {sansPage.length > 0 && <p className="cat-muted">{sansPage.length} angle(s) retenu(s) sans page. « Créer sa page de base » copie la page mère et la rattache à l'angle.</p>}
          {sansPage.map((a) => (
            <div key={a.id} className="rp-ligne">
              <div>
                <b>{a.titre}</b>
                <span>{[a.avatar, a.douleur].filter(Boolean).join(" · ").slice(0, 160)}</span>
              </div>
              <button type="button" className="cat-btn cat-btn--ghost" disabled={busy != null || !mere} title={mere ? "" : "Définis d'abord la page mère"} onClick={() => creerPourAngle(a)}>
                {busy === `angle-${a.id}` ? "Création…" : "Créer sa page de base"}
              </button>
            </div>
          ))}
          {nonRetenus.length > 0 && (
            <button type="button" className="cat-link rp-autres-angles" onClick={() => setVoirAutres((v) => !v)} aria-expanded={voirAutres}>
              {voirAutres ? "Masquer les angles non retenus" : `Voir les ${nonRetenus.length} autres angle${nonRetenus.length > 1 ? "s" : ""} (non retenus)`}
            </button>
          )}
          {voirAutres &&
            nonRetenus.map((a) => (
              <div key={a.id} className="rp-ligne is-non-retenu">
                <div>
                  <b>{a.titre}</b>
                  <span>{[a.avatar, a.douleur].filter(Boolean).join(" · ").slice(0, 160) || "Pas encore retenu"}</span>
                </div>
                <button type="button" className="cat-btn cat-btn--ghost" disabled={busy != null} onClick={() => retenir(a)}>
                  {busy === `ret-${a.id}` ? "…" : "Retenir"}
                </button>
              </div>
            ))}
          {aRattacher.length > 0 && (
            <>
              <h3 className="rp-carte__sous">
                {aRattacher.length} page{aRattacher.length > 1 ? "s" : ""} à rattacher à un angle
              </h3>
              {aRattacher.map((p) => (
                <div key={p.info.name} className="rp-ligne">
                  <div>
                    <b>{p.info.profil || p.info.name}</b>
                    <span>Page existante, angle à préciser · {p.info.name}</span>
                  </div>
                  <select value={rattache[p.info.name] ?? ""} onChange={(e) => setRattache((x) => ({ ...x, [p.info.name]: e.target.value }))} aria-label="Angle de cette page">
                    <option value="">Choisir l'angle…</option>
                    {sansPage.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.titre}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="cat-btn cat-btn--ghost" disabled={busy != null || !rattache[p.info.name]} onClick={() => rattacher(p)}>
                    Rattacher
                  </button>
                </div>
              ))}
            </>
          )}
          <p className="cat-muted">Pour ajouter un angle : écran « Angles & campagne ».</p>
        </section>
      )}
    </>
  );
}
