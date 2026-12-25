import { fichePrincipale } from "./SuiviFiche.jsx";
import { phraseAjouts } from "../engine/suivi-fiche.js";
import { Fragment, cloneElement, createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anglesProgress } from "./Angles.jsx";
import { TYPES_CONTENU, FICHES, blueprintOf, contenuProgress } from "../engine/page-blueprints.js";
import { pageTypeById } from "../engine/page-types.js";
import { figuresIn, unitOf } from "../engine/fidelite.js";
import { empreinte, manquesFondations, merge3, partiesEmpreinte, partiesModifiees, PARTIES_A_RELIRE, realText, same, statutFondations, withIds } from "../engine/fondations-etat.js";
import { OffreFiche } from "./OffreFiche.jsx";
import { controlesFiche } from "../engine/offre-fiche.js";
import { BriefCampagne, Mecanismes } from "./DecisionsMessage.jsx";
import { CoutsPanneau } from "./Couts.jsx";
import { RegistreFaits } from "./Registre.jsx";
import { ceQuilManque } from "../engine/dossier-produit.js";
import { EtatIA, IAContexte } from "./EtatIA.jsx";
import { ONGLETS_FD } from "../engine/onglets-fd.js";
import { lieuDuChamp } from "../engine/lieu-champ.js";
import { OU_EST, couvertesOffre } from "../engine/offre-unique.js";
import { CHOIX_BRIEF_AUTO, aValider, fusionVides, validerSelection } from "../engine/remplissage-auto.js";
import { candidatsAvatars, cleAvatar, doublonsEvidents, memeAvatar } from "../engine/avatars-projet.js";
import { trouveIci } from "../engine/recherche-lieux.js";
import { Groupes } from "./RechercheLieu.jsx";

// Fondations d'un projet (phase 0, une seule fois par produit) : un
// questionnaire de faits que seul l'utilisateur connaît (surtout des cases),
// puis « Compléter avec Claude » crée une demande : Claude fait la recherche
// client, l'offre et les objections avec les skills (docs/TRAITER-DEMANDES.md,
// type « fondations ») et range ses résultats dans fondations.resultats.
// L'utilisateur relit et valide. Les prix, packs, garantie et bonus sont ceux
// du formulaire Offre (project.offre), affiché en partie 5 : une seule source.
//
// projets/<id>.json :
//   fondations: { reponses: {…}, statut: "brouillon" | "demandée" | "validée",
//                 demandeLe, valideLe, resultats: { avatars, douleurs, mots,
//                 objections, promesse, angles, notes },
//                 message: { promesse, mecanisme, preuves: [3], objections:
//                   [{ objection, reponse } ×3] },
//                 contenus: { <type de page>: { <section>: { <champ>: "…" } } } }
//
// « Contenu par type de page » (2026-11-10) : pour chaque type (advertorial,
// listicle, comparatif, landing, offre, produit, accueil), ce que chaque section
// doit dire pour CE projet. La liste des sections et des champs vient de
// src/engine/page-blueprints.js (la même liste que le Page Score).
//
// « Message central » (2026-11-07) : le discours unique du projet, que toutes
// les pages reprennent (promesse, mécanisme, 3 preuves fortes, 3 objections
// principales avec leur réponse). Claude le prépare avec les résultats ;
// l'utilisateur le corrige ici. Rappelé en haut de l'onglet Angles.

const CHOIX = {
  genre: ["Femmes", "Hommes", "Les deux"],
  ages: ["18-24", "25-34", "35-44", "45-54", "55-64", "65+"],
  pays: ["Québec", "Canada", "États-Unis", "France", "Europe", "Autre"],
  essaye: ["Produits de marque", "Produits de pharmacie", "Remèdes maison", "Soins chez un pro", "Médicaments", "Rien encore"],
  ton: ["Chaleureux", "Scientifique", "Luxe", "Direct", "Drôle", "Rassurant"],
};

// Preuves : on ne peut écrire que ce qui existe (règle de l'atelier). Chaque
// case cochée a un champ pour le détail (combien, où, laquelle).
const PREUVES = [
  ["avis", "Avis clients", "combien, où (Shopify, Amazon, Trustpilot…)"],
  ["etude", "Étude ou test clinique", "laquelle, résultat"],
  ["garantie", "Garantie satisfait ou remboursé", "durée"],
  ["certification", "Certification / label", "lesquels (bio, vegan, made in…)"],
  ["avantApres", "Photos avant / après", "combien, autorisées ?"],
  ["video", "Témoignages vidéo", "combien"],
  ["presse", "Presse, médias", "lesquels"],
  ["expert", "Avis d'un expert, médecin", "qui"],
  ["ventes", "Chiffres de ventes", "ex. 50 000 pots vendus"],
];

const TEXTES = {
  produit: [
    ["role", "Ce que fait le produit, en une phrase", "ex. Une crème qui raffermit la peau du visage et du cou en 4 semaines", 2],
    ["usage", "Comment on l'utilise", "ex. Matin et soir, sur peau propre", 2],
    ["lien", "Lien de ton produit ou du fournisseur", "https://… (ta page produit, ou la fiche de ton fournisseur ; pas un concurrent)", 1],
  ],
  clients: [["qui", "Qui sont-ils, en quelques mots", "ex. Femmes actives 50+, qui voient leur visage s'affaisser", 2]],
  probleme: [
    ["douleur", "Le problème principal qu'il règle", "ex. Peau qui se relâche, rides du cou", 2],
    ["echec", "Pourquoi ce qu'ils ont essayé n'a pas marché", "ex. Les crèmes chères ne changent rien, le botox fait peur", 2],
  ],
  // Deux blocs de la recherche psychographique de Jeffrey (2026-11-10) : la
  // matière des mécanismes uniques et des accroches « découverte ». Facultatif.
  recherche: [
    ["curiosite", "Curiosité : quelqu'un a-t-il déjà réglé ce problème d'une façon inhabituelle ? Une solution ancienne, oubliée ?", "ex. Avant 1960, les esthéticiennes utilisaient… ; au Japon, on fait…", 3],
    ["aggravation", "Ce qui a aggravé le problème : était-il moins fréquent avant ? Quelles causes extérieures les clients accusent-ils ?", "ex. Les écrans (tête penchée), le soleil, l'industrie qui vend des crèmes trop diluées", 3],
  ],
  concurrents: [["sites", "Concurrents (un lien par ligne)", "https://…", 3]],
  // Ce que l'utilisateur a trouvé lui-même : la matière la plus précieuse
  // (vrais mots des clients). Claude la lit en premier.
  // Un champ par source (Amazon et Reddit refusent les agents IA : ces avis
  // viennent de l'utilisateur). Claude les lit en premier.
  collecte: [
    ["collecteAmazon", "Avis Amazon (le produit et ses concurrents, toutes les étoiles), copiés en anglais sur amazon.com", "Concurrent X — 2 étoiles :\n« … »\n\nConcurrent Y — 5 étoiles :\n« … »", 8],
    ["collecteAmazonContenu", "Contenu Amazon (caractéristiques, points clés et description des produits trouvés)", "Produit X — titre :\n• point clé…\n• point clé…\nCaractéristiques : matière, taille, contenu du paquet…", 6],
    ["collecteReddit", "Reddit (fils, commentaires)", "r/… — titre du fil :\n« … »", 6],
    ["collecteSocial", "Instagram, TikTok, Facebook (commentaires sous les posts et les pubs)", "TikTok @marque — commentaire :\n« … »", 6],
    ["collecteAutres", "Autres : pubs gagnantes, boutiques concurrentes, WinningHunter, forums…", "Pub Facebook de X : accroche « … », 1 200 commentaires\nBoutique Y : 39 $, 3 packs", 5],
    ["liensRecherche", "Liens à fouiller (un par ligne)", "https://www.amazon.com/…\nhttps://www.reddit.com/r/…", 3],
  ],
};

// Nom lisible d'un champ en conflit (« reponses.usage » → « Comment on l'utilise »).
const OFFRE_NOMS = { promesse: "Offre : promesse", cible: "Offre : client visé", prix: "Offre : prix", packs: "Offre : packs", garantie: "Offre : garantie", bonus: "Offre : bonus", urgence: "Offre : urgence", angles: "Offre : angles", objections: "Offre : objections" };
function nomDuChamp(path) {
  const [zone, key, ...rest] = String(path).split(".");
  if (zone === "reponses") {
    for (const list of Object.values(TEXTES)) for (const [k, l] of list) if (k === key) return l;
    if (key === "avatarsListe") return "Les avatars du projet";
    if (key === "interdits") return "Affirmations interdites";
    if (key === "preuves") return `Preuve : ${rest[0] ?? ""}`.trim();
    return `Questionnaire : ${key}`;
  }
  if (zone === "offre") return OFFRE_NOMS[key] ?? `Offre : ${key}`;
  if (zone === "message") return `Message central : ${key ?? ""}`.trim();
  if (zone === "contenus") return `Carte ${key ?? ""}${rest[0] ? ` · ${rest[0]}` : ""}`;
  if (zone.startsWith("faits")) return "Un fait chiffré";
  if (zone.startsWith("offreFiche")) return "Fiche d'offre";
  if (zone.startsWith("mecanismes")) return "Une piste de mécanisme";
  if (zone.startsWith("mecanismeChoisi")) return "Le mécanisme choisi";
  if (zone.startsWith("brief")) return "Brief de campagne";
  return path;
}

// Ce que contient un brouillon pas encore enregistré, en mots simples.
function resumeBrouillon(base, local) {
  const out = [];
  const avant = new Map((base.fondations.reponses?.brouillonsAgents ?? []).map((b) => [b.id, b.statut]));
  const faits = (local.fondations.reponses?.brouillonsAgents ?? []).filter((b) => avant.has(b.id) && avant.get(b.id) !== b.statut);
  const v = faits.filter((b) => b.statut === "accepté").length;
  const autres = faits.length - v;
  if (v) out.push(`${v} texte${v > 1 ? "s" : ""} validé${v > 1 ? "s" : ""}`);
  if (autres) out.push(`${autres} autre${autres > 1 ? "s" : ""} choix sur les textes de l'IA`);
  const noms = new Set();
  const compare = (zone, a, b) => {
    for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) if (!/^(brouillonsAgents|rapportsAgents)$/.test(k) && !same(a?.[k], b?.[k])) noms.add(nomDuChamp(`${zone}.${k}`));
  };
  for (const z of ["reponses", "message", "contenus", "brief"]) compare(z, base.fondations[z], local.fondations[z]);
  compare("offre", base.offre, local.offre);
  for (const z of ["faits", "mecanismes", "mecanismeChoisi"]) if (!same(base.fondations[z], local.fondations[z])) noms.add(nomDuChamp(z));
  if (!same(base.offreFiche, local.offreFiche)) noms.add(nomDuChamp("offreFiche"));
  const l = [...noms];
  if (l.length) out.push(`texte modifié : ${l.slice(0, 5).join(", ")}${l.length > 5 ? ` et ${l.length - 5} autre(s)` : ""}`);
  return out;
}

function Cases({ options, value = [], onChange }) {
  return (
    <div className="cat-fd__cases">
      {options.map((o) => (
        <label key={o} className={value.includes(o) ? "is-on" : ""}>
          <input type="checkbox" checked={value.includes(o)} onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))} />
          {o}
        </label>
      ))}
    </div>
  );
}

// Cases et blocs encore vides qui bloquent la validation : en rouge dans la page (2026-12-24).
const ManquesContexte = createContext(new Set());
function Champ({ label, placeholder, rows, value, onChange, cle = null }) {
  const manque = useContext(ManquesContexte).has(cle);
  return (
    <label className={`cat-field${manque ? " is-manquant" : ""}`}>
      <span>{label}</span>
      {rows > 1 ? (
        <textarea rows={rows} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : (
        <input value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      )}
    </label>
  );
}

// Contenu par type de page : une carte par type, repliée sauf pour les types
// que le projet utilise déjà. Chaque section de la carte : pourquoi elle est là
// (la raison du Page Score), puis les champs à remplir pour ce projet.
function ContenusEditor({ value, onChange, pages = [] }) {
  const used = {};
  for (const p of pages) {
    const t = p.info?.pageType;
    if (t) used[t] = (used[t] ?? 0) + 1;
  }
  const set = (type, key, k, v) => onChange({ ...value, [type]: { ...value[type], [key]: { ...value[type]?.[key], [k]: v } } });
  return (
    <div className="cat-fd__types">
      {TYPES_CONTENU.map((type) => {
        const fiche = FICHES[type];
        const sections = blueprintOf(type);
        const { done, total, manques } = contenuProgress(value, type);
        const info = pageTypeById[type];
        return (
          <details key={type} className="cat-fd__type" open={used[type] ? true : undefined}>
            <summary>
              <b>{info?.label ?? type}</b>
              <span className="cat-muted">{fiche.famille}</span>
              {used[type] ? <span className="cat-badge cat-badge--blue">{used[type]} page(s) dans ce projet</span> : null}
              <span className={`cat-fd__count${done === total && total ? " is-done" : ""}`} title="Prêts = vrai texte ; les champs [MANQUE] ne comptent pas">
                {done} / {total} prêts{manques ? ` · ${manques} [MANQUE]` : ""}
              </span>
            </summary>
            <div className="cat-fd__fiche">
              <p>
                <b>Pour qui :</b> {fiche.trafic}
              </p>
              <p>
                <b>Sa mission :</b> {fiche.mission}
              </p>
              <ul>
                {fiche.regles.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              {info?.parAngle ? (
                <p className="cat-muted">
                  Une page par angle : remplis ici la version de base. Les sections marquées « Angle » seront réécrites pour chaque angle (onglet
                  Angles) ; celles marquées « Socle » restent les mêmes sur toutes les pages.
                </p>
              ) : null}
            </div>
            <ol className="cat-fd__sections">
              {sections.map((s) => (
                <li key={s.key}>
                  <div className="cat-fd__sechead">
                    <strong>{s.label}</strong>
                    {info?.parAngle ? <span className={`cat-badge ${s.zone === "angle" ? "cat-badge--amber" : "cat-badge--grey"}`}>{s.zone === "angle" ? "Angle" : "Socle"}</span> : null}
                  </div>
                  <p className="cat-muted">{s.why}</p>
                  {s.champs.map((ch) => (
                    <label key={ch.k} className="cat-field">
                      <span>{ch.label}</span>
                      {ch.rows > 1 ? (
                        <textarea rows={ch.rows} value={value[type]?.[s.key]?.[ch.k] ?? ""} onChange={(e) => set(type, s.key, ch.k, e.target.value)} />
                      ) : (
                        <input value={value[type]?.[s.key]?.[ch.k] ?? ""} onChange={(e) => set(type, s.key, ch.k, e.target.value)} />
                      )}
                      {ch.hint ? <small className="cat-fd__hint">{ch.hint}</small> : null}
                    </label>
                  ))}
                  {!s.champs.length ? <p className="cat-fd__hint">Pas de texte à préparer : la section vient du catalogue.</p> : null}
                </li>
              ))}
            </ol>
          </details>
        );
      })}
    </div>
  );
}

// Message central : toujours 3 preuves et 3 objections (cases vides au besoin).
export function normalizeMessage(m) {
  // Projet neuf : pas encore de message central (null ou absent).
  m = m ?? {};
  const preuves = [...(m.preuves ?? [])];
  const objections = [...(m.objections ?? [])].map((o) => (typeof o === "string" ? { objection: o, reponse: "" } : { objection: o?.objection ?? "", reponse: o?.reponse ?? "" }));
  while (preuves.length < 3) preuves.push("");
  while (objections.length < 3) objections.push({ objection: "", reponse: "" });
  // Variantes de la promesse (2026-11-26) : réserve d'accroches à tester, pas la promesse officielle.
  const variantes = (Array.isArray(m.variantes) ? m.variantes : String(m.variantes ?? "").split("\n")).map((x) => String(x ?? ""));
  return { promesse: m.promesse ?? "", variantes, mecanisme: m.mecanisme ?? "", preuves: preuves.slice(0, 3), objections: objections.slice(0, 3) };
}

// Prêt seulement avec une vraie promesse et un vrai mécanisme : des
// marqueurs [MANQUE] / [À VALIDER] ne suffisent pas (audit F06, 2026-11-17).
export function messageFilled(project) {
  const m = project.fondations?.message;
  return Boolean(realText(m?.promesse) && (realText(m?.mecanisme) || project.fondations?.mecanismeChoisi?.aucun));
}

const normTxt = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
// Preuves que le message central peut citer (2026-11-26) : cochées en 4 avec leur
// détail, faits approuvés, garantie de la fiche d'offre. Le message les choisit ici.
// Mots qui reconnaissent chaque type de preuve cochée dans une phrase libre.
const MOTS_PREUVE = { avis: /\bavis\b|review/i, etude: /étude|test clinique|essai/i, garantie: /garanti/i, certification: /certifi|label/i, avantApres: /avant|après/i, video: /vid[ée]o|témoign/i, presse: /presse|média|journal/i, expert: /expert|médecin|docteur|\bdr\b/i, ventes: /vendu|ventes|clients/i };
function motsDuRegistre(rep, faits, fiche) {
  const out = Object.entries(MOTS_PREUVE).filter(([k]) => rep?.preuves?.[k]?.oui).map(([, re]) => re);
  if (fiche?.garantie?.duree) out.push(MOTS_PREUVE.garantie);
  for (const x of faits ?? []) if (x?.etat === "valide" && x.valeur != null) out.push(new RegExp(String(x.valeur).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  return out;
}
function preuvesDuRegistre(rep, faits, fiche) {
  const out = [];
  for (const [k, label] of PREUVES) {
    const p = rep?.preuves?.[k];
    if (p?.oui) out.push(`${label}${p.detail ? ` : ${String(p.detail).slice(0, 160)}` : ""}`);
  }
  for (const x of faits ?? []) if (x?.etat === "valide" && x.valeur != null) out.push(`${x.nature ?? "Fait"} : ${x.valeur}${x.unite ? ` ${x.unite}` : ""}`);
  const g = fiche?.garantie;
  if (g?.duree) out.push(`Garantie ${g.duree} ${g.unite ?? "jours"}${g.conditions ? ` : ${String(g.conditions).slice(0, 160)}` : ""}`);
  return [...new Set(out)];
}

function MessageEditor({ value, onChange, preuvesDispo = [], motsPreuves = [], sansMeca = false, objectionsDispo = [] }) {
  const m = normalizeMessage(value);
  const up = (patch) => onChange({ ...m, ...patch });
  const setPreuve = (i, v) => up({ preuves: m.preuves.map((p, j) => (j === i ? v : p)) });
  const setObj = (i, k, v) => up({ objections: m.objections.map((o, j) => (j === i ? { ...o, [k]: v } : o)) });
  return (
    <>
      <Champ cle="message.promesse" label="La promesse (le résultat, en une phrase)" rows={2} value={m.promesse} onChange={(v) => up({ promesse: v })} placeholder="ex. Une peau du cou plus ferme en 4 semaines, sans aiguille" />
      <EtatIA champ="message.promesse" valeur={m.promesse} filtre={(b) => !m.variantes.includes(String(b.ajoute ?? b.texte).trim())} />
      {String(m.promesse).split("\n").filter((x) => x.trim()).length > 1 && (
        <p className="cat-src is-diff">
          Ta promesse contient {String(m.promesse).split("\n").filter((x) => x.trim()).length} lignes : garde la meilleure, les pages et les agents n'en reprennent qu'une.{" "}
          <button type="button" className="cat-link" onClick={() => {
            const l = String(m.promesse).split("\n").map((x) => x.trim()).filter(Boolean);
            up({ promesse: l[0], variantes: [...new Set([...l.slice(1), ...m.variantes.filter((x) => x.trim())])] });
          }}>
            Garder la 1re ligne, ranger les autres en variantes
          </button>
        </p>
      )}
      <Champ label="Variantes à tester (une par ligne : accroches pour les pubs et les tests, pas la promesse officielle)" rows={3} value={m.variantes.join("\n")} onChange={(v) => up({ variantes: v.split("\n") })} placeholder="ex. Moins de chicane sur le divan : chacun son plaid" />
      <EtatIA champ="message.promesse" cite filtre={(b) => m.variantes.includes(String(b.ajoute ?? b.texte).trim())} />
      <Champ cle="message.mecanisme" label={sansMeca ? "Le mécanisme (facultatif : tu as choisi « pas de mécanisme » ; laisse vide ou écris ce qui rend le produit unique, sans explication scientifique)" : "Le mécanisme (pourquoi ça marche là où le reste a échoué)"} rows={2} value={m.mecanisme} onChange={(v) => up({ mecanisme: v })} placeholder="ex. Un peptide qui agit sur…, là où les crèmes classiques restent en surface" />
      <EtatIA champ="message.mecanisme" valeur={m.mecanisme} />
      <span className="cat-fd__label">Les 3 preuves fortes (seulement celles cochées dans Clients & preuves)</span>
      <div className="cat-fd__mc-list">
        {m.preuves.map((p, i) => {
          // Une preuve écrite à la main qui ne vient pas du registre est signalée.
          const hors = String(p ?? "").trim() && !/^\[(MANQUE|À VALIDER)/i.test(String(p).trim()) && !preuvesDispo.some((d) => normTxt(d).includes(normTxt(p).slice(0, 25)) || normTxt(p).includes(normTxt(d).slice(0, 25))) && !motsPreuves.some((re) => re.test(String(p)));
          return (
            <div key={i} className="cat-fd__mc-preuve">
              <input value={p} onChange={(e) => setPreuve(i, e.target.value)} placeholder={`Preuve ${i + 1}`} aria-label={`Preuve ${i + 1}`} list="atl-preuves-registre" className={hors ? "is-pb-warn" : ""} />
              {hors && <small className="cat-muted">Pas trouvée dans tes preuves cochées ni tes faits approuvés : vérifie-la, ou choisis-en une dans la liste.</small>}
            </div>
          );
        })}
      </div>
      <datalist id="atl-objections-recherche">
        {objectionsDispo.map((d) => (
          <option key={d} value={d.replace(/^\s*objection\s*:\s*/i, "").replace(/\s*(?:→|->|\bR[ée]ponse\s*:).*$/i, "").replace(/^[“"«]\s*|\s*[”"»]$/g, "")} />
        ))}
      </datalist>
      <datalist id="atl-preuves-registre">
        {preuvesDispo.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>
      {preuvesDispo.length > 0 && <small className="cat-muted">Clique une case de preuve : la liste propose tes preuves cochées, tes faits approuvés et ta garantie.</small>}
      <span className="cat-fd__label">Les 3 objections principales et leur réponse</span>
      <div className="cat-fd__mc-obj">
        {m.objections.map((o, i) => (
          <div key={i}>
            <input value={o.objection} list="atl-objections-recherche" onChange={(e) => setObj(i, "objection", e.target.value)} placeholder={`Objection ${i + 1} (ce que pense le client)`} aria-label={`Objection ${i + 1}`} />
            <textarea rows={2} value={o.reponse} onChange={(e) => setObj(i, "reponse", e.target.value)} placeholder="La réponse (avec les faits du questionnaire)" aria-label={`Réponse ${i + 1}`} />
          </div>
        ))}
      </div>
      <EtatIA champ="message.objection" cite />
    </>
  );
}

// Rappel en lecture seule (onglet Angles) : le même discours sur chaque page.
export function MessageRecap({ project, onEdit, open = true }) {
  const raw = project.fondations?.message;
  if (!raw?.promesse && !raw?.mecanisme)
    return (
      <div className="cat-mc-recap is-empty">
        <b>Message central</b> pas encore rempli.{" "}
        {onEdit && (
          <button type="button" className="cat-link" onClick={onEdit}>
            Le remplir dans Fondations →
          </button>
        )}
      </div>
    );
  const m = normalizeMessage(raw);
  return (
    <details className="cat-mc-recap" open={open}>
      <summary>
        <b>Message central</b> — repris sur toutes les pages du projet
        {!open && m.promesse && <span className="cat-mc-recap__short"> · {String(m.promesse).slice(0, 140)}{String(m.promesse).length > 140 ? "…" : ""}</span>}
      </summary>
      <dl>
        <dt>Promesse</dt>
        <dd>{m.promesse}</dd>
        <dt>Mécanisme</dt>
        <dd>{m.mecanisme}</dd>
        <dt>Preuves</dt>
        <dd>
          <ol>{m.preuves.filter(Boolean).map((p, i) => <li key={i}>{p}</li>)}</ol>
        </dd>
        <dt>Objections</dt>
        <dd>
          <ol>
            {m.objections
              .filter((o) => o.objection)
              .map((o, i) => (
                <li key={i}>
                  <b>{o.objection}</b> {o.reponse && <>→ {o.reponse}</>}
                </li>
              ))}
          </ol>
        </dd>
      </dl>
      {onEdit && (
        <button type="button" className="cat-link" onClick={onEdit}>
          Modifier dans Fondations
        </button>
      )}
    </details>
  );
}

// « Ce qu'il manque » (refonte des projets, lot 1, 2026-12-03) : ce que la fiche
// produit a apporté (dossier, bilan du dernier transfert) et SEULEMENT les vrais
// trous et les contradictions, rangés par étape. « Reprendre la fiche » refait le
// transfert sans doublon : cases vides seulement, rien de ce que tu as corrigé.
const NOMS_ETAPES = ["Dossier produit", "Clients & preuves", "Offre & message", "Angles & campagne"];
const NOMS_CHAMPS_BILAN = { lien: "Lien du fournisseur", sites: "Concurrents", pays: "Où vivent les clients", collecteAutres: "Recherche : chiffres et avis des agents" };
// Le reste de la fiche envoyée (2026-12-12) : résumé, produits cités par catégorie, informations classées.
const CITES = [["concurrent", "Concurrents cités"], ["offre", "Offres suggérées"], ["variante", "Variantes"], ["substitut", "Substituts"], ["", "Non classés"]];
function DossierComplet({ d }) {
  const r = d.resume;
  const connus = new Set(CITES.map(([k]) => k).filter(Boolean));
  const rubriques = [...new Set((d.infosFiche ?? []).map((i) => i.rubrique))];
  return (
    <>
      {r && (
        <>
          <p>
            <b>Le produit repéré.</b> {r.produit} {r.usage}
          </p>
          {r.caracteristiques?.length > 0 && <p><b>Ses caractéristiques</b> <span className="cat-muted">(à confirmer pour ton produit)</span> : {r.caracteristiques.join(" · ")}</p>}
          {r.avatars?.length > 0 && <p><b>Avatars</b> <span className="cat-muted">(proposés, à valider)</span> : {r.avatars.map((a) => `${a.nom}${a.detail ? ` (${a.detail})` : ""}`).join(" · ")}</p>}
          {r.concurrents?.length > 0 && <p><b>Concurrents</b> : {r.concurrents.map((c) => `${c.nom}${c.site ? ` (${c.site})` : ""}`).join(" · ")}</p>}
        </>
      )}
      {CITES.map(([k, titre]) => {
        const l = (d.variantes ?? []).filter((v) => (k ? v.type === k : !connus.has(v.type)));
        return l.length ? (
          <details key={titre}>
            <summary>{titre} ({l.length})</summary>
            <ul>{l.map((v, i) => <li key={i}>{v.nom}{v.notes ? ` : ${v.notes}` : ""} <span className="cat-muted">({v.agent || "agent"})</span></li>)}</ul>
          </details>
        ) : null;
      })}
      {rubriques.map((rub) => {
        const l = d.infosFiche.filter((i) => i.rubrique === rub);
        return (
          <details key={rub}>
            <summary>{rub} ({l.length})</summary>
            <ul>{l.map((i, n) => <li key={n}>{i.texte} <span className="cat-muted">({[i.sous, i.sujet && `sur : ${i.sujet}`, i.nature].filter(Boolean).join(" · ")})</span></li>)}</ul>
          </details>
        );
      })}
    </>
  );
}
const NATURES_DOSSIER = { observation: "relevé", estimation: "estimation", suggestion: "avis d'agent", decision: "ta décision", inconnu: "inconnu" };
// « Ce qu'il manque » par étape (2026-12-04) : chaque étape montre ses manques ;
// le dossier produit, les transferts et les conflits restent dans « Produit et faisabilité ».
function CeQuilManque({ project, local, onGo, onFini, onMessage, step = 0, garde = null }) {
  const [busy, setBusy] = useState(false);
  const [bilanLocal, setBilanLocal] = useState(null);
  const p = { ...project, ...local, fondations: { ...(project.fondations ?? {}), ...local.fondations } };
  const m = ceQuilManque(p);
  const d = project.dossier ?? null;
  const dernier = bilanLocal ?? m.dernier;
  const deja = [...new Set((d?.transferts ?? []).flatMap((t) => [...(t.rempli ?? []), ...(t.complete ?? [])]))];
  const lie = Boolean(d) || (local.fondations.reponses?.notesAgents ?? []).some((n) => n.origine?.sauvegarde);
  async function reprendre() {
    setBusy(true);
    try {
      const r = await fetch("/api/candidats/fiche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reprendreFiche", projet: project.id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
      setBilanLocal(j.bilan);
      const n = (j.bilan?.rempli?.length ?? 0) + (j.bilan?.complete?.length ?? 0);
      onMessage?.({ text: `${n ? `Fiche reprise : ${n} case(s) remplie(s) ou complétée(s), rien d'écrasé.` : "Fiche reprise : rien de nouveau à remplir (aucun doublon créé)."}${j.enAttente ? ` ${j.enAttente} changement(s) attendent ta réponse dans « La fiche a changé ».` : ""}` });
      onFini?.();
    } catch (e) {
      onMessage?.({ error: true, text: `Reprendre la fiche : ${e.message}` });
    } finally {
      setBusy(false);
    }
  }
  async function mettrePrincipale(sid) {
    setBusy(true);
    try {
      await fichePrincipale(project.id, sid);
      onMessage?.({ text: "Fiche principale changée." });
      onFini?.();
    } catch (e) {
      onMessage?.({ error: true, text: e.message });
    } finally {
      setBusy(false);
    }
  }
  const parEtape = [0, 1, 2, 3].map((i) => m.trous.filter((t) => t.etape === i && (!garde || garde(t)))).map((l, i) => [i, l]).filter(([i, l]) => l.length && i === step);
  if (step !== 0) {
    if (!parEtape.length) return null;
    return (
      <section className="cat-panel cat-fd__manque cat-fd__boite">
        <div className="cat-fd__boite-g">
        <h3>Ce qu'il manque</h3>
        </div>
        <div className="cat-fd__boite-d">
        {parEtape.map(([i, l]) => (
          <div key={i} className="cat-fd__trous">
            <ul>
              {l.map((t) => (
                <li key={t.cle} className={t.niveau === "obligatoire" ? "is-manque" : undefined}>
                  {t.niveau === "obligatoire" ? <b>{t.texte}</b> : t.texte}
                  {t.repere ? <span className="cat-muted"> — repères : {t.repere}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
        </div>
      </section>
    );
  }
  return (
    <section className="cat-panel cat-fd__manque cat-fd__boite">
      <div className="cat-fd__boite-g">
      <h3>Infos reçues de la fiche</h3>
      {d ? (
        <p className="cat-muted">
          Dossier produit repris de « {d.origine?.agent} » : {m.connu} information(s) (chiffres, coût fournisseur, avis d'agents). Elles sont <b>relevées, pas validées</b> : elles
          servent de repères, aucune ne devient une preuve ni ton prix.
        </p>
      ) : (
        <p className="cat-muted">Pas encore de dossier produit pour ce projet.{lie ? " Le produit vient de « Produits à lancer » : reprends sa fiche pour remplir les cases vides sans tout ressaisir." : ""}</p>
      )}
      {dernier && (
        <div className="cat-fd__bilan">
          <b>Dernier transfert ({new Date(dernier.le).toLocaleDateString("fr-CA")}) :</b>{" "}
          {dernier.rempli?.length ? `rempli : ${dernier.rempli.map((k) => NOMS_CHAMPS_BILAN[k] ?? k).join(", ")}. ` : ""}
          {dernier.complete?.length ? `complété : ${dernier.complete.map((k) => NOMS_CHAMPS_BILAN[k] ?? k).join(", ")}. ` : ""}
          {!dernier.rempli?.length && !dernier.complete?.length ? `rien de nouveau à remplir${deja.length ? ` (déjà repris avant : ${deja.map((k) => NOMS_CHAMPS_BILAN[k] ?? k).join(", ")})` : ""}. ` : ""}
          {dernier.rangees ? `${dernier.rangees} proposition(s) en attente sont déjà dans la recherche : tu peux les rejeter comme doublons. ` : ""}
          rattaché : {dernier.rattache?.rapports ?? 0} rapport(s), {dernier.rattache?.images ?? 0} image(s), {dernier.rattache?.collages ?? 0} collage(s), {dernier.rattache?.verdicts ?? 0} avis d'agents.
          {dernier.echecs?.length > 0 && <span className="cat-fd__echec"> Échecs : {dernier.echecs.join(" ")} Relance « Mettre à jour depuis la fiche » : rien ne sera copié deux fois.</span>}
        </div>
      )}
      {m.conflits.length > 0 && (
        <div className="cat-fd__conflits" role="note">
          <b>À trancher par toi :</b>
          <ul>{m.conflits.map((c, i) => <li key={i}>{c.texte}</li>)}</ul>
        </div>
      )}
      </div>
      <div className="cat-fd__boite-d">
      {parEtape.length ? (
        parEtape.map(([i, l]) => (
          <div key={i} className="cat-fd__trous">
            {i === 0 && l.some((t) => t.niveau === "obligatoire") && <span className="cat-muted"> — le bouton « Préparer » au-dessus peut te les proposer à partir des rapports (l'IA propose, tu choisis).</span>}
            <ul>
              {l.map((t) => (
                <li key={t.cle} className={t.niveau === "obligatoire" ? "is-manque" : undefined}>
                  {t.niveau === "obligatoire" ? <b>{t.texte}</b> : t.texte}
                  {t.repere ? <span className="cat-muted"> — repères : {t.repere}</span> : null}
                  {i !== 0 && (
                    <button type="button" className="cat-link" onClick={() => onGo(i)}>
                      Y aller
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p>Rien d'essentiel ne manque à cette étape.</p>
      )}
      {m.enAttente > 0 && <p className="cat-muted">{m.enAttente} proposition(s) d'agents attendent ta décision plus bas (bouton « Préparer » et listes des étapes).</p>}
      <div className="cat-fd__manque-actions">
        {lie && (
          <button type="button" className="cat-btn cat-btn--ghost" disabled={busy} onClick={reprendre}>
            {busy ? "Reprise…" : d ? "Mettre à jour depuis la fiche" : "Reprendre la fiche"}
          </button>
        )}
        {d?.produit?.sauvegarde && (
          <a className="cat-btn cat-btn--ghost" href={`/recherche.html?agent=__sauves&fiche=${encodeURIComponent(d.produit.sauvegarde)}`} target="_blank" rel="noopener noreferrer" title="La fiche complète : informations classées, synthèse, sources ; « Passer au projet » y renvoie de nouvelles infos">
            Ouvrir la fiche produit ↗
          </a>
        )}
      </div>
      {d?.suivis?.length > 0 && (
        <p className="cat-muted">
          Ajouté tout seul depuis la fiche le {new Date(d.suivis.at(-1).le).toLocaleDateString("fr-CA")} : {phraseAjouts(d.suivis.at(-1).ajouts)}.
        </p>
      )}
      {d?.autres?.map((a) => (
        <p key={a.produit.sauvegarde} className="cat-fd__autre">
          <b>Autre fiche de ce projet :</b> {a.produit.nom} ({a.infos.length} info(s), {a.infosFiche?.length ?? 0} informations classées){" "}
          <a className="cat-link" href={`/recherche.html?agent=__sauves&fiche=${encodeURIComponent(a.produit.sauvegarde)}`} target="_blank" rel="noopener noreferrer">
            Ouvrir ↗
          </a>{" "}
          <button type="button" className="cat-link" disabled={busy} title="Son résumé, ses chiffres et ses notes passent devant. L'autre fiche reste dans le projet." onClick={() => mettrePrincipale(a.produit.sauvegarde)}>
            En faire la fiche principale
          </button>
        </p>
      ))}
      {d && (
        <details className="cat-fdv__analyse">
          <summary>Voir le dossier produit ({d.infos.length} info(s), {d.verdicts.length} avis d'agents{d.variantes?.length ? `, ${d.variantes.length} produits cités` : ""}{d.version >= 2 && d.infosFiche?.length ? `, ${d.infosFiche.length} informations classées` : ""})</summary>
          {d.version >= 2 && <DossierComplet d={d} />}
          <ul>
            {d.infos.map((x, i) => (
              <li key={i}>
                {x.libelle} : {typeof x.valeur === "object" ? x.valeur.texte : String(x.valeur)}{" "}
                <span className="cat-muted">
                  ({NATURES_DOSSIER[x.nature] ?? x.nature}, {x.source}{x.le ? `, ${String(x.le).slice(0, 10)}` : ""})
                </span>
              </li>
            ))}
            {d.verdicts.map((a, i) => (
              <li key={`v${i}`}>
                Avis de {a.agent} : {a.verdict}
                {a.score != null ? ` (${a.score}/10)` : ""}
                {a.resume ? ` — ${a.resume}` : ""} <span className="cat-muted">(avis d'agent, pas une décision)</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
    </section>
  );
}

// « Préremplies par l'IA, à valider » (refonte des projets, 2026-12-03).
// « Tout préparer » écrit la meilleure option dans chaque case vide (état
// « prérempli ») ; ici tu coches ce qui te va puis « Valider la sélection »,
// tu prends une autre option, ou tu retires (jamais si tu as corrigé la case).
const ETAPES_TOUT = { produit: "Produit", recherche: "Clients", offre: "Offre", hormozi: "Hormozi", mecanisme: "Mécanisme", message: "Message", angles: "Angles", brief: "Brief" };
// Liste rangée par thème, sur toute la largeur (2026-12-16).
const GROUPES_PRE = [
  ["Produit et client", /^(?!offreFiche)[^.]+$/],
  ["Recherche client", /^resultats\./],
  ["Offre", /^(offre\.|offreFiche$)/],
  ["Message", /^message\./],
  ["Brief de campagne", /^brief\./],
  ["Autres", /./],
];
const groupePre = (champ) => GROUPES_PRE.find(([, re]) => re.test(champ))[0];
// Les textes préremplis et leurs actions, partagés par les cases (EtatIA) et la
// liste complète de Décisions IA. Chaque décision est enregistrée toute seule.
function usePreremplies({ projet, projetLocal = null, rep, set, offre, setOffre, msg, setMsg, fiche, setFiche, brief, setBrief, recharger, onMessage }) {
  const l = rep.brouillonsAgents ?? [];
  const pre = aValider(l, projetLocal);
  const [err, setErr] = useState(null);
  const [run, setRun] = useState(null);
  // Suivi de « Tout préparer » : relu toutes les 8 s tant qu'il tourne ; rechargement à la fin.
  useEffect(() => {
    let fini = false;
    let etaitEnCours = false;
    let t = null;
    const lire = () =>
      fetch(`/api/coordinateur/${projet}`)
        .then((r) => r.json())
        .then((d) => {
          if (fini) return;
          const r = d.run?.phase === "tout" ? d.run : null;
          setRun(r);
          const enCours = r?.statut === "en cours";
          if (etaitEnCours && !enCours) recharger?.();
          else if (enCours && r.etapes?.some((e) => e.statut === "fait" && e.preremplis?.length) && r.etapes.filter((e) => e.statut === "fait").length !== (lire.vu ?? 0)) recharger?.();
          lire.vu = r?.etapes?.filter((e) => e.statut === "fait").length ?? 0;
          etaitEnCours = enCours;
          if (enCours) t = setTimeout(lire, 8000);
        })
        .catch(() => {});
    lire();
    return () => {
      fini = true;
      clearTimeout(t);
    };
  }, [projet]);
  const maj = (id, patch) => set("brouillonsAgents", l.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const lire = (champ) => {
    const [zone, k] = champ.includes(".") ? champ.split(".") : ["reponses", champ];
    if (zone === "reponses") return rep[k];
    if (zone === "offre") return offre?.[k];
    if (zone === "brief") return brief?.[k];
    if (zone === "message") return normalizeMessage(msg)[k];
    return undefined;
  };
  // Écrit / enlève une valeur. Retourne false si la case a été corrigée depuis.
  async function ecrire(champ, texte, enlever, remplace = null) {
    const [zone, k] = champ.includes(".") ? champ.split(".") : ["reponses", champ];
    const v = String(texte ?? "").trim();
    const egal = (cur) => String(cur ?? "").trim() === (zone === "brief" && CHOIX_BRIEF_AUTO[k] ? CHOIX_BRIEF_AUTO[k].find((x) => v.toLowerCase().includes(x)) ?? v : v);
    if (zone === "resultats") {
      const r = await fetch(`/api/brouillons/${projet}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resultat", champ, texte: v, annuler: enlever }) }).catch(() => null);
      return Boolean(r?.ok);
    }
    if (zone === "message" && k === "objection") {
      const m = normalizeMessage(msg);
      const [o, r] = v.replace(/^\s*objection\s*:\s*/i, "").split(/\s*(?:→|->|\bR[ée]ponse\s*:)\s*/i);
      const i = m.objections.findIndex((x) => String(x.objection).trim() === String(o ?? v).trim());
      if (i < 0) return true;
      if (String(m.objections[i].reponse ?? "").trim() !== String(r ?? "").trim()) return false;
      setMsg({ ...m, objections: m.objections.map((x, j) => (j === i ? { objection: "", reponse: "" } : x)) });
      return true;
    }
    if (zone === "message" && k === "promesse" && enlever && normalizeMessage(msg).variantes.includes(v)) {
      const m = normalizeMessage(msg);
      setMsg({ ...m, variantes: m.variantes.filter((x) => x !== v) });
      return true;
    }
    const cur = lire(champ);
    // Case complétée depuis (lignes ajoutées) : on n'enlève que le texte de l'IA.
    if (enlever && !egal(cur)) {
      if (typeof cur !== "string" || !v || zone === "brief" || !cur.includes(v)) return false;
      const reste = cur.split(v).join("").split("\n").filter((x) => x.trim()).join("\n");
      if (zone === "reponses") set(k, reste);
      else if (zone === "offre") setOffre({ ...(offre ?? {}), [k]: reste });
      else if (zone === "message") setMsg({ ...normalizeMessage(msg), [k]: reste });
      else return false;
      return true;
    }
    // Remplacement (autre option) : seulement si la case contient encore l'option préremplie.
    if (!enlever && String(cur ?? "").trim() && String(cur).trim() !== String(remplace ?? "").trim()) return false;
    const nv = enlever ? "" : zone === "brief" && CHOIX_BRIEF_AUTO[k] ? CHOIX_BRIEF_AUTO[k].find((x) => v.toLowerCase().includes(x)) : v;
    if (zone === "reponses") set(k, nv);
    else if (zone === "offre") setOffre({ ...(offre ?? {}), [k]: nv });
    else if (zone === "brief") setBrief({ ...(brief ?? {}), [k]: nv });
    else if (zone === "message") setMsg({ ...normalizeMessage(msg), [k]: nv });
    else return false;
    return true;
  }
  const corrige = (id) => setErr({ id, texte: "Tu as modifié cette case depuis : je n'y touche pas, pour ne pas effacer ta correction." });
  async function retirer(b) {
    setErr(null);
    if (b.champ === "offreFiche") {
      if (JSON.stringify(fiche ?? null) !== JSON.stringify(fusionVides(b.ficheAvant ?? null, b.valeur))) return corrige(b.id);
      setFiche(b.ficheAvant ?? null);
    } else if (!(await ecrire(b.champ, b.ajoute, true))) return corrige(b.id);
    maj(b.id, { statut: "proposé", ajoute: undefined, auto: undefined, prerempliLe: undefined, ficheAvant: undefined, briefAvant: undefined });
    recharger?.();
  }
  async function choisir(cur, alt) {
    setErr(null);
    const liste = String(cur.champ).startsWith("resultats.");
    if (liste) {
      if (!(await ecrire(cur.champ, cur.ajoute, true))) return corrige(cur.id);
      await ecrire(alt.champ, alt.texte, false);
    } else if (!(await ecrire(alt.champ, alt.texte, false, cur.ajoute))) return corrige(cur.id);
    const le = new Date().toISOString();
    set("brouillonsAgents", l.map((b) => (b.id === cur.id ? { ...b, statut: "proposé", ajoute: undefined, auto: undefined, prerempliLe: undefined } : b.id === alt.id ? { ...b, statut: "accepté", ajoute: String(alt.texte).trim(), decideLe: le, valideLe: le } : b)));
    recharger?.();
  }
  function valider(ids) {
    if (!ids.length) return;
    setErr(null);
    set("brouillonsAgents", validerSelection(l, ids));
    onMessage?.({ text: `${ids.length} texte(s) validé(s).` });
    recharger?.();
  }
  const alts = (champ) => l.filter((b) => b.statut === "proposé" && b.champ === champ && b.origine?.type === "preparer");
  return { pre, acceptes: l.filter((b) => b.statut === "accepté"), run, err, retirer, choisir, valider, alts };
}
// La liste complète, rangée par thème : écran Décisions IA (et ancien habillage).
function PrerempliIA() {
  const { pre, run, err, retirer, choisir, valider: validerIds, alts } = useContext(IAContexte);
  const [sel, setSel] = useState([]);
  const choisis = sel.filter((id) => pre.some((b) => b.id === id));
  const valider = () => (validerIds(choisis), setSel([]));
  const enCours = run?.statut === "en cours";
  if (!pre.length && !run) return null;
  const parChamp = [...new Set(pre.map((b) => b.champ))];
  const coche = (ids, on) => setSel((s) => (on ? [...new Set([...s, ...ids])] : s.filter((x) => !ids.includes(x))));
  return (
    <section className="cat-panel cat-fd__pre">
      <header className="cat-fd__pre-tete">
        <h3>Préremplies par l'IA, à valider {pre.length > 0 && <span className="cat-fd__propsnb">{pre.length}</span>}</h3>
        {run && run.statut !== "a-trier" && (
          <p className="cat-muted">
            « Tout préparer » {enCours ? "en cours" : run.statut === "erreur" ? `arrêté : ${run.erreur ?? "erreur"} (relance depuis le Chef de projet)` : run.statut} :{" "}
            {(run.etapes ?? []).map((e) => `${e.statut === "fait" ? "✓" : e.statut === "en cours" ? "…" : e.statut === "erreur" ? "✗" : "○"} ${ETAPES_TOUT[e.etape] ?? e.etape}`).join("  ")}
          </p>
        )}
        {pre.length > 0 ? (
          <p className="cat-muted">
            Ces textes sont déjà dans le projet, mais pas encore approuvés. Coche ceux qui te vont, puis « Valider la sélection ». « Retirer » sort le texte de sa case. [MANQUE] = rien de connu. Le mécanisme et les angles se choisissent dans leurs pages.
          </p>
        ) : (
          <p className="cat-muted">Rien à valider : tout est trié.</p>
        )}
      </header>
      {err && <p className="cat-flash is-error">⚠ {err.texte}</p>}
      {pre.length > 0 && (
        <>
          <div className="cat-fd__pre-barre">
            <label>
              <input type="checkbox" checked={choisis.length === pre.length} onChange={(e) => coche(pre.map((b) => b.id), e.target.checked)} /> Tout cocher
            </label>
            <button type="button" className="cat-btn" disabled={!choisis.length} onClick={valider}>
              Valider la sélection ({choisis.length})
            </button>
          </div>
          {GROUPES_PRE.map(([titre]) => {
            const champs = parChamp.filter((c) => groupePre(c) === titre);
            if (!champs.length) return null;
            const ids = pre.filter((b) => champs.includes(b.champ)).map((b) => b.id);
            return (
              <section key={titre} className="cat-fd__pre-groupe">
                <div className="cat-fd__pre-titre">
                  <h4>{titre}</h4>
                  <label>
                    <input type="checkbox" checked={ids.every((id) => sel.includes(id))} onChange={(e) => coche(ids, e.target.checked)} /> Cocher ce groupe ({ids.length})
                  </label>
                </div>
                {champs.map((champ) => {
                  const items = pre.filter((b) => b.champ === champ);
                  const a = alts(champ);
                  return (
                    <div key={champ} className="cat-fd__pre-champ">
                      <b>{CHAMPS_BROUILLON[champ] ?? champ}</b>
                      {items.map((b) => (
                        <div key={b.id} className={`cat-fd__pre-ligne${sel.includes(b.id) ? " is-on" : ""}`}>
                          <label>
                            <input type="checkbox" checked={sel.includes(b.id)} onChange={(e) => coche([b.id], e.target.checked)} />
                            <span>{champ === "offreFiche" ? "Fiche d'offre chiffrée proposée (packs, prix, garantie, leviers) : à relire dans l'étape Offre" : String(b.ajoute ?? b.texte)}</span>
                          </label>
                          <button type="button" className="cat-link" onClick={() => retirer(b)}>
                            Retirer
                          </button>
                        </div>
                      ))}
                      {items.length === 1 && a.length > 0 && (
                        <details className="cat-fd__alt">
                          <summary>{a.length} autre(s) option(s)</summary>
                          {a.map((o) => (
                            <div key={o.id} className="cat-fd__pre-ligne">
                              <span>{String(o.texte)}</span>
                              <button type="button" className="cat-link" onClick={() => choisir(items[0], o)}>
                                Prendre celle-ci
                              </button>
                            </div>
                          ))}
                        </details>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </>
      )}
    </section>
  );
}

// Fondations remplies ? (pour la barre d'avancement et le bouton Claude)
export function foundationsFilled(project) {
  const r = project.fondations?.reponses ?? {};
  return Boolean(r.role && r.douleur && (r.genre?.length || r.qui));
}

// Empreinte du contenu des Fondations : sert à savoir si elles ont changé
// depuis leur validation (audit T3, 2026-11-17 : avant, « validées » restait
// affiché après n'importe quelle modification).
// Depuis le 2026-11-17 : src/engine/fondations-etat.js (empreinte v2 : faits,
// offre, message central, questionnaire sans la recherche brute).

// Faits chiffrés typés (audit T1, 2026-11-17) : chaque chiffre de l'offre et
// des preuves a sa nature, sa valeur, son unité, sa source et son état. Un
// fait « validé » autorise ce chiffre sur les pages, un fait « retiré »
// l'interdit même s'il traîne dans un texte des Fondations.
export const NATURES = [
  ["argent", "Prix, montant"],
  ["pourcent", "Pourcentage"],
  ["duree", "Durée"],
  ["note", "Note (sur 5)"],
  ["nombre", "Nombre (avis, clients, ventes…)"],
  ["dose", "Dose, quantité"],
  ["fois", "Multiplicateur (×)"],
];
const ETATS = [
  ["a-confirmer", "À confirmer"],
  ["valide", "Validé"],
  ["retire", "Retiré"],
];

function FaitsEditor({ value = [], onChange, sources }) {
  const set = (i, patch) => onChange(value.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  // Retrait d'un fait : annulable (audit F10, 2026-11-17).
  const [retire, setRetire] = useState(null);
  const remove = (i) => {
    setRetire({ fait: value[i], i });
    onChange(value.filter((_, j) => j !== i));
  };
  const undo = () => {
    if (!retire) return;
    const next = [...value];
    next.splice(Math.min(retire.i, next.length), 0, retire.fait);
    onChange(next);
    setRetire(null);
  };
  const add = () => onChange([...value, { id: `f${Date.now().toString(36)}`, nature: "argent", valeur: "", unite: "", source: "", etat: "a-confirmer" }]);
  // Propose les chiffres déjà écrits dans le questionnaire et l'offre (à confirmer).
  function fromTexts() {
    // Identité d'un fait : valeur + nature + unité (« 30 jours » ≠ « 30 mois »).
    const keyOf = (v, nature, unite) => `${v}|${nature}|${unitOf(` ${unite ?? ""}`)?.u ?? ""}`;
    const seen = new Set(value.map((f) => keyOf(f.valeur, f.nature, f.unite)));
    const next = [...value];
    for (const [label, text] of sources) {
      for (const fig of figuresIn(String(text ?? ""))) {
        const nature = fig.kind ?? "nombre";
        const unite = (fig.after.trim().split(/\s+/)[0] ?? "").replace(/[^\p{L}$€£%/×-]/gu, "").replace(/^-/, "");
        const key = keyOf(fig.n, nature, unite);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ id: `f${Date.now().toString(36)}${next.length}`, nature, valeur: fig.n, unite, source: label, etat: "a-confirmer" });
      }
    }
    onChange(next);
  }
  return (
    <div className="cat-faits">
      <table>
        <thead>
          <tr>
            <th>Nature</th>
            <th>Valeur</th>
            <th>Unité</th>
            <th>Source</th>
            <th>État</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {value.map((f, i) => (
            <tr key={f.id ?? i} className={`is-${f.etat}`}>
              <td>
                <select value={f.nature} onChange={(e) => set(i, { nature: e.target.value })} aria-label={`Nature du fait ${i + 1}`}>
                  {NATURES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <input value={f.valeur} onChange={(e) => set(i, { valeur: e.target.value })} placeholder="58" aria-label={`Valeur du fait ${i + 1}`} />
              </td>
              <td>
                <input value={f.unite} onChange={(e) => set(i, { unite: e.target.value })} placeholder="$ US, jours, avis…" aria-label={`Unité du fait ${i + 1}`} />
              </td>
              <td>
                <input value={f.source} onChange={(e) => set(i, { source: e.target.value })} placeholder="Page produit, Trustpilot…" aria-label={`Source du fait ${i + 1}`} />
              </td>
              <td>
                <select value={f.etat} onChange={(e) => set(i, { etat: e.target.value })} aria-label={`État du fait ${i + 1}`}>
                  {ETATS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                <button type="button" className="cat-link" onClick={() => remove(i)} aria-label={`Supprimer le fait ${i + 1}`} title="Supprimer ce fait (annulable)">
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {retire && (
        <p className="cat-faits__undo" role="status">
          Fait supprimé : {retire.fait?.valeur} {retire.fait?.unite}.{" "}
          <button type="button" className="cat-link" onClick={undo}>
            Annuler la suppression
          </button>
        </p>
      )}
      <div className="cat-faits__actions">
        <button type="button" className="cat-btn cat-btn--ghost" onClick={add}>
          + Ajouter un fait
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={fromTexts}>
          Reprendre les chiffres déjà écrits (à confirmer)
        </button>
      </div>
    </div>
  );
}
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.keys(v).length > 0 : String(v ?? "").trim() !== "");

// « Adopter dans les Fondations » (2026-11-25) : les propositions des agents,
// champ par champ. Accepter AJOUTE le texte à la fin du champ (rien n'est
// remplacé) et veut dire « je veux m'en servir », pas « c'est prouvé ».
const CHAMPS_BROUILLON = {
  role: "Ce que fait le produit",
  usage: "Comment on l'utilise",
  qui: "Qui sont les clients",
  douleur: "Le problème principal",
  echec: "Pourquoi le reste a échoué",
  curiosite: "Curiosité",
  aggravation: "Ce qui a aggravé le problème",
  sites: "Concurrents (liens)",
  collecteAutres: "Recherche : pubs, boutiques, marché, prix",
  "resultats.avatars": "Résultats : avatars",
  "resultats.douleurs": "Résultats : douleurs",
  "resultats.mots": "Résultats : mots des clients",
  "resultats.objections": "Résultats : objections",
  "resultats.promesse": "Résultats : promesse",
  "offre.promesse": "Offre : promesse",
  "offre.cible": "Offre : client visé",
  "offre.prix": "Offre : prix",
  "offre.packs": "Offre : packs",
  "offre.garantie": "Offre : garantie",
  "offre.bonus": "Offre : bonus",
  "offre.urgence": "Offre : urgence",
  "offre.objections": "Offre : objections",
  "message.promesse": "Message central : promesse",
  "message.mecanisme": "Message central : mécanisme",
  "message.objection": "Message central : une objection",
  "offre.angles": "Offre : angles de vente",
  offreFiche: "Fiche d'offre chiffrée",
  "brief.avatar": "Brief : avatar prioritaire",
  "brief.situation": "Brief : situation d'achat",
  "brief.conscience": "Brief : niveau de conscience",
  "brief.trafic": "Brief : provenance du trafic",
  "brief.promessePub": "Brief : promesse de la pub",
  "brief.typePage": "Brief : type de page",
  "brief.langue": "Brief : langue",
  "brief.action": "Brief : action attendue",
};
// Champs à choix du brief : la proposition est une valeur de la liste.
const CHOIX_BRIEF = { conscience: ["inconscient", "probleme", "solution", "produit", "pret"], trafic: ["pub-froide", "recherche", "retargeting", "email", "boutique", "influence"], typePage: ["advertorial", "listicle", "comparatif", "landing", "offre", "produit", "accueil"], langue: ["fr", "en"] };
// Fiche d'offre proposée par l'agent : seules les cases VIDES sont remplies.
const vide = (v) => v == null || String(v).trim() === "";
function remplirVides(cur, prop) {
  const c = cur ?? {};
  const out = { ...c };
  for (const k of ["devise", "unite"]) if (vide(c[k]) && !vide(prop[k])) out[k] = prop[k];
  if (!(c.packs ?? []).length && (prop.packs ?? []).length) out.packs = prop.packs;
  for (const k of ["garantie", "retours", "livraison"]) {
    const sous = { ...(c[k] ?? {}) };
    for (const [kk, v] of Object.entries(prop[k] ?? {})) if (vide(sous[kk]) && !vide(v)) sous[kk] = v;
    if (Object.keys(sous).length) out[k] = sous;
  }
  if (!(c.bonus ?? []).length && (prop.bonus ?? []).length) out.bonus = prop.bonus;
  const lev = { ...(c.leviers ?? {}) };
  for (const [k, v] of Object.entries(prop.leviers ?? {})) {
    const l = { ...(lev[k] ?? {}) };
    for (const [kk, vv] of Object.entries(v ?? {})) if (vide(l[kk]) && !vide(vv)) l[kk] = vv;
    lev[k] = l;
  }
  out.leviers = lev;
  return out;
}
// « Préparer » une étape avec son agent (lot 2, 2026-11-25).
function BoutonPreparer({ projet, etape, onFini, brouillons = [] }) {
  const [d, setD] = useState(null);
  const [web, setWeb] = useState(false);
  const [err, setErr] = useState(null);
  const charger = () =>
    fetch(`/api/preparer/${projet}`)
      .then((r) => r.json())
      .then(setD)
      .catch(() => {});
  useEffect(() => {
    charger();
  }, [projet]);
  const tourne = d?.enCours;
  const moi = tourne?.etape === etape;
  const vu = useRef(null);
  useEffect(() => {
    if (!tourne) return;
    const t = setInterval(charger, 4000);
    return () => clearInterval(t);
  }, [Boolean(tourne)]);
  const dernier = (d?.derniers ?? []).find((x) => x.etape === etape);
  useEffect(() => {
    // Fin d'une préparation lancée ici : les Fondations se rechargent (propositions, pistes, angles).
    if (vu.current && !tourne && dernier && dernier.le !== vu.current) onFini?.();
    vu.current = tourne ? vu.current ?? "en-cours" : dernier?.le ?? null;
  }, [tourne, dernier?.le]);
  if (!d) return null;
  const E = d.etapes?.[etape];
  // Où vont les propositions de cette étape (2026-11-25) : un clic y remonte.
  const PREFIXES = { produit: ["role", "usage", "qui", "douleur", "echec"], recherche: ["resultats.", "curiosite", "aggravation", "echec"], offre: ["offre", "offreFiche"], hormozi: ["offre"], message: ["message.", "resultats.promesse"], brief: ["brief."] };
  const voirPropositions = () => {
    const pre = PREFIXES[etape] ?? [];
    const g = [...document.querySelectorAll(".cat-fd__propgrp")].find((x) => pre.some((p) => (x.dataset.champ ?? "").startsWith(p)));
    if (g) {
      g.scrollIntoView({ block: "start", behavior: "smooth" });
      g.classList.remove("is-pb-flash");
      void g.offsetWidth;
      g.classList.add("is-pb-flash");
    } else document.querySelector(".cat-fd__props")?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const restent = (brouillons ?? []).filter((b) => b.statut === "proposé" && (PREFIXES[etape] ?? []).some((p) => String(b.champ ?? "").startsWith(p))).length;
  async function go() {
    setErr(null);
    // Déjà préparé (2026-11-25) : relancer coûte encore ; confirmation d'abord.
    const fait = (d?.derniers ?? []).find((x) => x.etape === etape && !x.erreur);
    if (fait && !window.confirm(`« ${E?.titre} » a déjà été préparé le ${new Date(fait.le).toLocaleString("fr-CA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${fait.dollars != null ? ` (≈ ${fait.dollars} $)` : ""}.\n\nRelancer coûte de nouveau${fait.dollars != null ? ` environ ${fait.dollars} $` : ""}${web ? ", plus la recherche web" : ""}. C'est utile si tu as ajouté des informations (avis collés, réponses, recherche web) ; sinon l'agent reproposera surtout la même chose.\n\nRelancer ?`)) return;
    const r = await fetch(`/api/preparer/${projet}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etape, web }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setErr(b?.error ?? "Échec");
    vu.current = "en-cours";
    charger();
  }
  return (
    <div className={`cat-prep${dernier && !dernier.erreur ? " is-fait" : ""}`}>
      <button type="button" className={`cat-btn${dernier && !dernier.erreur ? " cat-btn--ghost" : ""}`} disabled={Boolean(tourne)} onClick={go} title={`L'agent ${E?.agent} déroule sa méthode avec tout le projet, puis range ses propositions (à trier en haut des Fondations). ${etape === "hormozi" ? "Tourne sur Claude avec les skills Hormozi : 3 à 10 minutes, sur ton forfait Claude." : "Environ 0,10 à 0,40 $ ; plus avec la recherche web."}`}>
        {moi ? "⏳ Préparation en cours…" : (d?.derniers ?? []).some((x) => x.etape === etape && !x.erreur) ? "✨ Refaire avec l'IA" : `✨ Préparer avec l'IA : ${E?.titre}`}
      </button>
      {!(dernier && !dernier.erreur) && <span className="cat-muted">avec {E?.agent}</span>}
      {etape !== "hormozi" && <label className="cat-prep__web" title="L'agent peut chercher sur le web (plus complet, plus cher)">
        <input type="checkbox" checked={web} disabled={Boolean(tourne)} onChange={(e) => setWeb(e.target.checked)} /> recherche web
      </label>}
      {tourne && !moi && <span className="cat-muted">Une autre préparation tourne ({d.etapes?.[tourne.etape]?.titre}).</span>}
      {moi && <span className="cat-muted">{etape === "hormozi" ? "3 à 10 minutes" : "1 à 3 minutes"} ; tu peux continuer à écrire.</span>}
      {!tourne && dernier && (
        <span className={dernier.erreur ? "rg__err" : "cat-muted"}>
          {dernier.erreur
            ? `⚠ ${dernier.erreur}`
            : `Déjà fait le ${new Date(dernier.le).toLocaleDateString("fr-CA", { day: "numeric", month: "long" })}${dernier.dollars != null ? ` (≈ ${String(dernier.dollars).replace(".", ",")} $ ; refaire coûte de nouveau)` : ""}${dernier.sansJson ? " · réponse sans propositions rangées (voir le rapport)" : ""} · `}
          {!dernier.erreur && (
            <a className="cat-link" href={`/api/preparer/${projet}/rapport/${dernier.fichier}`} target="_blank" rel="noopener noreferrer">
              rapport complet
            </a>
          )}
          {!dernier.erreur && restent > 0 && (
            <>
              {" · "}
              <button type="button" className="cat-link cat-prep__voir" onClick={voirPropositions} title="Les propositions ne remplissent rien toutes seules : tu les ajoutes ou les rejettes une par une, en haut de la page">
                {restent} proposition(s) à trier ↑
              </button>
            </>
          )}
        </span>
      )}
      {err && <span className="rg__err">⚠ {err}</span>}
    </div>
  );
}
// ---- Liste unique des avatars (2026-12-17) ----
// Toutes les propositions d'avatars du projet au même endroit ; l'utilisateur
// choisit le principal, les secondaires, et écarte les autres avec leur raison.
const NOM_STATUT_AV = { principal: "principal", secondaire: "secondaire", ecarte: "écarté", "a-trier": "à trier" };
function AvatarsProjet({ projet, set }) {
  const liste = candidatsAvatars(projet);
  const decisions = projet.fondations?.reponses?.avatarsListe ?? [];
  // Doublons (2026-12-17) : évidents (mêmes mots) + trouvés par Claude sur demande.
  const [dbl, setDbl] = useState({ groupes: null, busy: false, err: null, cout: null, ignores: [] });
  const enregistrer = (l) => {
    set("avatarsListe", l);
    set("avatarsChangesLe", new Date().toISOString());
  };
  const parId = (id) => liste.find((a) => a.id === id);
  const fusionner = (garder, doublon) => {
    let l = decisions.filter((x) => x.id !== doublon.id && x.id !== garder.id);
    l.push(decisions.find((x) => x.id === garder.id) ?? { id: garder.id, texte: garder.texte, source: garder.source, statut: doublon.statut === "principal" ? "principal" : garder.statut === "a-trier" ? "secondaire" : garder.statut });
    if (doublon.statut === "principal") l = l.map((x) => (x.id === garder.id ? { ...x, statut: "principal" } : x));
    l.push({ id: doublon.id, texte: doublon.texte, source: doublon.source, statut: "fusionne", dans: garder.id });
    enregistrer(l);
    setDbl((d) => ({ ...d, groupes: (d.groupes ?? []).filter((g) => g.doublon !== doublon.id && g.garder !== doublon.id) }));
  };
  const chercherDoublons = async () => {
    setDbl((d) => ({ ...d, busy: true, err: null }));
    try {
      const r = await fetch("/api/ia/claude-doublons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ avatars: liste.map((a) => ({ id: a.id, texte: a.texte, statut: a.statut })) }) });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error ?? `Erreur ${r.status}`);
      setDbl((d) => ({ ...d, busy: false, groupes: x.groupes ?? [], cout: x.cout }));
    } catch (e) {
      setDbl((d) => ({ ...d, busy: false, err: e.message }));
    }
  };
  const evidents = doublonsEvidents(projet).map((g) => ({ garder: g.a, doublon: g.b, raison: g.raison }));
  const paires = [...evidents, ...(dbl.groupes ?? [])].filter((g, i, t) => parId(g.garder) && parId(g.doublon) && !dbl.ignores.includes(`${g.garder}|${g.doublon}`) && t.findIndex((h) => [h.garder, h.doublon].sort().join() === [g.garder, g.doublon].sort().join()) === i);
  const maj = (a, statut) => {
    let raison = "";
    if (statut === "ecarte") {
      const r = window.prompt("Pourquoi l'écarter ? (ex. promesse santé interdite, doublon, marché trop petit)", "");
      if (r === null) return;
      raison = r.trim();
    }
    let l = decisions.filter((x) => x.id !== a.id);
    if (statut === "principal") l = l.map((x) => (x.statut === "principal" ? { ...x, statut: "secondaire" } : x));
    if (statut !== "a-trier") l.push({ id: a.id, texte: a.texte, source: a.source, statut, ...(raison ? { raison } : {}) });
    enregistrer(l);
  };
  // Avatars cités dans la recherche (2026-12-20) : en lecture ; « Ajouter » le met dans « À trier ».
  const cites = trouveIci(projet, "recherche/avatars");
  const dejaLa = (t) => liste.some((a) => a.id === cleAvatar(t) || memeAvatar(a.texte, t) || (a.aussi ?? []).some((v) => memeAvatar(v.texte, t)));
  const ajouter = (x) => set("avatarsListe", [...decisions, { id: cleAvatar(x.texte), texte: x.texte, source: `Fiche produit (${x.source.split(" · ")[0]})`, statut: "a-trier" }]);
  if (!liste.length && !cites.nb) return null;
  const groupes = [
    ["principal", "Avatar principal", "Toutes les pages et les pubs parlent d'abord à cette personne."],
    ["secondaire", "Avatars secondaires", "Pour un angle ou une campagne à part."],
    ["a-trier", "À trier", "Proposés par la recherche, la fiche produit, les angles ou le brief."],
    ["ecarte", "Écartés", "Les agents ne les reproposent plus."],
  ];
  const boutons = (a) =>
    [
      ["principal", "Principal"],
      ["secondaire", "Secondaire"],
      ["ecarte", "Écarter"],
      ["a-trier", "Remettre à trier"],
    ]
      .filter(([s]) => s !== a.statut && !(s === "a-trier" && a.statut === "a-trier"))
      .map(([s, l]) => (
        <button key={s} type="button" className="cat-btn cat-btn--ghost cat-av__btn" onClick={() => maj(a, s)}>
          {l}
        </button>
      ));
  const sansPrincipal = !liste.some((a) => a.statut === "principal");
  return (
    <section className="cat-panel cat-av">
      <h3>Les avatars du projet</h3>
      <p className="cat-muted cat-fd__aide">
        Une seule liste pour tout le projet. Choisis l'avatar principal, garde 1 ou 2 secondaires et écarte le reste en disant pourquoi. Tous les agents (offre, angles, message, pages, pubs) suivent ce choix et ne proposent plus d'autres avatars.
      </p>
      {sansPrincipal && <p className="cat-av__alerte">Pas encore d'avatar principal : les agents ne savent pas à qui parler en priorité.</p>}
      <div className="cat-av__doublons">
        <button type="button" className="cat-btn cat-btn--ghost" disabled={dbl.busy || liste.length < 2} onClick={chercherDoublons} title="Claude compare tous les avatars, même écrits avec d'autres mots (environ 1 minute, sur ton forfait Claude)">
          {dbl.busy ? "Claude compare les avatars…" : "🔎 Chercher les doublons"}
        </button>
        {dbl.err && <span className="cat-av__alerte">{dbl.err}</span>}
        {dbl.groupes && !paires.length && <span className="cat-muted">Aucun doublon trouvé.{dbl.cout ? ` (${dbl.cout.usd} $ au prix catalogue, sur ton forfait)` : ""}</span>}
        {paires.map((g) => {
          const a = parId(g.garder);
          const b = parId(g.doublon);
          return (
            <div key={`${g.garder}|${g.doublon}`} className="cat-av__paire">
              <p>
                <strong>Doublon possible :</strong> « {b.texte.slice(0, 140)} » ({NOM_STATUT_AV[b.statut] ?? b.statut}) et « {a.texte.slice(0, 140)} » ({NOM_STATUT_AV[a.statut] ?? a.statut}).{g.raison ? ` ${g.raison}` : ""}
              </p>
              <span className="cat-av__actions">
                <button type="button" className="cat-btn cat-av__btn" onClick={() => fusionner(a, b)}>Garder « {a.texte.slice(0, 40)}… »</button>
                <button type="button" className="cat-btn cat-btn--ghost cat-av__btn" onClick={() => fusionner(b, a)}>Garder l'autre</button>
                <button type="button" className="cat-btn cat-btn--ghost cat-av__btn" onClick={() => setDbl((d) => ({ ...d, ignores: [...d.ignores, `${g.garder}|${g.doublon}`] }))}>Pas un doublon</button>
              </span>
            </div>
          );
        })}
      </div>
      {groupes.map(([s, titre, aide]) => {
        const g = liste.filter((a) => a.statut === s);
        if (!g.length) return null;
        const corps = g.map((a) => (
          <div key={a.id} className={`cat-av__ligne is-${s}`}>
            <p>{a.texte}</p>
            <div className="cat-av__pied">
              <span className="cat-muted">
                {a.source}
                {a.aussi?.length ? ` · aussi proposé par : ${[...new Set(a.aussi.map((v) => v.source))].join(", ")}` : ""}
                {a.raison ? ` · écarté : ${a.raison}` : ""}
              </span>
              <span className="cat-av__actions">{boutons(a)}</span>
            </div>
          </div>
        ));
        return s === "ecarte" ? (
          <details key={s} className="cat-av__groupe">
            <summary className="cat-fd__res-titre">{titre} ({g.length})</summary>
            {corps}
          </details>
        ) : (
          <div key={s} className={`cat-av__groupe${s === "a-trier" && g.length ? " is-atrier" : ""}`}>
            <h4 className="cat-fd__res-titre">{titre}{s === "a-trier" ? ` (${g.length})` : ""}</h4>
            <p className="cat-muted">{aide}</p>
            {corps}
          </div>
        );
      })}
      {cites.nb > 0 && (
        <details className="cat-av__groupe ar ar--dans">
          <summary className="cat-fd__res-titre">Avatars cités dans ta recherche ({cites.nb})</summary>
          <p className="cat-muted">Ce que les avis, les sites et les agents disent des acheteurs, dans la fiche produit. Ils ne comptent pas comme avatars tant que tu ne les ajoutes pas.</p>
          <Groupes r={cites} ouvert bouton={(x) => (dejaLa(x.texte) ? <span className="ar__fait">✓ Dans ta liste</span> : <button type="button" className="cat-link" onClick={() => ajouter(x)}>Ajouter à trier</button>)} />
        </details>
      )}
    </section>
  );
}
// ---- Chef de projet IA (coordinateur, premier lot, 2026-11-27) ----
// Enchaîne les agents « Préparer » par phases et s'arrête à chaque décision.
const ETAPE_NOM = { produit: "Produit", recherche: "Recherche client", offre: "Offre", hormozi: "Vérification Hormozi", mecanisme: "Mécanisme", message: "Message central", angles: "Angles", brief: "Brief" };
function ChefDeProjet({ projet, onFini }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [ouvert, setOuvert] = useState(() => localStorage.getItem("atl-chef-ouvert") !== "0");
  const tourne = d?.run?.statut === "en cours";
  const avant = useRef(null);
  const charger = () =>
    fetch(`/api/coordinateur/${projet}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => {
        if (!x) return;
        // Fin d'une phase : les propositions arrivent dans la page.
        if (avant.current === "en cours" && x.run?.statut !== "en cours") onFini?.();
        avant.current = x.run?.statut ?? null;
        setD(x);
      })
      .catch(() => {});
  useEffect(() => {
    charger();
  }, [projet]);
  useEffect(() => {
    if (!tourne) return;
    const t = setInterval(charger, 4000);
    return () => clearInterval(t);
  }, [tourne, projet]);
  useEffect(() => localStorage.setItem("atl-chef-ouvert", ouvert ? "1" : "0"), [ouvert]);
  async function lancer(ph) {
    setErr(null);
    if (!window.confirm(`Lancer « ${ph.titre} » ? Le chef de projet enchaîne ${ph.etapes.map((e) => ETAPE_NOM[e] ?? e).join(", ")} (≈ ${ph.cout.toFixed(2)} $ au plus), puis s'arrête pour que tu tries. Rien n'est validé à ta place.`)) return;
    const r = await fetch(`/api/coordinateur/${projet}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phase: ph.id }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setErr(b?.error ?? "Échec");
    avant.current = "en cours";
    charger();
  }
  if (!d) return null;
  const run = d.run;
  const prochaine = d.phases.find((ph) => !ph.faite || ph.aTrier) ?? null;
  return (
    <section className="cat-panel cat-chef cat-fd__boite">
      <div className="cat-fd__boite-g">
      <div className="cat-chef__head">
        <h3>🧭 Chef de projet IA</h3>
        <button type="button" className="cat-link" onClick={() => setOuvert((o) => !o)}>
          {ouvert ? "Replier" : "Déplier"}
        </button>
      </div>
      {ouvert && <p className="cat-muted">Il prépare les Fondations à ta place, phase par phase, avec les agents « Préparer », et s'arrête à chaque décision : tout arrive en propositions à trier, rien n'est validé sans toi. Le plafond de dépense du projet s'applique.</p>}
      </div>
      {ouvert && (
        <div className="cat-fd__boite-d">
          <ol className="cat-chef__phases">
            {d.phases.map((ph) => {
              const actif = run?.phase === ph.id ? run : null;
              return (
                <li key={ph.id} className={`cat-chef__phase${ph.enCours ? " is-run" : ph.faite && !ph.aTrier ? " is-ok" : ""}`}>
                  <b>{ph.titre}</b> <span className="cat-muted">· {ph.etapes.map((e) => ETAPE_NOM[e] ?? e).join(", ")}</span>
                  <div className="cat-chef__etat">
                    {ph.enCours ? (
                      <span>⏳ En cours : {(actif?.etapes ?? []).map((e) => `${ETAPE_NOM[e.etape] ?? e.etape} ${e.statut === "fait" ? "✓" : e.statut === "en cours" ? "…" : e.statut === "erreur" ? "⚠" : "·"}`).join("  ")}</span>
                    ) : ph.aTrier ? (
                      <span className="is-warn">
                        {ph.aTrier} proposition(s) à trier plus bas. {ph.arret}
                      </span>
                    ) : ph.faite ? (
                      <span className="cat-muted">✓ Préparée.</span>
                    ) : (
                      <span className="cat-muted">À faire.</span>
                    )}
                    {actif && ["erreur", "interrompu"].includes(actif.statut) && <span className="is-warn"> · {actif.statut === "interrompu" ? "Interrompue (serveur redémarré)" : `Arrêtée : ${actif.erreur ?? "erreur"}`}. Relancer reprend où elle s'était arrêtée.</span>}
                  </div>
                  {!ph.enCours && !tourne && (ph.id === prochaine?.id || !ph.faite) && (
                    <span className="cat-chef__btn">
                      <button type="button" className="cat-btn cat-btn--ghost" disabled={Boolean(ph.bloque)} title={ph.bloque ?? ""} onClick={() => lancer(ph)}>
                        {ph.faite ? "✨ Relancer" : actif && ["erreur", "interrompu"].includes(actif.statut) ? "✨ Reprendre" : "✨ Lancer"} (≈ {ph.cout.toFixed(2)} $ au plus)
                      </button>
                      {ph.bloque && <small className="cat-muted">{ph.bloque}</small>}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          {err && <p className="cat-flash is-error">⚠ {err}</p>}
        </div>
      )}
    </section>
  );
}

// Étape des Fondations où se range chaque champ (2026-12-04) : l'encadré
// « Propositions des agents » ne montre que celles de l'étape ouverte.
// null = champ inconnu : montré partout.
const NOMS_ETAPES_FD = ["Dossier produit", "Clients & preuves", "Offre & message", "Angles & campagne", "Contenu des pages"];
const CHAMP_CONNU = /^(role|usage|lien|qui|douleur|echec|curiosite|aggravation|sites|offreFiche)$|^collecte|^(resultats|brief|offre|message)\./;
const etapeDuChamp = (champ) => (CHAMP_CONNU.test(String(champ ?? "")) ? lieuDuChamp(champ).etape : null);
function PropositionsAgents({ rep, set, offre = {}, setOffre = null, msg = null, setMsg = null, fiche = null, setFiche = null, brief = {}, setBrief = null, projet = null, rafraichir = null, step = null, mode = null, onStep = null }) {
  const ia = useContext(IAContexte);
  const l = rep.brouillonsAgents ?? [];
  const [edits, setEdits] = useState({});
  const [filtreD, setFiltreD] = useState(null); // écran Décisions IA
  const [voirHisto, setVoirHisto] = useState(false);
  const [ouverts, setOuverts] = useState(() => new Set()); // questions ouvertes dans Décisions IA
  const maj = (id, patch) => set("brouillonsAgents", l.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const champDe = (b) => edits[b.id]?.champ ?? b.champ;
  const texteDe = (b) => edits[b.id]?.texte ?? b.texte;
  const edite = (b, patch) => setEdits((e) => ({ ...e, [b.id]: { champ: champDe(b), texte: texteDe(b), ...patch } }));
  const ajouterTexte = (cur, texte) => (String(cur ?? "").trim() ? `${String(cur).replace(/\s+$/, "")}\n${texte}` : texte);
  const retirerTexte = (cur, texte) => {
    cur = String(cur ?? "");
    const i = texte ? cur.lastIndexOf(texte) : -1;
    return i < 0 ? cur : (cur.slice(0, i).replace(/\n$/, "") + cur.slice(i + texte.length)).replace(/^\n/, "");
  };
  const [err, setErr] = useState(null);
  // Les 3 objections sont pleines : l'utilisateur choisit celle à remplacer.
  const [choixObj, setChoixObj] = useState(null); // { id, o, r }
  const decoupe = (texte) => texte.replace(/^\s*objection\s*:\s*/i, "").split(/\s*(?:→|->|\bR[ée]ponse\s*:)\s*/i);
  // Lot 2 : une proposition peut viser le questionnaire, l'offre, le message central ou les résultats.
  async function ecrire(champ, texte, annule = false) {
    const [zone, k] = champ.includes(".") ? champ.split(".") : ["reponses", champ];
    if (zone === "reponses") return set(k, annule ? retirerTexte(rep[k], texte) : ajouterTexte(rep[k], texte)), true;
    if (zone === "offre" && setOffre) return setOffre({ ...offre, [k]: annule ? retirerTexte(offre?.[k], texte) : ajouterTexte(offre?.[k], texte) }), true;
    if (zone === "message" && setMsg) {
      const m = normalizeMessage(msg);
      if (k === "objection") {
        // « objection → réponse » ou « Objection : … Réponse : … ».
        const [o, r] = texte.replace(/^\s*objection\s*:\s*/i, "").split(/\s*(?:→|->|\bR[ée]ponse\s*:)\s*/i);
        if (annule) {
          // Audit F07 (2026-11-30) : objection ET réponse doivent être encore
          // celles ajoutées ; une réponse corrigée depuis n'est jamais effacée.
          const i = m.objections.findIndex((x) => String(x.objection).trim() === String(o ?? texte).trim());
          if (i < 0) return true;
          if (String(m.objections[i].reponse ?? "").trim() !== String(r ?? "").trim()) return dejaModifie();
          return setMsg({ ...m, objections: m.objections.map((x, j) => (j === i ? { objection: "", reponse: "" } : x)) }), true;
        }
        const i = m.objections.findIndex((x) => !x.objection.trim());
        if (i < 0) return "choisir";
        return setMsg({ ...m, objections: m.objections.map((x, j) => (j === i ? { objection: o ?? texte, reponse: r ?? "" } : x)) }), true;
      }
      // Promesse déjà écrite (2026-11-26) : une nouvelle promesse devient une variante.
      if (k === "promesse" && (annule ? m.variantes.includes(texte) : String(m.promesse).trim() && String(m.promesse).trim() !== texte)) {
        return setMsg({ ...m, variantes: annule ? m.variantes.filter((x) => x !== texte) : [...new Set([...m.variantes.filter((x) => x.trim()), texte])] }), true;
      }
      return setMsg({ ...m, [k]: annule ? retirerTexte(m[k], texte) : ajouterTexte(m[k], texte) }), true;
    }
    // Brief (2026-11-25) : une case vide reçoit la proposition ; une case déjà
    // remplie n'est pas écrasée (vide-la d'abord) ; les champs à choix prennent une valeur de la liste.
    if (zone === "brief" && setBrief) {
      if (annule) return String(brief?.[k] ?? "") === String(valeurBrief(k, texte) ?? "") ? (setBrief({ ...(brief ?? {}), [k]: "" }), true) : dejaModifie();
      const v = CHOIX_BRIEF[k] ? CHOIX_BRIEF[k].find((x) => texte.toLowerCase().includes(x)) : texte;
      if (!v) return setErr(`Valeur inconnue pour ce champ du brief : « ${texte} ».`), false;
      // Case déjà remplie (2026-11-26) : la proposition REMPLACE la valeur, gardée pour « Annuler ».
      return setBrief({ ...(brief ?? {}), [k]: v }), true;
    }
    if (zone === "resultats" && projet) {
      const r = await fetch(`/api/brouillons/${projet}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resultat", champ, texte, annuler: annule }) }).catch(() => null);
      if (!r?.ok) return setErr("Les résultats n'ont pas pu être mis à jour."), false;
      return true;
    }
    return false;
  }
  async function accepter(b) {
    setErr(null);
    if (b.champ === "offreFiche" && b.valeur && setFiche) {
      // Remplit seulement les cases vides ; garde la fiche d'avant pour « Annuler ».
      maj(b.id, { statut: "accepté", champ: "offreFiche", ficheAvant: fiche ?? null, decideLe: new Date().toISOString() });
      setFiche(remplirVides(fiche, b.valeur));
      return;
    }
    const champ = champDe(b);
    const texte = texteDe(b).trim();
    const avantBrief = champ.startsWith("brief.") ? String(brief?.[champ.slice(6)] ?? "") : undefined;
    const r = texte ? await ecrire(champ, texte) : false;
    if (r === true && avantBrief) {
      maj(b.id, { statut: "accepté", champ, ajoute: texte, briefAvant: avantBrief, decideLe: new Date().toISOString() });
      return;
    }
    if (r === "choisir") {
      const [o, rep2] = decoupe(texte);
      return setChoixObj({ id: b.id, o: o ?? texte, r: rep2 ?? "" });
    }
    if (!r) return;
    maj(b.id, { statut: "accepté", champ, ajoute: texte, decideLe: new Date().toISOString() });
    // Résultats écrits côté serveur : on recharge APRÈS avoir noté la décision.
    if (champ.startsWith("resultats.")) rafraichir?.();
  }
  // Remplace l'objection n° i du message central par la proposition choisie.
  function remplacerObjection(b, i) {
    const m = normalizeMessage(msg);
    const avant = m.objections[i];
    setMsg({ ...m, objections: m.objections.map((x, j) => (j === i ? { objection: choixObj.o, reponse: choixObj.r } : x)) });
    maj(b.id, { statut: "accepté", champ: "message.objection", ajoute: texteDe(b).trim(), remplace: { index: i, avant, pose: { objection: choixObj.o, reponse: choixObj.r } }, decideLe: new Date().toISOString() });
    setChoixObj(null);
  }
  // « Annuler » sûr (avis ChatGPT, 2026-11-26) : on ne défait une proposition
  // que si son résultat est encore là tel quel ; sinon on garde la correction.
  const dejaModifie = () => (setErr("Tu as modifié ce champ depuis que tu as ajouté la proposition : je ne l'annule pas, pour ne pas effacer ta correction. Corrige-le à la main si besoin."), false);
  const valeurBrief = (k, texte) => (CHOIX_BRIEF[k] ? CHOIX_BRIEF[k].find((x) => String(texte).toLowerCase().includes(x)) : texte);
  async function annuler(b) {
    setErr(null);
    if (b.remplace && setMsg) {
      const m = normalizeMessage(msg);
      const [o, r] = decoupe(String(b.ajoute ?? ""));
      // Audit F07 : on compare l'objection ET la réponse posées (une réponse
      // corrigée depuis bloque l'annulation au lieu d'être effacée).
      const pose = b.remplace.pose ?? { objection: o ?? b.ajoute ?? "", reponse: r ?? "" };
      const cur = m.objections[b.remplace.index] ?? {};
      if (String(cur.objection ?? "").trim() !== String(pose.objection ?? "").trim() || String(cur.reponse ?? "").trim() !== String(pose.reponse ?? "").trim()) return dejaModifie();
      setMsg({ ...m, objections: m.objections.map((x, j) => (j === b.remplace.index ? b.remplace.avant : x)) });
      maj(b.id, { statut: "proposé", ajoute: undefined, remplace: undefined, decideLe: undefined });
      return;
    }
    if (b.briefAvant !== undefined && setBrief) {
      const k = String(b.champ).slice(6);
      if (String(brief?.[k] ?? "") !== String(valeurBrief(k, b.ajoute ?? "") ?? "")) return dejaModifie();
      setBrief({ ...(brief ?? {}), [String(b.champ).slice(6)]: b.briefAvant });
      maj(b.id, { statut: "proposé", ajoute: undefined, briefAvant: undefined, decideLe: undefined });
      return;
    }
    if (b.champ === "offreFiche" && setFiche) {
      // La fiche doit être exactement celle qu'a produite la proposition.
      if (b.valeur && JSON.stringify(fiche ?? null) !== JSON.stringify(remplirVides(b.ficheAvant ?? null, b.valeur))) return dejaModifie();
      setFiche(b.ficheAvant ?? null);
      maj(b.id, { statut: "proposé", ficheAvant: undefined, decideLe: undefined });
      return;
    }
    if (b.ajoute && !(await ecrire(b.champ, b.ajoute, true))) return;
    maj(b.id, { statut: "proposé", ajoute: undefined, decideLe: undefined });
    if (String(b.champ).startsWith("resultats.")) rafraichir?.();
  }
  const ordre = Object.keys(CHAMPS_BROUILLON);
  // Ce qui est déjà dans le champ n'est pas reproposé (2026-11-26).
  const norm = (x) => String(x ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const valeurDe = (champ) => {
    const [zone, k] = String(champ).includes(".") ? String(champ).split(".") : ["reponses", champ];
    if (zone === "reponses") return rep[k];
    if (zone === "offre") return offre?.[k];
    if (zone === "brief") return brief?.[k];
    if (zone === "message" && msg) {
      const m = normalizeMessage(msg);
      return k === "objection" ? m.objections.map((x) => `${x.objection} ${x.reponse}`).join("\n") : m[k];
    }
    return "";
  };
  const dejaDedans = (b) => {
    const t = norm(b.texte);
    const v = norm(valeurDe(b.champ));
    if (!t || !v) return false;
    return String(b.champ).startsWith("brief.") ? v === t : v.includes(t);
  };
  const ici = (b) => step == null || etapeDuChamp(b.champ) == null || etapeDuChamp(b.champ) === step;
  const tousProposes = l.filter((b) => b.statut === "proposé");
  const proposes = tousProposes.filter(ici);
  const nbDeja = proposes.filter(dejaDedans).length;
  const attente = proposes.filter((b) => !dejaDedans(b)).sort((a, b) => ordre.indexOf(a.champ) - ordre.indexOf(b.champ));
  // Ce qui attend dans les autres étapes : rappelé en une ligne.
  const ailleurs = {};
  for (const b of tousProposes) if (!ici(b) && !dejaDedans(b)) ailleurs[etapeDuChamp(b.champ)] = (ailleurs[etapeDuChamp(b.champ)] ?? 0) + 1;
  const actuelBrief = (champ) => (String(champ).startsWith("brief.") ? String(brief?.[String(champ).slice(6)] ?? "").trim() : "");
  const nbDe = (champ) => attente.filter((b) => b.champ === champ).length;
  function rejeterGroupe(champ) {
    if (!window.confirm(`Rejeter les ${nbDe(champ)} proposition(s) « ${CHAMPS_BROUILLON[champ] ?? champ} » ? (tu pourras les remettre depuis l'historique)`)) return;
    const le = new Date().toISOString();
    set("brouillonsAgents", l.map((b) => (b.statut === "proposé" && b.champ === champ ? { ...b, statut: "rejeté", decideLe: le } : b)));
  }
  const faits = l.filter((b) => b.statut !== "proposé" && b.statut !== "prérempli").filter(ici); // historique de l étape ouverte (2026-12-04)
  const date = (s) => (s ? new Date(s).toLocaleDateString("fr-CA") : "");
  // Écran « Décisions IA » (refonte, lot 3, 2026-12-07, comme le modèle) :
  // toutes les propositions du projet, triées par état ; « Reprendre dans le
  // champ » et « Rejeter » utilisent la même logique que l'encadré des étapes.
  if (mode === "decisions") {
    const pre = ia.pre;
    const preIds = new Set(pre.map((b) => b.id));
    const etatDe = (b) => (preIds.has(b.id) ? "prérempli" : b.statut ?? "proposé");
    const groupes = {
      proposé: tousProposes.filter((b) => !preIds.has(b.id)),
      prérempli: pre,
      accepté: l.filter((b) => b.statut === "accepté" && !preIds.has(b.id)),
      rejeté: l.filter((b) => b.statut === "rejeté"),
      tous: l,
    };
    // Infos cochées dans la fiche avant le 2026-12-09 : revenues « proposé » par erreur.
    const cochees = tousProposes.filter((b) => b.origine?.type === "cellule" && !String(b.champ).includes("."));
    function accepterCochees() {
      const le = new Date().toISOString();
      const parChamp = {};
      for (const b of cochees) parChamp[b.champ] = [...(parChamp[b.champ] ?? []), String(b.texte).trim()];
      const dejaLa = new Set(cochees.filter((b) => String(rep[b.champ] ?? "").includes(String(b.texte).trim())).map((b) => b.id));
      for (const [k, textes] of Object.entries(parChamp)) set(k, [...new Set(textes)].filter((x) => !String(rep[k] ?? "").includes(x)).reduce((cur, x) => ajouterTexte(cur, x), rep[k]));
      const ids = new Set(cochees.map((b) => b.id));
      set("brouillonsAgents", l.map((b) => (ids.has(b.id) ? { ...b, statut: "accepté", ...(dejaLa.has(b.id) ? {} : { ajoute: String(b.texte).trim() }), decideLe: le } : b)));
    }
    const filtre = filtreD ?? (groupes.proposé.length ? "proposé" : pre.length ? "prérempli" : "tous");
    const liste = groupes[filtre] ?? [];
    // Le filtre reste sur l état choisi après une décision (sinon il sauterait à « tous »).
    const fige = (f) => (...args) => (setFiltreD(filtre), f(...args));
    const quand = (x) => (x ? new Date(x).toLocaleString("fr-CA", { dateStyle: "medium", timeStyle: "short" }) : "");
    // Regroupement par question (2026-12-09) : une ligne repliable par champ, dans l'ordre des Fondations.
    const ordreQ = Object.keys(CHAMPS_BROUILLON);
    const parQ = {};
    for (const x of liste) {
      const c = etatDe(x) === "proposé" ? champDe(x) : x.champ;
      (parQ[c] = parQ[c] ?? []).push(x);
    }
    const groupesQ = Object.entries(parQ)
      .map(([champ, items]) => ({ champ, items }))
      .sort((x, y) => (ordreQ.indexOf(x.champ) + 1 || 999) - (ordreQ.indexOf(y.champ) + 1 || 999));
    // Recherche : sous-groupes selon le début du texte (« Marché : … », « Mots des clients : … »).
    const sousGroupes = (items) => {
      const m = {};
      for (const x of items) {
        const r = /^([A-ZÉÈÀ][^:]{1,40}) : /.exec(String(x.ajoute ?? x.texte ?? ""));
        const k = r ? r[1] : "Autres";
        (m[k] = m[k] ?? []).push(x);
      }
      return Object.entries(m).sort((x, y) => y[1].length - x[1].length);
    };
    const carteDecision = (b) => {
          const e = etatDe(b);
          const ouvrable = e === "proposé";
          const etape = etapeDeChampFd(ouvrable ? champDe(b) : b.champ);
          return (
            <article key={b.id} className="cat-panel rp-dec__carte">
              <h3>{CHAMPS_BROUILLON[ouvrable ? champDe(b) : b.champ] ?? b.champ}</h3>
              <div className="rp-dec__meta">
                <span className={`cat-badge rp-etat is-${e}`}>{e}</span>
                <span className="cat-muted">
                  {b.agent ? String(b.agent).replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "") : b.source ?? "agent"}
                  {b.le ? ` · ${quand(b.le)}` : ""}
                </span>
              </div>
              <p className="rp-dec__texte">{ouvrable ? texteDe(b) : b.ajoute ?? b.texte}</p>
              {ouvrable && dejaDedans(b) && <p className="cat-muted">Ce texte est déjà dans le champ : tu peux sans doute la rejeter.</p>}
              <details className="rp-dec__details">
                <summary>Tous les détails, provenance et valeur proposée</summary>
                {ouvrable ? (
                  <div className="rp-dec__edit">
                    <label>
                      <span>Champ des Fondations où le reprendre</span>
                      <select value={champDe(b)} onChange={(ev) => edite(b, { champ: ev.target.value })}>
                        {Object.entries(CHAMPS_BROUILLON).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Texte à reprendre (tu peux le corriger avant)</span>
                      <textarea rows={3} value={texteDe(b)} onChange={(ev) => edite(b, { texte: ev.target.value })} />
                    </label>
                  </div>
                ) : (
                  <p>
                    Champ : {CHAMPS_BROUILLON[b.champ] ?? b.champ}
                    {b.ajoute && norm(b.ajoute) !== norm(b.texte) ? ` · texte d'origine de l'agent : « ${b.texte} »` : ""}
                  </p>
                )}
                <p className="cat-muted">
                  Source : {b.source ?? "—"}
                  {b.agent ? ` · ${b.agent}` : ""}
                  {b.decideLe ? ` · décidé le ${quand(b.decideLe)}` : ""}
                  {b.prerempliLe ? ` · prérempli le ${quand(b.prerempliLe)}` : ""}
                </p>
                <p className="cat-muted">« Reprendre dans le champ » ajoute le texte à la fin du champ, sans rien remplacer. Ce n'est pas une preuve. Pense à enregistrer.</p>
              </details>
              <div className="rp-dec__btns">
                {ouvrable && (
                  <>
                    <button type="button" className="cat-btn" disabled={!texteDe(b).trim()} onClick={fige(() => accepter(b))}>
                      {actuelBrief(champDe(b)) ? "Remplacer par celle-ci" : "Reprendre dans le champ"}
                    </button>
                    <button type="button" className="cat-btn cat-btn--ghost" onClick={fige(() => maj(b.id, { statut: "rejeté", decideLe: new Date().toISOString() }))}>
                      Rejeter
                    </button>
                  </>
                )}
                {e === "prérempli" && (
                  <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onStep?.(etape)}>
                    Voir et valider · {NOMS_ETAPES_FD[etape]}
                  </button>
                )}
                {e === "accepté" && (
                  <button type="button" className="cat-btn cat-btn--ghost" onClick={fige(() => annuler(b))} title="Retire ce texte du champ (s'il y est encore tel quel) et remet la proposition à trier">
                    Annuler
                  </button>
                )}
                {e === "rejeté" && (
                  <button type="button" className="cat-btn cat-btn--ghost" onClick={fige(() => maj(b.id, { statut: "proposé", decideLe: undefined }))}>
                    Remettre à trier
                  </button>
                )}
                {e !== "prérempli" && onStep && (
                  <button type="button" className="cat-link" onClick={() => onStep(etape)}>
                    Voir le champ · {NOMS_ETAPES_FD[etape]}
                  </button>
                )}
              </div>
              {choixObj?.id === b.id && (
                <div className="cat-fd__remplacer">
                  <span className="cat-muted">Tes 3 objections sont déjà remplies. Laquelle remplacer par celle-ci ?</span>
                  {normalizeMessage(msg).objections.map((x, i) => (
                    <div key={i} className="cat-fd__remplacerl">
                      <span>
                        <b>{i + 1}.</b> {x.objection || "(vide)"} {x.reponse ? <span className="cat-muted">→ {x.reponse}</span> : null}
                      </span>
                      <button type="button" className="cat-btn cat-btn--ghost" onClick={() => remplacerObjection(b, i)}>
                        Remplacer celle-ci
                      </button>
                    </div>
                  ))}
                  <button type="button" className="cat-link" onClick={() => setChoixObj(null)}>
                    Annuler
                  </button>
                </div>
              )}
            </article>
          );
    };
    return (
      <div className="rp-dec">
        <div className="rp-dec__filtre">
          <label>
            <span>État des propositions</span>
            <select value={filtre} onChange={(e) => setFiltreD(e.target.value)}>
              {Object.keys(groupes).map((k) => (
                <option key={k} value={k}>
                  {k} ({groupes[k].length})
                </option>
              ))}
            </select>
          </label>
          <span className="rp-dec__total">
            {l.length} au total : {l.filter((b) => b.statut === "accepté").length} acceptée(s), {tousProposes.length} à décider{groupes.rejeté.length ? `, ${groupes.rejeté.length} rejetée(s)` : ""}
          </span>
        </div>
        {cochees.length > 0 && (
          <p className="rp-dec__cochees">
            {cochees.length} proposition(s) viennent d'infos que tu as déjà cochées dans la fiche produit.{" "}
            <button type="button" className="psf-btn is-primaire" onClick={accepterCochees}>
              Accepter les {cochees.length} infos déjà cochées dans la fiche
            </button>
          </p>
        )}
        {err && <p className="cat-flash is-error">⚠ {err}</p>}
        {!liste.length && <p className="cat-muted">Aucune proposition dans cet état.</p>}
        {filtre === "prérempli" && pre.length > 0 && <PrerempliIA />}
        {filtre !== "prérempli" && liste.length > 0 && (
          <p className="rp-dec__outils">
            {groupesQ.length} question(s).{" "}
            <button type="button" className="cat-link" onClick={() => setOuverts(ouverts.size ? new Set() : new Set(groupesQ.map((g) => g.champ)))}>
              {ouverts.size ? "Tout replier" : "Tout ouvrir"}
            </button>
          </p>
        )}
        {filtre !== "prérempli" && groupesQ.map((g) => {
          const ouvert = ouverts.has(g.champ);
          const nbAttente = g.items.filter((b) => etatDe(b) === "proposé").length;
          const nbAcc = g.items.filter((b) => etatDe(b) === "accepté").length;
          const sous = g.champ === "collecteAutres" ? sousGroupes(g.items) : [["", g.items]];
          return (
            <section key={g.champ} className={`rp-dec__groupe${ouvert ? " is-ouvert" : ""}`}>
              <button type="button" className="rp-dec__groupe-tete" aria-expanded={ouvert} onClick={() => setOuverts((s) => { const n = new Set(s); n.has(g.champ) ? n.delete(g.champ) : n.add(g.champ); return n; })}>
                <span className="rp-dec__chev">{ouvert ? "▾" : "▸"}</span>
                <b>{CHAMPS_BROUILLON[g.champ] ?? g.champ}</b>
                <span className="rp-dec__compte">
                  {nbAttente > 0 && <i className="is-attente">{nbAttente} à décider</i>}
                  {nbAcc > 0 && <i>{nbAcc} acceptée(s)</i>}
                  {g.items.length - nbAttente - nbAcc > 0 && <i>{g.items.length - nbAttente - nbAcc} autre(s)</i>}
                </span>
              </button>
              {ouvert &&
                sous.map(([titre, items]) => (
                  <div key={titre || "tout"} className="rp-dec__sous">
                    {titre && <p className="rp-dec__sous-titre">{titre} <small>({items.length})</small></p>}
                    {items.map(carteDecision)}
                  </div>
                ))}
            </section>
          );
        })}
      </div>
    );
  }
  // Retour anticipé seulement ici, après tous les hooks (avis ChatGPT, 2026-11-26).
  if (!l.length) return null;
  if (!attente.length && !nbDeja && !Object.keys(ailleurs).length && step === 4) return null;
  return (
    <section className="cat-panel cat-fd__props cat-fd__boite">
      <div className="cat-fd__boite-g">
      <h3>
        Propositions des agents{step != null ? ` · ${NOMS_ETAPES_FD[step]}` : ""} {attente.length > 0 && <span className="cat-fd__propsnb">{attente.length} à trier</span>}
      </h3>
      {Object.keys(ailleurs).length > 0 && (
        <p className="cat-muted">
          Dans les autres étapes : {Object.entries(ailleurs).sort(([a], [b]) => a - b).map(([e, n]) => `${NOMS_ETAPES_FD[e]} (${n})`).join(" · ")}. Elles s'affichent dans leur étape.
        </p>
      )}
      {nbDeja > 0 && <p className="cat-muted">{nbDeja} proposition(s) masquée(s) : leur texte est déjà dans tes champs.</p>}
      <p className="cat-muted">
        Trouvées par les agents de recherche (chat ou grille de la Recherche). « Ajouter au champ » met le texte à la fin du champ choisi, sans rien remplacer, et veut dire « je veux m'en servir » : ce n'est pas une preuve. Une accroche de concurrent ne décrit pas ton produit. Pense à enregistrer.
      </p>
      </div>
      <div className="cat-fd__boite-d">
      {attente.map((b, i) => (
        <div key={b.id}>
        {(i === 0 || attente[i - 1].champ !== b.champ) && (
          <div className="cat-fd__propgrp" data-champ={b.champ}>
            <b>{CHAMPS_BROUILLON[b.champ] ?? b.champ}</b> <span className="cat-muted">({nbDe(b.champ)})</span>
            <button type="button" className="cat-link" onClick={() => rejeterGroupe(b.champ)}>
              Rejeter les {nbDe(b.champ)}
            </button>
            {actuelBrief(b.champ) && (
              <div className="cat-fd__actuel">
                Déjà choisi : « {actuelBrief(b.champ)} ». Ce sont des alternatives : garde ton choix (rejette-les) ou remplace-le.
              </div>
            )}
          </div>
        )}
        <div className="cat-fd__prop">
          <div className="cat-fd__propbar">
            <select value={champDe(b)} onChange={(e) => edite(b, { champ: e.target.value })} aria-label="Champ des Fondations">
              {Object.entries(CHAMPS_BROUILLON).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <small className="cat-muted">
              [{b.source}]{b.agent ? ` · ${String(b.agent).replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "")}` : ""} · {date(b.le)}
            </small>
          </div>
          <textarea rows={2} value={texteDe(b)} onChange={(e) => edite(b, { texte: e.target.value })} aria-label="Texte proposé" />
          <span className="cat-fd__propbtns">
            <button type="button" className="cat-btn" disabled={!texteDe(b).trim()} onClick={() => accepter(b)}>
              {actuelBrief(champDe(b)) ? "Remplacer par celle-ci" : champDe(b) === "message.promesse" && String(normalizeMessage(msg).promesse).trim() ? "Ajouter aux variantes" : "Ajouter au champ"}
            </button>
            <button type="button" className="cat-link" onClick={() => maj(b.id, { statut: "rejeté", decideLe: new Date().toISOString() })}>
              Rejeter
            </button>
          </span>
          {choixObj?.id === b.id && (
            <div className="cat-fd__remplacer">
              <span className="cat-muted">Tes 3 objections sont déjà remplies. Laquelle remplacer par celle-ci ?</span>
              {normalizeMessage(msg).objections.map((x, i) => (
                <div key={i} className="cat-fd__remplacerl">
                  <span>
                    <b>{i + 1}.</b> {x.objection || "(vide)"} {x.reponse ? <span className="cat-muted">→ {x.reponse}</span> : null}
                  </span>
                  <button type="button" className="cat-btn cat-btn--ghost" onClick={() => remplacerObjection(b, i)}>
                    Remplacer celle-ci
                  </button>
                </div>
              ))}
              <button type="button" className="cat-link" onClick={() => setChoixObj(null)}>
                Annuler
              </button>
            </div>
          )}
        </div>
        </div>
      ))}
      {!attente.length && <p className="cat-muted">Tout est trié.</p>}
      {err && <p className="cat-flash is-error">⚠ {err}</p>}
      {faits.length > 0 && (
        <details open={voirHisto} onToggle={(e) => setVoirHisto(e.currentTarget.open)}>
          <summary>Historique ({faits.filter((b) => b.statut === "accepté").length} ajoutée(s), {faits.filter((b) => b.statut === "rejeté").length} rejetée(s))</summary>
          <ul className="cat-fd__histo">
            {faits.map((b) => (
              <li key={b.id}>
                <b>{b.statut === "accepté" ? `✓ ${CHAMPS_BROUILLON[b.champ] ?? b.champ}` : "✗ rejetée"}</b> · {b.ajoute ?? b.texte}{" "}
                <span className="cat-muted">[{b.source}] · {date(b.decideLe)}</span>{" "}
                <button type="button" className="cat-link" onClick={() => (b.statut === "accepté" ? annuler(b) : maj(b.id, { statut: "proposé", decideLe: undefined }))} title={b.statut === "accepté" ? "Retire ce texte du champ (s'il y est encore tel quel) et remet la proposition à trier" : "Remet la proposition à trier"}>
                  {b.statut === "accepté" ? "Annuler" : "Remettre"}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
    </section>
  );
}

// Barre « 1 · Préparer → 2 · Relire → 3 · Décider » (refonte, 2026-12-07, comme
// la maquette retenue) : les trois encadrés de l'IA restent montés mais repliés ;
// un bouton ouvre celui qu'on veut, les champs remontent en haut de l'écran.
const etapeDeChampFd = (champ) => lieuDuChamp(champ).etape;
function BarreIA({ nbPropositions = 0, chef, propositions, page, onOnglet, avatarsATrier = 0 }) {
  const { pre } = useContext(IAContexte);
  const ici = pre.filter((b) => lieuDuChamp(b.champ).page === page);
  // « Aller au suivant » : ouvre le bon onglet et montre la case, l'une après l'autre.
  const rang = useRef(-1);
  const suivant = () => {
    const ordre = (ONGLETS_FD[page] ?? []).map(([id]) => id);
    const l = [...ici].sort((a, b) => ordre.indexOf(lieuDuChamp(a.champ).onglet) - ordre.indexOf(lieuDuChamp(b.champ).onglet));
    const vu = document.querySelector(".cat-ia.is-vu");
    const i = vu ? l.findIndex((b) => b.id === vu.dataset.iaId) : -1;
    rang.current = i >= 0 ? i + 1 : Math.max(0, rang.current);
    if (rang.current >= l.length) rang.current = 0;
    const b = l[rang.current];
    if (!b) return;
    onOnglet?.(lieuDuChamp(b.champ).onglet);
    setTimeout(() => {
      document.querySelectorAll(".cat-ia.is-vu").forEach((e) => e.classList.remove("is-vu"));
      const e = document.querySelector(`[data-ia-id="${CSS.escape(b.id)}"]`);
      e?.classList.add("is-vu");
      e?.scrollIntoView({ block: "center" });
    }, 120);
  };
  const [ouvert, setOuvert] = useState(null);
  // Le Chef de projet IA s'ouvre par le bouton du haut de l'écran.
  useEffect(() => {
    const f = () => {
      setOuvert("chef");
      setTimeout(() => document.querySelector(".rp-barre-ia")?.scrollIntoView({ block: "center" }), 50);
    };
    window.addEventListener("atl-chef", f);
    return () => window.removeEventListener("atl-chef", f);
  }, []);
  const bascule = (k) => setOuvert((o) => (o === k ? null : k));
  return (
    <>
      <section className="rp-barre-ia" aria-label="Valider les textes de l'IA">
        <div>
          {ici.length ? (
            <button type="button" className="cat-btn" onClick={suivant}>
              {ici.length === 1 ? "1 texte à valider : y aller" : `${ici.length} textes à valider : aller au suivant`}
            </button>
          ) : avatarsATrier > 0 ? null : (
            <span className="rp-barre-ia__ok">✓ Aucun texte à valider sur cette page</span>
          )}
          {avatarsATrier > 0 && (
            <button type="button" className="cat-btn" onClick={() => { onOnglet?.("resultats"); setTimeout(() => document.querySelector(".cat-av")?.scrollIntoView({ block: "start", behavior: "smooth" }), 150); }}>
              {avatarsATrier === 1 ? "1 avatar à trier : y aller" : `${avatarsATrier} avatars à trier : y aller`}
            </button>
          )}
          {ouvert === "chef" ? (
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setOuvert(null)}>
              Fermer le Chef de projet IA
            </button>
          ) : (
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => bascule("props")} aria-expanded={ouvert === "props"}>
              {ouvert === "props" ? "Fermer" : nbPropositions ? `${nbPropositions} autre${nbPropositions > 1 ? "s" : ""} idée${nbPropositions > 1 ? "s" : ""} de l'IA à trier` : "Mes choix passés"}
            </button>
          )}
        </div>
      </section>
      <div className="rp-barre-ia__panneau" hidden={ouvert !== "chef"}>{chef}</div>
      <div className="rp-barre-ia__panneau" hidden={ouvert !== "props"}>{propositions}</div>
    </>
  );
}

export function FoundationsTab({ project, onSave, onMessage, request, offer, pages, step: stepProp = null, onStep = null, nav = null, entete = null, decisions = null, onglets = null, onOnglet = null }) {
  const f = project.fondations ?? {};
  const [rep, setRep] = useState(f.reponses ?? {});
  const [msg, setMsg] = useState(f.message ?? null);
  const [cont, setCont] = useState(f.contenus ?? {});
  const [faits, setFaits] = useState(() => withIds(f.faits));
  // L'offre est gérée ici (audit F04) : une seule sauvegarde pour tout.
  const [offre, setOffre] = useState(project.offre ?? {});
  // Lot 3 de l'audit (2026-11-18) : fiche d'offre, pistes de mécanisme, choix, brief.
  const [fiche, setFiche] = useState(project.offreFiche ?? null);
  const [mecas, setMecas] = useState(f.mecanismes ?? []);
  const [choix, setChoix] = useState(f.mecanismeChoisi ?? null);
  const [brief, setBrief] = useState(f.brief ?? {});
  // Version de référence pour la fusion à trois versions (audit F01) : ce que
  // cet onglet a chargé, puis ce qu'il a enregistré en dernier.
  const baseRef = useRef({ fondations: { ...f, faits: withIds(f.faits) }, offre: project.offre ?? {}, offreFiche: project.offreFiche ?? null });
  const [conflit, setConflit] = useState(null);
  // Brouillon gardé (audit F05, 2026-11-17) : tant qu'il n'est pas
  // enregistré, le brouillon (et sa version de référence) est rangé dans ce
  // navigateur ; il survit au changement d'onglet (Angles…), à la fermeture
  // ou au rechargement, et revient à la prochaine ouverture des Fondations.
  const draftKey = `atl-fd-brouillon:${project.id}`;
  const localNow = () => ({ fondations: { reponses: rep, message: msg, contenus: cont, faits, mecanismes: mecas, mecanismeChoisi: choix, brief }, offre, offreFiche: fiche });
  const baseView = () => {
    const b = baseRef.current.fondations;
    return { fondations: { reponses: b.reponses ?? {}, message: b.message ?? null, contenus: b.contenus ?? {}, faits: b.faits ?? [], mecanismes: b.mecanismes ?? [], mecanismeChoisi: b.mecanismeChoisi ?? null, brief: b.brief ?? {} }, offre: baseRef.current.offre ?? {}, offreFiche: baseRef.current.offreFiche ?? null };
  };
  const [restaure, setRestaure] = useState(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) ?? "null");
      if (!d?.local) return;
      const l = d.local;
      if (same(l, baseView())) return localStorage.removeItem(draftKey);
      setRep(l.fondations.reponses ?? {});
      setMsg(l.fondations.message ?? null);
      setCont(l.fondations.contenus ?? {});
      setFaits(withIds(l.fondations.faits));
      setOffre(l.offre ?? {});
      setFiche(l.offreFiche ?? null);
      setMecas(l.fondations.mecanismes ?? []);
      setChoix(l.fondations.mecanismeChoisi ?? null);
      setBrief(l.fondations.brief ?? {});
      if (d.base) baseRef.current = d.base;
      setRestaure({ at: d.at });
    } catch {}
  }, []);
  const dirty = !same(localNow(), baseView());
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        if (dirty) localStorage.setItem(draftKey, JSON.stringify({ base: baseRef.current, local: localNow(), at: new Date().toISOString() }));
        else localStorage.removeItem(draftKey);
      } catch {}
    }, 300);
    return () => clearTimeout(t);
  });
  // Fermer l'onglet ou recharger avec un brouillon : le navigateur demande.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Le sommaire des étapes se cale sous l'en-tête du catalogue (audit F10).
  useEffect(() => {
    const top = document.querySelector(".cat-top");
    if (!top) return;
    const put = () => document.documentElement.style.setProperty("--cat-top-h", `${top.offsetHeight}px`);
    put();
    const ro = new ResizeObserver(put);
    ro.observe(top);
    return () => ro.disconnect();
  }, []);
  // Types de page à faire remplir par Claude : ceux du projet, sinon tous.
  const typesUsed = [...new Set((pages ?? []).map((p) => p.info?.pageType).filter((t) => TYPES_CONTENU.includes(t)))];
  const [askTypes, setAskTypes] = useState(typesUsed.length ? typesUsed : TYPES_CONTENU);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setRep((r) => ({ ...r, [k]: v }));
  // Rechargement après une écriture côté serveur (Préparer, résultats) : avec
  // le brouillon LE PLUS RÉCENT (pas celui du moment où le bouton a été affiché).
  const saveRef = useRef(null);
  // Clics rapides (2026-11-25) : un seul rechargement, 1,2 s après le dernier.
  const minuterie = useRef(null);
  const recharger = () => {
    clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => saveRef.current?.(true).catch(() => {}), 1200);
  };
  // Réponse à « La fiche a changé » : les cases remplies côté serveur apparaissent ici aussi.
  useEffect(() => {
    const f = () => recharger();
    window.addEventListener("atl:fiche-prise", f);
    return () => window.removeEventListener("atl:fiche-prise", f);
  }, []);
  const preuves = rep.preuves ?? {};
  const setPreuve = (k, patch) => set("preuves", { ...preuves, [k]: { ...preuves[k], ...patch } });
  const statut = f.statut ?? "brouillon";
  const res = f.resultats;
  // Sous-étapes avec sommaire (audit « Ensuite », 2026-11-17) : une partie du
  // questionnaire à la fois, les autres restent montées (rien n'est perdu en
  // changeant d'étape), boutons d'action toujours visibles en bas.
  // Menu unique du projet (2026-11-22) : l'étape vient du menu du projet
  // (stepProp) ; sans lui, sommaire interne comme avant.
  const [stepLocal, setStepLocal] = useState(0);
  const step = stepProp ?? stepLocal;
  // Encadrés du haut : 170 px chacun, même style (2026-12-04, catalogue.css .cat-fd__boite).
  const boitesRef = useRef(null);
  const setStep = onStep ?? setStepLocal;
  const embedded = stepProp != null;
  const ux = document.documentElement.classList.contains("atl-skin");
  const countOf = (keys) => [keys.filter((k) => filled(rep[k])).length, keys.length];
  const [p1, p1t] = countOf([...TEXTES.produit, ...TEXTES.clients, ...TEXTES.probleme].map((x) => x[0]).concat(["genre", "ages", "pays", "essaye"]));
  const nbPreuves = Object.values(rep.preuves ?? {}).filter((p) => p?.oui).length;
  const [p3, p3t] = countOf(TEXTES.collecte.map((x) => x[0]));
  const nbTypes = Object.values(cont ?? {}).filter((t) => Object.values(t ?? {}).some((s) => Object.values(s ?? {}).some((v) => realText(v)))).length;
  const STEPS = [
    { label: "Dossier produit", etat: `${p1} / ${p1t} rempli(s)`, ok: foundationsFilled({ fondations: { reponses: rep } }) },
    { label: "Clients & preuves", etat: `${p3} / ${p3t} source(s)${res ? " · résultats" : ""} · ${nbPreuves} preuve(s)`, ok: (p3 > 0 || Boolean(res)) && nbPreuves > 0 },
    { label: "Offre & message", etat: `${messageFilled({ fondations: { message: msg, mecanismeChoisi: choix } }) ? "rempli" : "à faire"}${choix?.aucun ? " · sans mécanisme" : choix?.id ? " · mécanisme choisi" : mecas.length ? ` · ${mecas.length} piste(s)` : ""}`, ok: messageFilled({ fondations: { message: msg, mecanismeChoisi: choix } }) },
    { label: "Angles & campagne", etat: brief?.typePage || brief?.promessePub ? "brief rempli" : "brief à remplir", ok: Boolean(brief?.typePage || brief?.promessePub) },
    { label: "Contenus des pages", etat: `${nbTypes} type(s) de page`, ok: nbTypes > 0 },
  ];
  const go = (i) => {
    setStep(i);
    const calme = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.querySelector(embedded ? ".cat-menu" : ".cat-fd__steps")?.scrollIntoView({ block: "start", behavior: calme ? "auto" : "smooth" });
  };

  const patch = (extra = {}) => ({
    fondations: { ...f, reponses: rep, ...(msg ? { message: normalizeMessage(msg) } : {}), contenus: cont, faits, ...extra },
  });

  // Avant d'enregistrer : relire le projet sur le serveur et fusionner à
  // trois versions (audit ChatGPT F01, 2026-11-17) — version chargée par cet
  // onglet, brouillon local, version enregistrée maintenant. Un champ changé
  // ailleurs et pas ici est gardé ; un champ changé ici et pas ailleurs
  // l'emporte ; changé des deux côtés différemment → conflit, rien n'est
  // écrasé sans demander. Couvre questionnaire, faits, message, cartes, offre.
  async function patchFresh(extra = {}, { force = false } = {}) {
    const r = await fetch(`/api/projects/${project.id}`);
    if (!r.ok) {
      const e = new Error("Non enregistré : le projet n'a pas pu être relu. Réessaie dans un instant.");
      onMessage({ error: true, text: e.message });
      e.shown = true;
      throw e;
    }
    const rev = r.headers.get("ETag");
    const server = await r.json();
    const sf = { ...(server.fondations ?? {}), faits: withIds(server.fondations?.faits) };
    const base = baseRef.current;
    const conflicts = [];
    const m = (k, b, l, sv) => {
      const out = merge3(b, l, sv, k);
      conflicts.push(...out.conflicts);
      return out.value;
    };
    const reponses = m("reponses", base.fondations.reponses ?? {}, rep, sf.reponses ?? {});
    const message = msg ? m("message", base.fondations.message ? normalizeMessage(base.fondations.message) : null, normalizeMessage(msg), sf.message ? normalizeMessage(sf.message) : null) : sf.message ?? null;
    const contenus = m("contenus", base.fondations.contenus ?? {}, cont, sf.contenus ?? {});
    const faitsM = m("faits", base.fondations.faits ?? [], faits, sf.faits ?? []);
    const offreM = m("offre", base.offre ?? {}, offre, server.offre ?? {});
    const ficheM = m("offreFiche", base.offreFiche ?? null, fiche, server.offreFiche ?? null);
    const mecasM = m("mecanismes", base.fondations.mecanismes ?? [], mecas, sf.mecanismes ?? []);
    const choixM = m("mecanismeChoisi", base.fondations.mecanismeChoisi ?? null, choix, sf.mecanismeChoisi ?? null);
    const briefM = m("brief", base.fondations.brief ?? {}, brief, sf.brief ?? {});
    if (conflicts.length && !force) return { conflicts, server, rev };
    // Ce que les autres ont ajouté apparaît tout de suite ici.
    setRep(reponses);
    if (message) setMsg(message);
    setCont(contenus);
    setFaits(faitsM);
    setOffre(offreM);
    setFiche(ficheM);
    setMecas(mecasM ?? []);
    setChoix(choixM ?? null);
    setBrief(briefM ?? {});
    let fd = { ...sf, reponses, ...(message ? { message } : {}), contenus, faits: faitsM, mecanismes: mecasM ?? [], mecanismeChoisi: choixM ?? null, brief: briefM ?? {}, ...extra };
    // Validées autrefois sans empreinte : la version enregistrée sert de référence.
    if (["validée", "modifiée"].includes(sf.statut) && !sf.valideEmpreinte) fd.valideEmpreinte = empreinte({ ...server, fondations: sf });
    const next = { ...server, offre: offreM, offreFiche: ficheM ?? undefined, fondations: fd };
    if (!ficheM) delete next.offreFiche;
    if (extra.statut === "validée") fd = { ...fd, valideEmpreinte: empreinte(next), valideParties: partiesEmpreinte(next) };
    else if (!("statut" in extra)) fd = statutFondations({ ...next, fondations: fd });
    return { patch: { fondations: fd, offre: offreM, ...(ficheM ? { offreFiche: ficheM } : {}) }, rev, conflicts: [] };
  }

  // Enregistre tout (questionnaire, faits, message, cartes, offre) ; refait
  // la fusion si le projet a bougé entre la lecture et l'écriture (409).
  saveRef.current = (silent, extra, opts) => saveAll(silent, extra, opts);
  // File d'enregistrement (2026-11-25) : deux enregistrements simultanés se
  // gênaient (409 en boucle, « le projet change sans arrêt ailleurs »). Chacun
  // attend le précédent, puis part avec le brouillon le plus récent.
  const fileSave = useRef(Promise.resolve());
  const saveInner = useRef(null);
  saveInner.current = saveAllMaintenant;
  function saveAll(silent, extra = {}, opts = {}) {
    const run = async () => {
      await new Promise((r) => setTimeout(r, 60)); // laisse l'écran prendre le dernier état
      return saveInner.current(silent, extra, opts);
    };
    const p = fileSave.current.then(run, run);
    fileSave.current = p.catch(() => {});
    return p;
  }
  async function saveAllMaintenant(silent, extra = {}, opts = {}) {
    for (let essai = 0; essai < 3; essai++) {
      const out = await patchFresh(extra, opts);
      if (out.conflicts.length) {
        setConflit({ champs: out.conflicts, extra, silent });
        const e = new Error("Conflit");
        onMessage({ error: true, text: `Non enregistré : ${out.conflicts.length} champ(s) ont aussi été modifiés ailleurs. Choisis quelle version garder (bandeau en haut des Fondations).` });
        e.shown = true;
        throw e;
      }
      try {
        const saved = await onSave(out.patch, silent, { rev: out.rev });
        baseRef.current = { fondations: { ...(saved?.fondations ?? out.patch.fondations), faits: withIds((saved?.fondations ?? out.patch.fondations).faits) }, offre: saved?.offre ?? out.patch.offre, offreFiche: saved?.offreFiche ?? out.patch.offreFiche ?? null };
        setConflit(null);
        setRestaure(null);
        try {
          localStorage.removeItem(draftKey);
        } catch {}
        setTick((n) => n + 1);
        return saved;
      } catch (e) {
        if (e.code === 409) continue;
        throw e;
      }
    }
    const e = new Error("Non enregistré : le projet change sans arrêt ailleurs. Réessaie dans un instant.");
    onMessage({ error: true, text: e.message });
    e.shown = true;
    throw e;
  }

  async function save(silent) {
    await saveAll(silent);
  }

  // Conflit : garder ma version pour les champs en conflit, ou reprendre la
  // version enregistrée (mon brouillon de ces champs est alors abandonné).
  async function keepMine() {
    const c = conflit;
    try {
      await saveAll(c?.silent ?? false, c?.extra ?? {}, { force: true });
    } catch {}
  }
  async function takeServer() {
    const r = await fetch(`/api/projects/${project.id}`);
    if (!r.ok) return onMessage({ error: true, text: "Le projet n'a pas pu être relu." });
    const server = await r.json();
    const sf = server.fondations ?? {};
    setRep(sf.reponses ?? {});
    setMsg(sf.message ?? null);
    setCont(sf.contenus ?? {});
    setFaits(withIds(sf.faits));
    setOffre(server.offre ?? {});
    setFiche(server.offreFiche ?? null);
    setMecas(sf.mecanismes ?? []);
    setChoix(sf.mecanismeChoisi ?? null);
    setBrief(sf.brief ?? {});
    baseRef.current = { fondations: { ...sf, faits: withIds(sf.faits) }, offre: server.offre ?? {}, offreFiche: server.offreFiche ?? null };
    setConflit(null);
    setRestaure(null);
    try {
      localStorage.removeItem(draftKey);
    } catch {}
    onMessage({ text: "Version enregistrée reprise. Tes changements non enregistrés sont abandonnés." });
  }

  async function askClaude() {
    if (!foundationsFilled({ fondations: { reponses: rep } }))
      return onMessage({ error: true, text: "Remplis au moins : ce que fait le produit, le problème principal, et qui achète." });
    setBusy(true);
    try {
      await saveAll(true); // la demande lit le questionnaire enregistré
      const dossier = await request(
        "fondations",
        `Projet « ${project.nom} » : poser les fondations (recherche client, avatars, douleurs et mots des clients, promesse, objections, pistes d'angles) à partir du questionnaire Fondations, puis remplir fondations.resultats et l'onglet Offre.`,
        { projet: project.id },
      );
      await saveAll(true, { statut: "demandée", demandeLe: new Date().toISOString(), demande: dossier });
      onMessage({ text: `Demande enregistrée (${dossier}). Dis à Claude « traite les demandes ».` });
    } catch (e) {
      if (!e.shown) onMessage({ error: true, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  // « Remplir avec Claude » (partie 9) : une demande « fondations » avec
  // details.contenus = les types cochés. Claude écrit seulement les champs
  // vides (scripts/fondations-contenus.mjs) ; rien de ce qui est écrit ici
  // n'est remplacé.
  async function askContenus() {
    if (!askTypes.length) return onMessage({ error: true, text: "Coche au moins un type de page." });
    if (!messageFilled({ fondations: { message: msg, mecanismeChoisi: choix } }))
      return onMessage({ error: true, text: "Remplis d'abord le message central (partie 8) : la promesse, et le mécanisme (ou choisis « Pas de mécanisme pour ce produit »). Les cartes en découlent." });
    setBusy(true);
    try {
      await saveAll(true);
      const labels = askTypes.map((t) => pageTypeById[t]?.label ?? t).join(", ");
      const dossier = await request(
        "fondations",
        `Projet « ${project.nom} » : remplir les cartes « Contenu par type de page » (Fondations, partie 9) pour : ${labels}. Seulement les champs vides, à partir du questionnaire, du message central, de l'offre et des angles.`,
        { projet: project.id, contenus: askTypes },
      );
      await saveAll(true, { contenusDemande: { le: new Date().toISOString(), dossier, types: askTypes } });
      onMessage({ text: `Demande enregistrée (${dossier}). Dis à Claude « traite les demandes ».` });
    } catch (e) {
      if (!e.shown) onMessage({ error: true, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  // Pistes de mécanisme demandées à Claude (lot 3) : une demande « fondations »
  // avec details.mecanismes ; Claude les écrit avec
  // scripts/fondations-decisions.mjs (ajoutées en « hypothèse », rien n'est remplacé).
  async function askMecanismes() {
    if (!foundationsFilled({ fondations: { reponses: rep } }))
      return onMessage({ error: true, text: "Remplis d'abord le produit, le problème et qui achète (étape 1)." });
    if (mecas.length >= 5) return onMessage({ error: true, text: "Déjà 5 pistes : supprime celles qui ne servent pas avant d'en demander d'autres." });
    setBusy(true);
    try {
      await saveAll(true);
      const dossier = await request(
        "fondations",
        `Projet « ${project.nom} » : proposer jusqu'à ${5 - mecas.length} piste(s) de mécanisme (mécanisme du problème / de la solution, croyance à faire évoluer, preuves nécessaires et disponibles, limites, formulations interdites) à partir de la recherche clients et des preuves, en hypothèses.`,
        { projet: project.id, mecanismes: true },
      );
      onMessage({ text: `Demande enregistrée (${dossier}). Dis à Claude « traite les demandes ».` });
    } catch (e) {
      if (!e.shown) onMessage({ error: true, text: e.message });
    } finally {
      setBusy(false);
    }
  }

  // Le message de succès n'apparaît qu'après un enregistrement confirmé
  // (onSave lève une erreur sinon, déjà affichée) — audit T2.
  async function validate() {
    try {
      await saveAll(true, { statut: "validée", valideLe: new Date().toISOString(), version: (f.version ?? 0) + 1 });
    } catch {
      return;
    }
    onMessage({ text: "Fondations validées. Étape suivante : l'onglet Angles." });
  }

  // Ce qui manque pour valider (2026-12-18) : calculé sur ce qui est à l'écran.
  const manques = manquesFondations({ ...project, fondations: { ...f, reponses: rep, message: msg, mecanismeChoisi: choix } });
  const rouges = statut === "validée" ? new Set() : manques.cles;
  const bloc = (cle) => (rouges.has(cle) ? " is-manquant" : "");
  const NOMS_ECRANS = { produit: "Dossier produit", recherche: "Clients & preuves", message: "Offre & message", angles: "Angles & campagne" };
  const listeManques = Object.entries(NOMS_ECRANS).filter(([k]) => manques[k].length).map(([k, nom]) => `${nom} : ${manques[k].join(", ")}`);
  // Barre du bas, aussi sous l'écran Décisions IA (refonte, lot 3).
  const barre = (
  <div className="cat-actions cat-fd__bar">
    {/* Précédent / Suivant retirés (2026-12-04) : le menu du haut suffit. */}
    <span className="cat-fd__barsep" />
    <span className={`cat-fd__etat${dirty ? " is-dirty" : ""}`} role="status" aria-live="polite">
      {dirty ? "● Modifications non enregistrées" : "✓ Tout est enregistré"}
    </span>
    <button type="button" className={dirty ? "cat-btn cat-fd__enreg" : "cat-btn cat-btn--ghost"} onClick={() => save()}>
      Enregistrer
    </button>
    <button type="button" className="cat-btn cat-btn--ghost" disabled={busy} onClick={askClaude}>
      {busy ? "Envoi…" : "Envoyer une demande à Claude"}
    </button>
    {/* 2026-11-25 (demande de l'utilisateur) : le bouton n'apparaît que quand
        les étapes de base sont prêtes (produit et clients, preuves et offre,
        recherche client, message central), ou pour revalider après une
        modification : pas de validation par erreur en cours de route. */}
    {/* 2026-12-18 : toujours visible ; grisé avec la liste de ce qui manque. */}
    <button type="button" className="cat-btn" disabled={busy || manques.total > 0} onClick={validate} title={manques.total ? `Pour valider, il manque : ${listeManques.join(" ; ")}` : undefined}>
      {statut === "modifiée" ? "Valider à nouveau" : statut === "validée" ? "Valider de nouveau" : "Valider les fondations"}
    </button>
    {manques.total > 0 && statut !== "validée" && (
      <span className="cat-fd__manques" role="status">
        Pour valider, il manque {manques.total} chose{manques.total > 1 ? "s" : ""} : {listeManques.join(" ; ")}.
      </span>
    )}
  </div>
  );
  const projetLocal = { ...project, offre, offreFiche: fiche, fondations: { ...f, reponses: rep, message: msg } };
  const ia = usePreremplies({ projet: project.id, projetLocal, rep, set, offre, setOffre, msg, setMsg, fiche, setFiche, brief, setBrief, recharger, onMessage });
  return (
    <IAContexte.Provider value={ia}>
    <ManquesContexte.Provider value={rouges}>
    <div className="cat-fd" ref={boitesRef}>
      {(() => {
        const haut = (
          <>
            <p className="cat-muted">
              Les faits que toi seul connais : les agents s'appuient sur ce qui est coché ici, et les chiffres sans preuve sont signalés. Remplis ce que tu sais, puis
              laisse les agents préparer le reste : le « 🧭 Chef de projet IA » enchaîne les étapes, ou « ✨ Préparer » en lance une seule. Tout arrive en propositions à
              trier plus bas ; rien n'entre dans tes Fondations sans toi.
            </p>
            <div className={`cat-fd__statut is-${statut === "modifiée" ? "modifiee" : statut}`}>
              {statut === "validée"
                ? `Fondations validées le ${new Date(f.valideLe).toLocaleDateString("fr-CA", { dateStyle: "long" })}${f.version ? ` (version ${f.version})` : ""}.`
                : statut === "modifiée"
                  ? `Modifiées depuis la validation du ${new Date(f.valideLe).toLocaleDateString("fr-CA", { dateStyle: "long" })}${(() => {
                      const ch = partiesModifiees({ ...project, fondations: f }) ?? [];
                      return ch.length ? ` : ${ch.map((k) => `${PARTIES_A_RELIRE[k][0]} a changé → à relire : ${PARTIES_A_RELIRE[k][1]}`).join(" ; ")}. Rien n'a été réécrit` : " : relis les changements";
                    })()}, puis valide à nouveau.`
                  : statut === "demandée"
                  ? res
                    ? "Claude a complété les fondations : relis ses résultats plus bas, corrige si besoin, puis valide."
                    : "Demande envoyée à Claude : dis-lui « traite les demandes »."
                  : "Brouillon : remplis le questionnaire."}
            </div>

            <CoutsPanneau cle={`projet-${project.id}`} titre="Dépense IA de ce projet" />
          </>
        );
        // Nouvelle navigation (refonte, 2026-12-07) : statut dans le titre de l'écran,
        // dépense dans « Dépenses IA » ; l'explication reste dans l'ancien mode.
        if (ux) return null;
        return entete ? createPortal(haut, entete) : haut;
      })()}
      {decisions &&
        createPortal(
          <>
            <PropositionsAgents rep={rep} set={set} offre={offre} setOffre={setOffre} msg={msg} setMsg={setMsg} fiche={fiche} setFiche={setFiche} brief={brief} setBrief={setBrief} projet={project.id} rafraichir={recharger} step={null} mode="decisions" onStep={onStep} />
            {barre}
          </>,
          decisions,
        )}
      {ux ? (
        <>
        <BarreIA
          nbPropositions={(rep.brouillonsAgents ?? []).filter((b) => b.statut === "proposé" && (step == null || etapeDeChampFd(b.champ) === step)).length}
          chef={<ChefDeProjet projet={project.id} onFini={recharger} />}
          page={["produit", "recherche", "message", "angles"][step]}
          avatarsATrier={step === 1 ? candidatsAvatars({ ...project, fondations: { ...project.fondations, reponses: rep, brief } }).filter((a) => a.statut === "a-trier").length : 0}
          onOnglet={onOnglet}
          propositions={<PropositionsAgents rep={rep} set={set} offre={offre} setOffre={setOffre} msg={msg} setMsg={setMsg} fiche={fiche} setFiche={setFiche} brief={brief} setBrief={setBrief} projet={project.id} rafraichir={recharger} step={step} />}
        />
        {onglets}
        </>
      ) : (
        <>
          <ChefDeProjet projet={project.id} onFini={recharger} />
          <PrerempliIA />
          <PropositionsAgents rep={rep} set={set} offre={offre} setOffre={setOffre} msg={msg} setMsg={setMsg} fiche={fiche} setFiche={setFiche} brief={brief} setBrief={setBrief} projet={project.id} rafraichir={recharger} step={step} />
        </>
      )}
      {restaure && !conflit && (
        <div className="cat-fd__brouillon" role="status">
          <b>Tu as des changements pas encore enregistrés</b>
          <p>
            {resumeBrouillon(baseView(), localNow()).join(" · ") || "Petits changements"}
            {restaure.at ? ` (le ${new Date(restaure.at).toLocaleString("fr-CA", { dateStyle: "long", timeStyle: "short" })})` : ""}.
          </p>
          <span>
            <button type="button" className="cat-btn" onClick={() => save().catch(() => {})}>
              Enregistrer maintenant
            </button>
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => window.confirm("Effacer ces changements ? Le projet revient à la dernière version enregistrée.") && takeServer()}>
              Effacer ces changements
            </button>
          </span>
        </div>
      )}
      {conflit && (
        <div className="cat-fd__conflit" role="alert">
          <b>Modifié aussi ailleurs pendant que tu écrivais</b> (Claude, un autre onglet) : {[...new Set(conflit.champs.map(nomDuChamp))].slice(0, 6).join(" · ")}
          {conflit.champs.length > 6 ? ` et ${conflit.champs.length - 6} autre(s)` : ""}. Les autres changements sont déjà fusionnés.
          <span>
            <button type="button" className="cat-btn" onClick={keepMine}>
              Garder ma version de ces champs
            </button>
            <button type="button" className="cat-btn cat-btn--ghost" onClick={takeServer}>
              Reprendre la version enregistrée
            </button>
          </span>
        </div>
      )}
      <nav className="cat-fd__steps" aria-label="Étapes des Fondations" hidden={embedded}>
        {STEPS.map((s, i) => (
          <button key={s.label} type="button" className={`${i === step ? "is-on" : ""} ${s.ok ? "is-ok" : ""}`} onClick={() => go(i)} aria-current={i === step ? "step" : undefined}>
            <span className="cat-fd__stepnum">{s.ok ? "✓" : i + 1}</span>
            <b>{s.label}</b>
            <small>{s.etat}</small>
          </button>
        ))}
      </nav>
      {step === 0 && !STEPS[0].ok && <p className="cat-fd__min">Minimum pour demander à Claude : ce que fait le produit, le problème principal et qui achète.</p>}

      <div className="cat-fd__step" hidden={step !== 0}>
      <div data-og="dossier"><CeQuilManque project={project} local={localNow()} onGo={go} onFini={recharger} onMessage={onMessage} /></div>
      <div className="cat-fd__og" data-og="dossier">
      {rep.rapportsAgents?.length > 0 && (
        <section className="cat-panel">
          <h3>Rapports des agents</h3>
          <p className="cat-muted">Les rapports des agents de la Recherche sur ce produit, gardés tels quels (fichiers agents/rapports/). Observations et estimations : elles inspirent la recherche client et l'offre, elles ne prouvent rien. Claude les lit quand tu lui envoies une demande.</p>
          {rep.rapportsAgents.map((r) => r.type === "fichier" ? (
            <p key={r.id ?? r.fichier} className="cat-fdv__analyse">
              📎 {r.fichier}{" "}
              <a className="cat-link" href={`/api/candidats/fichier/${r.candidat}/${r.fichier}`} target="_blank" rel="noreferrer">
                ouvrir
              </a>{" "}
              <a className="cat-link" href={`/api/candidats/fichier/${r.candidat}/${r.fichier}?telecharger`}>
                télécharger
              </a>
            </p>
          ) : (
            <details key={r.id ?? r.fichier} className="cat-fdv__analyse" onToggle={(e) => {
              const d = e.currentTarget;
              if (!d.open || d.dataset.charge) return;
              d.dataset.charge = "1";
              fetch(r.projet ? `/api/preparer/${r.projet}/rapport/${r.fichier}` : `/api/candidats/rapport/${r.candidat}/${r.fichier}`).then((x) => (x.ok ? x.text() : "Rapport introuvable.")).then((t) => (d.querySelector("div").textContent = t)).catch(() => {});
            }}>
              <summary>
                📄 {r.agent} · {r.le ? new Date(r.le).toLocaleDateString("fr-CA") : ""}{" "}
                <a className="cat-link" href={r.projet ? `/api/preparer/${r.projet}/rapport/${r.fichier}?telecharger` : `/api/candidats/rapport/${r.candidat}/${r.fichier}?telecharger`} onClick={(e) => e.stopPropagation()}>
                  télécharger
                </a>
              </summary>
              <div style={{ whiteSpace: "pre-wrap", maxHeight: 420, overflow: "auto" }}>Chargement…</div>
            </details>
          ))}
        </section>
      )}
      {rep.notesAgents?.length > 0 && (
        <section className="cat-panel">
          <h3>Notes adoptées depuis Agents army</h3>
          <p className="cat-muted">Des résultats d'agents que tu as gardés. Ce sont des pistes de recherche : elles inspirent, elles ne prouvent rien tant que tu ne les as pas ajoutées à tes preuves avec leur source.</p>
          {rep.notesAgents.map((n, i) => (
            <details key={i} className="cat-fdv__analyse">
              <summary>
                {n.agent || "Agent"} · {new Date(n.le).toLocaleDateString("fr-CA")} — {String(n.texte).replace(/[#*_>`]/g, "").slice(0, 90)}…
              </summary>
              <div style={{ whiteSpace: "pre-wrap" }}>{n.texte}</div>
              <button type="button" className="cat-link" onClick={() => set("notesAgents", rep.notesAgents.filter((_, j) => j !== i))}>
                Retirer cette note
              </button>
            </details>
          ))}
        </section>
      )}

      {!rep.rapportsAgents?.length && !rep.notesAgents?.length && <p className="cat-muted">Aucun rapport pour l'instant.</p>}
      </div>
      <div data-og="produit"><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="produit" onFini={recharger} /></div>
      <section className="cat-panel" data-og="produit">
        <h3>Produit</h3>
        <p className="cat-muted cat-fd__aide">Ce que fait ton produit et comment on s'en sert. Toutes les pages partent de ces phrases.</p>
        {TEXTES.produit.map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
      </section>

      <section className="cat-panel" data-og="concurrents">
        <h3>Concurrents</h3>
        <p className="cat-muted cat-fd__aide">Les boutiques qui vendent un produit semblable. L'IA s'en inspire, elle ne copie rien.</p>
        {TEXTES.concurrents.map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
      </section>
      <div data-og="concurrents"><VideosConcurrents siteDefaut={(String(rep.sites ?? "").match(/https?:\/\/[^\s,;]+/) ?? [])[0] || (/^https?:\/\//.test(project.dossier?.produit?.lien ?? "") ? project.dossier.produit.lien : "")} value={rep.videosConcurrents} onChange={(v) => set("videosConcurrents", v)} project={project} onMessage={onMessage} preuves={preuves} onAdopt={(k, detail) => setPreuve(k, { oui: true, detail })} /></div>

      </div>
      <div className="cat-fd__step" hidden={step !== 1}>
      {/* Étapes regroupées (2026-11-27, avis ChatGPT) : 5 étapes au lieu de 7. */}
      {/* 2. Clients et preuves : recherche client, puis ce qu'on peut prouver. */}
      <div className="cat-fd__og" data-og="client">
      <CeQuilManque project={project} local={localNow()} onGo={go} onFini={recharger} onMessage={onMessage} step={1} garde={(t) => t.cle !== "preuves"} />
      </div>
      <section className="cat-panel" data-og="client">
        <h3>Qui achète</h3>
        <p className="cat-muted cat-fd__aide">À qui tu vends. Les profils détaillés sont dans « Ce que l'IA a trouvé ».</p>
        <span className="cat-fd__label">Genre</span>
        <Cases options={CHOIX.genre} value={rep.genre} onChange={(v) => set("genre", v)} />
        <span className="cat-fd__label">Âge</span>
        <Cases options={CHOIX.ages} value={rep.ages} onChange={(v) => set("ages", v)} />
        <span className="cat-fd__label">Où ils vivent</span>
        <Cases options={CHOIX.pays} value={rep.pays} onChange={(v) => set("pays", v)} />
        {TEXTES.clients.map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
      </section>

      <section className="cat-panel" data-og="probleme">
        <h3>Son problème</h3>
        <p className="cat-muted cat-fd__aide">Ce qui gêne ton client aujourd'hui, et pourquoi ses autres solutions ne suffisent pas.</p>
        {TEXTES.probleme.slice(0, 1).map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
        <span className="cat-fd__label">Ce qu'ils ont déjà essayé</span>
        <Cases options={CHOIX.essaye} value={rep.essaye} onChange={(v) => set("essaye", v)} />
        {TEXTES.probleme.slice(1).map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
        <span className="cat-fd__label">Pour aller plus loin (facultatif)</span>
        {TEXTES.recherche.map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
      </section>

      <div className="cat-fd__og" data-og="resultats">
      <BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="recherche" onFini={recharger} />
      {/* Ce que l'IA a trouvé : chaque ligne se valide sur place (2026-12-16). */}
      <section className="cat-panel cat-fd__res">
        <h3>Ce que l'IA a trouvé</h3>
        {filled(res?.avatars) && <p className="cat-muted">Les profils de clients trouvés sont dans « Les avatars du projet », plus bas : c'est là que tu choisis.</p>}
        <p className="cat-muted cat-fd__aide">La matière trouvée dans les avis et les rapports. Garde ce qui est vrai pour ton produit ; le texte final s'écrit dans « Message central ».</p>
        <EtatIA champ="resultats.avatars" cite />
        {!res && <p className="cat-muted">Rien pour l'instant : lance la recherche client ci-dessus.</p>}
        {res &&
          [
            ["promesse", "Le résultat que les clients cherchent"],
            ["avatars", "Profils de clients"],
            ["douleurs", "Douleurs"],
            ["mots", "Les mots des clients"],
            ["objections", "Objections et réponses"],
            ["angles", "Pistes d'angles"],
            ["notes", "Notes"],
          ].map(([k, l]) => {
            if (k === "avatars") return null; // dans « Les avatars du projet » (2026-12-17)
            if (!filled(res[k])) return null;
            const lignes = (Array.isArray(res[k]) ? res[k] : [res[k]]).map((x) => (typeof x === "string" ? x : Object.values(x).filter(Boolean).join(" — ")));
            const memes = (b, x) => String(b.ajoute ?? b.texte).trim() === x.trim();
            return (
              <div key={k}>
                <h4 className="cat-fd__res-titre">{l}</h4>
                {lignes.map((x, i) => (
                  <div key={i} className="cat-fd__res-ligne">
                    <p>{x}</p>
                    <EtatIA champ={`resultats.${k}`} valeur={x} filtre={(b) => memes(b, x)} />
                  </div>
                ))}
                <EtatIA champ={`resultats.${k}`} cite filtre={(b) => !lignes.some((x) => memes(b, x))} />
              </div>
            );
          })}
      </section>
      <AvatarsProjet projet={{ ...project, fondations: { ...project.fondations, reponses: rep, brief } }} set={set} />
      </div>
      <div className="cat-fd__og" data-og="avis">
      <section className={`cat-panel${bloc("avis")}`}>
        <h3>Avis collés</h3>
        <p className="cat-muted">
          Les vrais mots des clients, source par source. Amazon et Reddit refusent l'accès aux agents IA : ce que tu colles ici est la
          seule façon d'en profiter. Claude le lit en premier, puis complète avec ce qu'il peut consulter lui-même (sites, Trustpilot,
          revendeurs).
        </p>
        {TEXTES.collecte.map(([k, l, p, r]) => (
          <Fragment key={k}>
            <Champ cle={k} label={l} placeholder={p} rows={r} value={rep[k]} onChange={(v) => set(k, v)} />
            <EtatIA champ={k} valeur={rep[k]} />
          </Fragment>
        ))}
      </section>
      </div>
      <div className="cat-fd__og" data-og="preuves">
      <CeQuilManque project={project} local={localNow()} onGo={go} onFini={recharger} onMessage={onMessage} step={1} garde={(t) => t.cle === "preuves"} />
<section className={`cat-panel${bloc("preuves")}`}>
        <h3>Tes preuves</h3>
        <p className="cat-muted cat-fd__aide">Coche seulement ce que tu as vraiment, avec le détail. Sans preuve cochée, les pages n'en parlent pas.</p>
        <div className="cat-fd__preuves">
          {PREUVES.map(([k, l, p]) => (
            <div key={k} className={preuves[k]?.oui ? "is-on" : ""}>
              <label>
                <input type="checkbox" checked={Boolean(preuves[k]?.oui)} onChange={(e) => setPreuve(k, { oui: e.target.checked })} />
                {l}
              </label>
              {preuves[k]?.oui && <input value={preuves[k]?.detail ?? ""} onChange={(e) => setPreuve(k, { detail: e.target.value })} placeholder={p} />}
            </div>
          ))}
        </div>
      </section>
      <section className="cat-panel cat-interdits">
        <h3>Affirmations interdites</h3>
        <p className="cat-muted cat-fd__aide">Ce que les pages et les pubs ne doivent jamais dire, pour tout le projet, quel que soit le mécanisme. Tous les agents le lisent, y compris Claude quand il écrit les pages. Une idée par ligne ; tu peux ajouter ce qu'on a le droit de dire à la place.</p>
        <Champ label="Ne jamais écrire" placeholder={"Ex. : « corrige la posture », « soulage les douleurs au cou », « refroidit l'ordinateur ».\nÀ la place : « ton écran est plus haut, tu n'es plus penché sur la table »."} rows={5} value={rep.interdits} onChange={(v) => set("interdits", v)} />
      </section>

<section className="cat-panel">
        <h3>Faits chiffrés</h3>
        <p className="cat-muted">
          Chaque chiffre que les pages peuvent citer : sa nature (un prix de 30 $ n'autorise pas « 30 jours »), sa valeur, d'où il vient. « Validé » :
          utilisable ; « Retiré » : interdit, même s'il reste écrit ailleurs dans les Fondations ; « À confirmer » : à vérifier avant publication.
        </p>
        <FaitsEditor
          value={faits}
          onChange={setFaits}
          sources={[
            ["Questionnaire : produit", rep.role],
            ["Questionnaire : preuves", JSON.stringify(rep.preuves ?? {})],
            ["Offre", JSON.stringify(offre ?? {})],
          ]}
        />
      </section>

      {/* Lot 1 (2026-11-25) : registre calculé sur le brouillon en cours. */}
      <RegistreFaits project={{ ...project, offre, offreFiche: fiche, fondations: { ...f, reponses: rep, faits, message: msg } }} />
      </div>
      </div>
      <div className="cat-fd__step" hidden={step !== 2}>
      <div data-og="offre"><CeQuilManque project={project} local={localNow()} onGo={go} onFini={recharger} onMessage={onMessage} step={2} /></div>
      {/* 3. Offre et message : l'offre chiffrée, puis le mécanisme (facultatif) et le message central. */}
      <div data-og="offre"><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="offre" onFini={recharger} /><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="hormozi" onFini={recharger} /></div>
      {/* 5. L'offre : un seul formulaire (OfferTab), avec son propre bouton
          Enregistrer — plus de doublon avec un onglet Offre séparé (2026-11-08). */}
      <section className="cat-panel" data-og="offre">
        <h3>Offre et prix</h3>
        <p className="cat-muted cat-fd__aide">
          Packs, prix, garantie, livraison et bonus : les pages reprennent exactement ces chiffres. Les prix par unité et les remises se calculent seuls.
        </p>
        <EtatIA champ="offreFiche" entier="packs, prix, garantie et bonus de cette fiche" />
        <OffreFiche value={fiche} onChange={setFiche} texteOffre={offre.packs} />
      </section>
      {offer && (() => {
        // Un texte, un seul endroit (2026-12-16) : ne restent ici que les textes sans autre case.
        const couvert = couvertesOffre(projetLocal);
        const restants = Object.keys(OU_EST).filter((k) => !couvert.has(k) && realText(offre?.[k]));
        const anciens = Object.keys(OU_EST).filter((k) => couvert.has(k) && realText(offre?.[k]));
        return (
          <>
            {restants.length > 0 && (
              <section className="cat-panel" data-og="offre">
                <h3>Autres textes de l'offre</h3>
                <p className="cat-muted cat-fd__aide">Ces textes n'ont pas encore de case ailleurs dans le projet.</p>
                {cloneElement(offer, { form: offre, setForm: setOffre, seulement: restants, onSaveAll: (silent) => saveAll(silent), sources: { promesse: normalizeMessage(msg).promesse, packs: fiche?.packs ?? [] } })}
              </section>
            )}
            {anciens.length > 0 && (
              <details className="cat-panel cat-fd__anciens" data-og="offre">
                <summary>Anciens textes de l'offre, gardés mais plus utilisés ({anciens.length})</summary>
                <p className="cat-muted cat-fd__aide">Ils répétaient des cases déjà remplies. Les pages suivent maintenant seulement la bonne case.</p>
                {anciens.map((k) => (
                  <div key={k}>
                    <b>{(CHAMPS_BROUILLON[`offre.${k}`] ?? k).replace(/^Offre : /, "")}</b> <span className="cat-muted">maintenant dans {OU_EST[k]}</span>
                    <p>{offre[k]}</p>
                  </div>
                ))}
              </details>
            )}
          </>
        );
      })()}

      <div data-og="mecanismes"><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="mecanisme" onFini={recharger} /></div>
      <div data-og="message"><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="message" onFini={recharger} /></div>
<section className={`cat-panel${bloc("mecanismes")}`} data-og="mecanismes">
        <h3>Mécanisme</h3>
        <p className="cat-muted">
          Jusqu'à 5 pistes, chacune avec le mécanisme du problème (pourquoi rien n'a marché) et celui de la solution (pourquoi ce produit marche). Tu en choisis une
          et tu notes pourquoi ; les autres restent gardées. Une piste sans preuve reste une hypothèse.
        </p>
        <Mecanismes
          value={mecas}
          choix={choix}
          onChange={setMecas}
          onChoix={setChoix}
          busy={busy}
          onAsk={askMecanismes}
          onToMessage={(p) => setMsg({ ...normalizeMessage(msg), mecanisme: `${p.ums}${realText(p.ump) ? ` — là où le reste échoue : ${p.ump}` : ""}` })}
        />
      </section>
<section className="cat-panel cat-fd__mc" data-og="message">
        <h3>Message central</h3>
        <p className="cat-muted">
          Le discours unique du projet : toutes les pages (listicle, advertorial, landing, page produit, homepage) le reprennent, avec les
          mots de leur angle autour. « ✨ Préparer » (ou le Chef de projet IA) le propose ; tu le corriges ici. Aucune preuve qui ne soit cochée dans Clients & preuves.
        </p>
        <MessageEditor value={msg} onChange={setMsg} sansMeca={Boolean(choix?.aucun)} objectionsDispo={[...new Set([...(res?.objections ?? []).map((x) => (typeof x === "string" ? x : x?.objection ?? x?.texte ?? "")), ...String(offre?.objections ?? "").split("\n")].map((x) => x.trim()).filter(Boolean))]} preuvesDispo={preuvesDuRegistre(rep, faits, fiche)} motsPreuves={motsDuRegistre(rep, faits, fiche)} />
      </section>

      </div>

      <div className="cat-fd__step" hidden={step !== 3}>
      <div data-og="angles"><CeQuilManque project={project} local={localNow()} onGo={go} onFini={recharger} onMessage={onMessage} step={3} /></div>
      {/* 4. Angles et campagne : le brief ici, les angles en dessous (onglet Angles). */}
      <div data-og="angles"><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="angles" onFini={recharger} /></div>
      <div data-og="brief"><BoutonPreparer brouillons={rep.brouillonsAgents ?? []} projet={project.id} etape="brief" onFini={recharger} /></div>
<section className="cat-panel" data-og="brief">
        <h3>Brief de campagne</h3>
        <p className="cat-muted">
          Le contexte de la page à écrire : pour qui, d'où vient le visiteur, quelle promesse la pub a faite, quel mécanisme, quelle offre, quelles preuves. La
          rédaction des pages le suit ; tu peux le copier ou le télécharger.
        </p>
        <BriefCampagne
          project={project}
          value={brief}
          onChange={setBrief}
          fondations={{ ...f, reponses: rep, faits, message: msg ? normalizeMessage(msg) : f.message, version: f.version }}
          piste={mecas.find((m) => m.id === choix?.id) ?? null}
          fiche={fiche}
          typesPage={TYPES_CONTENU.map((t) => [t, pageTypeById[t]?.label ?? t])}
          avatars={(res?.avatars ?? []).map((a) => (typeof a === "string" ? a : a?.nom ?? a?.titre ?? "")).filter(Boolean)}
        />
      </section>

      </div>
      <div className="cat-fd__step" hidden={step !== 4}>
      <section className="cat-panel">
        <h3>Contenu par type de page</h3>
        <p className="cat-muted">
          Ce que chaque page doit dire, section par section, pour ce produit. Les sections sont celles que la couverture de structure attend sur ce type de
          page, dans l'ordre. Écris seulement ce qui est vrai : une preuve ou un chiffre que tu n'as pas se note [MANQUE]. Les cartes des
          types de page déjà présents dans le projet sont ouvertes.
        </p>
        <div className="cat-fd__ask">
          <span className="cat-fd__label">Faire remplir par Claude les cartes de :</span>
          <div className="cat-fd__cases">
            {TYPES_CONTENU.map((t) => (
              <label key={t} className={askTypes.includes(t) ? "is-on" : ""}>
                <input type="checkbox" checked={askTypes.includes(t)} onChange={(e) => setAskTypes(e.target.checked ? [...askTypes, t] : askTypes.filter((x) => x !== t))} />
                {pageTypeById[t]?.label ?? t}
              </label>
            ))}
          </div>
          <button type="button" className="cat-btn" disabled={busy} onClick={askContenus}>
            {busy ? "Envoi…" : `Envoyer une demande à Claude (${askTypes.length})`}
          </button>
          <p className="cat-fd__hint">
            Claude écrit seulement les champs vides, à partir du questionnaire, du message central, de l'offre et des angles. Ce que tu as
            déjà écrit n'est jamais remplacé.
            {f.contenusRemplisLe && (!f.contenusDemande || f.contenusRemplisLe >= f.contenusDemande.le)
              ? ` Cartes remplies par Claude le ${new Date(f.contenusRemplisLe).toLocaleDateString("fr-CA", { dateStyle: "long" })} : relis et corrige.`
              : f.contenusDemande
                ? ` Demande envoyée le ${new Date(f.contenusDemande.le).toLocaleDateString("fr-CA", { dateStyle: "long" })} : dis à Claude « traite les demandes », puis recharge cette page.`
                : ""}
          </p>
        </div>
        {(() => {
          const ref = f.contenusEmpreinte;
          const now = empreinte({ offre, fondations: { reponses: rep, message: msg, faits } });
          const manques = TYPES_CONTENU.reduce((n, t) => n + contenuProgress(cont, t).manques, 0);
          return (
            <>
              {ref && ref !== now && (
                <div className="cat-fd__relire" role="status">
                  <b>Cartes à relire</b> : les faits, l'offre ou le message central ont changé depuis leur rédaction par Claude. Rien n'a été réécrit ; relis les
                  passages concernés (prix, garantie, preuves…).
                  <button type="button" className="cat-btn cat-btn--ghost" onClick={() => saveAll(false, { contenusEmpreinte: now }).catch(() => {})}>
                    J'ai relu les cartes
                  </button>
                </div>
              )}
              {manques > 0 && (
                <p className="cat-fd__hint">
                  {manques} champ(s) marqués [MANQUE] : ajoute d'abord le fait ou la preuve qui manque (étape « Preuves et offre »), puis « Envoyer une demande à Claude » les
                  complète — ces champs ne sont jamais comptés comme prêts.
                </p>
              )}
            </>
          );
        })()}
        <ContenusEditor value={cont} onChange={setCont} pages={pages} />
      </section>

      </div>

      {barre}
    </div>
    </ManquesContexte.Provider>
    </IAContexte.Provider>
  );
}

// Barre d'avancement du projet : ① Fondations → ② Angles → ③ Pages → ④ Pubs →
// ⑤ Audit → ⑥ Résultats. Chaque étape dit où elle en est.
// « chez Claude » seulement tant que la demande n'est pas traitée ; ensuite
// les fondations attendent la validation de l'utilisateur (2026-11-26).
function useDemandeTraitee(project) {
  const dossier = String(project?.fondations?.demande ?? "").replace(/^demandes\//, "");
  const attend = project?.fondations?.statut === "demandée" && dossier;
  const [traitee, setTraitee] = useState(false);
  useEffect(() => {
    if (!attend) return;
    let fini = false;
    fetch("/api/requests")
      .then((r) => (r.ok ? r.json() : []))
      .then((l) => !fini && setTraitee((l ?? []).some((d) => d.dossier === dossier && d.statut === "traitée")))
      .catch(() => {});
    return () => {
      fini = true;
    };
  }, [attend, dossier]);
  return Boolean(attend && traitee);
}
const libelleDemandee = (traitee) => (traitee ? "à valider" : "chez Claude");

export function ProjectProgress({ project, pages, onGo, current }) {
  const fdTraitee = useDemandeTraitee(project);
  const fd = project.fondations?.statut;
  // Angles : faits quand des angles sont choisis ET la page mère désignée.
  // Pages : chaque angle choisi a sa page, et chaque page passe l'audit (≥ 80).
  const ang = anglesProgress(project, pages.map((p) => p.info?.name));
  const creatives = project.creatives ?? [];
  const audites = pages.filter((p) => p.score?.type && p.score.score >= 80).length;
  const exported = Object.values(project.publication ?? {}).filter((p) => p.html).length;
  const pagesDone = pages.length && (!ang.chosen || ang.withPage === ang.chosen) && audites === pages.length;
  const steps = [
    ["fondations", "Fondations", fd === "validée" ? "done" : fd === "demandée" || fd === "modifiée" ? "doing" : foundationsFilled(project) ? "doing" : "todo", fd === "validée" ? "validées" : fd === "modifiée" ? "à revalider" : fd === "demandée" ? libelleDemandee(fdTraitee) : "à faire"],
    ["angles", "Angles", ang.chosen ? "done" : "todo", ang.chosen ? `${ang.chosen} choisi(s)` : "à choisir"],
    ["pages", "Pages", pagesDone ? "done" : pages.length ? "doing" : "todo", pages.length ? `${pages.length} page(s) · ${audites} ≥ 80` : "aucune"],
    // ["creatives", "Pubs", creatives.length ? "done" : "todo", creatives.length ? `${creatives.length} créative(s)` : "à faire"], // retiré pour l'instant (2026-11-12, demande de l'utilisateur)
    ["publication", "Exports", pages.length && exported >= pages.length ? "done" : exported ? "doing" : "todo", `${exported} / ${pages.length} exportée(s)`],
    // ["resultats", "Résultats", "todo", "après la mise en ligne"], // retiré pour l'instant (2026-11-12, demande de l'utilisateur)
  ];
  return (
    <ol className="cat-progress" role="tablist">
      {steps.map(([tab, label, state, detail], i) => (
        <li key={label} className={`is-${state}${current === tab ? " is-current" : ""}`}>
          <button type="button" role="tab" aria-selected={current === tab} onClick={() => onGo(tab)}>
            <i>{state === "done" ? "✓" : i + 1}</i>
            <b>{label}</b>
            <small>{detail}</small>
          </button>
        </li>
      ))}
    </ol>
  );
}


// ---- Menu unique du projet (2026-11-22, fichier « menu fondations.xlsx ») ----
// 1 Produits et clients · 2 Preuves et offres · 3 Recherche client ·
// 4 Marque et design · 5 Médias / 6 Message central · 7 Angles · 8 Textes ·
// 9 Contenu des pages · 10 Pages · Exports. Les étapes 1, 2, 3, 6 et 9 sont
// les parties des Fondations (fd = numéro de sous-étape).
// Refonte guidée, lot 3 (2026-11-23) : 4 phases, dans l'ordre où l'on décide.
export const PROJECT_PHASES = [
  ["valider", "Valider", "avant de dépenser"],
  ["decider", "Décider", "offre, message, marque"],
  ["produire", "Produire", "textes, médias, pubs"],
  ["publier", "Publier", "pages et exports"],
];
export const PROJECT_MENU = [
  // 5 étapes de Fondations (2026-11-27) : la validation va dans « Produit et
  // faisabilité », les preuves avec la recherche, l'offre avec le message, le brief avec les angles.
  { id: "produit", label: "Dossier produit", fd: 0, phase: "valider" },
  { id: "recherche", label: "Clients & preuves", fd: 1, phase: "valider" },
  { id: "message", label: "Offre & message", fd: 2, phase: "decider" },
  { id: "angles", label: "Angles & campagne", fd: 3, phase: "decider" },
  { id: "marque", label: "Marque", phase: "decider" },
  { id: "contenus", label: "Contenu des pages", fd: 4, phase: "produire" },
  { id: "textes", label: "Textes", phase: "produire" },
  { id: "images", label: "Médias", phase: "produire" },
  { id: "publicites", label: "Publicités", phase: "produire" },
  { id: "pages", label: "Pages", phase: "publier" },
  { id: "publication", label: "Exports", final: true, phase: "publier" },
];

// États des étapes (lot 2 de la refonte, 2026-12-07) : partagés par le menu
// en barre, le menu à gauche et la Vue d'ensemble (ProjetUX.jsx).
export function etatsEtapes(project, pages) {
  const f = project.fondations ?? {};
  const rep = f.reponses ?? {};
  const fd = f.statut;
  const nbPreuves = Object.values(rep.preuves ?? {}).filter((p) => p?.oui).length;
  const nbSources = TEXTES.collecte.filter(([k]) => filled(rep[k])).length;
  const nbVideos = (rep.videosConcurrents ?? []).length;
  const marque = project.marque ?? {};
  const marqueOk = Boolean(marque.logos?.length || marque.brandBoard || marque.palette || marque.couleurs);
  const nbTypes = Object.values(f.contenus ?? {}).filter((t) => Object.values(t ?? {}).some((sct) => Object.values(sct ?? {}).some((v) => realText(v)))).length;
  const ang = anglesProgress(project, pages.map((p) => p.info?.name));
  const audites = pages.filter((p) => p.score?.type && p.score.score >= 80).length;
  const exported = Object.values(project.publication ?? {}).filter((p) => p.html).length;
  const pagesDone = pages.length && (!ang.chosen || ang.withPage === ang.chosen) && audites === pages.length;
  // 5 étapes (2026-11-27) : états réunis (calculés après les anciens, plus bas).
  const st = {
    produit: [foundationsFilled(project) ? "done" : filled(rep.role) || filled(rep.qui) ? "doing" : "todo", foundationsFilled(project) ? `rempli${nbVideos ? ` · ${nbVideos} vidéo(s)` : ""}` : "à remplir"],
    validation: project.validation?.verdict ? ["done", `${{ GO: "GO", GO_CONDITIONS: "GO avec conditions", ALTERNATIVES: "Chercher mieux", NO_GO: "NON" }[project.validation.verdict] ?? project.validation.verdict}${project.validation.score != null ? ` · ${project.validation.score}/10` : ""}`] : ["todo", "verdict, tendance, marge"],
    publicites: ["none", "images et vidéos"],
    // Audit F20 (2026-11-25) : vert = preuves cochées ET offre commerciale sans erreur (pas la seule présence de preuves).
    preuves: (() => {
      const fiche = project.offreFiche;
      const erreurs = fiche ? controlesFiche(fiche).filter((c) => c.niveau === "erreur").length : null;
      const etat = nbPreuves && fiche && !erreurs ? "done" : nbPreuves || fiche ? "doing" : "todo";
      return [etat, `${nbPreuves} preuve(s) · ${!fiche ? "offre à remplir" : erreurs ? `${erreurs} erreur(s) dans l'offre` : "offre complète"}`];
    })(),
    recherche: [nbSources || f.resultats ? "done" : "todo", `${nbSources} source(s)${f.resultats ? " · Claude" : ""}`],
    marque: [marqueOk ? "done" : "todo", marqueOk ? "commencée" : "logo, couleurs, planche"],
    images: ["none", "photos et vidéos"],
    message: [messageFilled(project) ? "done" : "todo", messageFilled(project) ? "rempli" : "à faire"],
    angles: [ang.chosen ? "done" : "todo", ang.chosen ? `${ang.chosen} choisi(s)` : "à choisir"],
    textes: ["none", "d'origine et corrigés"],
    contenus: [nbTypes ? "done" : "todo", `${nbTypes} type(s) de page`],
    pages: [pagesDone ? "done" : pages.length ? "doing" : "todo", pages.length ? `${pages.length} page(s) · ${audites} sur ${pages.length} avec un Page Score d'au moins 80/100` : "aucune"],
    publication: [pages.length && exported >= pages.length ? "done" : exported ? "doing" : "todo", `${exported} / ${pages.length} exportée(s)`],
  };
  {
    const ok = (k) => st[k]?.[0] === "done";
    // Verdict : celui de l'ancienne étape Validation, sinon celui des agents de
    // Recherche produits gardé dans le dossier (Product Validator d'abord).
    const verdicts = project.dossier?.verdicts ?? [];
    const verdictDossier = verdicts.find((x) => /validator/i.test(x.agent ?? "")) ?? verdicts[0];
    const v = project.validation?.verdict || verdictDossier?.verdict;
    const libV = project.validation?.verdict ? `verdict ${st.validation[1]}` : verdictDossier ? `verdict des agents : ${verdictDossier.verdict}${verdictDossier.score != null ? ` · ${verdictDossier.score}/10` : ""}` : "pas encore de verdict des agents";
    st.produit = [ok("produit") && v ? "done" : ok("produit") || v ? "doing" : "todo", `${st.produit[1]} · ${libV}`];
    st.recherche = [ok("recherche") && nbPreuves ? "done" : ok("recherche") || nbPreuves ? "doing" : "todo", `${st.recherche[1]} · ${nbPreuves} preuve(s)`];
    st.message = [ok("message") && ok("preuves") ? "done" : ok("message") || project.offreFiche ? "doing" : "todo", `${st.preuves[1].replace(/^\d+ preuve\(s\) · /, "")} · message ${ok("message") ? "rempli" : "à faire"}`];
    const b = f.brief ?? {};
    st.angles = [ok("angles") && (b.typePage || b.promessePub) ? "done" : ok("angles") || b.typePage ? "doing" : "todo", `${st.angles[1]} · brief ${b.typePage || b.promessePub ? "rempli" : "à faire"}`];
  }
  // Prochaine étape : la première, dans l'ordre des phases, qui reste à faire.
  const prochaine = PROJECT_MENU.find((m) => ["todo", "doing"].includes((st[m.id] ?? ["none"])[0]));
  return { st, prochaine, fd };
}

export function ProjectMenu({ project, pages, onGo, current }) {
  const fdTraitee = useDemandeTraitee(project);
  const { st, prochaine, fd } = etatsEtapes(project, pages);
  return (
    <div className="cat-menu">
      {/* « Prochaine étape » retiré (2026-12-04) : la prochaine est entourée dans la barre. */}
      {/* Menu en barre (2026-12-04, croquis de l'utilisateur) : les 4 phases
          sur une ligne, leurs étapes en segments dessous ; figé en haut au
          défilement (sticky, .cat-menu en display: contents). */}
      <nav className="cat-menu__phases is-rail" aria-label="Étapes du projet">
        <div className="cat-menu__rail">
          {PROJECT_PHASES.map(([ph, nom, sous], pi) => {
            const items = PROJECT_MENU.filter((m) => m.phase === ph);
            const ici = items.some((m) => m.id === current);
            const faits = items.filter((m) => (st[m.id] ?? ["none"])[0] === "done").length;
            return (
              <button key={ph} type="button" className={`cat-menu__ph${ici ? " is-current" : ""}`} onClick={() => onGo(items[0].id)} title={`${nom} : ${sous}`}>
                <span>{String(pi + 1).padStart(2, "0")}</span>
                <b>{nom}</b>
                <em>{sous}</em>
                <small>
                  {faits} / {items.length}
                </small>
              </button>
            );
          })}
        </div>
        <div className="cat-menu__subs">
          {PROJECT_PHASES.map(([ph]) => (
            <div key={ph} className="cat-menu__seg">
              {PROJECT_MENU.filter((m) => m.phase === ph).map((m) => {
                const i = PROJECT_MENU.indexOf(m);
                const [state, detail] = st[m.id] ?? ["none", ""];
                return (
                  <button key={m.id} type="button" className={`cat-menu__step is-${state}${current === m.id ? " is-current" : ""}${prochaine?.id === m.id ? " is-next" : ""}`} aria-current={current === m.id ? "step" : undefined} onClick={() => onGo(m.id)} title={`${m.label}${detail ? ` : ${detail}` : ""}`}>
                    <i>{m.final ? "⤓" : state === "done" ? "✓" : i + 1}</i>
                    <b>{m.label}</b>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </nav>
      <p className="cat-menu__fd">
        Fondations : {fd === "validée" ? "validées" : fd === "modifiée" ? "à revalider" : fd === "demandée" ? libelleDemandee(fdTraitee) : "brouillon"} (étapes {PROJECT_MENU.map((m, i) => (m.fd != null ? i + 1 : null)).filter(Boolean).join(", ").replace(/, (\d+)$/, " et $1")})
      </p>
    </div>
  );
}

// ---- Vidéos des concurrents (2026-11-22) ----
// Dans « Produits et clients » : des pubs vidéo de concurrents (du PC, ou
// déjà dans le projet : imports WinningHunter, Canvas). « Analyser les
// angles » : Gemini regarde la vidéo et en tire accroche, angle, promesse,
// preuves, script. Claude lit ces analyses avec le reste des Fondations.
function VideosConcurrents({ value, onChange, project, onMessage, preuves = {}, onAdopt, siteDefaut = "" }) {
  const [adopte, setAdopte] = useState(null); // index de la vidéo dont le formulaire est ouvert
  // Phrases choisies dans les boutons : un formulaire chacune.
  const [departs, setDeparts] = useState([]);
  const fermer = (dep) => {
    const reste = departs.filter((x) => x !== dep && x?.texte !== dep?.texte);
    setDeparts(reste);
    if (!reste.length) setAdopte(null);
  };
  const list = Array.isArray(value) ? value : [];
  const [busy, setBusy] = useState(null);
  const [picker, setPicker] = useState(null);
  // Site du concurrent (2026-12-04) : adresse, puis liste des médias trouvés à cocher.
  const [site, setSite] = useState(null); // { adresse, medias, choix, busy }
  // Deux onglets (2026-12-04) : Vidéos et Images ; listes et choix filtrés par onglet.
  const [onglet, setOnglet] = useState("video");
  const vidOnglet = onglet === "video";
  const ongletPrec = useRef(onglet);
  useEffect(() => {
    if (ongletPrec.current === onglet) return;
    ongletPrec.current = onglet;
    if (site?.medias && site.adresse?.trim()) chercherSite(onglet);
  }, [onglet]);
  const fileRef = useRef(null);
  const page = `projet-${project.id}`;
  const estVideo = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(String(u));
  async function chercherSite(genre = onglet) {
    const adresse = String(site?.adresse ?? "").trim();
    if (!adresse) return;
    setSite((x) => ({ ...x, busy: "cherche", medias: null, choix: [] }));
    try {
      const res = await fetch("/api/fondations-site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ genre, url: /^https?:\/\//i.test(adresse) ? adresse : `https://${adresse}` }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `erreur ${res.status}`);
      setSite((x) => ({ ...x, busy: null, medias: body.medias ?? [], choix: [] }));
    } catch (e) {
      setSite((x) => ({ ...x, busy: null, medias: null }));
      onMessage?.({ error: true, text: `Site non lu : ${e.message}` });
    }
  }
  async function importerSite() {
    setSite((x) => ({ ...x, busy: "importe" }));
    try {
      const res = await fetch("/api/fondations-site/importer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projet: project.id, urls: site.choix }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `erreur ${res.status}`);
      let hote = "";
      try {
        hote = new URL(/^https?:\/\//i.test(site.adresse) ? site.adresse : `https://${site.adresse}`).hostname.replace(/^www\./, "");
      } catch {}
      if (body.ok?.length) add(body.ok.map((m) => ({ url: m.url, nom: m.nom, source: `site ${hote}`.trim(), origine: m.origine })));
      onMessage?.({ error: !body.ok?.length, text: `${body.ok?.length ?? 0} média(s) ajouté(s)${body.ko?.length ? `, ${body.ko.length} refusé(s) (${body.ko[0].error})` : ""}. Pense à enregistrer.` });
      setSite(null);
    } catch (e) {
      setSite((x) => ({ ...x, busy: null }));
      onMessage?.({ error: true, text: `Import impossible : ${e.message}` });
    }
  }
  const add = (items) => onChange([...list, ...items.filter((it) => !list.some((x) => x.url === it.url))]);
  async function upload(files) {
    setBusy("upload");
    const added = [];
    try {
      for (const file of files) {
        if (file.size > 70 * 1024 * 1024) {
          onMessage?.({ error: true, text: `« ${file.name} » est trop lourde (70 Mo au plus).` });
          continue;
        }
        const dataUrl = await new Promise((ok, ko) => {
          const r = new FileReader();
          r.onload = () => ok(r.result);
          r.onerror = ko;
          r.readAsDataURL(file);
        });
        const res = await fetch(`/api/medias/${page}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, dataUrl }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.url) throw new Error(body.error ?? "Envoi refusé");
        added.push({ url: body.url, nom: file.name, source: "PC" });
      }
      if (added.length) add(added);
    } catch (e) {
      onMessage?.({ error: true, text: `Fichier non envoyé : ${e.message}` });
    } finally {
      setBusy(null);
    }
  }
  async function openPicker() {
    try {
      const all = await fetch(`/api/medias/${page}?detail=1`).then((r) => r.json());
      // Vidéos d'abord, puis images (2026-12-04).
      const l = Array.isArray(all) ? all : [];
      setPicker([...l.filter((m) => m.kind === "video"), ...l.filter((m) => m.kind !== "video")]);
    } catch {
      setPicker([]);
    }
  }
  async function analyse(i) {
    const v = list[i];
    setBusy(i);
    try {
      const res = await fetch("/api/fondations-video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projet: project.id, url: v.url }) });
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        throw new Error(res.status >= 500 ? `le serveur n'a pas répondu (erreur ${res.status})` : "réponse inattendue");
      }
      if (!res.ok) throw new Error(body.error ?? `erreur ${res.status}`);
      onChange(list.map((x, j) => (j === i ? { ...x, analyse: body.analyse, analyseLe: new Date().toISOString() } : x)));
      onMessage?.({ text: "Analyse ajoutée. Pense à enregistrer." });
    } catch (e) {
      onMessage?.({ error: true, text: `Analyse impossible : ${e.message}` });
    } finally {
      setBusy(null);
    }
  }
  const nameOf = (u) => decodeURIComponent(String(u).split("/").pop());
  return (
    <section className="cat-panel cat-fdv">
      <h3>Leurs vidéos et leurs images (facultatif)</h3>
      <div className="cat-fdv__onglets" role="tablist">
        {[["video", "Vidéos"], ["image", "Images"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={onglet === k} className={onglet === k ? "is-on" : ""} onClick={() => setOnglet(k)}>
            {l} ({list.filter((v) => estVideo(v.url) === (k === "video")).length})
          </button>
        ))}
      </div>
      <p className="cat-muted">Des pubs vidéo et des images qui marchent chez tes concurrents (WinningHunter, ou directement sur leur site). « Analyser les angles » en tire l'accroche, l'angle, la promesse, les preuves et le script ; Claude s'en sert pour la recherche client et les angles.</p>
      <div className="cat-actions">
        <button type="button" className="cat-btn cat-btn--ghost" disabled={busy === "upload"} onClick={() => fileRef.current?.click()}>
          {busy === "upload" ? "Envoi…" : "+ Depuis le PC"}
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={openPicker}>
          Choisir dans les médias du projet
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setSite(site ? null : { adresse: siteDefaut, medias: null, choix: [] })}>
          Depuis le site du concurrent
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={() => window.dispatchEvent(new Event("atl-ouvrir-canvas"))} title="Ouvrir le Canvas du projet (imports WinningHunter, montage, images)">
          Aller vers le Canvas
        </button>
        <input ref={fileRef} type="file" accept={vidOnglet ? "video/mp4,video/webm,video/quicktime" : "image/jpeg,image/png,image/webp,image/gif"} multiple hidden onChange={(e) => (upload([...e.target.files]), (e.target.value = ""))} />
      </div>
      {site && (
        <div className="cat-fdv__site">
          <form className="cat-fdv__siteform" onSubmit={(e) => (e.preventDefault(), chercherSite())}>
            <input type="text" className="cat-input" placeholder="Adresse de la page du concurrent (page produit, accueil…)" value={site.adresse} onChange={(e) => setSite({ ...site, adresse: e.target.value })} autoFocus />
            <button type="submit" className="cat-btn" disabled={!site.adresse.trim() || site.busy != null}>
              {site.busy === "cherche" ? "Lecture du site…" : vidOnglet ? "Chercher les vidéos" : "Chercher les images"}
            </button>
          </form>
          {site.medias && (
            site.medias.some((m) => (m.kind === "video") === vidOnglet) ? (
              <>
                <p className="cat-muted">{site.medias.filter((m) => (m.kind === "video") === vidOnglet).length} {vidOnglet ? "vidéo(s)" : "image(s)"} trouvée(s) sur la page. Coche celles à garder : elles sont copiées dans les médias du projet.</p>
                <div className="cat-fdv__picker">
                  {site.medias.filter((m) => (m.kind === "video") === vidOnglet).map((m) => {
                    const on = site.choix.includes(m.url);
                    return (
                      <label key={m.url} className={on ? "is-on" : ""}>
                        <input type="checkbox" checked={on} onChange={() => setSite({ ...site, choix: on ? site.choix.filter((x) => x !== m.url) : [...site.choix, m.url] })} />
                        {m.kind === "video" ? <video src={`${m.url}#t=0.5`} preload="metadata" muted playsInline /> : <img src={m.url} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                        <span>{m.kind === "video" ? "Vidéo · " : ""}{decodeURIComponent(m.url.split("?")[0].split("/").pop())}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="cat-actions">
                  <button type="button" className="cat-btn" disabled={!site.choix.length || site.busy != null} onClick={importerSite}>
                    {site.busy === "importe" ? "Copie…" : `Ajouter la sélection (${site.choix.length})`}
                  </button>
                  <button type="button" className="cat-link" onClick={() => setSite(null)}>
                    Fermer
                  </button>
                </div>
              </>
            ) : (
              <p className="cat-muted">{vidOnglet ? "Aucune vidéo trouvée" : "Aucune image trouvée"} sur cette page (certains sites les chargent après coup : essaie la page d'un produit).</p>
            )
          )}
        </div>
      )}
      {picker && (
        <div className="cat-fdv__picker">
          {picker.filter((m) => (m.kind === "video") === vidOnglet).length ? (
            picker.filter((m) => (m.kind === "video") === vidOnglet).map((m) => {
              const on = list.some((x) => x.url === m.url);
              return (
                <label key={m.url} className={on ? "is-on" : ""}>
                  <input type="checkbox" checked={on} onChange={() => (on ? onChange(list.filter((x) => x.url !== m.url)) : add([{ url: m.url, nom: nameOf(m.url), source: /\/wh-/.test(m.url) ? "WinningHunter" : /\/site-/.test(m.url) ? "site du concurrent" : "projet" }]))} />
                  {m.kind === "video" ? <video src={`${m.url}#t=0.5`} preload="metadata" muted playsInline /> : <img src={m.url} alt="" loading="lazy" />}
                  <span>{nameOf(m.url)}</span>
                </label>
              );
            })
          ) : (
            <p className="cat-muted">Aucun{vidOnglet ? "e vidéo" : "e image"} dans le projet pour l'instant (importe-en avec WinningHunter dans le Canvas, depuis le site du concurrent, ou envoie-les depuis le PC).</p>
          )}
          <button type="button" className="cat-link" onClick={() => setPicker(null)}>
            Fermer la liste
          </button>
        </div>
      )}
      {list.some((v) => estVideo(v.url) === vidOnglet) && (
        <div className="cat-fdv__list">
          {[vidOnglet].map((vid) => (
          <Fragment key={onglet}>
          {list.map((v, i) => estVideo(v.url) !== vid ? null : (
            <div key={v.url} className="cat-fdv__item">
              {vid ? <video src={v.url} controls preload="metadata" playsInline /> : <a href={v.url} target="_blank" rel="noreferrer"><img src={v.url} alt="" loading="lazy" /></a>}
              <div className="cat-fdv__info">
                <b>{v.nom || nameOf(v.url)}</b>
                <small className="cat-muted">{v.source ?? ""}{v.analyseLe ? ` · analysée le ${new Date(v.analyseLe).toLocaleDateString("fr-CA")}` : ""}</small>
                <div className="cat-actions">
                  <button type="button" className="cat-btn" disabled={busy != null} onClick={() => analyse(i)}>
                    {busy === i ? (vid ? "Gemini regarde la vidéo…" : "Gemini regarde l'image…") : v.analyse ? "Refaire l'analyse" : "Analyser les angles"}
                  </button>
                  {v.analyse && onAdopt && (
                    <button type="button" className="cat-btn cat-btn--ghost" onClick={() => (setDeparts([]), setAdopte(adopte === i ? null : i))} title="Une promesse de cette vidéo est aussi vraie pour ton produit : l'ajouter à tes preuves, avec sa source">
                      ＋ Affirmer pour mon produit
                    </button>
                  )}
                  <button type="button" className="cat-link" onClick={() => onChange(list.filter((_, j) => j !== i))}>
                    Retirer
                  </button>
                </div>
                {v.analyse && onAdopt && promessesDe(v.analyse).length > 0 && (
                  <div className="cat-fdv__promesses">
                    <span className="cat-muted">Promesses et preuves repérées dans la vidéo (un clic pour l'affirmer pour ton produit, si c'est vrai pour lui) :</span>
                    {promessesDe(v.analyse).map((x, j) => (
                      <button key={j} type="button" className={`cat-fdv__promesse${adopte === i && departs.some((d) => d.texte === x.texte) ? " is-on" : ""}`} title={x.rubrique === "promesse" ? "Promesse de la vidéo" : "Preuve montrée dans la vidéo"} onClick={() => {
                          // Un clic ajoute la phrase (ou la retire si elle est déjà ouverte).
                          const deja = adopte === i && departs.some((d) => d.texte === x.texte);
                          const l = adopte === i ? departs : [];
                          const suite = deja ? l.filter((d) => d.texte !== x.texte) : [...l, x];
                          setDeparts(suite);
                          setAdopte(suite.length ? i : null);
                        }}>
                        {x.rubrique === "promesse" ? "💬" : "🔎"} {x.texte}
                      </button>
                    ))}
                  </div>
                )}
                {/* Plusieurs phrases à la suite (2026-11-25) : un formulaire par phrase, empilés ; chacun s'enregistre seul. */}
                {adopte === i &&
                  (departs.length ? departs : [null]).map((dep) => (
                    <AdopterPreuve
                      key={dep?.texte ?? "libre"}
                      depart={dep}
                      video={v}
                      preuves={preuves}
                      onCancel={() => fermer(dep)}
                      onAdopt={(k, texte, source) => {
                        const avant = String(preuves[k]?.detail ?? "").trim();
                        const ajout = `${texte} (source : ${source} ; repérée dans la vidéo « ${v.nom || nameOf(v.url)} »)`;
                        onAdopt(k, avant ? `${avant} ; ${ajout}` : ajout);
                        onChange(list.map((x, jj) => (jj === i ? { ...x, adoptions: [...(x.adoptions ?? []), { texte, type: k, source, le: new Date().toISOString() }] } : x)));
                        fermer(dep);
                        onMessage?.({ text: `Affirmé pour ton produit (preuve « ${PREUVES.find((p) => p[0] === k)?.[1] ?? k} »). Utilisable dans les pages, les pubs et par les agents.` });
                      }}
                    />
                  ))}
                {v.adoptions?.length > 0 && (
                  <ul className="cat-fdv__adoptions">
                    {v.adoptions.map((a, j) => (
                      <li key={j}>
                        ✓ Affirmée pour ton produit (preuve : {PREUVES.find((p) => p[0] === a.type)?.[1] ?? a.type}) : {a.texte} <span className="cat-muted">— source : {a.source}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {v.analyse && (
                  <details className="cat-fdv__analyse" open>
                    <summary>Analyse</summary>
                    <div>{v.analyse}</div>
                  </details>
                )}
              </div>
            </div>
          ))}
          </Fragment>
          ))}
        </div>
      )}
    </section>
  );
}

// « Adopter comme preuve » (2026-11-23) : une promesse vue chez un concurrent
// devient TA preuve seulement si tu dis pourquoi elle est vraie pour ton
// produit (source obligatoire). Le texte sélectionné dans l'analyse est
// proposé d'office.
// Promesses et preuves repérées dans l'analyse d'une vidéo (rubriques
// « Promesse » et « Preuves montrées »), en boutons (2026-11-25).
function promessesDe(analyse) {
  const out = [];
  for (const ligne of String(analyse ?? "").split("\n")) {
    const m = /^\s*[*#-]*\s*(Promesse|Preuves montrées)[^:]*:\s*(.+)$/i.exec(ligne);
    if (!m || /\[pas visible\]/i.test(m[2])) continue;
    for (const morceau of m[2].split(/\s*;\s*|(?<=[.!?])\s+(?=[A-ZÀ-Ý«])/)) {
      const t = morceau.replace(/^[«"“\s]+|[»"”\s]+$/g, "").trim();
      if (t.length >= 8 && !out.some((x) => x.texte === t)) out.push({ texte: t.slice(0, 400), rubrique: /^promesse/i.test(m[1]) ? "promesse" : "preuve" });
    }
  }
  return out.slice(0, 12);
}
// Type de preuve deviné d'après les mots (modifiable dans le formulaire).
function typeDevine(t) {
  if (/avant\s*\/?\s*apr[eè]s/i.test(t)) return "avantApres";
  if (/t[ée]moign|vid[ée]o/i.test(t)) return "video";
  if (/avis|[ée]toiles|note/i.test(t)) return "avis";
  if (/garanti|rembours/i.test(t)) return "garantie";
  if (/[ée]tude|clinique|scientifi|test[ée]/i.test(t)) return "etude";
  if (/m[ée]decin|expert|dermato|pharmac/i.test(t)) return "expert";
  if (/presse|m[ée]dia|vu (?:à|dans|sur)/i.test(t)) return "presse";
  if (/vendu|clients|ventes|\d[\d\s]*\s*(?:000|k)\b/i.test(t)) return "ventes";
  if (/certifi|label|bio\b|vegan/i.test(t)) return "certification";
  return "avis";
}
function AdopterPreuve({ video, preuves, onCancel, onAdopt, depart = null }) {
  const [texte, setTexte] = useState(() => {
    if (depart?.texte) return depart.texte;
    const sel = String(window.getSelection?.() ?? "").trim();
    return sel && String(video.analyse ?? "").includes(sel.slice(0, 40)) ? sel.slice(0, 400) : "";
  });
  const [type, setType] = useState(() => (depart?.texte ? typeDevine(depart.texte) : "etude"));
  const [source, setSource] = useState("");
  const ok = texte.trim() && source.trim();
  return (
    <div className="cat-fdv__adopt">
      <p className="cat-muted">
        La promesse d'un concurrent n'est vraie que pour son produit. Ajoute-la à tes preuves seulement si elle l'est aussi pour le tien (même ingrédient et même dosage avec une étude publiée, ton propre sondage, tes avis…). Astuce : sélectionne la phrase dans l'analyse avant de cliquer, elle sera reprise ici.
      </p>
      <label>
        <span>La promesse, telle que tu peux l'affirmer</span>
        <textarea rows={2} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="ex. L'amla est étudié pour soutenir l'énergie (étude 2019)" />
      </label>
      <label>
        <span>Type de preuve</span>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {PREUVES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
              {preuves[k]?.oui ? " (déjà cochée : ajoutée à la suite)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Pourquoi c'est vrai pour ton produit (source)</span>
        <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="ex. Étude Journal of Ethnopharmacology 2019, même extrait d'amla 500 mg" />
      </label>
      <div className="cat-actions">
        <button type="button" className="cat-btn" disabled={!ok} onClick={() => onAdopt(type, texte.trim(), source.trim())}>
          Affirmer, avec ma preuve
        </button>
        <button type="button" className="cat-link" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </div>
  );
}
