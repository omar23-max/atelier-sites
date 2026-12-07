// Refonte de la partie Projet, lot 2 (2026-12-07) : navigation « UX · espaces
// regroupés » de la maquette retenue. Menu à gauche Piloter / Préparer /
// Produire / Livrer, Vue d'ensemble et Décisions IA. Les écrans eux-mêmes ne
// changent pas : chaque entrée ouvre l'étape existante (mêmes identifiants
// ?etape=…). Actif avec le nouvel habillage ; ?v=ancien revient à l'ancien menu.
import { useState } from "react";
import { etatsEtapes } from "./Fondations.jsx";
import { CoutsPanneau } from "./Couts.jsx";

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

const ICONE = { done: "✓", doing: "◐", todo: "○", none: "" };

// Le champ visé par une proposition d'agent → l'étape où on la relit.
export function etapeDuChamp(champ = "") {
  const [zone, k] = champ.includes(".") ? champ.split(".") : ["reponses", champ];
  if (zone === "brief") return "angles";
  if (zone === "offre" || zone === "message" || champ === "offreFiche") return "message";
  if (zone === "resultats" || /^collecte|^preuves|^liensRecherche/.test(k)) return "recherche";
  return "produit";
}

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

// Menu à gauche, comme le modèle : titres de rubrique en majuscules, en gras
// soulignés, liens resserrés, compteur sur Décisions IA. L'état de chaque
// étape reste dans l'infobulle (et dans la Vue d'ensemble).
export function ProjetMenuUX({ project, pages, current, onGo }) {
  const { st } = etatsEtapes(project, pages);
  const nbProposees = (project.fondations?.reponses?.brouillonsAgents ?? []).filter((b) => b.statut === "proposé").length;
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
            {items.map((m) => {
              const ici = m.groupe ? m.groupe.includes(current) : current === m.id;
              const detail = detailDe(m);
              return (
                <button key={m.id} type="button" className="rp-navbutton" aria-current={ici ? "page" : undefined} onClick={() => onGo(m.id)} title={detail ? `${m.label} : ${detail}` : m.label}>
                  <span>{m.label}</span>
                  {m.id === "decisions" && nbProposees > 0 && <i className="rp-count">{nbProposees}</i>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}

// Nom lisible d'une étape (titre de l'écran).
export function nomEtape(id) {
  if (PAGES_TEXTES.includes(id)) return "Pages & textes";
  return { produit: "Produit et faisabilité", recherche: "Clients et preuves", message: "Offre et message", angles: "Angles et campagne", marque: "Marque et design" }[id] ?? UX_NAV.flatMap(([, l]) => l).find((m) => m.id === id)?.label ?? id;
}

// Bande fine du projet : nom à gauche, outils permanents à droite.
export function BandeProjet({ project, onBack, onGo }) {
  const [ouvert, setOuvert] = useState(null); // "depenses" | "fichiers"
  const chef = () => {
    onGo("produit");
    setTimeout(() => document.querySelector(".rp-barre-ia [data-ia=chef]")?.click(), 300);
  };
  const rep = project.fondations?.reponses ?? {};
  const rapports = rep.rapportsAgents ?? [];
  const sources = project.dossier?.sources ?? [];
  const lien = (r, dl) => (r.projet ? `/api/preparer/${r.projet}/rapport/${r.fichier}` : `/api/candidats/rapport/${r.candidat}/${r.fichier}`) + (dl ? "?telecharger" : "");
  return (
    <div className="rp-bande">
      <button type="button" className="rp-bande__retour" onClick={onBack} title="Tous les projets">
        ←
      </button>
      <b className="rp-bande__nom">{project.nom}</b>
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
  const court = project.marque?.nom || project.nom?.split(/\s+/)[0] || "Projet";
  return (
    <div className="rp-titre">
      <div>
        <p className="rp-crumb">{court} / Espace de travail</p>
        <h1>{nomEtape(current)}</h1>
      </div>
      <span className={`rp-fdbadge is-${fd}`}>Fondations · {fd}</span>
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

// ---- Vue d'ensemble : où en est le projet, et un clic pour y aller ----
export function VueEnsemble({ project, pages, onGo }) {
  const { st, prochaine, fd } = etatsEtapes(project, pages);
  const angles = (project.angles ?? []).filter((a) => a.choisi).length;
  const meca = (project.fondations?.mecanismes ?? []).length;
  const props = project.fondations?.reponses?.brouillonsAgents ?? [];
  const aRelire = props.filter((b) => b.statut === "proposé").length;
  const libelle = (id) => UX_NAV.flatMap(([, l]) => l).find((m) => m.id === id || m.groupe?.includes(id))?.label ?? id;
  const statutFd = fd === "validée" ? "validées" : fd === "modifiée" ? "à revalider" : fd === "demandée" ? "envoyées à Claude" : "brouillon";
  return (
    <div className="rp-resume">

      <p className="cat-muted">Où en est le projet. Clique sur une étape pour l'ouvrir.</p>
      <div className="rp-chiffres">
        <div><strong>{pages.length}</strong><span>page(s)</span></div>
        <div><strong>{angles} / {(project.angles ?? []).length}</strong><span>angles retenus</span></div>
        <div><strong>{meca}</strong><span>piste(s) de mécanisme</span></div>
        <div><strong>{aRelire}</strong><span>proposition(s) de l'IA à relire</span></div>
        <div><strong className="rp-chiffres__mot">{statutFd}</strong><span>Fondations</span></div>
      </div>
      {prochaine && (
        <div className="cat-panel rp-prochaine">
          <span className="cat-muted">Prochaine étape</span>
          <b>{libelle(prochaine.id)}</b>
          <span className="cat-muted">{st[prochaine.id]?.[1]}</span>
          <button type="button" className="cat-btn" onClick={() => onGo(prochaine.id)}>
            Ouvrir
          </button>
        </div>
      )}
      <div className="rp-resume__groupes">
        {UX_NAV.filter(([t]) => t !== "Piloter").map(([titre, items]) => (
          <section key={titre} className="cat-panel">
            <h3>{titre}</h3>
            <ul className="rp-resume__liste">
              {items.flatMap((m) => (m.groupe ? m.groupe.map((id) => ({ id, label: { pages: "Pages", textes: "Textes", contenus: "Contenus préparés" }[id] })) : [m])).map((m) => {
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
          </section>
        ))}
      </div>
    </div>
  );
}

// ---- Décisions IA : toutes les propositions des agents, au même endroit ----
// Lecture et tri ; on accepte ou rejette dans l'étape concernée (bouton
// « Ouvrir l'étape »), là où le champ est visible. Rien n'est modifié ici.
const ETATS = ["proposé", "prérempli", "accepté", "rejeté", "tous"];
export function DecisionsIA({ project, onGo }) {
  const props = project.fondations?.reponses?.brouillonsAgents ?? [];
  const etatDe = (b) => (b.statut === "proposé" && b.auto ? "prérempli" : b.statut ?? "proposé");
  const nb = Object.fromEntries(ETATS.map((e) => [e, e === "tous" ? props.length : props.filter((b) => etatDe(b) === e).length]));
  const [filtre, setFiltre] = useState(() => (nb["proposé"] ? "proposé" : nb["prérempli"] ? "prérempli" : "tous"));
  const l = props.filter((b) => filtre === "tous" || etatDe(b) === filtre);
  const libelle = (id) => UX_NAV.flatMap(([, x]) => x).find((m) => m.id === id)?.label ?? id;
  return (
    <div className="rp-decisions">

      <p className="cat-muted">
        Toutes les propositions des agents pour ce projet. Une proposition n'est jamais une preuve : tu la lis, puis tu l'acceptes ou la rejettes dans
        l'étape concernée, où le champ est visible.
      </p>
      <div className="rp-onglets" role="tablist" aria-label="État des propositions">
        {ETATS.map((e) => (
          <button key={e} type="button" role="tab" aria-selected={filtre === e} className={filtre === e ? "is-active" : ""} onClick={() => setFiltre(e)}>
            {e} <span className="rp-compte">{nb[e]}</span>
          </button>
        ))}
      </div>
      {!l.length && <p className="cat-muted">Aucune proposition dans cet état.</p>}
      <ul className="rp-decisions__liste">
        {l.map((b) => {
          const etape = etapeDuChamp(b.champ);
          return (
            <li key={b.id} className="cat-panel">
              <div className="rp-decisions__tete">
                <span className={`cat-badge rp-etat is-${etatDe(b)}`}>{etatDe(b)}</span>
                <b>{b.champ}</b>
                <span className="cat-muted">
                  {b.agent ?? "agent"}
                  {b.le ? ` · ${new Date(b.le).toLocaleDateString("fr-CA", { dateStyle: "medium" })}` : ""}
                </span>
                <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onGo(etape)}>
                  Ouvrir l'étape · {libelle(etape)}
                </button>
              </div>
              <p className="rp-decisions__texte">{b.texte}</p>
              {b.ajoute && String(b.ajoute).trim() !== String(b.texte).trim() && (
                <details>
                  <summary>Texte repris dans le champ</summary>
                  <p className="rp-decisions__texte">{b.ajoute}</p>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
