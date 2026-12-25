// Produits à lancer (2026-12-01) : sous-dossier de « Recherche produits ».
// Copies des produits retenus, d'où qu'ils viennent : grille, résultats des
// agents, WinningHunter, Claude, ou ajoutés à la main. Un produit reste ici
// même s'il quitte la grille. Données : /api/candidats (« sauvegardes »).
import { ChoixIA, nomIA, useMoteur } from "./moteur-agents.jsx";
import { MajFiche } from "./MajFiche.jsx";
import { proposes, Proprio, useComptes } from "../comptes.jsx";
import { estRetire } from "./concurrents.js";
import { accordEcarter, signalerDeja } from "./doublon.js";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Markdown } from "../mirror-pub-ui.jsx";
import { StatsPubs } from "./StatsPubs.jsx";
import { PubsTiktok } from "./PubsTiktok.jsx";
import { ResumeFiche, ConcurrentsFiche } from "./ResumeFiche.jsx";
import { ResumeAgents } from "./ResumeAgents.jsx";
import { Decision, Documents, Icone, Menu, MenuParties, Partie, toutTelecharger } from "./FicheParties.jsx";
import { pretPourProjet } from "../engine/remplissage-auto.js";
import "./fiche-produit.css";
import { AnglesFiche, ParAgents, PassagesAngles, useAngles } from "./AnglesFiche.jsx";
import { ClientsFiche, IdeesAngles } from "./AvisClasses.jsx";
import { DecortiquerClaude } from "./DecortiquerClaude.jsx";
// Mesures reprises dans le Résumé (2026-12-11).
const MESURES_RESUME = new Set(["Niche", "Repéré par Whitelabeler"]);
import { ImagesSite } from "./ImagesSite.jsx";
import { provenance, RangerReponse, ContenusColles } from "./RechercheGrille.jsx";
import { PanneauLot, SuiviLot } from "./ValidationLot.jsx";
import { AideOrdre, ChoixPremier, MettreEnPremier, ranger, useOrdre } from "./OrdreProduits.jsx";
import { CoutsPanneau } from "./Couts.jsx";
import { InfosFiche } from "./InfosFiche.jsx";
import { Fournisseurs } from "./Fournisseurs.jsx";
import { NouvellesInfos } from "./NouvellesInfos.jsx";
import { FOURNISSEURS, liensFournisseurs } from "../engine/fournisseurs.js";
import { QUESTIONS, lireReponses } from "../engine/questions-fournisseur.js";
import { QuestionsFournisseur } from "./QuestionsFournisseur.jsx";

const provenances = () => ({ ...Object.fromEntries(proposes()), whitelabeler: "Proposés par Whitelabeler", agents: "Trouvés par les agents" });
const SOURCES = { grille: "Grille", agent: "Agent", winninghunter: "WinningHunter", claude: "Claude", autre: "Autre" };
const post = (body) => fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
// Lien d'une variante (2026-12-03) : l'adresse citée par l'agent, sinon une recherche Google / Amazon.
// Sites concurrents pour « Images du site » (2026-12-11) : classés « Concurrent direct », puis ceux du résumé.
// Les concurrents de la partie « Concurrents » (regroupés, sans les retirés) ; la page du produit
// citée par un agent si elle est bien chez cette marque, sinon l'accueil de sa boutique.
function sitesConcurrents(concurrents, variantes) {
  return concurrents
    .filter((c) => c.site)
    .slice(0, 30)
    .map((c) => {
      const v = (variantes ?? []).find((y) => {
        try {
          const u = new URL(y.lien);
          return u.hostname.replace(/^www\./, "") === c.site && u.pathname.length > 1;
        } catch {
          return false;
        }
      });
      return { nom: c.nom || c.site, url: v?.lien ?? `https://${c.site}` };
    });
}

export function LiensVariante({ v }) {
  const q = encodeURIComponent(v.nom);
  const dom = v.lien ? v.lien.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : "";
  return (
    <span className="rg__varliens">
      {v.lien && (
        <a href={v.lien} target="_blank" rel="noopener noreferrer" title={v.lien}>
          {dom}
        </a>
      )}
      <a href={`https://www.google.com/search?q=${q}`} target="_blank" rel="noopener noreferrer" title="Chercher ce produit sur Google">
        Google
      </a>
      <a href={`https://www.amazon.com/s?k=${q}`} target="_blank" rel="noopener noreferrer" title="Chercher ce produit sur Amazon">
        Amazon
      </a>
    </span>
  );
}

// Classement (2026-12-08) : date où Whitelabeler a repéré le produit (« Repéré par Whitelabeler »),
// sinon date où la fiche a été rangée ici.
export const dateProduit = (x) => {
  const m = (x.mesures ?? []).find(([k]) => /^Repéré par/i.test(k));
  const t = m ? Date.parse(m[1]) : NaN;
  return Number.isFinite(t) ? t : Date.parse(x.le ?? "") || 0;
};
const date = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");
const lienWeb = (l) => (!l ? null : /^https?:\/\//.test(l) ? l : `https://${l}`);

export function ProduitsSauvegardes({ onDiscuter = null, agentsChat = [], onGrille = null, dossier = "lancer" }) {
  const wl = dossier === "whitelabeler";
  useComptes(); // à qui est chaque fiche (2026-12-23)
  const validations = useValidations();
  const [lot, setLot] = useState(false); // panneau « Faire valider » des produits cochés
  const [liste, setListe] = useState(null);
  // ?fiche=<id> (lien « Ouvrir la fiche produit » du projet, lot 5) : la fiche s'ouvre directement.
  const [ouvert, setOuvert] = useState(() => (typeof location !== "undefined" ? new URLSearchParams(location.search).get("fiche") : null)); // id du produit dont la fiche est ouverte
  // Fiche ouverte gardée dans l adresse (?fiche=) : un rafraîchissement la rouvre (2026-12-11).
  useEffect(() => {
    if (typeof location === "undefined") return;
    const u = new URL(location.href);
    if (ouvert) u.searchParams.set("fiche", ouvert);
    else u.searchParams.delete("fiche");
    if (u.href !== location.href) history.replaceState(history.state, "", u.href);
  }, [ouvert]);
  const [filtre, setFiltre] = useState("tous");
  const [ajout, setAjout] = useState(false);
  const [erreur, setErreur] = useState(null);
  // Cases à cocher (2026-12-01) : actions en lot sur les produits cochés.
  const [coches, setCoches] = useState(new Set());
  const [occupe, setOccupe] = useState(false);
  const [msg, setMsg] = useState(null);
  const cocher = (id) => setCoches((c) => {
    const n = new Set(c);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  async function retirerCoches() {
    if (!window.confirm(`Supprimer les ${coches.size} produit(s) coché(s) ? Il sera supprimé de tous les dossiers (en attente, à lancer, écartés). Les projets et les rapports ne sont pas touchés.`)) return;
    setOccupe(true);
    for (const sid of coches) await post({ action: "retirerSauve", sid, partout: true });
    setCoches(new Set());
    setOccupe(false);
    setMsg(null);
    await charger();
  }
  async function ecarterCoches(oui) {
    setOccupe(true);
    for (const sid of coches) await post({ action: "modifierSauve", sid, ecarte: oui });
    setCoches(new Set());
    setOccupe(false);
    setMsg(null);
    await charger();
  }
  async function remettreCoches() {
    setOccupe(true);
    for (const sid of coches) {
      const x = (liste ?? []).find((y) => y.id === sid);
      if (x && peutRevenir(x)) await renvoyer(x);
    }
    setCoches(new Set());
    setOccupe(false);
    setMsg(null);
    await charger();
  }
  async function versLancer() {
    setOccupe(true);
    for (const sid of coches) await post({ action: "modifierSauve", sid, dossier: "lancer" });
    setCoches(new Set());
    setOccupe(false);
    setMsg(null);
    await charger();
  }
  const [ordres, setOrdres] = useState(null);
  const ordre = useOrdre("lancer", ["recent", "ancien", "moi", "whitelabeler", "agents", "nom", "perso"], "recent", ordres);
  const [cands, setCands] = useState(() => new Map());
  const [toutes, setToutes] = useState([]); // tous les dossiers : une fiche demandée par son adresse s'ouvre où qu'elle soit (2026-12-16)
  async function charger() {
    try {
      const d = await fetch("/api/candidats").then((r) => r.json());
      setOrdres(d.ordres ?? {});
      setCands(new Map((d.candidats ?? []).map((c) => [c.id, c])));
      // Un produit, un seul endroit (2026-12-03) : s il a aussi une fiche dans Produits à lancer,
      // sa fiche « à valider » ne s affiche plus (priorité à Produits à lancer).
      const aLancerIds = new Set((d.sauvegardes ?? []).filter((x) => !x.dossier).map((x) => x.source?.candidat).filter(Boolean));
      setToutes(d.sauvegardes ?? []);
      const l = (d.sauvegardes ?? []).filter((x) => (x.dossier === "whitelabeler") === wl && !(wl && aLancerIds.has(x.source?.candidat)));
      // À valider : les plus prometteurs d'abord (score décroissant).
      setListe(wl ? [...l].sort((a, b) => (b.prometteur ? 1 : 0) - (a.prometteur ? 1 : 0) || (b.score ?? 0) - (a.score ?? 0)) : l);
    } catch (e) {
      setErreur(e.message);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  // Un produit, un seul dossier (2026-12-14) : écarté ou passé en projet, il a le sien. Sa fiche
  // s'ouvre toujours ici par son adresse (?fiche=).
  const actifs = (liste ?? []).filter((x) => !x.ecarte && !x.projet);
  const enProjet = (liste ?? []).filter((x) => x.projet && !x.ecarte).length;
  // Dossiers de « Produits à lancer » (2026-12-20) : chaque fiche dans un seul dossier, ou aucun.
  // Une fiche passée en projet reste dans « Produits passés en projet » ; son dossier la montre
  // en plus, en bas, avec l'étiquette « en projet » (2026-12-20).
  const enProjetL = wl ? [] : (toutes ?? []).filter((x) => x.projet && !x.ecarte);
  const groupes = [...new Set([...actifs, ...enProjetL].map((x) => x.groupe).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const [groupe, setGroupe] = useState("tous");
  const dansGroupe = (x) => groupe === "tous" || (groupe === "" ? !x.groupe : x.groupe === groupe);
  const projetsDuDossier = groupe && groupe !== "tous" ? enProjetL.filter((x) => x.groupe === groupe) : [];
  const nb = (f) => actifs.filter((x) => dansGroupe(x) && (f === "tous" || provenance({ sauve: x })[0] === f)).length;
  const triBrut = actifs.filter((x) => dansGroupe(x) && (filtre === "tous" || provenance({ sauve: x })[0] === filtre));
  async function rangerCoches(g) {
    if (g === "__nouveau") {
      g = (window.prompt("Nom du nouveau dossier (ex. Boutique Tiltfold) :") ?? "").trim();
      if (!g) return;
    }
    setOccupe(true);
    for (const sid of coches) await post({ action: "modifierSauve", sid, groupe: g });
    setCoches(new Set());
    setOccupe(false);
    await charger();
    if (g) setGroupe(g);
  }
  const trier = (l, choix) => {
    const recent = (a, b) => dateProduit(b) - dateProduit(a) || (b.score ?? 0) - (a.score ?? 0);
    const par = { ancien: (a, b) => dateProduit(a) - dateProduit(b), nom: (a, b) => a.nom.localeCompare(b.nom, "fr") }[choix] ?? ((a, b) => Number(provenance({ sauve: b })[0] === choix) - Number(provenance({ sauve: a })[0] === choix));
    const r = [...l].sort((a, b) => par(a, b) || recent(a, b));
    return choix === "perso" ? ranger(r, ordre.ids) : r;
  };
  const vus = trier(triBrut, ordre.premier);
  const toutVu = () => trier(actifs, ordre.premier);
  const fiche = ouvert ? (liste ?? []).find((x) => x.id === ouvert) ?? toutes.find((x) => x.id === ouvert) : null;
  return (
    <section className="ps">
      <header className="ps__head">
        <div>
          <h2>{wl ? "📁 Produits Whitelabeler à valider" : "📁 Produits à lancer"}</h2>
          <p className="cat-muted">
            {wl
              ? "Les produits gagnants repérés par Whitelabeler (hors cosmétiques, soins et compléments), classés du plus prometteur au moins prometteur. Fais-les valider par un agent (💬 dans la fiche), puis supprime-les ou passe-les dans « Produits à lancer »."
              : "Les produits que tu gardes de côté : depuis « Produits en attente » (☆ sur une carte), les résultats des agents (☆ sur une ligne), ou trouvés avec Claude ou WinningHunter. Une copie est gardée ici, même si l'agent ne le retrouve plus."}
          </p>
        </div>
        {!wl && (
          <button type="button" className="cat-btn" onClick={() => setAjout(!ajout)}>
            {ajout ? "Fermer" : "+ Ajouter un produit"}
          </button>
        )}
      </header>
      {ajout && <FormAjout onFini={async () => (setAjout(false), await charger())} />}
      {erreur && <p className="cat-error">{erreur}</p>}
      <div className="ps__filtres" role="group" aria-label="Provenance">
        {["tous", ...Object.keys(provenances())].map((f) =>
          f === "tous" || nb(f) ? (
            <button key={f} type="button" className={filtre === f ? "is-on" : ""} onClick={() => (setFiltre(f), setCoches(new Set()))}>
              {f === "tous" ? "Tous" : provenances()[f]} <small>{nb(f)}</small>
            </button>
          ) : null,
        )}
        {enProjet > 0 && <span className="cat-muted">{enProjet} autre{enProjet > 1 ? "s" : ""} dans « Produits passés en projet »</span>}
        <ChoixPremier o={ordre} />
      </div>
      {!wl && (groupes.length > 0 || coches.size > 0) && (
        <div className="ps__filtres ps__dossiers" role="group" aria-label="Dossiers">
          <span className="cat-muted">Dossiers :</span>
          {[["tous", "Tous"], ...groupes.map((g) => [g, `📁 ${g}`]), ["", "Sans dossier"]].map(([g, l]) => (
            <button key={g || "_sans"} type="button" className={groupe === g ? "is-on" : ""} onClick={() => (setGroupe(g), setCoches(new Set()))}>
              {l} <small>{actifs.filter((x) => (g === "tous" ? true : g === "" ? !x.groupe : x.groupe === g)).length + (g && g !== "tous" ? enProjetL.filter((x) => x.groupe === g).length : 0)}</small>
            </button>
          ))}
        </div>
      )}
      {vus.length > 0 && (
        <div className={`ps__lot${coches.size ? " is-actif" : ""}`}>
          <button type="button" className="cat-linkbtn" onClick={() => setCoches(coches.size === vus.length ? new Set() : new Set(vus.map((x) => x.id)))}>
            {coches.size === vus.length ? "Tout décocher" : "Tout cocher"}
          </button>
          {coches.size > 0 && (
            <>
              <b>{coches.size} coché(s)</b>
              <button type="button" className="cat-btn cat-btn--ghost" disabled={occupe} onClick={() => ecarterCoches(true)} title="Les produits cochés vont dans « Produits écartés » (pas supprimés)">
                Écarter
              </button>
              <button type="button" className="cat-btn" disabled={occupe} aria-expanded={lot} onClick={() => setLot(!lot)}>
                Faire valider par les agents
              </button>
              {!wl && (liste ?? []).some((y) => coches.has(y.id) && peutRevenir(y)) && (
                <button type="button" className="cat-btn cat-btn--ghost" disabled={occupe} onClick={remettreCoches} title="Les produits cochés retournent dans « Produits en attente de validation »">
                  Renvoyer en attente
                </button>
              )}
              {!wl && (
                <select className="ps__ranger" disabled={occupe} value="" onChange={(e) => e.target.value !== "__titre" && rangerCoches(e.target.value)} aria-label="Ranger les produits cochés dans un dossier">
                  <option value="__titre">Ranger dans un dossier…</option>
                  {groupes.map((g) => (
                    <option key={g} value={g}>
                      📁 {g}
                    </option>
                  ))}
                  <option value="__nouveau">+ Nouveau dossier…</option>
                  {(liste ?? []).some((y) => coches.has(y.id) && y.groupe) && <option value="">Sortir du dossier</option>}
                </select>
              )}
              {wl && (
                <button type="button" className="cat-btn" disabled={occupe} onClick={versLancer} title="Les produits cochés passent dans « Produits à lancer »">
                  → Produits à lancer
                </button>
              )}
              <button type="button" className="cat-btn cat-btn--danger" disabled={occupe} onClick={retirerCoches}>
                Supprimer ({coches.size})
              </button>
            </>
          )}
          {msg && <span className="cat-muted">{msg}</span>}
        </div>
      )}
      {lot && coches.size > 0 && (
        <PanneauLot produits={actifs.filter((x) => coches.has(x.id)).map((x) => ({ nom: x.nom, x }))} agentsChat={agentsChat} validations={validations} onLance={charger} onFermer={() => (setLot(false), setCoches(new Set()))} />
      )}
      <SuiviLot validations={validations} onAvance={charger} />
      {!liste && <p className="cat-muted">Chargement…</p>}
      {liste && !liste.length && <p className="cat-muted ps__vide">{wl ? "Aucun produit Whitelabeler à valider pour l'instant." : "Aucun produit pour l'instant. Clique ☆ sur un produit en attente ou sur une ligne des résultats d'un agent."}</p>}
      {vus.length > 1 && <AideOrdre o={ordre} />}
      {vus.length > 0 && (
        <div className="ps__grille">
          {vus.map((x) => (
            <Carte key={x.id} x={x} wl={wl} validation={validations[x.source?.candidat]} onChange={charger} coche={coches.has(x.id)} onCocher={() => cocher(x.id)} onOuvrir={() => setOuvert(x.id)} onPremier={() => ordre.placer(toutVu(), x.id)} glisser={ordre.glisser(toutVu(), x.id)} />
          ))}
        </div>
      )}
      {!wl && projetsDuDossier.length > 0 && (
        <div className="ps__dossier-projets">
          <h3>Aussi dans ce dossier, déjà passés en projet</h3>
          <ul>
            {projetsDuDossier.map((x) => (
              <li key={x.id}>
                <span className="ps__dp-img">{x.image ? <img src={x.image} alt="" loading="lazy" /> : "📦"}</span>
                <b>{x.nom}</b>
                <span className="ps__dp-tag">en projet</span>
                <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setOuvert(x.id)}>Voir la fiche</button>
                <a className="cat-btn" href={`/catalogue.html#projet-${encodeURIComponent(x.projet)}`}>Ouvrir le projet</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {fiche && (
        <Fiche key={fiche.id} x={fiche} cand={cands.get(fiche.source?.candidat)} wl={enAttenteSeul(fiche)} onFermer={() => setOuvert(null)} onChange={charger} onDiscuter={onDiscuter} agentsChat={agentsChat} onGrille={onGrille} />
      )}
    </section>
  );
}

const enAttenteSeul = (x) => x.dossier === "whitelabeler" && !x.projet;

// La fiche seule, par-dessus une autre page (« Produits passés en projet ») : la fermer y ramène.
export function FicheSeule({ id, onFermer, onChange, onDiscuter, agentsChat = [], onGrille }) {
  const [d, setD] = useState(null);
  const charger = async () => {
    const r = await fetch("/api/candidats").then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) setD(r);
    else setD((v) => v ?? { erreur: true });
    onChange?.();
  };
  useEffect(() => {
    charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!d) return null;
  const x = (d.sauvegardes ?? []).find((y) => y.id === id);
  if (!x)
    return (
      <p className="psf-msg" role="alert">
        ⚠ {d.erreur ? "Impossible de lire la fiche : recharge la page." : "Cette fiche n'existe plus."}{" "}
        <button type="button" className="cat-link" onClick={onFermer}>Fermer</button>
      </p>
    );
  return <Fiche key={x.id} x={x} cand={(d.candidats ?? []).find((c) => c.id === x.source?.candidat) ?? null} wl={enAttenteSeul(x)} onFermer={onFermer} onChange={charger} onDiscuter={onDiscuter} agentsChat={agentsChat} onGrille={onGrille} />;
}

// Règle de marge de l'utilisateur, texte approuvé par lui le 2026-12-16 : ne pas le changer sans son accord.
export const REGLE_MARGE = `

Règle de marge à appliquer, elle remplace tes propres seuils de marge :
- Coût de pub fixe : 30 $ US par commande, quel que soit le prix. N'utilise jamais un pourcentage du prix ni une autre estimation.
- Frais de paiement : 3 % du prix de la commande.
- Calcul : prix de la commande − 3 % − (coût livré × nombre d'articles) − 30 $ US. Il doit rester au moins 10 $ US.
- Fais le calcul pour 1 article, puis pour un lot de 2 ou l'offre que tu conseilles. Si le prix du lot n'est pas observé, écris « hypothèse ».
- Calcule tout en dollars US. Si tu convertis un prix, donne le taux et sa date. Le coût livré aux États-Unis suffit.
- Mon coût d'achat, s'il est indiqué, passe avant tous les autres. Précise s'il comprend la livraison.
- Si 1 article laisse moins de 10 $ mais qu'un lot passe, dis : « à vendre en lot seulement ».
- Si aucune offre réaliste ne laisse 10 $, le verdict est « écarté ».
- Si le coût est inconnu, écris « marge inconnue » et ne donne pas de feu vert. N'invente aucun coût.
- Montre le calcul ligne par ligne.`;

// Message prêt à envoyer selon l'agent choisi (2026-12-02) : l'utilisateur le relit
// et l'envoie lui-même ; la fiche du produit est déjà jointe à la conversation.
export function messageAgent(slug, x) {
  const p = [x.nom, x.lien ? `(${x.lien})` : x.boutique ? `(${x.boutique})` : "", x.prix ? `vendu ${x.prix}` : ""].filter(Boolean).join(" ");
  const teem0 = x.teemdropInfo ? ` Fournisseur déjà repéré sur Teemdrop : ${x.teemdropInfo}.` : "";
  // Coût d'achat saisi dans la fiche (2026-12-15) : l'agent calcule la marge avec, au lieu de l'estimer.
  const teem = teem0 + (x.cout ? ` Mon coût d'achat : ${x.cout} (à utiliser pour la marge).` : "");
  const marche = " Marché visé : Canada et États-Unis.";
  const m = {
    "whitelabeler-product-validator-v-1": `Valide ce produit : ${p}.${marche}${teem} Fais la validation complète (demande, pubs, recette publicitaire, boutique, concurrence, compatibilité Meta), donne le score sur 10 et le verdict, avec les conditions pour le lancer ou les signaux d'alerte.`,
    "whitelabeler-niche-analyser-v-1": `Analyse la niche de ce produit : ${p}.${marche}${teem} Taille et tendance de la demande, concurrents et leurs prix, pubs actives, angles qui marchent, saturation et risques. Dis-moi si cette niche vaut la peine.`,
    "shopfunnels-ai-product-research-analyst": `Fais l'analyse complète de ce produit avant lancement : ${p}.${marche}${teem} Marché, concurrents, prix de vente conseillé, coût et marge, angles, préparation du lancement et note sur 10.`,
    "whitelabeler-ai-supplier-scout-v-2": `Trouve-moi des fournisseurs pour ce produit : ${p}.${teem} Compare AliExpress et Alibaba : coût unitaire, coût livré au Canada et aux États-Unis, délais, qualité, et la marge au prix de vente visé.`,
    "shopfunnels-winning-hunter-assistant-v-1": `À partir de ce produit : ${p}.${marche} Montre-moi les annonceurs et les boutiques qui le vendent, leurs meilleures pubs, et des produits proches qui gagnent en ce moment.`,
  };
  // Cet agent cherche des annonceurs et des pubs, il ne juge pas la marge.
  const infos = x.infosAgents?.length ? `\n\nJ'ai ajouté des infos sur ce produit (« INFOS AJOUTÉES PAR L'UTILISATEUR » dans sa fiche). Tiens-en compte. Si tu l'as déjà analysé, commence par dire ce qu'elles changent à ton avis, puis refais l'analyse complète avec un nouveau score et un nouveau verdict.` : "";
  if (slug === "shopfunnels-winning-hunter-assistant-v-1") return m[slug] + infos;
  return (m[slug] ?? `Analyse ce produit pour moi : ${p}.${marche}${teem} Dis-moi s'il vaut la peine d'être lancé.`) + infos + REGLE_MARGE;
}

export const venuDeWhitelabeler = (x) => /whitelabeler/i.test(x.source?.agent ?? "") || typeof x.score === "number" || Boolean(x.teemdropInfo);
const aSaCase = (x) => /^[pm]-/.test(x.source?.candidat ?? "");
// Renvoyer vers « Produits en attente » (2026-12-14) : la fiche entière change de dossier, rien n'est
// recopié ni perdu. « whitelabeler » est le nom du dossier « en attente » dans les données. Le
// libellé dit d'où vient le produit, comme l'étiquette de sa carte.
const peutRevenir = (x) => !x.dossier && !x.ecarte && !x.projet;
const ORIGINES = { moi: "Mes propositions", reda: "Propositions de Reda", whitelabeler: "Whitelabeler", agents: "Trouvés par les agents" };
const enAttente = (x) => `En attente · ${ORIGINES[provenance({ sauve: x })[0]]}`;
const libelleRetour = (x) => `Renvoyer vers « ${enAttente(x)} »`;
// Produit écarté : il retourne dans le dossier d'où il a été écarté.
const libelleRemettre = (x) => `Remettre dans « ${x.projet ? "Produits passés en projet" : x.dossier ? enAttente(x) : "Produits à lancer"} »`;
const renvoyer = (x) => post({ action: "modifierSauve", sid: x.id, dossier: "whitelabeler" });

// Produit d'un dossier choisi dans une discussion (2026-12-03) : il lui faut une case (cachée)
// dans la grille pour que l'agent reçoive sa fiche ; créée et reliée au besoin.
export async function candidatPour(x) {
  if (/^[pm]-/.test(x.source?.candidat ?? "")) return x.source.candidat;
  const chiffres = (x.mesures ?? []).map(([k, v]) => `${k} : ${v}`).join(" · ");
  const r = await post({ action: "ajouter", pourFiche: x.id, nom: x.nom, lien: x.lien || x.boutique || "", prix: x.prix || "", notes: [x.notes, x.teemdropInfo ? `Teemdrop : ${x.teemdropInfo}` : "", chiffres ? `Chiffres relevés (${x.source?.agent || "recherche"}) : ${chiffres}` : ""].filter(Boolean).join(" · ").slice(0, 1500) });
  if (r.error || !r.id) throw new Error(r.error ?? "Ajout impossible");
  await post({ action: "modifierSauve", sid: x.id, candidat: r.id });
  return r.id;
}

// Avis des agents et variantes suggérées, dans la fiche du dossier (2026-12-03) : le produit
// n'est plus dans la grille, ses infos de grille s'affichent ici.
const VERDICTS = { "feu vert": "is-vert", "à surveiller": "is-orange", "écarté": "is-rouge" };
// Produits nommés par les agents (2026-12-08, lot 2) : triés en vraies variantes,
// éléments d'offre, concurrents directs et substituts ; tri corrigible à la main.
const TYPES_PRODUIT = [
  ["variante", "Vraies variantes du produit", "Autre version du même produit (taille, matière, public)"],
  ["offre", "Éléments d'offre", "Pack, bundle, accessoire ou pièce de rechange à vendre avec le produit"],
  ["concurrent", "Concurrents directs", "Le même type de produit vendu par une autre marque"],
  ["substitut", "Produits de substitution", "Un autre type de produit qui répond au même besoin"],
];
// partie : « avis », « cites » (produits nommés) ou « retenu » (des conversations) — 2026-12-12.
function AvisEtVariantes({ partie, c, onNb = null, sid = null, resume = false, relie = true, angles = [], onChange, onDiscuter = null }) {
  const [ouverts, setOuverts] = useState([]); // comptes rendus dont les angles sont dépliés
  const [err, setErr] = useState(null);
  const [rapports, setRapports] = useState([]);
  const [lu, setLu] = useState({}); // fichier → texte
  const [retires, setRetires] = useState({ fichiers: [], avis: [] });
  const [version, setVersion] = useState(0);
  const [voirRetires, setVoirRetires] = useState(false);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    if (partie !== "avis") return;
    let fini = false;
    const ids = [...new Set([c.id, sid].filter(Boolean))];
    // La fiche Whitelabeler relevée est déjà dans « Détails de la recherche ».
    Promise.all(ids.map((id) => fetch(`/api/candidats/rapports/${id}`).then((r) => r.json()).then((d) => ({ id, ...d })).catch(() => ({ id })))).then((l) => {
      if (fini) return;
      const tous = (cle) => l.flatMap((d) => (d[cle] ?? []).map((r) => ({ ...r, candidat: r.candidat ?? d.id }))).filter((r) => !/claude-fiche-whitelabeler/.test(r.fichier));
      setRapports(tous("rapports"));
      setRetires({ fichiers: tous("retires"), avis: l.flatMap((d) => d.avisRetires ?? []) });
    });
    return () => {
      fini = true;
    };
  }, [c.id, sid, c.nbRapports, (c.analyses ?? []).length, version]);
  // Rapport d'un avis : même agent, enregistré au même moment (chaque rapport sert une seule fois).
  const apparier = (avis, fichiers) => {
    const pris = new Set();
    const l = avis.map((a) => {
      const ecart = (x) => Math.abs(Date.parse(x.le) - (Date.parse(a.le || "") || 0));
      const r = fichiers.filter((x) => !pris.has(x.fichier) && x.agent === a.agent && ecart(x) < 600000).sort((x, y) => ecart(x) - ecart(y))[0];
      if (r) pris.add(r.fichier);
      return { a, r, agent: a.agent, le: a.le };
    });
    return [...l, ...fichiers.filter((r) => !pris.has(r.fichier)).map((r) => ({ a: null, r, agent: r.agent, le: r.le }))];
  };
  async function retirerAnciennes() {
    if (!(await changerAnalyses("retirerAnalyses", anciennes)) || !resume) return;
    setOccupe("resume");
    const r = await post({ action: "resumer", ...(sid ? { sid } : { cid: c.id }) }).catch(() => ({ error: "réseau" }));
    setOccupe(false);
    if (r.error) return setErr(`Analyses retirées, mais le résumé n'a pas pu être refait : ${r.error}`);
    onChange();
  }
  async function changerAnalyses(action, lignes) {
    setErr(null);
    setOccupe(true);
    const r = await post({ action, id: c.id, lignes: lignes.map((l) => ({ ...(l.r ? { candidat: l.r.candidat, fichier: l.r.fichier } : {}), ...(l.a ? { avis: { agent: l.a.agent, le: l.a.le } } : {}) })) }).catch(() => ({ error: "Échec de l'enregistrement." }));
    setOccupe(false);
    setVersion((v) => v + 1);
    if (r.error) return setErr(r.error), false;
    onChange();
    return true;
  }
  async function lireRapport(r) {
    if (lu[r.fichier] != null) return setLu((o) => ({ ...o, [r.fichier]: undefined }));
    const t = await fetch(`/api/candidats/rapport/${r.candidat ?? c.id}/${encodeURIComponent(r.fichier)}`).then((x) => (x.ok ? x.text() : Promise.reject(x.status))).catch(() => null);
    if (t == null) return setErr("Ce compte rendu n'a pas pu être lu. Réessaie dans un moment.");
    setErr(null);
    setLu((o) => ({ ...o, [r.fichier]: t }));
  }
  const liensRapport = (r) =>
    r && (
      <>
        <button type="button" className="cat-linkbtn" aria-expanded={lu[r.fichier] != null} onClick={() => lireRapport(r)}>
          {lu[r.fichier] != null ? "Replier" : "Lire"}
        </button>
        <a className="cat-linkbtn is-gris" href={`/api/candidats/rapport/${r.candidat ?? c.id}/${encodeURIComponent(r.fichier)}?telecharger`}>
          Télécharger
        </a>
      </>
    );
  const texteRapport = (r) =>
    r && lu[r.fichier] != null && (
      <>
        <div className="psf-rech fp-md fp-lecture">
          <Markdown text={lu[r.fichier]} liens />
        </div>
        {relie && <RangerReponse texte={lu[r.fichier]} agent={r.agent} candidat={c} onFait={onChange} />}
      </>
    );
  const [tri, setTri] = useState(false);
  const analyses = [...(c.analyses ?? [])].reverse();
  const lignes = apparier(analyses, rapports);
  // Une seule ligne par analyse (2026-12-12) : les recherches complètes sur les pubs sont dans le
  // bloc « Angles » ; les analyses qui déconseillent leur produit passent à la fin.
  const angleDe = (r) => (r ? angles.find((d) => d.fichier === r.fichier) : null);
  const deconseille = (l) => !l.a?.verdict && Boolean(angleDe(l.r)?.ecarte);
  const visibles = lignes.filter((l) => l.a || !angleDe(l.r)?.entier);
  const ordonnees = [...visibles.filter((l) => !deconseille(l)), ...visibles.filter(deconseille)];
  const avecAngles = visibles.filter((l) => angleDe(l.r)?.passages.length).map((l) => l.r.fichier);
  const tousOuverts = avecAngles.length > 0 && avecAngles.every((f) => ouverts.includes(f));
  const boutonAngles = (r) => {
    const n = angleDe(r)?.passages.length;
    if (!n) return null;
    const ouvert = ouverts.includes(r.fichier);
    return (
      <button type="button" className="cat-linkbtn" aria-expanded={ouvert} onClick={() => setOuverts(ouvert ? ouverts.filter((f) => f !== r.fichier) : [...ouverts, r.fichier])}>
        {ouvert ? "Cacher ses angles" : `Ses angles (${n})`}
      </button>
    );
  };
  const anglesLigne = (r) => r && ouverts.includes(r.fichier) && angleDe(r)?.passages.length > 0 && <PassagesAngles passages={angleDe(r).passages} />;
  const lignesRetirees = apparier([...retires.avis].reverse(), retires.fichiers);
  // Remplacée : le même agent a rendu depuis un nouveau compte rendu (même marché).
  const anciennes = lignes.filter((l) => lignes.some((n) => n !== l && n.r && n.agent === l.agent && String(n.le) > String(l.le) && (!n.a?.marche || !l.a?.marche || n.a.marche === l.a.marche)));
  const boutonRetirer = (l) => (
    <button type="button" className="cat-linkbtn is-gris" disabled={Boolean(occupe)} onClick={() => changerAnalyses("retirerAnalyses", [l])} title="Retire l'avis et son compte rendu de la fiche (tu peux les remettre)">
      Retirer
    </button>
  );
  const variantes = c.variantes ?? [];
  const trouve = c.verdictTrouve && !c.id.startsWith("m-");
  const nbAgents = new Set(analyses.map((a) => a.agent).filter(Boolean)).size;
  const nonClasses = variantes.filter((v) => !TYPES_PRODUIT.some(([t]) => t === v.type)).length;
  async function classer(i, v, type) {
    setErr(null);
    const r = await post({ action: "typeVariante", id: c.id, index: i, nom: v.nom, type });
    if (r.error) return setErr(r.error);
    onChange();
  }
  async function trierIA() {
    setErr(null);
    setTri(true);
    const r = await post({ action: "trierVariantes", id: c.id }).catch(() => ({ error: "Échec du tri" }));
    setTri(false);
    if (r.error) return setErr(r.error);
    onChange();
  }
  // « Retenu des conversations » (2026-12-08) : comme dans la fiche de la grille.
  const parRubrique = (c.ajouts ?? []).reduce((m, a, i) => ((m[a.rubrique] = [...(m[a.rubrique] ?? []), { ...a, i }]), m), {});
  // Demande restée sans réponse (2026-12-11) : cachée dès que le même agent a donné un avis plus récent.
  const montrees = ordonnees.filter(({ a, r }) => !(a && !r && !a.verdict && a.score == null && analyses.some((b) => b !== a && b.agent === a.agent && String(b.le) > String(a.le))));
  useEffect(() => {
    onNb?.(montrees.length + (trouve ? 1 : 0));
  }, [montrees.length, trouve]);
  async function retirerAjout(a) {
    setErr(null);
    const r = await post({ action: "retirerAjout", id: c.id, index: a.i, texte: a.texte });
    if (r.error) return setErr(r.error);
    onChange();
  }
  async function variante(faire, i, v) {
    setErr(null);
    const r = await post({ action: "variante", faire, id: c.id, index: i, nom: v.nom, parentNom: c.nom });
    if (r.error) return setErr(r.error);
    if (signalerDeja(r)) return;
    onChange();
  }
  const telecharges = montrees.filter((l) => l.r).map(({ r }) => `/api/candidats/rapport/${r.candidat ?? c.id}/${encodeURIComponent(r.fichier)}?telecharger`);
  return (
    <div className="fp-bloc">
      {partie === "avis" && (
        <>
          <ResumeAgents id={c.id} signal={`${rapports.length}-${version}`} />
          {c.desaccord && (
            <p className="fp-alerte">
              <b>Les agents ne sont pas d'accord.</b> {c.desaccord.map((d) => `${d.titre} (${date(d.le)}) : ${d.verdict}`).join(" · ")}. Le verdict affiché est le plus récent.
            </p>
          )}
          <div className="fp-outils">
            {avecAngles.length > 1 && (
              <button type="button" className="fp-btn" onClick={() => setOuverts(tousOuverts ? [] : avecAngles)}>
                {tousOuverts ? "Replier tous les angles" : "Déplier tous les angles"}
              </button>
            )}
            {telecharges.length > 1 && (
              <button type="button" className="fp-btn" onClick={() => toutTelecharger(telecharges)}>
                Tout télécharger ({telecharges.length})
              </button>
            )}
            {anciennes.length > 0 && (
              <button
                type="button"
                className="fp-btn"
                disabled={Boolean(occupe)}
                onClick={() => window.confirm(`Retirer ${anciennes.length} analyse${anciennes.length > 1 ? "s" : ""} refaite${anciennes.length > 1 ? "s" : ""} depuis ?\n\n${anciennes.map((l) => `• ${l.agent} (${date(l.le)})`).join("\n")}\n\nLa plus récente de chaque agent reste. Tu pourras les remettre.${resume ? " Le résumé sera refait par ChatGPT (1 appel), à valider ensuite." : ""}`) && retirerAnciennes()}
                title="Garde la dernière analyse de chaque agent, retire les précédentes"
              >
                Retirer les anciennes ({anciennes.length}){resume ? " et refaire le résumé" : ""}
              </button>
            )}
          </div>
          {occupe === "resume" && (
            <p className="fp-doux" role="status">
              ChatGPT refait le résumé à partir des analyses gardées, jusqu'à une minute.
            </p>
          )}
          {!montrees.length && !trouve && <p className="fp-doux">Aucun avis pour l'instant. « Lancer des agents », en haut, leur fait étudier ce produit.</p>}
          <ul className="fp-avis">
            {montrees.map((l) => {
              const { a, r } = l;
              return (
                <li key={r?.fichier ?? `${a.agent}-${a.le}`}>
                  <div className="fp-avis__l">
                    <span className="fp-avis__qui">
                      <b>{a ? a.agent : nomRapport(r)}</b>
                      <span className="fp-doux">{[date(l.le), a?.slug ? `par ${nomIA(a.moteur)}` : "", a?.marche ? `marché ${a.marche}` : ""].filter(Boolean).join(", ")}</span>
                    </span>
                    <span className="fp-avis__note">{a?.score != null ? <b>{String(a.score).replace(".", ",")}</b> : null}</span>
                    <span>
                      {a?.verdict ? (
                        <span className={`fp-tag ${VERDICTS[a.verdict] ?? ""}`}>{a.verdict}</span>
                      ) : deconseille(l) ? (
                        <span className="fp-tag is-rouge" title="Ce compte rendu conseille de chercher autre chose (parfois pour un autre produit que celui de la fiche)">
                          déconseillé
                        </span>
                      ) : a && !r ? (
                        <span className="fp-tag is-orange">attend ta réponse</span>
                      ) : (
                        <span className="fp-doux">sans verdict</span>
                      )}
                    </span>
                    <span className={a?.resume ? "" : "fp-doux"}>{a?.resume || (r ? "Compte rendu complet" : "L'agent attend ta réponse avant de lancer l'analyse : pas encore de compte rendu.")}</span>
                    <span className="fp-act">
                      {liensRapport(r)}
                      {boutonAngles(r)}
                      {!r && a?.slug && onDiscuter && (
                        <button type="button" className="cat-linkbtn" onClick={() => onDiscuter(a.slug)}>
                          Ouvrir la conversation
                        </button>
                      )}
                      {boutonRetirer(l)}
                    </span>
                  </div>
                  {texteRapport(r)}
                  {anglesLigne(r)}
                </li>
              );
            })}
            {trouve && (
              <li>
                <div className="fp-avis__l">
                  <span className="fp-avis__qui">
                    <b>{c.sources?.[0]?.titre ?? "Agent de recherche"}</b>
                    <span className="fp-doux">{date(c.sources?.[0]?.le)}</span>
                  </span>
                  <span />
                  <span>
                    <span className={`fp-tag ${VERDICTS[c.verdictTrouve] ?? ""}`}>{c.verdictTrouve}</span>
                  </span>
                  <span className="fp-doux">Verdict donné quand l'agent a trouvé la piste</span>
                  <span />
                </div>
              </li>
            )}
          </ul>
          {lignesRetirees.length > 0 && (
            <div className="fp-retirees">
              <button type="button" className="cat-linkbtn" onClick={() => setVoirRetires(!voirRetires)}>
                {voirRetires ? "Masquer" : "Voir"} les analyses retirées ({lignesRetirees.length})
              </button>
              {voirRetires && (
                <ul className="fp-avis is-retires">
                  {lignesRetirees.map((l, i) => (
                    <li key={i}>
                      <div className="psf-avis__ligne">
                        <span>
                          <b>{l.r ? nomRapport(l.r) : l.agent}</b> <span className="psf-avis__date">{date(l.le)}{l.a?.verdict ? ` · ${l.a.verdict}` : ""}{l.a?.score != null ? ` ${l.a.score}/10` : ""}</span>
                        </span>
                        <span className="psf-avis__droite">
                          {liensRapport(l.r)}
                          <button type="button" className="cat-linkbtn" disabled={Boolean(occupe)} onClick={() => changerAnalyses("remettreAnalyses", [l])}>
                            Remettre
                          </button>
                        </span>
                      </div>
                      {texteRapport(l.r)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      {partie === "cites" && (
        <>
          {nonClasses > 0 && (
            <div className="fp-outils">
              <button type="button" className="fp-btn" disabled={tri} onClick={trierIA} title="Un petit appel ChatGPT propose un classement ; tu peux corriger chaque produit ensuite">
                {tri ? "Tri en cours…" : `Trier les non classés avec l'IA (${nonClasses})`}
              </button>
            </div>
          )}
          {[...TYPES_PRODUIT, ["", "Non classés", "Pas encore triés"]].map(([type, titre, aide]) => {
            const l = variantes.map((v, i) => ({ v, i })).filter(({ v }) => (type ? v.type === type : !TYPES_PRODUIT.some(([t]) => t === v.type)));
            if (!l.length) return null;
            return (
              <div key={type || "non"} className="psf-types">
                <h3>
                  {titre} <small>{l.length}</small>
                </h3>
                <p className="fp-doux">{aide}.</p>
                <div className="psf-variantes">
                  {l.map(({ v, i }) => (
                    <div key={`${v.nom}-${i}`} className="psf-variante">
                      <b>{v.nom}</b>
                      <small>idée de {v.agent} · {date(v.le)}</small>
                      {v.notes && <p>{v.notes}</p>}
                      <LiensVariante v={v} />
                      <label className="psf-variante__type">
                        Classé en{" "}
                        <select value={v.type ?? ""} onChange={(e) => classer(i, v, e.target.value)} aria-label={`Classement de ${v.nom}`}>
                          <option value="">non classé</option>
                          {TYPES_PRODUIT.map(([t]) => (
                            <option key={t} value={t}>
                              {{ variante: "Variante", offre: "Élément d'offre", concurrent: "Concurrent direct", substitut: "Substitut" }[t]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span className="psf-variante__btns">
                        <button type="button" className="psf-lien" onClick={() => variante("produit", i, v)} title="Le produit devient un produit à part, dans « Produits en attente », pour le creuser à son tour">
                          En faire un produit à part
                        </button>
                        <button type="button" className="psf-lien psf-lien--gris" onClick={() => variante("retirer", i, v)} title="Retirer ce produit de la fiche">
                          Retirer
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}
      {partie === "retenu" && Object.keys(parRubrique).length > 0 && (
        <>
          <h3>Retenu des conversations <small>{c.ajouts.length}</small></h3>
          <div className="rg__ajouts psf-retenu">
            <div className="rg__ajouts-cols">
              {Object.entries(parRubrique).map(([r, l]) => (
                <div key={r} className="rg__rubrique">
                  <small>{r}</small>
                  <ul>
                    {l.map((a) => (
                      <li key={a.i}>
                        {a.texte} <span className="cat-muted">[{a.source}]{a.agent ? ` · ${a.agent.replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "")}` : ""} · {date(a.le)}</span>{" "}
                        <button type="button" className="rg__suppr" aria-label="Retirer cette information" title="Retirer cette information (déjà copiée dans un projet, elle y reste)" onClick={() => retirerAjout(a)}>
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {err && <p className="fp-msg" role="alert">{err}</p>}
    </div>
  );
}

// Bilan de l'envoi (correctif 2026-12-03) : ce que la fiche a apporté au projet,
// et l'avancement de « Tout préparer par l'IA » (relu toutes les 8 s pendant qu'il tourne).
function BilanEnvoi({ projet, envoi }) {
  const [run, setRun] = useState(null);
  useEffect(() => {
    let fini = false;
    let t = null;
    const lire = () =>
      fetch(`/api/coordinateur/${encodeURIComponent(projet)}`)
        .then((r) => r.json())
        .then((e) => {
          if (fini) return;
          const r = e?.run?.phase === "tout" ? e.run : null;
          setRun(r);
          if (r?.statut === "en cours") t = setTimeout(lire, 8000);
        })
        .catch(() => {});
    lire();
    return () => ((fini = true), clearTimeout(t));
  }, [projet]);
  const etapes = run?.etapes ?? [];
  const faites = etapes.filter((e) => e.statut === "fait").length;
  const morceaux = [];
  if (envoi?.le) {
    const n = (envoi.rempli ?? 0) + (envoi.complete ?? 0);
    morceaux.push(n ? `${n} question(s) remplie(s) depuis la fiche` : "fiche reprise (aucune question vide à remplir)");
    // Tout ce qui a suivi (2026-12-11) : chaque élément repris de la fiche, avec son nombre.
    const r = envoi.rattache ?? {};
    for (const [k, un, plusieurs] of [
      ["infos", "info relevée", "infos relevées"],
      ["verdicts", "avis d'agent", "avis d'agents"],
      ["ajouts", "info rangée", "infos rangées"],
      ["variantes", "variante", "variantes"],
      ["rapports", "rapport d'agent", "rapports d'agents"],
      ["fichiers", "fichier joint", "fichiers joints"],
      ["anglesPubs", "angle de pub", "angles de pubs"],
      ["pubsReleves", "pub relevée", "pubs relevées"],
      ["infosFiche", "info classée", "infos classées"],
      ["collages", "collage", "collages"],
      ["images", "image ou média", "images et médias"],
    ])
      if (r[k]) morceaux.push(`${r[k]} ${r[k] > 1 ? plusieurs : un}`);
    if (envoi.conflits) morceaux.push(`⚠ ${envoi.conflits} conflit(s) à regarder`);
    if (envoi.echecs) morceaux.push(`⚠ ${envoi.echecs} élément(s) non repris`);
  }
  let prep = null;
  if (run?.statut === "en cours") prep = `🔄 Préparation par l'IA : ${faites}/${etapes.length} étapes`;
  else if (run?.statut === "a-trier") prep = `✓ Préparation par l'IA terminée${envoi?.aValider ? ` : ${envoi.aValider} case(s) à valider dans Fondations` : ""}`;
  else if (run?.statut === "interrompu") prep = `⏹ Préparation interrompue (${faites}/${etapes.length}) : relance-la depuis le projet`;
  else if (run?.statut === "erreur") prep = `⚠ Préparation en erreur (${faites}/${etapes.length})${run.erreur ? ` : ${run.erreur}` : ""}`;
  else if (envoi?.aValider) prep = `${envoi.aValider} case(s) préremplie(s) par l'IA à valider dans Fondations`;
  if (!morceaux.length && !prep) return null;
  return (
    <small className="ps__bilan">
      {morceaux.length > 0 && <span>Repris : {morceaux.join(" · ")}</span>}
      {prep && <span className={run?.statut === "erreur" || run?.statut === "interrompu" ? "is-manque" : ""}>{prep}</span>}
    </small>
  );
}

// « Envoyer vers un projet » (2026-12-02) : depuis Produits à lancer, crée le projet
// (ou en choisit un) ; la fiche entière part dans ses Fondations.
// direct (2026-12-12) : le formulaire s'affiche tout de suite, sous l'en-tête de la fiche.
// Fenêtre d'envoi au projet : ce qui reste à refaire ou à valider sur la fiche (2026-12-24).
// Même lecture que le chiffre du bouton « Mettre à jour » ; prévient, n'empêche pas l'envoi.
function FichePasAJour({ x, cid: lie = null, version = null, onMaj, aller }) {
  const [d, setD] = useState(null);
  const cid = lie ?? x.source?.candidat ?? "";
  useEffect(() => {
    let fini = false;
    fetch(`/api/candidats/maj?${new URLSearchParams({ sid: x.id, ...(cid ? { cid } : {}) })}`)
      .then((r) => r.json())
      .then((j) => !fini && setD(j.etapes ? j : { rate: true }))
      .catch(() => !fini && setD({ rate: true }));
    return () => {
      fini = true;
    };
  }, [x.id, cid, version, x.resume?.le, x.resume?.valide]);
  if (!d) return <small className="ps__maj is-lecture" role="status">Je vérifie si la fiche est à jour…</small>;
  if (d.rate) return <small className="ps__maj is-lecture">Impossible de vérifier si la fiche est à jour : regarde le bouton « Mettre à jour » en haut de la fiche.</small>;
  const refaire = d.etapes.filter((e) => e.coche);
  const relire = d.aRelire ?? [];
  if (!refaire.length && !relire.length) return <small className="ps__maj is-ok">✓ La fiche est à jour</small>;
  const PARTIE = { resume: "produit", infos: "infos" };
  const fiche = (partie) => `/recherche.html?agent=__sauves&fiche=${encodeURIComponent(x.id)}${partie ? `&partie=${partie}` : ""}`;
  return (
    <div className="ps__maj is-manque" role="alert">
      <b>La fiche n'est pas à jour. Le projet recevra ce qu'elle contient maintenant.</b>
      <ul>
        {refaire.map((e) => (
          <li key={e.cle}>
            <b>{e.titre}</b> : {e.pourquoi}
          </li>
        ))}
        {relire.map((e) => (
          <li key={`r-${e.cle}`}>
            <b>{e.titre}</b> : {e.pourquoi}{" "}
            {aller ? (
              <button type="button" className="fp-lien" onClick={() => aller(PARTIE[e.cle])}>Y aller</button>
            ) : (
              <a className="cat-linkbtn" href={fiche(PARTIE[e.cle])}>Y aller</a>
            )}
          </li>
        ))}
      </ul>
      {refaire.length > 0 && (onMaj ? <button type="button" className="fp-btn" onClick={onMaj}>Mettre à jour d'abord</button> : <a className="cat-linkbtn" href={fiche("")}>Ouvrir la fiche pour la mettre à jour</a>)}
      <small>Tu peux aussi envoyer quand même.</small>
    </div>
  );
}

function EnvoyerProjet({ x, onFait, compact = false, direct = false, onFermer = null, cid = null, version = null, onMaj = null, aller = null }) {
  const [ouvert, setOuvertBrut] = useState(direct);
  const setOuvert = (v) => (setOuvertBrut(v), !v && onFermer?.());
  const [projets, setProjets] = useState([]);
  const [choix, setChoix] = useState("");
  const [nom, setNom] = useState(x.nom.replace(/[™®©]/g, "").slice(0, 80));
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  // Refonte (2026-12-03) : tout préparer par l'IA à l'envoi (7 passes, ≈ 2,45 $ au plus).
  const [preparer, setPreparer] = useState(true);
  const pret = x.pret;
  useEffect(() => {
    if (!ouvert) return;
    fetch("/api/projects")
      .then((r) => r.json())
      .then((l) => setProjets(Array.isArray(l) ? l : []))
      .catch(() => {});
  }, [ouvert]);
  if (x.projet)
    return (
      <span className="ps__projet">
        ✓ Dans le projet <b>{x.projet}</b>{" "}
        <a className="cat-linkbtn" href={`/catalogue.html#projet-${encodeURIComponent(x.projet)}`}>
          Ouvrir le projet ↗
        </a>
        <BilanEnvoi projet={x.projet} envoi={x.envoi} />
      </span>
    );
  if (!ouvert)
    return (
      <span className={`ps__envoyer-l${compact ? " is-carte" : ""}`}>
        <button type="button" className={compact ? "ps-act is-p" : "cat-btn"} onClick={() => setOuvert(true)} title="Crée le projet (ou choisis-en un) et y envoie toute la fiche, déjà préparée par l'IA si tu le veux">
          Envoyer vers un projet
        </button>
        {pret && (
          <small className={`ps__pret ${pret.pret ? "is-ok" : "is-manque"}`} title={pret.points.map((p) => `${p.ok ? "✓" : "✗"} ${p.texte}`).join(" · ")}>
            {pret.pret ? "✓ Prêt pour un projet" : compact ? `À compléter : ${pret.points.filter((p) => !p.ok).map((p) => p.texte.replace(/\s*\(.*\)\s*$/, "").replace(/^./, (l) => l.toLowerCase())).join(", ")}` : `${pret.manque} point(s) manquent`}
          </small>
        )}
      </span>
    );
  async function go() {
    setErr(null);
    if (!choix && !nom.trim()) return setErr("Donne un nom au projet.");
    setBusy(true);
    const r = await post({ action: "lancerSauve", sid: x.id, preparer, ...(choix ? { projet: choix } : { nouveau: nom }) }).catch(() => ({ error: "Échec" }));
    setBusy(false);
    if (r.error) return setErr(r.error);
    // Fiche envoyée mais préparation refusée (plafond, déjà en cours) : on le dit.
    if (r.preparation?.error) window.alert(`La fiche est dans le projet, mais la préparation par l'IA n'a pas démarré : ${r.preparation.error}`);
    setOuvert(false);
    onFait?.(r.projet);
  }
  return (
    <span className="ps__envoi">
      <FichePasAJour x={x} cid={cid} version={version} onMaj={onMaj} aller={aller} />
      {pret && (
        <span className="ps__pretl">
          <b>Prêt pour un projet ?</b>{" "}
          {pret.points.map((p) => (
            <span key={p.cle} className={p.ok ? "is-ok" : "is-manque"}>
              {p.ok ? "✓" : "✗"} {p.texte}
            </span>
          ))}
          {pret.manque > 0 && <small className="cat-muted">Ce qui manque peut être complété avant l'envoi (bouton de validation par les agents sur la fiche, avis à coller), ou laissé : la préparation travaillera avec ce qu'il y a et marquera [MANQUE].</small>}
        </span>
      )}
      <select value={choix} onChange={(e) => setChoix(e.target.value)} aria-label="Projet">
        <option value="">+ Nouveau projet</option>
        {projets.filter((p) => !p.archiveLe).map((p) => (
          <option key={p.id} value={p.id}>
            {p.nom}
          </option>
        ))}
      </select>
      {!choix && <input value={nom} onChange={(e) => (setNom(e.target.value), setErr(null))} aria-label="Nom du nouveau projet" />}
      <label className="ps__preparer">
        <input type="checkbox" checked={preparer} onChange={(e) => setPreparer(e.target.checked)} /> Tout préparer par l'IA (≈ 2,45 $ au plus) : produit, clients, offre, mécanisme, message, angles, brief, avec plusieurs options ; tu valides ensuite
      </label>
      <button type="button" className="cat-btn" disabled={busy} onClick={go}>
        {busy ? "…" : choix ? "Envoyer" : "Créer et envoyer"}
      </button>
      <button type="button" className="cat-linkbtn" onClick={() => setOuvert(false)}>
        Annuler
      </button>
      {err && <span className="cat-error" role="alert">⚠ {err}</span>}
    </span>
  );
}

// Repères de validation (2026-12-03) : état de toutes les validations, relu toutes les
// 15 s (et à chaque passage de la notification). Clé : identifiant du produit de la grille.
export function useValidations() {
  const [m, setM] = useState({});
  useEffect(() => {
    let fini = false;
    const poser = (l) => !fini && Array.isArray(l) && setM(Object.fromEntries(l.map((v) => [v.candidat, v])));
    const lire = () => fetch("/api/agents/validation").then((r) => r.json()).then(poser).catch(() => {});
    const ev = (e) => poser(e.detail);
    lire();
    const t = setInterval(lire, 15000);
    window.addEventListener("atl-validations", ev);
    return () => ((fini = true), clearInterval(t), window.removeEventListener("atl-validations", ev));
  }, []);
  return m;
}
export const RAISONS = { copie: "copie moins chère", marge: "marge trop mince", marque: "marque ou promesse santé", declin: "modèle en déclin", saison: "hors saison", cout: "coût inconnu" };
export function ReperValidation({ v }) {
  if (!v) return null;
  const elim = v.raisons?.length ? <small className={`rep-val ${v.claude === "écarté" ? "is-elim" : "is-stop"}`} title={`Grille d'élimination de Claude : ${v.raisons.map((k) => RAISONS[k] ?? k).join(", ")}. Détail dans « Avis des agents ».`}>{v.claude === "écarté" ? "⛔" : "⚠"} {RAISONS[v.raisons[0]] ?? v.raisons[0]}{v.raisons.length > 1 ? ` +${v.raisons.length - 1}` : ""}</small> : null;
  const r = ReperValidationBase({ v });
  return elim ? <>{r}{elim}</> : r;
}
function ReperValidationBase({ v }) {
  if (v.enFile) return <small className="rep-val is-cours" title="Deux produits passent à la fois, celui-ci attend">Attend son tour</small>;
  if (v.statut === "en cours") return <small className="rep-val is-cours" title="Validation par les agents en cours (tourne sur le serveur)">🔄 Validation {v.faits}/{v.total}</small>;
  if (v.statut === "interrompue" && v.arretee) return <small className="rep-val is-stop" title="Tu as arrêté la validation avant la fin">Validation arrêtée ({v.faits}/{v.total})</small>;
  if (v.statut === "interrompue") return <small className="rep-val is-stop" title="Le serveur a redémarré pendant la validation : relance-la pour les agents restants">⏹ Validation interrompue ({v.faits}/{v.total})</small>;
  // Pré-tri (2026-12-14) : une seule passe de Product Validator, pas une validation complète.
  const seulPV = v.faits === 1 && !v.erreurs && (v.agentsFaits ?? []).length === 1 && /product-validator/.test(v.agentsFaits[0]);
  if (seulPV) {
    const note = v.pv?.score != null ? ` · ${String(v.pv.score).replace(".", ",")}/10` : "";
    const quand = v.fin ? new Date(v.fin).toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) : "";
    const bulle = `Une seule passe de Product Validator${quand ? ` (${quand})` : ""}${v.pv?.verdict ? ` : ${v.pv.verdict}` : ""}.${v.claude ? ` Résumé de Claude : ${v.claude}.` : ""} Ce n'est pas une validation complète.`;
    return (
      <small className="rep-val is-pretri" title={bulle}>
        🔎 Pré-tri, 1 passe{note}
      </small>
    );
  }
  return <small className={`rep-val ${v.erreurs ? "is-stop" : "is-ok"}`} title={`Validation terminée${v.fin ? ` le ${new Date(v.fin).toLocaleString("fr-CA")}` : ""}`}>{v.erreurs ? "⚠" : "✅"} Validé ({v.faits} agent{v.faits > 1 ? "s" : ""})</small>;
}

// Validation par plusieurs agents (2026-12-03) : cases à cocher, coût estimé, file
// d'attente sur le serveur (un agent après l'autre), avancement affiché ici.
export const COUT_AGENT = [0.9, 1.8]; // $ US par réponse d'agent (OpenAI), mesuré sur 17 réponses le 2026-12-14
const PAR_DEFAUT = ["whitelabeler-product-validator-v-1", "whitelabeler-niche-analyser-v-1"];
export const nomCourt = (t) => t.replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "").replace(/\s+V\.?\d+$/, "");
function useLancement({ x, agentsChat, assurerCandidat, onFini, candidat = null, setOuvert }) {
  const [choix, setChoix] = useState(() => {
    try {
      const m = JSON.parse(localStorage.getItem("atl-validation-agents") ?? "null");
      if (Array.isArray(m) && m.length) return new Set(m);
    } catch {}
    return new Set(PAR_DEFAUT.filter((s) => agentsChat.some((a) => a.slug === s)));
  });
  const [etat, setEtat] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [touche, setTouche] = useState(false);
  const cand = candidat ?? x.source?.candidat;
  const enCours = etat?.statut === "en cours";
  const dejaFaite = !!etat && !enCours;
  const libre = dejaFaite && !touche;
  const nbFaits = (etat?.agents ?? []).filter((a) => a.statut === "fait").length;
  // Avancement : relu toutes les 5 s tant que la file tourne, toutes les 30 s sinon.
  useEffect(() => {
    if (!cand) return;
    let fini = false;
    const lire = () =>
      fetch(`/api/agents/validation/${cand}`)
        .then((r) => r.json())
        .then((e) => !fini && setEtat(e?.agents?.length ? e : null))
        .catch(() => {});
    lire();
    const t = setInterval(lire, enCours ? 5000 : 30000);
    window.addEventListener("atl-validation", lire); // lancé depuis un autre endroit de la fiche
    return () => ((fini = true), clearInterval(t), window.removeEventListener("atl-validation", lire));
  }, [cand, enCours]);
  useEffect(() => {
    if (nbFaits) onFini?.();
  }, [nbFaits]);
  const cocher = (slug) => {
    const depart = libre;
    setTouche(true);
    setChoix((c) => {
      const n = new Set(depart ? [] : c);
      n.has(slug) ? n.delete(slug) : n.add(slug);
      localStorage.setItem("atl-validation-agents", JSON.stringify([...n]));
      return n;
    });
  };
  const coches = libre ? new Set() : choix;
  const n = coches.size;
  const euros = (v) => v.toLocaleString("fr-CA", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const ia = useMoteur();
  const parClaude = ia.moteur === "claude";
  const cout = parClaude ? "compris dans le forfait Claude" : `environ ${euros(n * COUT_AGENT[0])} à ${euros(n * COUT_AGENT[1])} $ US`;
  async function lancer({ produit = x, slugs = null } = {}) {
    const choisis = new Set(slugs ?? coches);
    const n = choisis.size;
    const prix = parClaude ? "Compris dans ton forfait Claude, plus quelques crédits WinningHunter." : `Coût estimé : environ ${euros(n * COUT_AGENT[0])} à ${euros(n * COUT_AGENT[1])} $ US (ChatGPT + crédits WinningHunter).`;
    if (!ia.pret) return setErr(`${nomIA(ia.moteur)} n'est pas disponible pour toi (Catalogue › Comptes).`);
    setErr(null);
    if (!n) return setErr("Coche au moins un agent.");
    if (!window.confirm(`Lancer la validation de « ${x.nom} » par ${n} agent(s), l'un après l'autre, avec ${nomIA(ia.moteur)} ?\n${prix}`)) return;
    setBusy(true);
    const id = await assurerCandidat();
    if (!id) return setBusy(false);
    const agents = agentsChat.filter((a) => choisis.has(a.slug)).map((a) => ({ slug: a.slug, titre: nomCourt(a.titre), message: messageAgent(a.slug, produit) }));
    const r = await fetch("/api/agents/validation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidat: id, marche: "CA+US", moteur: ia.moteur, agents }) })
      .then((y) => y.json())
      .catch(() => ({ error: "Échec" }));
    setBusy(false);
    if (r.error) return setErr(r.error);
    setEtat(r);
    window.dispatchEvent(new Event("atl-validation"));
    setOuvert?.(false);
    onFini?.();
  }
  return { cand, etat, err, busy, enCours, dejaFaite, coches, cocher, n, cout, lancer, nbFaits, ia };
}

// « Lancer des agents » de la nouvelle fiche (2026-12-12) : un menu dans l'en-tête, et une bande
// en bas de l'écran tant que le travail tourne, ou s'il s'est arrêté.
const ETAT_AGENT = { "en attente": "en attente", "en cours": "en cours", fait: "terminé", erreur: "erreur", interrompu: "interrompu" };
const bandesFermees = new Set(); // garde la fermeture quand on rouvre la fiche
function LancerAgents({ ouvert, setOuvert, voirAvis, voirFournisseurs, children, ...p }) {
  const { x, agentsChat, onDiscuter } = p;
  const { cand, etat, err, busy, enCours, coches, cocher, n, cout, lancer, nbFaits, ia } = useLancement({ ...p, setOuvert });
  const [, redessiner] = useState(0);
  const total = etat?.agents?.length ?? 0;
  const arret = Boolean(etat && !enCours && etat.agents.some((a) => a.statut !== "fait"));
  // Fermer pendant le travail ne cache pas l'avertissement si un agent échoue ensuite.
  const bande = `${cand}|${etat?.le}|${enCours ? "en cours" : "arret"}`;
  const suivi = total > 0 && (
    <ul className="fp-suivi">
      {etat.agents.map((a) => (
        <li key={a.slug} className={`is-${a.statut.replace(" ", "-")}`}>
          <b>{a.titre}</b> <span>{ETAT_AGENT[a.statut] ?? a.statut}{a.erreur ? ` : ${a.erreur}` : ""}</span>
          {a.statut === "fait" && onDiscuter && (
            <button type="button" className="fp-lien" onClick={() => (setOuvert(false), onDiscuter(a.slug, { id: cand, nom: x.nom }))}>
              Voir la réponse
            </button>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <Menu
        libelle={
          <>
            {enCours ? `Agents en cours (${nbFaits} sur ${total})` : "Lancer des agents"} <Icone nom="bas" />
          </>
        }
        ouvert={ouvert}
        setOuvert={setOuvert}
        className="fp-menu--agents"
      >
        <div className="fp-lance">
          {enCours ? (
            <p>
              <b>{etat?.enFile ? "Ce produit attend son tour : deux produits passent à la fois." : "Les agents travaillent."}</b> Tu peux fermer la fiche, ils continuent.
            </p>
          ) : (
            <>
              <p>
                <b>Lancer des agents</b>
              </p>
              <p className="fp-petit">
                {FOURNISSEURS.some((f) => liensFournisseurs(x)[f.cle]) ? `Liens fournisseurs joints : ${FOURNISSEURS.filter((f) => liensFournisseurs(x)[f.cle]).map((f) => f.nom).join(", ")}.` : "Aucun lien fournisseur : les agents devront estimer le coût."}{" "}
                <button type="button" className="fp-lien" onClick={voirFournisseurs}>
                  {FOURNISSEURS.some((f) => liensFournisseurs(x)[f.cle]) ? "Modifier" : "Ajouter un lien"}
                </button>
              </p>
              {agentsChat.map((a) => (
                <label key={a.slug} title={a.accroche || undefined}>
                  <input type="checkbox" checked={coches.has(a.slug)} onChange={() => cocher(a.slug)} /> {nomCourt(a.titre)}
                </label>
              ))}
              <p className="fp-petit">
                Avec <ChoixIA {...ia} />
              </p>
              <p className="fp-petit fp-doux">
                {n ? `${n} agent${n > 1 ? "s" : ""} : ${cout}, recherches WinningHunter et web comprises.` : "Coche un ou plusieurs agents."} Ils passent l'un après l'autre, 1 à 2 minutes chacun.
              </p>
              <button type="button" className="fp-btn is-p" disabled={busy || !n} onClick={lancer}>
                {busy ? "Lancement…" : "Lancer"}
              </button>
            </>
          )}
          {err && (
            <p className="fp-msg" role="alert">
              {err}
            </p>
          )}
        </div>
        {children}
        {total > 0 && (
          <div className="fp-seul">
            <p>
              <b>{enCours ? "En ce moment" : "Dernier lancement"}</b> <span className="fp-doux">{date(etat.le)}</span>
            </p>
            {suivi}
            {nbFaits > 0 && (
              <button type="button" className="fp-lien" onClick={voirAvis}>
                Voir les avis dans la fiche
              </button>
            )}
          </div>
        )}
      </Menu>
      {(enCours || arret) && !bandesFermees.has(bande) && (
        <div className={`fp-bandeau${arret ? " is-arret" : ""}`} role="status">
          <b>{enCours ? etat.enFile ? "Attend son tour (deux produits à la fois)." : `Agents en cours, ${nbFaits} sur ${total} terminé${nbFaits > 1 ? "s" : ""}.` : etat.arretee ? "Tu as arrêté la validation avant la fin." : etat.statut === "interrompue" ? "Lancement interrompu par un redémarrage : relance les agents restants." : "Un agent n'a pas pu finir."}</b>
          {suivi}
          <button
            type="button"
            className="fp-bandeau__x"
            aria-label="Fermer ce panneau"
            title={enCours ? "Fermer (les agents continuent, suivi en haut de la fiche)" : "Fermer"}
            onClick={() => (bandesFermees.add(bande), redessiner((v) => v + 1))}
          >
            <Icone nom="fermer" />
          </button>
        </div>
      )}
    </>
  );
}

export function ValidationAgents({ x, agentsChat, assurerCandidat, onDiscuter, onFini, candidat = null }) {
  const [ouvert, setOuvert] = useState(false);
  const { cand, etat, err, busy, enCours, dejaFaite, coches, cocher, n, cout, lancer } = useLancement({ x, agentsChat, assurerCandidat, onFini, candidat, setOuvert });
  const ICONE = { "en attente": "⏳", "en cours": "🔄", fait: "✅", erreur: "⚠", interrompu: "⏹" };
  return (
    <div className="psf-multi">
      <div className="psf-multi__ligne">
        <div className="psf-multi__choix">
          <button type="button" className="psf-multi__bouton" onClick={() => setOuvert(!ouvert)} aria-expanded={ouvert} disabled={enCours}>
            {n ? `${n} agent${n > 1 ? "s" : ""} : ${agentsChat.filter((a) => coches.has(a.slug)).map((a) => nomCourt(a.titre)).join(", ")}` : dejaFaite ? "Revalider : choisir les agents" : "Choisir les agents"} <span aria-hidden="true">▾</span>
          </button>
          {ouvert && (
            <div className="psf-multi__liste" role="group" aria-label="Agents de validation">
              {agentsChat.map((a) => (
                <label key={a.slug}>
                  <input type="checkbox" checked={coches.has(a.slug)} onChange={() => cocher(a.slug)} />
                  <span>
                    <b>{nomCourt(a.titre)}</b>
                    {a.accroche ? <small>{a.accroche}</small> : null}
                  </span>
                </label>
              ))}
              <p className="psf-multi__note">Chaque agent coûte environ 0,90 à 1,80 $ US. Ils passent l'un après l'autre, 1 à 2 minutes chacun.</p>
            </div>
          )}
        </div>
        <button type="button" className={`psf-btn${n ? " is-primaire" : ""}`} disabled={busy || enCours || !n} onClick={lancer}>
          {enCours ? "Validation en cours…" : busy ? "…" : n ? `▶ Lancer la validation (${n})` : dejaFaite ? "✓ Validation faite" : "▶ Lancer la validation"}
        </button>
      </div>
      {!enCours && n > 0 && <p className="psf-multi__cout">Coût estimé : environ {cout}</p>}
      {err && <p className="psf-msg">⚠ {err}</p>}
      {etat?.agents?.length > 0 && (
        <div className="psf-multi__suivi">
          <p className="psf-multi__titre">
            {etat.statut === "en cours" ? "Validation en cours" : etat.statut === "interrompue" ? "Validation interrompue (serveur redémarré)" : "Dernière validation"} · {date(etat.le)}
            {etat.statut === "en cours" ? <small> : tu peux fermer la fiche, elle continue.</small> : null}
          </p>
          <ul>
            {etat.agents.map((a) => (
              <li key={a.slug} className={`is-${a.statut.replace(" ", "-")}`}>
                <span>
                  {ICONE[a.statut] ?? "•"} <b>{a.titre}</b> <small>{a.statut}{a.erreur ? ` : ${a.erreur}` : ""}</small>
                </span>
                {a.statut === "fait" && onDiscuter && (
                  <button type="button" className="psf-lien" onClick={() => onDiscuter(a.slug, { id: cand, nom: x.nom })}>
                    Voir la réponse →
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Fiche (2026-12-03) : un chiffre relevé → valeur, précision, tendance.
// Mêmes chiffres clés relevés sous un autre nom (Claude, WinningHunter) : ventes, visites, pubs, Trustpilot.
const KPI_AUTRES = [/^(ventes|boutique) 30 j \(estim|^.+ · ventes estimées$/i, /^visites\s*\/\s*mois$|^.+ · visites /i, /^(.+ · )?pubs actives( \([^)]*\))?$/i, /^.+ · trustpilot$/i];
function decouperChiffre(v) {
  const t = String(v ?? "").trim();
  const tm = t.match(/[▲▼]\s*[\d.,]+\s*%\s*\w*/);
  const tendance = tm ? tm[0].replace(/1mo$/, "sur 1 mois") : "";
  let reste = tm ? t.replace(tm[0], "").trim() : t;
  const tp = reste.match(/^([\d.,]+\s*\/\s*5)\s*(.*)$/);
  if (tp) return { val: tp[1], sous: tp[2].replace(/reviews?/, "avis").replace(/^\((.*)\)$/, "$1"), tendance };
  const p = reste.match(/^(.*?)\s*\((.*)\)$/);
  if (p) return { val: p[1], sous: p[2].replace(" to ", " à "), tendance };
  if (/^[–-]\s*No reviews yet/i.test(reste)) return { val: "–", sous: "pas encore d'avis", tendance };
  return { val: reste, sous: "", tendance };
}
function lireTeemdrop(info) {
  const m = String(info ?? "").match(/^(.*?)\s*:\s*([\d.]+)\s*\$ l'unité,\s*([\d.]+)\s*\$ livré aux États-Unis(?:,\s*marge\s*(\d+)\s*%)?/);
  return m ? { nom: m[1], unite: m[2], livre: m[3], marge: m[4] ?? null } : null;
}

// Fiche complète d'un produit sauvegardé (2026-12-01) : tout le détail, les
// recherches faites (Claude, WinningHunter, agents) et les suites possibles.
// Fiche unique (2026-12-08, lot 2) : la même fiche s'ouvre depuis la grille (prop `grille` :
// produit de la grille, ses boutons et ses textes) et depuis les dossiers.
export function Fiche({ x, cand = null, wl = false, grille = null, onFermer, onChange, onDiscuter, agentsChat }) {
  const [notes, setNotes] = useState(x.notes ?? "");
  const [recherche, setRecherche] = useState(x.recherche ?? "");
  const [editRech, setEditRech] = useState(false);
  const [rechComplet, setRechComplet] = useState(false);
  // Partie ouverte (2026-12-12, lot 3) : gardée dans l'adresse (?partie=), pour l'actualisation.
  const [partie, setPartie] = useState(() => {
    const p = new URLSearchParams(location.search);
    return p.get("infos") ? "infos" : p.get("partie") || "decision";
  });
  const [tout, setToutBrut] = useState(() => localStorage.getItem("atl-fiche-tout") === "1");
  const setTout = (v) => (localStorage.setItem("atl-fiche-tout", v ? "1" : "0"), setToutBrut(v));
  const [infosVues, setInfosVues] = useState(partie === "infos"); // lues seulement quand on les ouvre
  const [menu, setMenu] = useState(null); // "agents" | "plus"
  const [envoi, setEnvoi] = useState(false);
  const [nbs, setNbs] = useState({}); // compteurs du menu
  const compter = (cle) => (n) => setNbs((o) => (o[cle] === n ? o : { ...o, [cle]: n }));
  const [tops, setTops] = useState({ liste: [], source: "" });
  const [concurrents, setConcurrents] = useState([]); // ceux de la partie « Concurrents », avec leur adresse
  const panneau = useRef(null);
  const tete = useRef(null);
  const [agent, setAgent] = useState(agentsChat[0]?.slug ?? "");
  const [msg, setMsg] = useState(null);
  const lien = lienWeb(x.lien || x.boutique);
  useEffect(() => {
    // Échap : ferme d'abord le menu ou l'image ouverte, puis la fiche.
    const k = (e) => {
      if (e.key === "Tab") return garderFocus(e);
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // Image ou vidéo agrandie, seulement si elle est visible (pas dans une partie cachée).
      if (document.querySelector(".fp-menu.is-ouvert") || [...document.querySelectorAll(".sp-lecteur, .psi-panneau")].some((n) => n.getClientRects().length)) return;
      // Pendant la saisie : Échap quitte la zone de texte, il ne ferme pas la fiche.
      if (e.target.matches?.("input:not([type=checkbox]):not([type=radio]), textarea, select")) return e.target.blur();
      onFermer();
    };
    // Tab reste dans la fiche : la page derrière n'est pas atteignable.
    const garderFocus = (e) => {
      const p = panneau.current;
      if (!p?.contains(document.activeElement)) return;
      const l = [...p.querySelectorAll("a[href], button, input, select, textarea, summary")].filter((n) => !n.disabled && n.checkVisibility()); // pas les parties cachées ni les volets fermés
      if (!l.length) return;
      const bord = e.shiftKey ? l[0] : l.at(-1);
      if (document.activeElement !== bord && !(e.shiftKey && document.activeElement === p)) return;
      e.preventDefault();
      (e.shiftKey ? l.at(-1) : l[0]).focus();
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onFermer]);
  // À la fermeture : l'adresse oublie la partie, et le focus revient où il était.
  useEffect(() => {
    const avant = document.activeElement;
    const fond = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panneau.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = fond;
      const u = new URL(location.href);
      u.searchParams.delete("partie");
      u.searchParams.delete("infos");
      history.replaceState(null, "", u);
      avant?.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const u = new URL(location.href);
    u.searchParams.set("partie", partie);
    if (partie !== "infos") u.searchParams.delete("infos"); // sinon l'actualisation y reviendrait
    history.replaceState(null, "", u);
    if (partie === "infos") setInfosVues(true);
  }, [partie]);
  // Hauteur de l'en-tête collé : le menu de gauche se cale dessous.
  useEffect(() => {
    if (!tete.current) return;
    const o = new ResizeObserver(() => panneau.current?.style.setProperty("--fp-tete", `${tete.current?.offsetHeight ?? 77}px`));
    o.observe(tete.current);
    return () => o.disconnect();
  }, []);
  function aller(cle) {
    setPartie(cle);
    setMenu(null);
    requestAnimationFrame(() => {
      if (tout) document.getElementById(`fp-${cle}`)?.scrollIntoView();
      else panneau.current?.scrollTo({ top: 0 });
    });
  }
  // Valider avec un agent (2026-12-02) : le produit entre dans la grille (Mes produits),
  // relié à cette fiche, puis la discussion s'ouvre ; ses rapports restent joints ici.
  const [versionAvis, setVersionAvis] = useState(0); // analyse retirée ou remise
  const [fenteTiktok, setFenteTiktok] = useState(null); // la même chose pour PubsTiktok
  const [fente, setFente] = useState(null); // endroit de la partie « Angles » où StatsPubs dessine les angles mesurés
  const [versionMaj, setVersionMaj] = useState(0); // une étape de « Mettre à jour » est finie
  const [versionFichiers, setVersionFichiers] = useState(0); // relit les fichiers joints quand un agent a fini
  const anglesDocs = useAngles(grille ? [grille.c.id] : [x.id, aSaCase(x) ? x.source.candidat : null], `${versionFichiers}-${versionAvis}-${cand?.nbRapports ?? 0}`);
  // Le produit doit exister dans la grille (Mes produits) pour parler aux agents : créé et relié au besoin.
  const creation = useRef(null); // { sid, p } : deux clics rapides ne créent qu'un produit
  function assurerCandidat() {
    if (creation.current?.sid !== x.id) {
      const p = creerCandidat();
      creation.current = { sid: x.id, p };
      p.then((id) => !id && (creation.current = null), () => (creation.current = null));
    }
    return creation.current.p;
  }
  async function creerCandidat() {
    if (grille) return grille.c.id;
    let id = x.source?.candidat;
    if (!id) {
      // Les chiffres relevés partent avec le produit : l'agent les lit dans sa fiche.
      const releves = (x.mesures ?? []).map(([k, v]) => `${k} : ${v}`).join(" · ");
      const r = await post({ action: "ajouter", pourFiche: x.id, nom: x.nom, lien: x.lien || x.boutique || "", prix: x.prix || "", notes: [x.notes, x.teemdropInfo ? `Teemdrop : ${x.teemdropInfo}` : "", releves ? `Chiffres relevés (${x.source?.agent || "recherche"}) : ${releves}` : ""].filter(Boolean).join(" · ").slice(0, 1500) });
      if (r.error || !r.id) return setMsg(r.error ?? "Le produit n'a pas pu être ajouté à la grille."), null;
      id = r.id;
      await post({ action: "modifierSauve", sid: x.id, candidat: id });
      onChange();
    }
    return id;
  }
  const relance = useLancement({ x, agentsChat, assurerCandidat, candidat: grille ? grille.c.id : null, onFini: () => (onChange(), setVersionFichiers((v) => v + 1)) });
  async function validerAvec() {
    const id = await assurerCandidat();
    if (id) onDiscuter(agent, { id, nom: x.nom }, messageAgent(agent, x));
  }
  // Enregistre, et le dit si ça n'a pas marché : la fiche reste ouverte, rien n'est perdu.
  async function enregistrer(faire) {
    const r = await Promise.resolve(typeof faire === "function" ? faire() : post(faire)).catch(() => ({ error: "le serveur n'a pas répondu" }));
    setMsg(r?.error ? `Pas enregistré : ${r.error}` : null);
    return !r?.error;
  }
  async function deplacer() {
    if (!(await enregistrer({ action: "modifierSauve", sid: x.id, dossier: "lancer" }))) return;
    onFermer();
    onChange();
  }
  async function supprimer() {
    if (!window.confirm(`Supprimer « ${x.nom} » ? Il sera supprimé de tous les dossiers (en attente, à lancer, écartés). Les projets et les rapports ne sont pas touchés.`)) return;
    if (!(await enregistrer({ action: "retirerSauve", sid: x.id, partout: true }))) return;
    onFermer();
    onChange();
  }
  // Chiffres clés (Décision) + le reste en tableau (Produit).
  const KPI = [
    ["Ventes estimées (30 j)", "Ventes estimées (30 j)"],
    ["Visites / mois", "Visites par mois"],
    ["Pubs actives", "Pubs actives"],
    ["Trustpilot", "Trustpilot"],
  ];
  const mes = new Map((x.mesures ?? []).map(([k, v]) => [k, v]));
  const cleKpi = (k, i) => (mes.has(k) ? k : [...mes.keys()].find((m) => KPI_AUTRES[i].test(m)));
  const clesKpi = KPI.map(([k], i) => cleKpi(k, i));
  // Pas dans la fiche mais dans le relevé des pubs (2026-12-12) : montrés, avec leur boutique et leur date.
  const rel = tops.releve;
  const secours = KPI.map(([, l], i) => {
    const v = clesKpi[i] ? null : [null, rel?.visites, rel?.actives, null][i];
    return v > 0 ? { label: l, val: v.toLocaleString("fr-CA"), sous: `${rel.domaine}, relevé du ${date(rel.le)}` } : null;
  });
  const cartes = KPI.map(([k, l], i) => secours[i] ?? (clesKpi[i] && { label: clesKpi[i] === k ? l : clesKpi[i].replace(/ · /g, ", "), ...decouperChiffre(mes.get(clesKpi[i])) })).filter(Boolean);
  // Masquées seulement si la même information est vraiment montrée ailleurs.
  const masques = new Set([...clesKpi.filter(Boolean), ...(x.prix ? ["Prix"] : []), ...(!grille && typeof x.score === "number" ? ["Score prometteur"] : []), ...(!grille && x.teemdrop ? ["Teemdrop"] : [])]);
  const autres = (x.mesures ?? []).filter(([k]) => !masques.has(k) && (grille || !MESURES_RESUME.has(k)));
  const infosResume = grille ? [] : (x.mesures ?? []).filter(([k]) => MESURES_RESUME.has(k));
  // Lignes du relevé écrites en tableau : montrées avec les autres chiffres, sans doublon.
  const deja = new Set(["Boutique", "Prix", "Niche", "Page produit", ...(x.mesures ?? []).map(([k]) => k)]);
  const lignesRech = [...String(x.recherche ?? "").matchAll(/^\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*$/gm)].map((m) => [m[1], m[2]]).filter(([k, v]) => k && v && v !== "—" && !/^:?-+:?$/.test(k) && !deja.has(k));
  const chiffres = [...autres, ...lignesRech];
  const teem = lireTeemdrop(x.teemdropInfo);
  const agentsUtiles = onDiscuter && agentsChat.length > 0;
  const cid = grille ? grille.c.id : null;
  const idsFiche = grille ? [grille.c.id] : [x.id, aSaCase(x) ? x.source.candidat : null];
  const derniereAnalyse = cand?.analyses?.map((a) => a.le).sort().pop() ?? null;
  const perime = Boolean(x.resume && (x.resume.perime || (derniereAnalyse && String(derniereAnalyse) > String(x.resume.le))));
  // Points encore inconnus : ceux de « Prêt pour un projet », plus les chiffres clés absents.
  const FAIRE = {
    agents: ["Lancer des agents", () => (panneau.current?.scrollTo({ top: 0 }), setMenu("agents"))],
    clients: ["Coller des avis", () => aller("collages")],
    ...(grille ? {} : { recherche: ["Ajouter des détails", () => (aller("produit"), setEditRech(true))] }),
  };
  const pret = x.pret ?? pretPourProjet(x, cand);
  const absents = KPI.filter((_, i) => !clesKpi[i] && !secours[i]).map(([, l]) => (l === "Trustpilot" ? "note Trustpilot" : l.toLowerCase()));
  // « Pas maintenant » (2026-12-24) : ce que tu as mis de côté sort du rouge et des compteurs.
  const estTard = (cle) => (x.plusTard ?? []).includes(cle);
  const plusTard = async (cle, oui) => {
    if (await enregistrer({ action: "plusTard", ...(grille ? { id: grille.c.id } : { sid: x.id }), cle, oui })) onChange();
  };
  const cleResume = x.resume ? `resume:${String(x.resume.le ?? "").slice(0, 19).replace(/[^0-9T]/g, "")}` : "resume";
  const tousManques = [
    ...pret.points.filter((p) => !p.ok).map((p) => ({ cle: p.cle, texte: `${p.texte.replace(" (Amazon et Reddit refusent l'IA : à coller toi-même)", "")}.`, action: FAIRE[p.cle]?.[0], faire: FAIRE[p.cle]?.[1] })),
    ...(absents.length ? [{ cle: "kpi", texte: `Non relevé : ${absents.join(", ")}.` }] : []),
    ...(!x.resume
      ? [{ cle: cleResume, texte: "Pas encore de résumé du produit.", action: "Le rédiger", faire: () => aller("produit") }]
      : !x.resume.valide
        ? [{ cle: cleResume, texte: "Le résumé proposé n'est pas encore validé.", action: "Le relire", faire: () => aller("produit") }]
        : []),
  ].map((m) => ({ ...m, plusTard: (oui) => plusTard(m.cle, oui) }));
  // Les autres sont montrés dans la partie où ils se remplissent, une seule fois.
  const manque = tousManques.filter((m) => m.cle === "kpi" && !estTard(m.cle));
  const manqueTard = tousManques.filter((m) => m.cle === "kpi" && estTard(m.cle));
  // Même liste, rangée dans la partie où ça se remplit : compteur rouge du menu et lignes rouges (2026-12-24).
  const OU = {
    cout: ["produit", "Voir les fournisseurs", () => document.getElementById("fp-fournisseurs")?.scrollIntoView({ behavior: "smooth", block: "center" })],
    prix: ["produit"],
    recherche: ["produit", ...(grille ? [] : ["Ajouter des détails", () => setEditRech(true)])],
    agents: ["avis", ...FAIRE.agents],
    clients: ["collages"],
  };
  const manquesPar = {};
  const decote = {};
  const range = (partie, cle, texte, action, faire) => ((estTard(cle) ? decote : manquesPar)[partie] ??= []).push({ texte, action, faire, plusTard: (oui) => plusTard(cle, oui) });
  for (const p of pret.points) if (!p.ok && OU[p.cle]) range(OU[p.cle][0], p.cle, `${p.texte.replace(" (Amazon et Reddit refusent l'IA : à coller toi-même)", "")}.`, OU[p.cle][1], OU[p.cle][2]);
  if (!x.resume) range("produit", cleResume, "Pas encore de résumé du produit.");
  else if (!x.resume.valide) range("produit", cleResume, "Le résumé proposé n'est pas encore validé.");
  const repondues = new Set(lireReponses(x).map((r) => r.cle));
  for (const q of QUESTIONS) if (!repondues.has(q.cle)) range("questions", `q-${q.cle}`, q.nom);
  const pasOk = (cle) => !estTard(cle) && pret.points.some((p) => p.cle === cle && !p.ok);
  const variantes = cand?.variantes ?? [];
  const retenus = cand?.ajouts ?? [];
  const estVariante = Boolean(grille?.c.variante);
  // Dans l'ordre de remplissage (2026-12-12) : étudier puis décider (ce que tu colles est lu par les
  // agents, leurs avis mènent à la décision), creuser (pubs, clients, angles,
  // informations classées), puis ce qu'on consulte (produits cités, concurrents, fournisseur ; 2026-12-24). La fiche s'ouvre toujours sur « Décision ».
  const parties = [
    ["produit", "Produit"],
    ["collages", "Amazon et Reddit", (cand?.collages?.length ?? 0) + (cand?.imagesAmazon?.length ?? 0)],
    ["avis", "Avis des agents", nbs.avis],
    ["decision", "Décision"],
    ...(estVariante ? [] : [["pubs", "Pubs", nbs.pubs]]),
    ["clients", "Clients"],
    ["angles", "Angles"],
    ["infos", "Informations classées"],
    ["images", "Images et fichiers", (nbs.images ?? 0) + (nbs.docs ?? 0)],
    ["idees", "Produits cités", variantes.length],
    ["concurrents", "Concurrents", nbs.concurrents],
    ["questions", "Fournisseur", decote.questions?.length === QUESTIONS.length ? null : `${lireReponses(x).length}/${QUESTIONS.length - (decote.questions?.length ?? 0)}`],
    ["notes", "Notes et sources", (x.sources?.length ?? 0) + retenus.length],
  ];
  const ailleurs = parties.filter(([k]) => manquesPar[k]?.length).map(([k, nom]) => ({ cle: k, nom, n: manquesPar[k].length }));
  const active = parties.some(([k]) => k === partie) ? partie : "decision";
  const P = { active, tout, manques: manquesPar, decote };
  const actionsPlus = grille
    ? grille.menu
    : [
        {
          nom: x.ecarte ? libelleRemettre(x) : "Écarter",
          aide: x.ecarte ? "Il n'est plus écarté" : "Rangé dans « Produits écartés », pas supprimé",
          faire: async () => {
            if (!x.ecarte && !accordEcarter(x.nom, x.projet)) return;
            if (!(await enregistrer({ action: "modifierSauve", sid: x.id, ecarte: !x.ecarte }))) return;
            onFermer();
            onChange();
          },
        },
        ...(peutRevenir(x)
          ? [
              {
                nom: libelleRetour(x),
                aide: "Sa fiche, ses infos et ses fichiers sont gardés",
                faire: async () => {
                  if (!(await enregistrer(() => renvoyer(x)))) return;
                  onFermer();
                  onChange();
                },
              },
            ]
          : []),
        { nom: "Supprimer", danger: true, faire: supprimer },
      ];
  const ouvrirConv = cand && onDiscuter ? (slug) => onDiscuter(slug, { id: cand.id, nom: x.nom }) : null;
  const projetLie = (grille ? grille.c.lance : x.projet) || null;
  const idMedias = grille ? grille.c.id : x.id;
  // Image depuis l'ordinateur (2026-12-20) : réduite à 1200 px, puis envoyée.
  const [envoiImage, setEnvoiImage] = useState(false);
  async function choisirImage(file) {
    if (!file) return;
    setEnvoiImage(true);
    try {
      const im = await createImageBitmap(file);
      const k = Math.min(1, 1200 / Math.max(im.width, im.height));
      const cv = Object.assign(document.createElement("canvas"), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
      const c2 = cv.getContext("2d");
      c2.fillStyle = "#fff";
      c2.fillRect(0, 0, cv.width, cv.height);
      c2.drawImage(im, 0, 0, cv.width, cv.height);
      const r = await post({ action: "imageSauve", sid: x.id, imageData: cv.toDataURL("image/jpeg", 0.88) });
      if (r.error) window.alert(r.error);
      else onChange?.();
    } catch {
      window.alert("Cette image n'a pas pu être lue : choisis un fichier JPG, PNG ou WebP.");
    }
    setEnvoiImage(false);
  }
  return createPortal(
    <div className="ps-fiche">
      <div className="fp" role="dialog" aria-modal="true" aria-label={`Fiche « ${x.nom} »`} ref={panneau} tabIndex={-1}>
        <header className="fp-tete" ref={tete}>
          {!grille && /^s-/.test(x.id ?? "") ? (
            <label className={`fp-img fp-img--choix${envoiImage ? " is-envoi" : ""}`} title={x.image ? "Changer l'image (depuis ton ordinateur)" : "Ajouter une image (depuis ton ordinateur)"}>
              {x.image ? <img src={x.image} alt="" /> : <span className="fp-img__plus">+ Image</span>}
              <span className="fp-img__changer">{envoiImage ? "Envoi…" : x.image ? "Changer" : "Ajouter"}</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={envoiImage} onChange={(ev) => (choisirImage(ev.target.files?.[0]), (ev.target.value = ""))} />
            </label>
          ) : (
            <span className="fp-img">{x.image ? <img src={x.image} alt="" /> : null}</span>
          )}
          <div className="fp-id">
            <h1>{x.nom}</h1>
            {/^[ms]-/.test(x.id ?? "") && <Proprio sorte="fiche" id={x.id} />}
            <p>
              {x.prix && <b>{x.prix}</b>}
              {lien && (
                <a href={lien} target="_blank" rel="noreferrer noopener" title={lien}>
                  {domaineBoutique(lien) || "Voir la page produit"}
                </a>
              )}
              {x.boutique && lien && domaineBoutique(x.boutique) && domaineBoutique(x.boutique) !== domaineBoutique(lien) && (
                <a href={lienWeb(x.boutique)} target="_blank" rel="noreferrer noopener" title="Boutique relevée">
                  {domaineBoutique(x.boutique)}
                </a>
              )}
              {x.boutique && (
                <a href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&media_type=all&q=%22${encodeURIComponent(x.boutique)}%22&search_type=keyword_exact_phrase`} target="_blank" rel="noreferrer noopener" title={`Pubs actives qui citent ${x.boutique}`}>
                  Pubs des concurrents
                </a>
              )}
              {x.ecarte && <span className="fp-tag is-rouge">Écarté</span>}
              {typeof x.score === "number" && (
                <span title="Score de repérage donné par Whitelabeler, à ne pas confondre avec les notes des agents">
                  Repérage {String(x.score).replace(".", ",")} sur 10
                </span>
              )}
              {x.prometteur && <span>Parmi les plus prometteurs</span>}
              <span className="fp-doux">
                {grille ? (
                  grille.origine
                ) : (
                  <>
                    {SOURCES[x.source?.type] ?? "Autre"}
                    {x.source?.agent ? `, ${x.source.agent}` : ""}, sauvegardé le {date(x.le)}
                  </>
                )}
              </span>
            </p>
          </div>
          <div className="fp-actions">
            <MajFiche
              cid={grille ? cid : cand?.id ?? null}
              sid={grille ? null : x.id}
              projet={x.projet}
              version={[versionFichiers, versionAvis, versionMaj, x.resume?.le, x.resume?.perime, x.lien, x.prix, notes, x.recherche?.length, cand?.analyses?.length, cand?.nbRapports, cand?.collages?.length, variantes.length, nbs.pubs].join("|")}
              ouvert={menu === "maj"}
              setOuvert={(v) => setMenu(v ? "maj" : null)}
              onEtape={() => (setVersionMaj((v) => v + 1), onChange?.())}
              aller={aller}
            />
            {agentsUtiles && (
              <LancerAgents
                x={x}
                agentsChat={agentsChat}
                assurerCandidat={assurerCandidat}
                onDiscuter={onDiscuter}
                onFini={() => (onChange(), setVersionFichiers((v) => v + 1))}
                candidat={cid}
                ouvert={menu === "agents"}
                setOuvert={(v) => setMenu(v ? "agents" : null)}
                voirAvis={() => aller("avis")}
                voirFournisseurs={() => {
                  aller("produit");
                  setTimeout(() => {
                    document.getElementById("fp-fournisseurs")?.scrollIntoView({ block: "center" });
                    document.getElementById("fp-fourn-teemdrop")?.focus({ preventScroll: true });
                  }, 80);
                }}
              >
                <div className="fp-seul">
                  <label htmlFor="fp-agent">Discuter avec un agent</label>
                  <span>
                    <select id="fp-agent" value={agent} onChange={(e) => setAgent(e.target.value)}>
                      {agentsChat.map((a) => (
                        <option key={a.slug} value={a.slug}>
                          {nomCourt(a.titre)}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="fp-btn" onClick={validerAvec} title="La discussion s'ouvre avec un message prêt ; l'agent reçoit la fiche du produit">
                      Ouvrir
                    </button>
                  </span>
                </div>
              </LancerAgents>
            )}
            {grille ? (
              grille.principal
            ) : wl ? (
              <button type="button" className="fp-btn is-p" onClick={deplacer} title="Le produit passe dans « Produits à lancer »">
                Vers Produits à lancer
              </button>
            ) : x.projet ? (
              <a className="fp-btn is-p" href={`/catalogue.html#projet-${encodeURIComponent(x.projet)}`} title={`Projet « ${x.projet} »`}>
                Ouvrir le projet
              </a>
            ) : (
              <button type="button" className="fp-btn is-p" aria-expanded={envoi} onClick={() => (setEnvoi(!envoi), panneau.current?.scrollTo({ top: 0 }))}>
                Envoyer vers un projet
              </button>
            )}
            <Menu libelle={<Icone nom="points" />} titre="Autres actions" ouvert={menu === "plus"} setOuvert={(v) => setMenu(v ? "plus" : null)}>
              {actionsPlus.map((a) => (
                <button key={a.nom} type="button" className={`fp-choix${a.danger ? " is-rouge" : ""}`} onClick={() => (setMenu(null), a.faire())}>
                  {a.nom}
                  {a.aide && <small>{a.aide}</small>}
                </button>
              ))}
            </Menu>
            <button type="button" className="fp-btn" onClick={onFermer} aria-label="Fermer la fiche">
              <Icone nom="fermer" />
            </button>
          </div>
        </header>
        {envoi && !x.projet && !grille && !wl && (
          <div className="fp-envoi">
            <EnvoyerProjet x={x} direct onFermer={() => setEnvoi(false)} onFait={onChange} cid={cand?.id ?? null} version={`${versionMaj}-${versionFichiers}-${versionAvis}`} onMaj={() => (panneau.current?.scrollTo({ top: 0 }), setMenu("maj"))} aller={(p) => (setEnvoi(false), aller(p))} />
          </div>
        )}
        {(msg || grille?.msg) && (
          <p className="fp-msg is-bande" role="alert">
            {msg || grille.msg}
          </p>
        )}

        <div className="fp-corps">
          <MenuParties parties={parties} manques={{ ...manquesPar, decision: manque }} active={active} aller={aller} tout={tout} setTout={setTout} />
          <main className="fp-main">
            <Partie cle="produit" titre="Produit" {...P}>
              {!grille && pret.points.some((p) => p.cle === "prix" && !p.ok) && (
                <label className={`fp-prixvu${pasOk("prix") ? " is-manquant" : ""}`}>
                  Prix vu chez un concurrent
                  <input type="text" maxLength={30} placeholder="Exemple : 24 $ US" onKeyDown={(e) => e.key === "Enter" && e.target.blur()} onBlur={async (e) => e.target.value.trim() && (await enregistrer({ action: "modifierSauve", sid: x.id, prix: e.target.value.trim() })) && onChange()} />
                </label>
              )}
              <div className={x.resume?.valide || estTard(cleResume) ? undefined : "is-manquant"}>
                <ResumeFiche x={x} derniereAnalyse={derniereAnalyse} cid={cid} infos={infosResume} onChange={onChange} />
              </div>
              {chiffres.length > 0 && (
                <>
                  <h3>Chiffres relevés</h3>
                  <dl className="fp-tableau">
                    {chiffres.map(([k, v], i) => (
                      <div key={i}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
              {grille?.infos}
              <Fournisseurs
                x={x}
                tard={estTard("cout")}
                enregistrer={async (liens) => {
                  const ok = await enregistrer({ action: "fournisseurs", ...(grille ? { id: grille.c.id } : { sid: x.id }), liens });
                  if (ok) onChange();
                  return ok;
                }}
              />
              {x.teemdropInfo && (
                <>
                  <h4>Prix relevés sur Teemdrop</h4>
                  {teem?.nom && <p>{teem.nom}</p>}
                  {teem ? (
                    <dl className="fp-tableau">
                      <div>
                        <dt>Prix à l'unité</dt>
                        <dd>{teem.unite} $</dd>
                      </div>
                      <div>
                        <dt>Livré aux États-Unis</dt>
                        <dd>{teem.livre} $</dd>
                      </div>
                      {teem.marge && (
                        <div>
                          <dt>Marge au prix de vente</dt>
                          <dd>{teem.marge} %</dd>
                        </div>
                      )}
                    </dl>
                  ) : (
                    <p>{x.teemdropInfo}</p>
                  )}
                </>
              )}
              {(!grille || x.recherche) && (
                <>
                  <h3 className={pasOk("recherche") ? "is-manque" : undefined}>Relevé complet de la recherche</h3>
                  {editRech ? (
                    <>
                      <textarea className="psf-zone" rows={12} value={recherche} aria-label="Relevé de la recherche" placeholder="Colle ici le compte rendu complet de la recherche (Claude, WinningHunter, un agent…). Les titres et les listes en Markdown sont acceptés." onChange={(e) => setRecherche(e.target.value)} />
                      <span className="fp-act is-gauche">
                        <button
                          type="button"
                          className="fp-btn is-p"
                          onClick={async () => {
                            if (!(await enregistrer({ action: "modifierSauve", sid: x.id, recherche }))) return;
                            setEditRech(false);
                            onChange();
                          }}
                        >
                          Enregistrer
                        </button>
                        <button type="button" className="fp-lien is-gris" onClick={() => (setEditRech(false), setRecherche(x.recherche ?? ""))}>
                          Annuler
                        </button>
                      </span>
                    </>
                  ) : (
                    <>
                      {!x.recherche && <p className="fp-doux">Pas encore de compte rendu détaillé pour ce produit.</p>}
                      <span className="fp-act is-gauche">
                        {x.recherche && (
                          <button type="button" className="fp-lien" aria-expanded={rechComplet} onClick={() => setRechComplet(!rechComplet)}>
                            {rechComplet ? "Replier le relevé" : "Afficher le relevé"}
                          </button>
                        )}
                        {!grille && (
                          <button type="button" className="fp-lien is-gris" onClick={() => setEditRech(true)}>
                            {x.recherche ? "Modifier" : "Ajouter des détails"}
                          </button>
                        )}
                      </span>
                      {rechComplet && (
                        <div className="psf-rech fp-md fp-lecture">
                          <Markdown text={x.recherche} liens />
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </Partie>

            <Partie cle="collages" titre="Amazon et Reddit" intro={`Les agents n'ont pas accès à ces sites : ce que tu colles ici est lu par tous les agents qui étudient ce produit${projetLie ? ", et copié dans les Fondations de son projet" : ""}.`} {...P}>
              <ContenusColles
                pleine
                avantAvis={<ParAgents sorte="places" docs={anglesDocs} analyses={cand?.analyses} nom={nomRapport} />}
                sid={grille ? null : x.id}
                c={cand ?? { id: null }}
                recharger={onChange}
                action={async (corps, dire = false) => {
                  const id = cand?.id ?? (await assurerCandidat());
                  if (!id) return null;
                  const r = await post({ id, ...corps }).catch(() => null);
                  return r && !r.error ? { ...r, id } : dire ? r : null;
                }}
              />
            </Partie>

            <Partie cle="avis" titre="Avis des agents" intro="Le résumé de Claude, puis une ligne par analyse, la plus récente d'abord. Les produits déconseillés sont à la fin." {...P}>
              <NouvellesInfos
                x={x}
                idBrouillon={x.id}
                agents={agentsUtiles ? agentsChat : []}
                nomCourt={nomCourt}
                coutAgent={COUT_AGENT}
                dejaVenus={new Set([...(cand?.analyses ?? []).map((a) => a.slug), ...(relance.etat?.agents ?? []).filter((a) => a.statut === "fait").map((a) => a.slug)])}
                lancement={relance}
                enregistrer={async (corps) => {
                  let r = null;
                  const ok = await enregistrer(async () => (r = await post({ ...corps, ...(grille ? { id: grille.c.id } : { sid: x.id }) })));
                  return ok ? r : null;
                }}
                onChange={onChange}
              />
              <AvisEtVariantes
                key={`avis-${versionFichiers}`}
                partie="avis"
                c={cand ?? { id: x.id }}
                sid={grille ? null : x.id}
                resume={Boolean(x.resume)}
                relie={Boolean(cand)}
                angles={anglesDocs}
                onNb={compter("avis")}
                onChange={() => (setVersionAvis((v) => v + 1), onChange())}
                onDiscuter={ouvrirConv}
              />
            </Partie>

            <section id="fp-decision" className="fp-partie" hidden={!tout && active !== "decision"}>
              <Decision
                x={x}
                cand={cand}
                cartes={cartes}
                manque={manque}
                decote={manqueTard}
                ailleurs={ailleurs}
                docs={anglesDocs}
                nomRapport={nomRapport}
                tops={tops.liste}
                sourceTops={tops.source}
                nbPubs={nbs.pubs}
                aller={aller}
                onDiscuter={ouvrirConv}
                perime={perime}
                projet={!grille && x.projet ? <EnvoyerProjet x={x} onFait={onChange} /> : null}
              />
            </section>

            {!estVariante && (
              <Partie cle="pubs" titre="Pubs" {...P}>
                <h3 className="sp-chapitre">Pubs Meta <small>Facebook et Instagram</small></h3>
                <StatsPubs
                  key={`pubs-${versionMaj}`}
                  id={idMedias}
                  aussi={grille ? null : idsFiche[1]}
                  lien={x.lien || x.boutique}
                  nom={grille?.c.sujet || x.nom}
                  mesures={x.mesures}
                  projet={projetLie}
                  onReleve={grille ? onChange : null}
                  fente={fente}
                  onTops={setTops}
                  concurrents={concurrents}
                  onNb={compter("pubs")}
                />
                <h3 className="sp-chapitre">Pubs TikTok</h3>
                <PubsTiktok key={`tiktok-${idMedias}`} id={idMedias} aussi={grille ? null : idsFiche[1]} version={versionFichiers} domaine={domaineBoutique(x.lien || x.boutique)} nom={grille?.c.sujet || x.nom} projet={projetLie} fente={fenteTiktok} />
              </Partie>
            )}

            <Partie cle="clients" titre="Clients" intro="Qui achète, ce qui les dérange et ce qu'ils veulent : tout ce que la fiche sait des acheteurs." {...P}>
              <ClientsFiche cid={cand?.id} sid={grille ? null : x.id} avatars={(x.resume ?? cand?.resume)?.avatars ?? []} version={`${partie}-${versionFichiers}-${versionAvis}-${versionMaj}`} allerInfos={() => aller("infos")} />
              <ParAgents sorte="clients" docs={anglesDocs} analyses={cand?.analyses} nom={nomRapport} />
            </Partie>

            <Partie cle="angles" titre="Angles" {...P}>
                <AnglesFiche
                  docs={anglesDocs}
                  analyses={cand?.analyses}
                  nom={nomRapport}
                  setFente={estVariante ? null : setFente}
                  setFenteTiktok={setFenteTiktok}
                  allerPubs={() => aller("pubs")}
                  idees={<IdeesAngles cid={cand?.id} sid={grille ? null : x.id} version={`${partie}-${versionFichiers}-${versionAvis}-${cand?.collages?.length ?? 0}`} aller={() => aller("collages")} />}
                  outils={(d) => (
                    <>
                      <a className="fp-lien" href={`/api/candidats/rapport/${d.candidat}/${encodeURIComponent(d.fichier)}?telecharger`}>
                        Télécharger
                      </a>
                      <button
                        type="button"
                        className="fp-lien is-gris"
                        title="Retire ce compte rendu de la fiche (à remettre depuis « Avis des agents »)"
                        onClick={async () => {
                          const r = await post({ action: "retirerAnalyses", id: cand?.id ?? idMedias, lignes: [{ candidat: d.candidat, fichier: d.fichier }] }).catch(() => ({ error: "Échec de l'enregistrement." }));
                          if (r.error) return window.alert(r.error);
                          setVersionFichiers((v) => v + 1);
                          onChange?.();
                        }}
                      >
                        Retirer
                      </button>
                    </>
                  )}
                  pied={(d) => cand && <RangerReponse texte={d.texte} agent={d.agent} candidat={cand} onFait={onChange} />}
                >
                  <DecortiquerClaude key={`dec-${idMedias}`} id={idMedias} domaine={domaineBoutique(x.lien || x.boutique)} concurrents={concurrents} onFini={() => (setVersionFichiers((v) => v + 1), onChange?.())} />
                </AnglesFiche>
            </Partie>

            <Partie cle="infos" titre="Informations classées" {...P}>
              {(infosVues || tout) && <InfosFiche key={`infos-${versionMaj}`} version={`${versionFichiers}-${versionAvis}-${cand?.nbRapports ?? 0}-${cand?.collages?.length ?? 0}`} cid={cand?.id ?? cid ?? idsFiche[1]} sid={grille ? null : x.id} onAllerFiche={grille ? null : () => (aller("decision"), setEnvoi(true))} />}
            </Partie>

            <Partie cle="images" titre="Images et fichiers" {...P}>
              {!estVariante && <ImagesSite id={idMedias} lien={x.lien || x.boutique} projet={projetLie} autres={sitesConcurrents(concurrents, variantes)} onNb={compter("images")} />}
              <Documents ids={idsFiche} version={`${versionFichiers}-${versionAvis}-${cand?.nbRapports ?? 0}`} nomRapport={nomRapport} onNb={compter("docs")}
                avis={cand?.analyses ?? []}
                onChanger={async (action, lignes) => {
                  const r = await post({ action, id: cand?.id ?? idMedias, lignes }).catch(() => ({ error: "Échec de l'enregistrement : réessaie." }));
                  if (r.error) return r.error;
                  setVersionFichiers((v) => v + 1);
                  onChange?.();
                  return null;
                }}
              />
            </Partie>

            <Partie cle="idees" titre="Produits cités par les agents" intro={variantes.length ? "Classés par sorte. Tu peux corriger le classement de chacun, ou en faire un produit à part dans la grille." : null} {...P}>
              {variantes.length ? <AvisEtVariantes partie="cites" c={cand} onChange={onChange} /> : <p className="fp-doux">Aucun produit cité. Les variantes, les éléments d'offre et les concurrents nommés par les agents se rangent ici après leur analyse.</p>}
            </Partie>

            <Partie cle="concurrents" titre="Concurrents" intro="Les marques citées par les agents ou dans le résumé, celles trouvées dans les pubs et celles vues sur Amazon. Les plus documentées d'abord." {...P}>
              <ConcurrentsFiche x={x} cle={cid ? { cid } : { sid: x.id }} infosDe={{ cid: cand?.id ?? cid ?? idsFiche[1], sid: grille ? null : x.id }} onChange={onChange} cites={variantes.filter((v) => v.type === "concurrent")} ids={idsFiche} version={`${tops.source}-${nbs.pubs}-${cand?.pagesSites?.length ?? 0}-${cand?.collages?.length ?? 0}`} onNb={compter("concurrents")} onListe={setConcurrents} />
              <ParAgents sorte="concurrence" docs={anglesDocs} analyses={cand?.analyses} nom={nomRapport} />
            </Partie>

            <Partie cle="questions" titre="À demander au fournisseur" intro="Ce que la recherche ne peut pas savoir sur ton vrai produit. Tes réponses vont aux agents et dans le projet ; l'IA les fait passer avant ce qu'elle a lu chez les concurrents." {...P}>
              <QuestionsFournisseur
                x={x}
                estTard={estTard}
                plusTard={plusTard}
                enregistrer={async (cle, texte) => {
                  const ok = await enregistrer({ action: "reponseFournisseur", ...(grille ? { id: grille.c.id } : { sid: x.id }), cle, texte });
                  if (ok) onChange();
                  return ok;
                }}
              />
            </Partie>

            <Partie cle="notes" titre="Notes et sources" {...P}>
              {!grille && (
                <>
                  <h3>Tes notes</h3>
                  <textarea className="psf-zone" rows={5} value={notes} aria-label="Tes notes" placeholder="Idée, fournisseur, prix visé…" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (x.notes ?? "") && enregistrer({ action: "modifierSauve", sid: x.id, notes }).then((ok) => ok && onChange())} />
                  <p className="fp-petit fp-doux">Enregistrées quand tu quittes la zone de texte.</p>
                </>
              )}
              {retenus.length > 0 && <AvisEtVariantes partie="retenu" c={cand} onChange={onChange} />}
              <h3>Sources de la recherche{x.sources?.length ? ` (${x.sources.length})` : ""}</h3>
              {x.sources?.length > 0 ? (
                <ul className="fp-cols">
                  {x.sources.map((s, i) => (
                    <li key={i}>
                      {s.url ? (
                        <a href={s.url} target="_blank" rel="noreferrer noopener">
                          {s.titre || s.url}
                        </a>
                      ) : (
                        s.titre
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="fp-doux">Aucune source enregistrée avec ce produit.</p>
              )}
              <h3>Dépense IA sur ce produit</h3>
              <CoutsPanneau key={`couts-${cand?.id ?? x.id}`} cle={`produit-${cand?.id ?? x.id}`} titre="Total" compact />
              <p className="fp-petit fp-doux">Les recherches de « Décortiquer avec Claude » utilisent ton forfait Claude : seuls leurs crédits WinningHunter sont comptés. Avant le 12 décembre 2026, le résumé, les relevés et les angles des pubs n'étaient pas comptés ici.</p>
            </Partie>
          </main>
        </div>
      </div>
    </div>,
    document.body
  );
}

// Adresse de boutique proposée pour « Décortiquer les pubs » (vide pour une place de marché).
const domaineBoutique = (t) => {
  try {
    const h = new URL(/^https?:/i.test(t) ? t : `https://${t}`).hostname.replace(/^www\./, "");
    return !h.includes(".") || /(^|\.)(amazon|aliexpress|alibaba|facebook|tiktok|whitelabeler|winninghunter|google)\./.test(h) ? "" : h;
  } catch {
    return "";
  }
};
const nomRapport = (r) =>
  String(r.agent ?? r.fichier)
    .replace(/^claude-/, "Claude · ")
    .replace(/-/g, " ")
    .replace(/ decortiquees$/, " décortiquées") // le nom du fichier n'a pas d'accents
    .replace(/^\w/, (c) => c.toUpperCase());

function Carte({ x, wl = false, validation = null, onChange, coche, onCocher, onOuvrir, onPremier = null, glisser = null }) {
  const [notes, setNotes] = useState(x.notes ?? "");
  const [chiffres, setChiffres] = useState(false);
  const lien = lienWeb(x.lien || x.boutique);
  return (
    <article className={`ps__carte${coche ? " is-coche" : ""}`} {...glisser}>
      {onPremier && <MettreEnPremier nom={x.nom} faire={onPremier} />}
      <label className="ps__coche" title="Cocher pour une action en lot">
        <input type="checkbox" checked={coche} onChange={onCocher} aria-label={`Cocher « ${x.nom} »`} />
      </label>
      <div className="ps__img" onClick={onOuvrir} role="button" tabIndex={0} title="Ouvrir la fiche" onKeyDown={(e) => e.key === "Enter" && onOuvrir()}>
        {x.image ? <img src={x.image} alt="" draggable={false} loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} /> : "📦"}
        {x.teemdrop && <span className="ps__teem" title={x.teemdropInfo ? `Disponible sur Teemdrop : ${x.teemdropInfo}` : "Disponible sur Teemdrop"}>Teemdrop</span>}
        {typeof x.score === "number" && <span className={`ps__score${x.prometteur ? " is-top" : ""}`} title="Score « prometteur » sur 10">{x.score}</span>}
      </div>
      <div className="ps__corps">
        <button type="button" className="ps__nom" title="Ouvrir la fiche" onClick={onOuvrir}>
          {x.nom}
        </button>
        {(validation || x.recherche) && (
          <span className="ps__etiquettes">
            <ReperValidation v={validation} />
            {x.recherche ? <small className="ps__arech">📄 recherche détaillée</small> : null}
          </span>
        )}
        {x.verdict && <p className="ps__verdict">Verdict : <b>{x.verdict}</b></p>}
        <p className="ps__meta">
          <span className={`rg__qui is-${provenance({ sauve: x })[0]}`}>{provenance({ sauve: x })[1]}</span>
          <span className="cat-muted" title={(x.mesures ?? []).some(([k]) => /^Repéré par/i.test(k)) ? "Date où Whitelabeler a repéré le produit" : "Date où la fiche a été rangée ici"}> · {date(dateProduit(x))}</span>
        </p>
        {x.prix && <p className="ps__meta">Prix : {x.prix}</p>}
        {lien && (
          <a className="ps__lien" href={lien} target="_blank" rel="noreferrer noopener">
            {(x.boutique || x.lien).replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)} ↗
          </a>
        )}
        {x.mesures?.length > 0 && (
          <div className="ps__chiffres">
            <p className={`ps__mesures${chiffres ? "" : " is-replie"}`}>{x.mesures.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
            {x.mesures.length > 3 && (
              <button type="button" className="ps__plus" onClick={() => setChiffres(!chiffres)}>
                {chiffres ? "voir moins" : "voir plus"}
              </button>
            )}
          </div>
        )}
        <textarea className="ps__notes" rows={2} value={notes} placeholder="Tes notes (idée, fournisseur, prix visé…)" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (x.notes ?? "") && post({ action: "modifierSauve", sid: x.id, notes })} />
        {/* Actions en bas de chaque carte : une principale, puis deux discrètes (2026-12-14) */}
        <div className="ps__pied">
          {!wl && <EnvoyerProjet x={x} onFait={onChange} compact />}
          {wl && (
            <button
              type="button"
              className="ps-act is-p"
              onClick={async () => {
                await post({ action: "modifierSauve", sid: x.id, dossier: "lancer" });
                onChange();
              }}
            >
              Ranger dans « Produits à lancer »
            </button>
          )}
          <div className="ps__pied-bas">
            {peutRevenir(x) && (
              <button
                type="button"
                className="ps-act ps-act--retour"
                onClick={async () => {
                  await renvoyer(x);
                  onChange();
                }}
                title={`${libelleRetour(x)} : la fiche y retourne avec ses infos et ses fichiers`}
              >
                <span>Renvoyer en attente</span>
                <small>{provenance({ sauve: x })[1]}</small>
              </button>
            )}
            <button
              type="button"
              className="ps-act ps-act--suppr"
              onClick={async () => {
                if (!window.confirm(`Supprimer « ${x.nom} » ? Il sera supprimé de tous les dossiers (en attente, à lancer, écartés). Les projets et les rapports ne sont pas touchés.`)) return;
                await post({ action: "retirerSauve", sid: x.id, partout: true });
                onChange();
              }}
            >
              Supprimer
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function FormAjout({ onFini }) {
  const [f, setF] = useState({ nom: "", lien: "", image: "", prix: "", notes: "", source: "claude" });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function envoyer(e) {
    e.preventDefault();
    if (!f.nom.trim()) return setErr("Donne au moins un nom au produit.");
    const r = await post({ action: "sauver", produit: { nom: f.nom, lien: f.lien, image: f.image, prix: f.prix, notes: f.notes }, source: { type: f.source } });
    if (r.error) return setErr(r.error);
    if (signalerDeja(r)) return setErr(`Ce produit existe déjà dans « ${r.ou} » : rien n'a été ajouté.`);
    onFini();
  }
  return (
    <form className="ps__form" onSubmit={envoyer}>
      <label className="cat-field">
        <span>Nom du produit</span>
        <input value={f.nom} onChange={set("nom")} autoFocus />
      </label>
      <label className="cat-field">
        <span>Lien (boutique, Amazon, AliExpress…)</span>
        <input value={f.lien} onChange={set("lien")} placeholder="https://…" />
      </label>
      <label className="cat-field">
        <span>Image (adresse)</span>
        <input value={f.image} onChange={set("image")} placeholder="https://…/image.jpg" />
      </label>
      <label className="cat-field">
        <span>Prix vu</span>
        <input value={f.prix} onChange={set("prix")} />
      </label>
      <label className="cat-field">
        <span>Trouvé avec</span>
        <select value={f.source} onChange={set("source")}>
          {Object.entries(SOURCES)
            .filter(([k]) => k !== "grille")
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </label>
      <label className="cat-field ps__form-notes">
        <span>Notes</span>
        <textarea rows={2} value={f.notes} onChange={set("notes")} />
      </label>
      {err && <p className="cat-error">{err}</p>}
      <button type="submit" className="cat-btn">
        Sauvegarder
      </button>
    </form>
  );
}

// Étoile sur une ligne de résultat d'un agent Omar (tableau AgentResultat).
export function SauverLigne({ r, l, slug }) {
  const [etat, setEtat] = useState(null); // null | "…" | "ok"
  const col = (type) => (r.colonnes ?? []).find((c) => c.type === type);
  async function sauver(e) {
    e.stopPropagation();
    if (etat) return;
    setEtat("…");
    const imgs = col("images") ? l[col("images").cle] : null;
    const mesures = (r.colonnes ?? [])
      .filter((c) => ["num", "barre", "chip"].includes(c.type) && l[c.cle] != null && l[c.cle] !== "" && l[c.cle] !== "—")
      .map((c) => [c.label, `${typeof l[c.cle] === "number" ? Math.round(l[c.cle]).toLocaleString("fr-FR") : l[c.cle]}${c.suffixe ?? ""}`]);
    const r2 = await post({
      action: "sauver",
      produit: { nom: l[col("nom")?.cle] ?? l.texte ?? "", image: Array.isArray(imgs) ? imgs[0] : imgs, boutique: col("lien") ? l[col("lien").cle] : "", verdict: col("verdict") ? l[col("verdict").cle] : "", mesures },
      source: { type: "agent", agent: r.titre ?? slug },
    });
    if (signalerDeja(r2) && r2.ou !== "Produits à lancer") return setEtat(null);
    setEtat("ok");
  }
  return (
    <button type="button" className={`om-sauve${etat === "ok" ? " is-on" : ""}`} onClick={sauver} title={etat === "ok" ? "Dans « Produits à lancer »" : "Sauvegarder ce produit dans « Produits à lancer »"} aria-label="Sauvegarder ce produit">
      {etat === "ok" ? "★" : "☆"}
    </button>
  );
}
