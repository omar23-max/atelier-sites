// Refonte de la partie Projet, lot 2 (2026-12-07) : navigation « UX · espaces
// regroupés » de la maquette retenue. Menu à gauche Piloter / Préparer /
// Produire / Livrer, Vue d'ensemble et Décisions IA. Les écrans eux-mêmes ne
// changent pas : chaque entrée ouvre l'étape existante (mêmes identifiants
// ?etape=…). Actif avec le nouvel habillage ; ?v=ancien revient à l'ancien menu.
import { useState } from "react";
import { etatsEtapes } from "./Fondations.jsx";
import { CoutsPanneau } from "./Couts.jsx";
import { pageTypeById } from "../engine/page-types.js";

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
  return { produit: "Produit et faisabilité", recherche: "Clients et preuves", message: "Offre et message", angles: "Angles et campagne", marque: "Marque et design" }[id] ?? UX_NAV.flatMap(([, l]) => l).find((m) => m.id === id)?.label ?? id;
}

// Bande fine du projet : nom à gauche, outils permanents à droite.
export function BandeProjet({ project, onBack, onGo }) {
  const [ouvert, setOuvert] = useState(null); // "depenses" | "fichiers"
  const chef = () => ouvrirChef(onGo);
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
  const court = project.nom?.split(/\s+/)[0] || "Projet";
  return (
    <div className="rp-titre">
      <div>
        <p className="rp-crumb">{court} / Espace de travail</p>
        <h1>{{ resume: `${court}, du dossier aux pages.`, decisions: "Propositions et validations IA", images: `Médias ${court}`, publication: "Exports HTML" }[current] ?? nomEtape(current)}</h1>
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

// ---- Vue d'ensemble (lot 3, comme le modèle) : reprendre le projet, les
// 4 étapes de travail, lancer l'IA. Chaque ligne ouvre l'écran concerné.
const ETAPES_TRAVAIL = [
  ["1 · Valider", "Produit, clients, faits et preuves", "produit", ["produit", "recherche"]],
  ["2 · Décider", "Offre, mécanisme, message, angles, marque", "message", ["message", "angles", "marque"]],
  ["3 · Produire", "Contenus, textes, médias et publicités", "pages", ["contenus", "textes", "pages", "images", "publicites"]],
  ["4 · Exporter", "Contrôle et téléchargement HTML", "publication", ["publication"]],
];
const ICONE = { done: "✓", doing: "◐", todo: "○", none: "" };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
export function ouvrirChef(onGo) {
  onGo("produit");
  setTimeout(() => document.querySelector(".rp-barre-ia [data-ia=chef]")?.click(), 300);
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
  const validation = () => {
    onGo("produit");
    setTimeout(() => document.querySelector(".cat-fd__bar")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  };
  return (
    <div className="rp-resume">
      <section className="cat-panel rp-carte">
        <h2>Reprendre le projet</h2>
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
          {ETAPES_TRAVAIL.map(([n, t, id, ids]) => (
            <button key={n} type="button" onClick={() => onGo(id)}>
              <span>{n}</span>
              <b>{t}</b>
              <small>{ids.map((i) => st[i]?.[1]).filter(Boolean).slice(0, 2).join(" · ")}</small>
            </button>
          ))}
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
export const ONGLETS_FD = {
  produit: [
    ["produit", "Produit"],
    ["client", "Client"],
    ["probleme", "Problème"],
    ["dossier", "Dossier produit"],
    ["concurrents", "Images & vidéos concurrentes"],
    ["marge", "Marge"],
  ],
  angles: [
    ["angles", "Les angles"],
    ["brief", "Brief de campagne"],
  ],
  message: [
    ["offre", "Offre commerciale"],
    ["vente", "Texte de vente"],
    ["mecanismes", "5 mécanismes"],
    ["message", "Message central"],
  ],
};
export function OngletsFd({ liste, actif, onChange }) {
  return (
    <div className="rp-sousonglets" role="tablist">
      {liste.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={actif === id} className={actif === id ? "is-active" : ""} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}
