import { nomIA } from "./moteur-agents.jsx";
import { messageAgent, ValidationAgents, useValidations, ReperValidation, LiensVariante, Fiche, dateProduit, venuDeWhitelabeler } from "./ProduitsSauvegardes.jsx";
// Grille des résultats de la Recherche produits (2026-11-25).
// En haut : les agents (un clic ouvre leurs réglages ou leur chat). Au centre :
// une cellule par piste trouvée (tous agents confondus) et par produit proposé
// par l'utilisateur. En dessous : le détail de la cellule choisie et ses
// actions (lancer le produit, discuter avec un agent, écarter…).
import { Icone } from "./FicheParties.jsx";
import { avecProposes, proposePar, Proprio, useComptes } from "../comptes.jsx";
import { accordEcarter, signalerDeja } from "./doublon.js";
import { PanneauLot, SuiviLot } from "./ValidationLot.jsx";
import { AideOrdre, ChoixPremier, MettreEnPremier, ranger, useOrdre } from "./OrdreProduits.jsx";
import { MAX_FICHIER, marquerEtoiles } from "./fichier-avis.js";
import { AvisClasses, ImporterFichier, SitesAmazon } from "./AvisClasses.jsx";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Markdown } from "../mirror-pub-ui.jsx";
import { CoutsPanneau } from "./Couts.jsx";
import { StatsPubs, domaineDe } from "./StatsPubs.jsx";
import { PubsTiktok } from "./PubsTiktok.jsx";
import { ImagesSite } from "./ImagesSite.jsx";
import { FOURNISSEURS } from "../engine/fournisseurs.js";

const ORDRE = { "feu vert": 0, "à analyser": 1, "à surveiller": 2, "écarté": 3 };
const LACUNES = {
  aucune: ["Toutes les fiches", null],
  avis: ["Sans avis d'agents", (c) => !(c.analyses ?? []).length],
  cout: ["Sans coût fournisseur", (c) => !c.cout],
  prix: ["Sans prix vu", (c) => !c.prix],
  rapports: ["Sans rapport joint", (c) => !c.nbRapports],
};
const FILTRES = [
  ["tous", "Tous"],
  ["moi", "Proposés par toi"],
  ["whitelabeler", "Proposés par Whitelabeler"],
  ["agents", "Trouvés par les agents"],
  ["variantes", "Variantes à analyser"],
  ["feu vert", "Feu vert"],
  ["à surveiller", "À surveiller"],
];
// « Produits écartés » : les provenances seulement, plus les produits sortis de « Produits à lancer ».
const FILTRES_ECARTES = [["tous", "Tous"], ["moi", "Proposés par toi"], ["whitelabeler", "Proposés par Whitelabeler"], ["agents", "Trouvés par les agents"]];
// Qui a proposé ce produit (2026-12-14) : écrit sur chaque carte, et filtre.
export function provenance(c) {
  const x = c.sauve;
  if (x) {
    if (venuDeWhitelabeler(x)) return ["whitelabeler", "Proposé par Whitelabeler"];
    if (!x.source?.agent) return proposePar(x.id);
    if (x.source?.type === "grille" && !/^p-/.test(x.source?.candidat ?? "")) return proposePar(x.id);
    const qui = String(x.source?.agent || "un agent").replace(/Omar[-_ ]?W(?:hunter|inninghunter)[_ -]*/gi, "");
    return ["agents", `Trouvé par ${qui}`];
  }
  if (c.id.startsWith("m-")) return c.agent ? [proposePar(c.id)[0], `Retenu du chat · ${c.agentTitre || c.agent}`] : proposePar(c.id);
  const qui = [...new Set((c.sources ?? []).map((s) => s.titre.replace(/^Omar[-_ ]?W(?:hunter|inninghunter)[_ -]*/i, "")))].join(" + ");
  return ["agents", `Trouvé par ${qui || "un agent"}`];
}
// À quoi sert chaque agent (2026-11-25), en petits caractères sous sa carte.
const UTILITE = {
  "omar-winninghunter-produits-qui-demarrent": "Les produits qui démarrent : pubs de moins de 2 semaines déjà copiées, TikTok Shop, Canada et français vérifiés",
  "omar-winninghunter-radar-tendances": "Les produits qui montent, avant qu'ils deviennent populaires",
  "omar-winninghunter-chasseur-facebook": "Les pubs Facebook récentes qui dépensent déjà",
  "omar-winninghunter-chasseur-tiktok": "Les pubs TikTok qui marchent",
  "omar-winninghunter-boucle-magic-ai": "Des produits et boutiques proches d'un modèle",
  "omar-winninghunter-veille-boutiques": "Suivre des boutiques concurrentes : trafic, pubs, nouveautés",
  "whitelabeler-niche-analyser-v-1": "Le marché et les concurrents (revenus, pubs, prix)",
  "whitelabeler-product-validator-v-1": "On y va ou pas ?",
  "shopfunnels-ai-product-research-analyst": "Fournisseur, marge, préparation du lancement, note sur 10",
  "shopfunnels-winning-hunter-assistant-v-1": "Chercher de nouveaux produits",
  "whitelabeler-ai-supplier-scout-v-2": "Fournisseurs AliExpress / Alibaba, coût livré et marge",
};
// Winning Hunter Assistant (qui cherche des produits) après les trois agents d'analyse.
const ORDRE_CHAT = ["whitelabeler-niche-analyser-v-1", "whitelabeler-product-validator-v-1", "shopfunnels-ai-product-research-analyst", "whitelabeler-ai-supplier-scout-v-2", "shopfunnels-winning-hunter-assistant-v-1"];
const rang = (slug) => (ORDRE_CHAT.indexOf(slug) + 1 || 99);
const date = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");
// Rangé dans « Écartés » : par toi, ou par l agent qui l a trouvée. Un avis « écarté » d un agent en conversation laisse la cellule visible (badge rouge).
export const ecarte = (c) => c.statut === "écarté" || (!c.dernierAvis && c.verdict === "écarté");

// Deux dossiers avec le même écran (2026-12-14) : « Produits en attente de validation » (la grille et
// les produits Whitelabeler réunis) et « Produits écartés » (dossier="ecartes", tous dossiers confondus).
export function RechercheGrille({ agentsOmar, agentsChat, onOuvrir, onDiscuter, dossier = "attente" }) {
  const vueEcartes = dossier === "ecartes";
  useComptes(); // à qui est chaque produit (2026-12-23)
  const [data, setData] = useState(null);
  const validations = useValidations();
  const [lot, setLot] = useState(false); // panneau « Faire valider » des produits cochés
  // Produits à lancer (2026-12-03) : un produit rangé dans « Produits à lancer » quitte la grille
  // (il n est pas supprimé : sa discussion et ses rapports restent liés à sa fiche du dossier).
  const aLancer = new Set((data?.sauvegardes ?? []).filter((x) => !x.dossier).map((x) => x.source?.candidat).filter(Boolean));
  // L étoile n est jaune que pour « Produits à lancer » (un produit « à valider » relié à la grille ne l allume plus).
  const sauves = aLancer;
  // Un produit, un seul endroit (2026-12-03) : tout produit qui a une fiche dans un dossier
  // (Produits à lancer en priorité, sinon son dossier d origine, ex. Whitelabeler à valider)
  // n apparaît plus dans la grille.
  const ailleurs = new Set((data?.sauvegardes ?? []).map((x) => x.source?.candidat).filter(Boolean));
  const parId = new Map((data?.candidats ?? []).map((c) => [c.id, c]));
  // Fiches des dossiers montrées ici : même carte qu'un produit de la grille (id « w:<fiche> »).
  const fiches = (data?.sauvegardes ?? [])
    .filter((x) => (vueEcartes ? x.ecarte : x.dossier === "whitelabeler" && !x.ecarte && !x.projet && !aLancer.has(x.source?.candidat)))
    .map((x) => {
      const c = parId.get(x.source?.candidat);
      return { ...(c ?? { sources: [], ajouts: [] }), id: `w:${x.id}`, cid: c?.id ?? null, nom: x.nom, image: x.image || c?.image, mesures: x.mesures ?? [], prix: x.prix || c?.prix, verdict: c?.verdict ?? "à analyser", lance: x.projet ?? null, le: new Date(dateProduit(x)).toISOString(), sauve: x };
    });
  // Un produit déjà envoyé dans un projet est dans « Produits passés en projet ».
  const grille = [...(data?.candidats ?? []).filter((c) => !ailleurs.has(c.id) && ecarte(c) === vueEcartes && (vueEcartes || !c.lance)), ...fiches];
  async function basculerSauve(c) {
    if (c.sauve) {
      await poster({ action: "modifierSauve", sid: c.sauve.id, dossier: "lancer" });
      setInfo(`✓ « ${c.nom} » est rangé dans 📁 Produits à lancer.`);
      return charger();
    }
    // Étoile = « ranger dans Produits à lancer » : s il a déjà une fiche dans un autre dossier
    // (Whitelabeler à valider), elle y est déplacée ; sinon une fiche est créée.
    const autre = (data?.sauvegardes ?? []).find((x) => x.source?.candidat === c.id);
    const body = sauves.has(c.id)
      ? { action: "retirerSauve", candidat: c.id }
      : autre
        ? { action: "modifierSauve", sid: autre.id, dossier: "lancer" }
        : {
            action: "sauver",
            produit: { nom: c.nom, image: c.image, lien: c.lien, verdict: c.verdict, mesures: c.mesures, notes: c.notes },
            source: { type: "grille", candidat: c.id, agent: c.agentTitre || c.agent || (c.sources ?? []).map((s) => s.titre).filter((x, i, t) => t.indexOf(x) === i).join(" + ") },
          };
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (body.action === "sauver") signalerDeja(await r.json().catch(() => null));
    await charger();
  }
  const [err, setErr] = useState(null);
  const [filtre, setFiltre] = useState("tous");
  const ordre = useOrdre(dossier, ["moi", "whitelabeler", "agents", "verdict", "note", "recent", "ancien", "nom", "perso"], "moi", data?.ordres);
  const premier = ordre.premier;
  // Lot 6 (2026-12-09) : fraîcheur et lacunes, en plus du filtre par verdict.
  const [fraicheur, setFraicheur] = useState("tous");
  const [lacune, setLacune] = useState("aucune");
  const garde = (c) => {
    const age = (Date.now() - Date.parse(c.le ?? 0)) / 864e5;
    if (fraicheur === "7" && !(age <= 7)) return false;
    if (fraicheur === "30" && !(age <= 30)) return false;
    if (fraicheur === "ancien" && !(age > 30)) return false;
    return !LACUNES[lacune]?.[1] || LACUNES[lacune][1](c);
  };
  // Fiche ouverte rouverte seulement quand on actualise la page (2026-12-08) :
  // en arrivant depuis un autre menu, la grille s ouvre sans fiche.
  const [sel, setSel] = useState(() => {
    const lien = new URLSearchParams(location.search).get("produit"); // lien « Décisions à relire » (lot 6)
    if (lien) return lien;
    const fiche = new URLSearchParams(location.search).get("fiche"); // ancien lien vers « Whitelabeler à valider »
    if (fiche) return `w:${fiche}`;
    const rechargement = performance.getEntriesByType?.("navigation")?.[0]?.type === "reload";
    if (!rechargement) sessionStorage.removeItem("atl-grille-sel");
    return rechargement ? sessionStorage.getItem("atl-grille-sel") : null;
  });
  // Produit passé dans « Produits à lancer » (2026-12-03) : sa fiche se ferme dans la grille, avec un message.
  const [info, setInfo] = useState(null);
  useEffect(() => {
    if (!sel || !aLancer.has(sel)) return;
    const nom = (data?.candidats ?? []).find((c) => c.id === sel)?.nom ?? "Le produit";
    setSel(null);
    sessionStorage.removeItem("atl-grille-sel");
    setInfo(`✓ « ${nom} » est rangé dans 📁 Produits à lancer : tu le retrouves dans ce dossier (menu de gauche).`);
  }, [data, sel]);
  // Cases à cocher sur les cartes (2026-11-27) : écarter ou supprimer plusieurs résultats.
  const [coches, setCoches] = useState(() => new Set());
  const [occupe, setOccupe] = useState(false);
  const cocher = (id) => setCoches((cur) => {
    const n = new Set(cur);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const poster = (corps) => fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  async function enLot(quoi, choix = [...coches]) {
    const ids = choix.filter((id) => !id.startsWith("w:"));
    const sids = choix.filter((id) => id.startsWith("w:")).map((id) => id.slice(2));
    if (!choix.length) return;
    if (quoi === "supprimer" && !window.confirm(`Supprimer définitivement ${choix.length} produit(s) ? Ils seront supprimés de tous les dossiers et ne reviendront pas, même si un agent les retrouve. Les projets et les rapports ne sont pas touchés.`)) return;
    setOccupe(true);
    try {
      for (const sid of sids) await poster(quoi === "supprimer" ? { action: "retirerSauve", sid, partout: true } : quoi === "lancer" ? { action: "modifierSauve", sid, dossier: "lancer" } : { action: "modifierSauve", sid, ecarte: quoi === "ecarter" });
      if (quoi === "lancer") {
        for (const id of ids) if (!sauves.has(id) && parId.has(id)) await basculerSauve(parId.get(id));
      } else if (quoi === "supprimer" && ids.length) {
        await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "supprimerPlusieurs", ids }) });
      } else {
        for (const id of ids) await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "statut", statut: quoi === "ecarter" ? "écarté" : null }) });
      }
      setCoches(new Set());
      if (choix.includes(sel)) setSel(null);
      charger();
    } finally {
      setOccupe(false);
    }
  }
  useEffect(() => {
    if (sel) sessionStorage.setItem("atl-grille-sel", sel);
    else sessionStorage.removeItem("atl-grille-sel");
  }, [sel]);
  async function charger() {
    try {
      const d = await fetch("/api/candidats").then((r) => r.json());
      setData(d);
      return d;
    } catch (e) {
      setErr(e.message);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  const enCours = data?.enCours ?? [];
  useEffect(() => {
    if (!enCours.length) return;
    const t = setInterval(charger, 5000);
    return () => clearInterval(t);
  }, [enCours.length]);

  // Variantes suggérées par les agents (rangées dans la fiche de leur produit) :
  // visibles seulement dans le filtre « Variantes à analyser ».
  const variantes = useMemo(
    () =>
      grille
        .flatMap((c) => (c.variantes ?? []).map((v, i) => ({ id: `v:${c.id}:${i}`, nom: v.nom, notes: v.notes, lien: v.lien, agent: v.agent, le: v.le, verdict: "à analyser", variante: true, index: i, parent: { id: c.id, nom: c.nom }, sources: [], mesures: [], ajouts: [] })))
        .sort((a, b) => String(b.le ?? "").localeCompare(String(a.le ?? ""))),
    [data],
  );
  // Le dossier est déjà choisi dans « grille » : ici, seulement la provenance ou le verdict.
  const passe = (c, f) => garde(c) && (f === "tous" || (["moi", "reda", "whitelabeler", "agents"].includes(f) ? provenance(c)[0] === f : c.verdict === f));
  const trier = (l, choix = premier) => {
    const note = (c) => -(c.sauve?.score ?? -1);
    const verdict = (c) => ORDRE[c.verdict] ?? 9;
    const d = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const age = (c) => Date.parse(c.le ?? "") || 0;
    const qui = { moi: 0, reda: 0, agents: 1, whitelabeler: 2 };
    const groupe = (c) => (provenance(c)[0] === choix ? -1 : qui[provenance(c)[0]]);
    const defaut = (a, b) => groupe(a) - groupe(b) || verdict(a) - verdict(b) || note(a) - note(b);
    const par = { verdict: (a, b) => verdict(a) - verdict(b), note: (a, b) => note(a) - note(b), recent: (a, b) => age(b) - age(a), ancien: (a, b) => age(a) - age(b), nom: (a, b) => d(a.nom.toLowerCase(), b.nom.toLowerCase()) }[choix] ?? (() => 0);
    const r = [...l].sort((a, b) => par(a, b) || defaut(a, b));
    return choix === "perso" ? ranger(r, ordre.ids) : r;
  };
  const toutVu = () => trier(grille);
  const liste = useMemo(() => {
    if (filtre === "variantes") return variantes;
    const l = grille.filter((c) => passe(c, filtre));
    return trier(l);
  }, [data, filtre, premier, ordre.ids, variantes, fraicheur, lacune]);
  const cur = sel === "new" ? null : String(sel ?? "").startsWith("v:") ? variantes.find((v) => v.id === sel) : String(sel ?? "").startsWith("w:") ? fiches.find((c) => c.id === sel) : (data?.candidats ?? []).find((c) => c.id === sel);
  const nb = (f) => f === "variantes" ? variantes.length : grille.filter((c) => passe(c, f)).length;

  return (
    <div className="rg">
      <header className="rg__head">
        <h2>{vueEcartes ? "Produits écartés" : "Produits en attente de validation"}</h2>
        <p className="cat-muted">{vueEcartes ? "Les produits que tu as mis de côté ou qu'un agent a écartés. Rien n'est supprimé : coche un produit pour le remettre dans son dossier." : "Tes propositions, les trouvailles des agents et les produits Whitelabeler, au même endroit. Ouvre un produit pour le faire valider, puis clique ☆ pour le passer dans « Produits à lancer », ou écarte-le."}</p>
      </header>
      {!vueEcartes && <div className="rg__agents">
        {agentsOmar.map((a) => (
          <button key={a.slug} type="button" className="rg__agent" onClick={() => onOuvrir(a.slug)} title={`${a.titre} : ${a.accroche ?? ""}`}>
            <b>{a.titre.replace(/^Omar[-_ ]?W(?:hunter|inninghunter)[_ -]*/i, "") || a.titre}</b>
            <small>{enCours.some((e) => e.agent === a.slug) ? "⏳ en cours…" : "Réglages et lancement"}</small>
            {UTILITE[a.slug] && <small className="rg__utilite">{UTILITE[a.slug]}</small>}
          </button>
        ))}
        {[...agentsChat].sort((x, y) => rang(x.slug) - rang(y.slug)).map((a) => (
          <button key={a.slug} type="button" className="rg__agent rg__agent--chat" onClick={() => onDiscuter(a.slug, null)} title={a.accroche}>
            <b>💬 {a.titre.replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "")}</b>
            <small>Conversation</small>
            {UTILITE[a.slug] && <small className="rg__utilite">{UTILITE[a.slug]}</small>}
          </button>
        ))}
      </div>}

      <div className="rg__bar">
        <div className="rg__bar-tete">
        <b>Résultats</b>
        {filtre !== "variantes" && <ChoixPremier o={ordre} />}
        </div>
        <div className="rg__bar-filtres">
        <span className="rg__filtres" role="group" aria-label="Filtrer">
          {avecProposes(vueEcartes ? FILTRES_ECARTES : FILTRES).map(([k, l]) => (
            <button key={k} type="button" className={filtre === k ? "is-on" : ""} onClick={() => setFiltre(k)}>
              {l} <small>{data ? nb(k) : ""}</small>
            </button>
          ))}
        </span>
        {filtre !== "variantes" && (
          <span className="rg__filtres2">
            <select value={fraicheur} onChange={(e) => setFraicheur(e.target.value)} aria-label="Fraîcheur" title="Date à laquelle le produit est entré dans la grille">
              <option value="tous">Toutes dates</option>
              <option value="7">7 derniers jours</option>
              <option value="30">30 derniers jours</option>
              <option value="ancien">Plus de 30 jours</option>
            </select>
            <select value={lacune} onChange={(e) => setLacune(e.target.value)} aria-label="Lacunes" title="Produits auxquels il manque une information">
              {Object.entries(LACUNES).map(([k, [l]]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </span>
        )}
        {vueEcartes && liste.length > 0 && (
          <button
            type="button"
            className="cat-link rg__suppr-txt"
            disabled={occupe}
            onClick={() => enLot("supprimer", liste.map((c) => c.id))}
          >
            Supprimer les {liste.length} affichés
          </button>
        )}
        </div>
      </div>
      {filtre !== "variantes" && liste.length > 1 && <AideOrdre o={ordre} />}
      {err && <p className="cat-flash is-error">⚠ {err}</p>}
      {info && (
        <p className="cat-flash rg__info" role="status">
          {info}{" "}
          <button type="button" className="cat-link" onClick={() => setInfo(null)}>
            OK
          </button>
        </p>
      )}

      {!vueEcartes && <SuiviLot validations={validations} onAvance={charger} />}
      {lot && coches.size > 0 && !vueEcartes && (
        <PanneauLot
          produits={grille.filter((c) => coches.has(c.id)).map((c) => ({ nom: c.nom, cid: c.sauve ? c.cid : c.id, c, x: c.sauve }))}
          agentsChat={agentsChat}
          validations={validations}
          onLance={charger}
          onFermer={() => (setLot(false), setCoches(new Set()))}
        />
      )}
      {coches.size > 0 && (
        <div className="rg__lot" role="toolbar" aria-label="Résultats cochés">
          <b>{coches.size} coché(s)</b>
          {!vueEcartes && (
            <button type="button" className="cat-btn" disabled={occupe} onClick={() => enLot("lancer")}>
              → Produits à lancer
            </button>
          )}
          {!vueEcartes && (
            <button type="button" className="cat-btn" disabled={occupe} aria-expanded={lot} onClick={() => setLot(!lot)}>
              Faire valider par les agents
            </button>
          )}
          {vueEcartes ? (
            <button type="button" className="cat-btn cat-btn--ghost" disabled={occupe} onClick={() => enLot("remettre")}>
              Remettre dans leur dossier
            </button>
          ) : (
            <button type="button" className="cat-btn cat-btn--ghost" disabled={occupe} onClick={() => enLot("ecarter")}>
              Écarter
            </button>
          )}
          <button type="button" className="cat-btn rg__lot-suppr" disabled={occupe} onClick={() => enLot("supprimer")}>
            Supprimer
          </button>
          <button type="button" className="cat-link" onClick={() => setCoches(new Set())}>
            Tout décocher
          </button>
        </div>
      )}
      <div className="rg__grid">
        {!vueEcartes && <button type="button" className={`rg__cell rg__cell--add${sel === "new" ? " is-on" : ""}`} onClick={() => setSel("new")}>
          <span className="rg__plus">+</span>
          <b>Proposer mon produit</b>
          <small>un nom suffit</small>
        </button>}
        {!vueEcartes && enCours.map((e) => (
          <div key={e.agent} className="rg__cell rg__cell--run" role="status">
            <span className="rg__img">⏳</span>
            <b>{e.titre}</b>
            <small>{e.etape || "Recherche en cours…"}</small>
          </div>
        ))}
        {liste.map((c) => (
          <button key={c.id} type="button" {...(!c.variante ? ordre.glisser(toutVu(), c.id) : {})} className={`rg__cell${c.id === sel ? " is-on" : ""}${coches.has(c.id) ? " is-coche" : ""}`} onClick={() => setSel(c.id)}>
            {!c.variante && (
              <span
                role="checkbox"
                aria-checked={coches.has(c.id)}
                aria-label={`Cocher « ${c.nom} »`}
                tabIndex={0}
                className="rg__coche"
                onClick={(e) => (e.stopPropagation(), cocher(c.id))}
                onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), e.stopPropagation(), cocher(c.id))}
              >
                {coches.has(c.id) ? "✓" : ""}
              </span>
            )}
            {!c.variante && <MettreEnPremier nom={c.nom} faire={() => ordre.placer(toutVu(), c.id)} />}
            {!c.variante && !vueEcartes && <span
              role="button"
              tabIndex={0}
              className={`rg__sauve${sauves.has(c.id) ? " is-on" : ""}`}
              title={sauves.has(c.id) ? "Sauvegardé dans « Produits à lancer » — clic : retirer" : "Sauvegarder dans « Produits à lancer »"}
              aria-label={sauves.has(c.id) ? `Retirer « ${c.nom} » des Produits à lancer` : `Sauvegarder « ${c.nom} »`}
              onClick={(e) => (e.stopPropagation(), basculerSauve(c))}
              onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), e.stopPropagation(), basculerSauve(c))}
            >
              {sauves.has(c.id) ? "★" : "☆"}
            </span>}
            <span className="rg__img">{c.image ? <img src={c.image} alt="" draggable={false} loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} /> : c.variante ? "💡" : c.id.startsWith("m-") ? "★" : "📦"}</span>
            <b>{c.nom}</b>
            {!c.variante && <small className={`rg__qui is-${provenance(c)[0]}`}>{provenance(c)[1]}</small>}
            {vueEcartes && c.sauve && !c.sauve.dossier && <small className="cat-muted">écarté de « Produits à lancer »</small>}
            <span className="rg__ligne">
              <Verdict v={c.verdict} />
              {typeof c.sauve?.score === "number" && <small className="rg__note" title="Note « prometteur » sur 10, Whitelabeler">{String(c.sauve.score).replace(".", ",")} / 10</small>}
              {c.sauve?.teemdrop && <small className="rg__teem" title={c.sauve.teemdropInfo ? `Disponible sur Teemdrop : ${c.sauve.teemdropInfo}` : "Disponible sur Teemdrop"}>Teemdrop</small>}
              {c.lance && <small className="rg__lance">projet</small>}
              {c.desaccord && <small className="rg__desaccord" title="Les agents n'ont pas rendu le même verdict">désaccord</small>}
            </span>
            {c.dernierAvis && <small className="rg__avis">dernier avis : {c.dernierAvis.agent} · {date(c.dernierAvis.le)}</small>}
            <ReperValidation v={validations[c.cid ?? c.id]} />
            {data?.pubs?.[c.cid ?? c.id] && <small className="rg__pubs" title="Statistiques des pubs relevées dans la fiche (WinningHunter)">📊 {data.pubs[c.cid ?? c.id].mode === "mot-cle" ? `${data.pubs[c.cid ?? c.id].trouvees} pubs trouvées` : data.pubs[c.cid ?? c.id].actives != null ? `${data.pubs[c.cid ?? c.id].actives} pubs actives` : `${data.pubs[c.cid ?? c.id].trouvees} pubs relevées`} · {date(data.pubs[c.cid ?? c.id].le)}</small>}
            <small>{c.variante ? `idée de ${c.agent} · à partir de « ${c.parent.nom} »` : c.id.startsWith("m-") ? (c.parent ? `à partir de « ${c.parent.nom} »` : c.prix ? `Prix ${c.prix}` : "") : [c.sauve?.prix && `Prix ${c.sauve.prix}`, ...c.mesures.filter(([k]) => !/^Repéré par|^Prix/i.test(k)).slice(0, 2).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(" · ") || "pas de mesure relevée"}</small>
            <small className="cat-muted">
              {date(c.le)}
              {c.ajouts?.length ? ` · ${c.ajouts.length} info(s) retenue(s)` : ""}
              {c.variantes?.length ? ` · ${c.variantes.length} variante(s)` : ""}
              {c.collages?.length ? ` · ${c.collages.length} collage(s)` : ""}
              {c.nbRapports ? ` · ${c.nbRapports} rapport(s)` : ""}
            </small>
          </button>
        ))}
        {data && !liste.length && <p className="cat-muted rg__vide">Aucun résultat pour ce filtre.</p>}
      </div>

      {sel === "new" ? (
        // En pleine page (2026-12-14) : sous une grille de 100 cartes, le formulaire restait hors de vue.
        <PleinePage titre="Proposer mon produit" onFermer={() => setSel(null)}>
          <FormProduit
            key="new"
            onFini={async (id) => {
              await charger();
              id ? setSel(id) : setSel(null);
            }}
          />
        </PleinePage>
      ) : cur?.variante ? (
        <PleinePage titre={cur.nom} onFermer={() => setSel(null)}>
        <VarianteDetail
          key={cur.id}
          v={cur}
          recharger={charger}
          onParent={() => (setFiltre("tous"), setSel(cur.parent.id))}
          onFait={async (nid) => {
            await charger();
            if (nid) (setFiltre(proposePar(nid)[0]), setSel(nid));
            else setSel(null);
          }}
        />
        </PleinePage>
      ) : cur?.sauve ? (
        <Fiche key={cur.id} x={cur.sauve} cand={parId.get(cur.cid)} wl={cur.sauve.dossier === "whitelabeler"} onFermer={() => setSel(null)} onChange={charger} onDiscuter={onDiscuter} agentsChat={agentsChat} onGrille={() => setSel(null)} />
      ) : cur ? (
        <FicheGrille key={cur.id} c={cur} origine={(data?.sauvegardes ?? []).find((x) => x.source?.candidat === cur.id && x.source?.type !== "grille") ?? null} agentsChat={agentsChat} onDiscuter={onDiscuter} onOuvrir={onOuvrir} recharger={charger} onFermer={() => setSel(null)} onRetire={() => (setSel(null), charger())} />
      ) : (
        <p className="cat-muted rg__aide">Clique sur une cellule pour voir son détail.</p>
      )}
    </div>
  );
}

// Rapports complets des agents (les « rushes ») attachés à la fiche (2026-11-25).
// Fiche d un produit en pleine page, croix pour fermer (2026-12-08, demande de l utilisateur).
function PleinePage({ titre, onFermer, children }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && !e.defaultPrevented && onFermer();
    document.addEventListener("keydown", k);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", k);
      document.body.style.overflow = avant;
    };
  }, [onFermer]);
  return (
    <div className="rg-plein" role="dialog" aria-modal="true" aria-label={`Fiche « ${titre} »`}>
      <button type="button" className="rg-plein__fermer" onClick={onFermer} aria-label="Fermer la fiche" title="Fermer (Échap)">
        ✕
      </button>
      <div className="rg-plein__corps">{children}</div>
    </div>
  );
}

export function RapportsAgents({ id, nb, lance = null, liste = null, candidat = null, onRange = null }) {
  const [l, setL] = useState(liste);
  const [ouverts, setOuverts] = useState({});
  useEffect(() => {
    if (liste) return setL(liste);
    if (!nb) return setL([]);
    fetch(`/api/candidats/rapports/${id}`)
      .then((r) => r.json())
      .then((d) => setL(d.rapports ?? []))
      .catch(() => setL([]));
  }, [id, nb, liste]);
  async function ouvrir(r) {
    const k = `${r.candidat ?? id}/${r.fichier}`;
    if (ouverts[k] !== undefined) return;
    const t = await fetch(`/api/candidats/rapport/${r.candidat ?? id}/${r.fichier}`).then((x) => (x.ok ? x.text() : "Rapport introuvable.")).catch(() => "Rapport introuvable.");
    setOuverts((o) => ({ ...o, [k]: t }));
  }
  if (!l?.length) return null;
  const date = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  return (
    <div className="rg__rapports">
      <b>Fichiers des agents : rapports complets</b>{" "}
      <span className="cat-muted">Chaque réponse d'un agent sur ce produit, gardée telle quelle{lance ? ` ; ils suivent le produit dans les Fondations du projet ${lance}` : " ; ils suivront le produit dans les Fondations quand tu le lanceras"}.</span>
      {l.map((r) => {
        const k = `${r.candidat ?? id}/${r.fichier}`;
        return (
          <details key={k} className="rg__rapport" onToggle={(e) => e.currentTarget.open && ouvrir(r)}>
            <summary>
              📄 <b>{r.agent}</b> · {date(r.le)}
              {r.taille ? <span className="cat-muted"> · {Math.round(r.taille / 1000)} k car.</span> : null}{" "}
              <a className="cat-link" href={`/api/candidats/rapport/${r.candidat ?? id}/${r.fichier}?telecharger`} onClick={(e) => e.stopPropagation()} title="Télécharger le fichier (.md)">
                télécharger
              </a>
            </summary>
            <div className="rg__rapporttxt">{ouverts[k] === undefined ? "Chargement…" : <Markdown text={ouverts[k]} />}</div>
            {candidat && ouverts[k] && ouverts[k] !== "Rapport introuvable." && <RangerReponse texte={ouverts[k]} agent={r.agent} candidat={candidat} onFait={onRange} />}
          </details>
        );
      })}
    </div>
  );
}

// Détail d'une variante (filtre « Variantes à analyser »).
function VarianteDetail({ v, onParent, onFait }) {
  const [msg, setMsg] = useState(null);
  async function faire(quoi) {
    setMsg(null);
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "variante", faire: quoi, id: v.parent.id, index: v.index, nom: v.nom, parentNom: v.parent.nom }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setMsg(`⚠ ${b?.error ?? "Échec"}`);
    if (signalerDeja(b)) return;
    onFait(b.id ?? null);
  }
  return (
    <section className="rg__detail">
      <div className="rg__dhead">
        <span className="rg__img rg__img--grand">💡</span>
        <div>
          <h3>{v.nom}</h3>
          <p className="cat-muted">
            idée de {v.agent} · à partir de « {v.parent.nom} » · {v.le ? new Date(v.le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : ""}
          </p>
        </div>
        <Verdict v="à analyser" />
      </div>
      {v.notes && <p className="rg__texte">{v.notes}</p>}
      <LiensVariante v={v} />
      <div className="rg__actions">
        <button type="button" className="cat-btn" onClick={() => faire("produit")} title="La variante devient un produit à part, dans « Produits en attente » : tu peux la discuter avec un agent, la lancer…">
          En faire un produit à part
        </button>
        <button type="button" className="cat-link" onClick={onParent}>
          Voir le produit d'origine
        </button>
        <button type="button" className="cat-link" onClick={() => window.confirm(`Retirer la variante « ${v.nom} » ?`) && faire("retirer")}>
          Retirer
        </button>
      </div>
      {msg && <p className="cat-flash is-error">{msg}</p>}
    </section>
  );
}

// Nombre d agents différents qui ont analysé ce produit (2026-12-03).
const nbAgentsAnalyse = (c) => new Set((c.analyses ?? []).map((a) => a.agent).filter(Boolean)).size;
export function Verdict({ v }) {
  return <span className={`rg__v rg__v--${{ "feu vert": "ok", "à surveiller": "warn", "écarté": "off", "à analyser": "new" }[v] ?? "warn"}`}>{v}</span>;
}

function FormProduit({ c = null, onFini }) {
  const [f, setF] = useState({ nom: c?.nom ?? "", lien: c?.lien ?? "", prix: c?.prix ?? "", cout: c?.cout ?? "", notes: c?.notes ?? "", ...Object.fromEntries(FOURNISSEURS.map((y) => [y.cle, c?.fournisseurs?.[y.cle] ?? ""])) });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  // Image de la miniature (2026-12-02) : choisie par l'utilisateur, réduite à 800 px ici.
  const [image, setImage] = useState(null); // data:image/… prête à envoyer
  const [sansImage, setSansImage] = useState(false);
  const apercu = image ?? (sansImage ? null : c?.image ?? null);
  async function choisirImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) return setErr("Choisis un fichier image (JPG, PNG ou WebP).");
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, ko) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = ko;
        i.src = url;
      });
      const k = Math.min(1, 800 / Math.max(img.width, img.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.width * k);
      cv.height = Math.round(img.height * k);
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      setImage(cv.toDataURL("image/jpeg", 0.86));
      setSansImage(false);
      setErr(null);
    } catch {
      setErr("Impossible de lire cette image.");
    }
  }
  const champ = (k, label, ph, long) => (
    <label className={long ? "rg__f rg__f--long" : "rg__f"}>
      {label}
      {long ? (
        <textarea rows={3} value={f[k]} placeholder={ph} onChange={(e) => (setF({ ...f, [k]: e.target.value }), setErr(null))} />
      ) : (
        <input value={f[k]} placeholder={ph} onChange={(e) => (setF({ ...f, [k]: e.target.value }), setErr(null))} />
      )}
    </label>
  );
  async function ok() {
    if (!f.nom.trim()) return setErr("Donne au moins un nom au produit.");
    setBusy(true);
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: c ? "modifier" : "ajouter", id: c?.id, ...f, fournisseurs: Object.fromEntries(FOURNISSEURS.map((y) => [y.cle, f[y.cle]])), ...(image ? { imageData: image } : {}), ...(sansImage && !image ? { retirerImage: true } : {}) }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setErr(b?.error ?? "Échec de l'enregistrement.");
    if (signalerDeja(b)) return setErr(`Ce produit existe déjà dans « ${b.ou} » : rien n'a été ajouté.`);
    onFini(c ? c.id : b.id);
  }
  return (
    <section className="rg__detail">
      <h3>{c ? "Modifier mon produit" : "Proposer mon produit"}</h3>
      <p className="cat-muted">Un nom suffit. Le reste aide les agents à l'analyser ; tu pourras compléter plus tard.</p>
      <div className="rg__form">
        {champ("nom", "Nom du produit", "Diapason 432 Hz")}
        {champ("lien", "Page où il se vend (Amazon ou boutique)", "https://")}
        {champ("prix", "Prix de vente visé", "79 $")}
        {champ("cout", "Coût d'achat", "14 $")}
        {FOURNISSEURS.map((y) => <Fragment key={y.cle}>{champ(y.cle, `Lien ${y.nom}`, y.exemple)}</Fragment>)}
        {champ("notes", "Ce que tu sais déjà", "Pour qui, à quoi il sert, pourquoi il te plaît", true)}
        <div className="rg__f rg__f--long rg__image">
          Image du produit (elle apparaîtra sur la miniature)
          <div className="rg__image-zone">
            <div className="rg__image-apercu">{apercu ? <img src={apercu} alt="" /> : <span>📦</span>}</div>
            <div>
              <label className="cat-btn cat-btn--ghost rg__image-btn">
                {apercu ? "Changer l'image" : "Téléverser une image"}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => choisirImage(e.target.files?.[0])} />
              </label>
              {apercu && (
                <button type="button" className="cat-linkbtn" onClick={() => (setImage(null), setSansImage(true))}>
                  Retirer
                </button>
              )}
              <p className="cat-muted">JPG, PNG ou WebP. Sans image, l'atelier cherche la photo du produit à partir du lien.</p>
            </div>
          </div>
        </div>
      </div>
      {err && <p className="cat-flash is-error" role="alert">⚠ {err}</p>}
      <div className="rg__actions">
        <button type="button" className="cat-btn" disabled={busy} onClick={ok}>
          {c ? "Enregistrer" : "Ajouter aux produits en attente"}
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" onClick={() => onFini(c?.id ?? null)}>
          Annuler
        </button>
      </div>
    </section>
  );
}

// Fiche unique (2026-12-08, lot 2) : un produit de la grille s'ouvre dans la même
// fiche que les dossiers ; ses textes et ses boutons propres y sont ajoutés.
export function FicheGrille({ c, origine = null, agentsChat, onDiscuter, onOuvrir, recharger, onFermer, onRetire }) {
  const moi = c.id.startsWith("m-");
  const [edit, setEdit] = useState(false);
  const [msg, setMsg] = useState(null);
  const ORDRE_ANALYSE = ["whitelabeler-product-validator-v-1", "whitelabeler-niche-analyser-v-1", "shopfunnels-ai-product-research-analyst", "whitelabeler-ai-supplier-scout-v-2"];
  const analyse = [...agentsChat].filter((a) => !/winning-hunter-assistant/.test(a.slug)).sort((x, y) => (ORDRE_ANALYSE.indexOf(x.slug) + 1 || 99) - (ORDRE_ANALYSE.indexOf(y.slug) + 1 || 99));
  async function action(corps) {
    setMsg(null);
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, ...corps }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setMsg(`⚠ ${b?.error ?? "Échec"}`), null;
    return b;
  }
  if (edit)
    return (
      <PleinePage titre={c.nom} onFermer={() => setEdit(false)}>
        <FormProduit c={c} onFini={async () => (setEdit(false), recharger())} />
      </PleinePage>
    );
  const prix = c.prix || (c.mesures ?? []).find(([k]) => /^prix/i.test(k))?.[1] || "";
  const x = { id: c.id, nom: c.nom, image: c.image, lien: c.lien, boutique: c.boutique, prix, mesures: c.mesures ?? [], verdict: c.verdict, ecarte: ecarte(c), le: c.le, sources: [], resume: c.resume, fournisseurs: c.fournisseurs, infosAgents: c.infosAgents, reponsesFournisseur: c.reponsesFournisseur };
  const origineTexte =
    origine && moi && !c.agent ? (
      <>
        Venu de {origine.source?.agent || "Whitelabeler"}
        {origine.dossier === "whitelabeler" ? " · dossier Produits en attente" : " · dossier Produits à lancer"} · source{" "}
        {/whitelabeler/i.test(origine.source?.agent ?? "") || origine.dossier === "whitelabeler" ? "[Whitelabeler]" : "[" + (origine.source?.type === "claude" ? "Claude" : origine.source?.type === "winninghunter" ? "WH" : "fiche") + "]"}
      </>
    ) : (
      <>
        {moi ? (c.agent ? `Retenu du chat de ${c.agentTitre || c.agent}` : proposePar(c.id)[1]) : `Trouvé par ${c.sources.map((s) => `${s.titre} (${date(s.le)})`).join(", ")}`} · source {moi && !c.agent ? "[Moi]" : "[WH] sauf mention"} · en attente de validation
      </>
    );
  const texte = [c.produitConcret, c.pourquoi, c.angle, c.risques?.length, c.prochaineEtape, c.notes, c.parent, c.ancien].some(Boolean);
  const infos = (
    <>
      {texte && (
        <>
          <h3>Ce que dit la recherche</h3>
          <div className="fp-textes">
            {c.parent && <p className="cat-muted">Idée suggérée par {c.agentTitre || c.agent} en analysant « {c.parent.nom} ».</p>}
            {c.ancien && <p className="cat-muted">Piste gardée parce que tu l'as travaillée : elle n'est plus dans les 3 derniers résultats de l'agent (chiffres de sa dernière apparition).</p>}
            {c.produitConcret && <p><b>Produit :</b> {c.produitConcret}</p>}
            {c.pourquoi && <p><b>Pourquoi (IA) :</b> {c.pourquoi}</p>}
            {c.angle && <p><b>Angle (IA) :</b> {c.angle}</p>}
            {c.risques?.length > 0 && <p><b>Risques :</b> {c.risques.join(" · ")}</p>}
            {c.prochaineEtape && <p><b>Prochaine étape conseillée :</b> {c.prochaineEtape}</p>}
            {c.notes && <p><b>{c.agent ? "Pourquoi l'agent le propose" : "Ce que tu sais"} :</b> {c.notes}</p>}
          </div>
        </>
      )}
      {!moi && <p className="cat-muted">Chiffres relevés par WinningHunter à la date du résultat, sur un échantillon ; verdict et textes = interprétation de l'IA, à vérifier.</p>}
    </>
  );
  const suppr = (fin) => `Supprimer « ${c.nom} » ? Il sera supprimé de tous les dossiers (en attente, à lancer, écartés)${fin}. Les projets et les rapports ne sont pas touchés.`;
  const principal = c.lance ? (
    <a className="fp-btn is-p" href={`/catalogue.html#projet-${encodeURIComponent(c.lance)}`} title={`Lancé dans le projet « ${c.lance} »`}>
      Ouvrir le projet
    </a>
  ) : (
    <Lancer c={c} onFait={recharger} classe="fp-btn is-p" />
  );
  const menu = [
    !moi && c.sources[0] && { nom: "Voir le résultat complet de l'agent", faire: () => onOuvrir(c.sources[0].agent, { fichier: c.sources[0].fichier, pid: c.sources[0].pid, nom: c.nom }) },
    moi && { nom: "Modifier", aide: "Nom, lien, prix, image, notes", faire: () => setEdit(true) },
    { nom: c.statut === "écarté" ? "Remettre en attente" : "Écarter", aide: c.statut === "écarté" ? "Il n'est plus écarté" : "Rangé dans « Produits écartés », pas supprimé", faire: async () => (c.statut === "écarté" || accordEcarter(c.nom, c.lance)) && (await action({ action: "statut", statut: c.statut === "écarté" ? null : "écarté" })) && recharger() },
    moi
      ? { nom: "Supprimer", danger: true, faire: async () => window.confirm(suppr("")) && (await action({ action: "retirer" })) && onRetire() }
      : { nom: "Supprimer", danger: true, faire: async () => window.confirm(suppr(" et ne reviendra pas, même si un agent le retrouve")) && (await action({ action: "supprimer" })) && onRetire() },
  ].filter(Boolean);
  return <Fiche x={x} cand={c} grille={{ c, origine: origineTexte, principal, menu, msg, infos }} onFermer={onFermer} onChange={recharger} onDiscuter={onDiscuter} agentsChat={analyse.concat(agentsChat.filter((a) => !analyse.includes(a)))} />;
}

// Ancienne fiche de la grille, gardée (non utilisée) le temps de valider la fiche unique.
// eslint-disable-next-line no-unused-vars
function Detail({ c, origine = null, agentsChat, onDiscuter, onOuvrir, recharger, onRetire }) {
  const moi = c.id.startsWith("m-");
  const [edit, setEdit] = useState(false);
  // « Discuter de ce produit » : les 3 agents d'analyse seulement (Winning
  // Hunter Assistant cherche de nouveaux produits : carte du haut).
  // Product Validator en premier (2026-11-25, demande de l utilisateur).
  const ORDRE_ANALYSE = ["whitelabeler-product-validator-v-1", "whitelabeler-niche-analyser-v-1", "shopfunnels-ai-product-research-analyst", "whitelabeler-ai-supplier-scout-v-2"];
  const analyse = [...agentsChat].filter((a) => !/winning-hunter-assistant/.test(a.slug)).sort((x, y) => (ORDRE_ANALYSE.indexOf(x.slug) + 1 || 99) - (ORDRE_ANALYSE.indexOf(y.slug) + 1 || 99));
  const [agentChat, setAgentChat] = useState(() => {
    const m = localStorage.getItem("atl-grille-agentchat2");
    return analyse.some((a) => a.slug === m) ? m : analyse[0]?.slug || "";
  });
  useEffect(() => {
    if (agentChat) localStorage.setItem("atl-grille-agentchat2", agentChat);
  }, [agentChat]);
  const [msg, setMsg] = useState(null);
  async function action(corps) {
    setMsg(null);
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, ...corps }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setMsg(`⚠ ${b?.error ?? "Échec"}`), null;
    return b;
  }
  if (edit) return <FormProduit c={c} onFini={async () => (setEdit(false), recharger())} />;
  const niche = agentsChat.find((a) => /niche/.test(a.slug))?.slug ?? agentsChat[0]?.slug;
  const parRubrique = (c.ajouts ?? []).reduce((m, a, i) => ((m[a.rubrique] = [...(m[a.rubrique] ?? []), { ...a, i }]), m), {});
  return (
    <section className="rg__detail">
      <div className="rg__dhead">
        <span className="rg__img rg__img--grand">{c.image ? <img src={c.image} alt="" /> : moi ? "★" : "📦"}</span>
        <div>
          <h3>{c.nom}</h3>
          <p className="cat-muted">
            {/* Origine réelle (2026-12-03) : un produit ajouté à la grille pour être validé depuis un dossier
                garde la source de sa fiche (Whitelabeler, Claude, WinningHunter…), pas « Proposé par toi ». */}
            {origine && moi && !c.agent ? (
              <>
                Venu de {origine.source?.agent || "Whitelabeler"}
                {origine.dossier === "whitelabeler" ? " · dossier Produits en attente" : " · dossier Produits à lancer"} · source{" "}
                {/whitelabeler/i.test(origine.source?.agent ?? "") || origine.dossier === "whitelabeler" ? "[Whitelabeler]" : "[" + (origine.source?.type === "claude" ? "Claude" : origine.source?.type === "winninghunter" ? "WH" : "fiche") + "]"}
              </>
            ) : (
              <>
                {moi ? (c.agent ? `Retenu du chat de ${c.agentTitre || c.agent}` : proposePar(c.id)[1]) : `Trouvé par ${c.sources.map((s) => `${s.titre} (${date(s.le)})`).join(", ")}`} · source{" "}
                {moi && !c.agent ? "[Moi]" : "[WH] sauf mention"}
              </>
            )}
          </p>
        </div>
        <span className="rg__dhead-droite">
          {nbAgentsAnalyse(c) > 0 && <span className="rg__nbagents" title={[...new Set((c.analyses ?? []).map((a) => a.agent))].join(", ")}>Analysé avec {nbAgentsAnalyse(c)} agent{nbAgentsAnalyse(c) > 1 ? "s" : ""}</span>}
          <Verdict v={c.verdict} />
        </span>
      </div>
      {c.desaccord && (
        <p className="rg__alerte">
          ⚠ Les agents ne sont pas d'accord : {c.desaccord.map((d) => `${d.titre} (${date(d.le)}) : ${d.verdict}`).join(" · ")}. Le verdict affiché est le plus récent.
        </p>
      )}
      {(c.analyses?.length > 0 || c.verdictTrouve) && (
        <div className="rg__avislist">
          <b>Avis des agents</b> <span className="cat-muted">(le plus récent donne le verdict affiché)</span>
          <ul>
            {[...(c.analyses ?? [])].reverse().map((a, i) => (
              <li key={i}>
                <b>{a.agent}</b> ({nomIA(a.moteur)}) · {date(a.le)} : {a.verdict ? <Verdict v={a.verdict} /> : "pas d'avis tranché"}
                {a.score != null ? ` ${a.score}/10` : ""}
                {a.marche ? <span className="cat-muted"> · marché {a.marche}</span> : null}
                {a.resume ? <span> — {a.resume}</span> : null}
              </li>
            ))}
            {c.verdictTrouve && !c.id.startsWith("m-") && (
              <li>
                <b>{c.sources?.[0]?.titre ?? "Agent de recherche"}</b> (piste trouvée) · {date(c.sources?.[0]?.le)} : <Verdict v={c.verdictTrouve} />
              </li>
            )}
          </ul>
        </div>
      )}
      {c.parent && <p className="cat-muted">Idée suggérée par {c.agentTitre || c.agent} en analysant « {c.parent.nom} ».</p>}
      {c.ancien && <p className="cat-muted">Piste gardée parce que tu l'as travaillée : elle n'est plus dans les 3 derniers résultats de l'agent (chiffres de sa dernière apparition).</p>}
      {c.mesures.length > 0 && (
        <div className="rg__chiffres">
          {c.mesures.slice(0, 6).map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
      )}
      {!c.variante && <h3 className="sp-chapitre">Pubs Meta <small>Facebook et Instagram</small></h3>}
      {!c.variante && <StatsPubs id={c.id} lien={c.lien || c.boutique} nom={c.sujet || c.nom} mesures={c.mesures} projet={c.lance || null} onReleve={recharger} />}
      {!c.variante && <h3 className="sp-chapitre">Pubs TikTok</h3>}
      {!c.variante && <PubsTiktok key={`tiktok-${c.id}`} id={c.id} domaine={domaineDe(c.lien || c.boutique)} nom={c.sujet || c.nom} projet={c.lance || null} />}
      {!c.variante && <ImagesSite id={c.id} lien={c.lien || c.boutique} projet={c.lance || null} />}
      <div className="rg__texte">
        {c.produitConcret && <p><b>Produit :</b> {c.produitConcret}</p>}
        {c.pourquoi && <p><b>Pourquoi (IA) :</b> {c.pourquoi}</p>}
        {c.angle && <p><b>Angle (IA) :</b> {c.angle}</p>}
        {c.risques?.length > 0 && <p><b>Risques :</b> {c.risques.join(" · ")}</p>}
        {c.prochaineEtape && <p><b>Prochaine étape conseillée :</b> {c.prochaineEtape}</p>}
        {c.notes && <p><b>{c.agent ? "Pourquoi l'agent le propose" : "Ce que tu sais"} :</b> {c.notes}</p>}
        {(c.lien || c.boutique) && (
          <p>
            <b>Lien :</b>{" "}
            <a href={c.lien || `https://${String(c.boutique).replace(/^https?:\/\//, "")}`} target="_blank" rel="noopener noreferrer">
              {c.lien || c.boutique} ↗
            </a>
          </p>
        )}
        {!moi && <p className="cat-muted">Chiffres relevés par WinningHunter à la date du résultat, sur un échantillon ; verdict et textes = interprétation de l'IA, à vérifier.</p>}
      </div>
      <CoutsPanneau key={`couts-${c.id}`} cle={`produit-${c.id}`} titre="Dépense IA sur ce produit" compact />
      <RapportsAgents id={c.id} nb={c.nbRapports} lance={c.lance} candidat={c} onRange={recharger} />
      <ContenusColles c={c} action={action} recharger={recharger} />
      {c.variantes?.length > 0 && (
        <div className="rg__variantes">
          <b>Variantes suggérées</b> <span className="cat-muted">(gardées ici pour ne pas charger la grille)</span>
          <div className="rg__vargrille">
          {c.variantes.map((v, i) => (
            <div key={`${v.nom}-${i}`} className="rg__variante">
              <span className="rg__ligne">
                <b>{v.nom}</b> <Verdict v="à analyser" />
              </span>
              <small className="cat-muted">
                idée de {v.agent} · à partir de « {c.nom} » · {date(v.le)}
              </small>
              {v.notes && <small>{v.notes}</small>}
              <LiensVariante v={v} />
              <span className="rg__varbtns">
                <button type="button" className="cat-link" title="La variante devient un produit de la grille (filtre « Proposés par toi »), pour la creuser à son tour" onClick={async () => (await action({ action: "variante", faire: "produit", index: i, nom: v.nom, parentNom: c.nom })) && recharger()}>
                  En faire un produit à part
                </button>
                <button type="button" className="rg__suppr" aria-label="Retirer cette variante" title="Retirer cette variante" onClick={async () => (await action({ action: "variante", faire: "retirer", index: i, nom: v.nom })) && recharger()}>
                  ✕
                </button>
              </span>
            </div>
          ))}
          </div>
        </div>
      )}
      {Object.keys(parRubrique).length > 0 && (
        <div className="rg__ajouts">
          <b>Retenu des conversations</b>
          <div className="rg__ajouts-cols">
          {Object.entries(parRubrique).map(([r, l]) => (
            <div key={r} className="rg__rubrique">
              <small>{r}</small>
              <ul>
                {l.map((a) => (
                  <li key={a.i}>
                    {a.texte} <span className="cat-muted">[{a.source}]{a.agent ? ` · ${a.agent.replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "")}` : ""} · {date(a.le)}</span>{" "}
                    <button type="button" className="rg__suppr" aria-label="Retirer cette information" title="Retirer cette information de la cellule (déjà copiée dans un projet, elle y reste)" onClick={async () => (await action({ action: "retirerAjout", index: a.i, texte: a.texte })) && recharger()}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          </div>
        </div>
      )}

      {/* Validation par plusieurs agents (2026-12-03), comme dans les dossiers. */}
      {analyse.length > 0 && (
        <div className="rg__multi">
          <ValidationAgents x={c} candidat={c.id} agentsChat={analyse.concat(agentsChat.filter((a) => !analyse.includes(a)))} assurerCandidat={async () => c.id} onDiscuter={onDiscuter} onFini={recharger} />
        </div>
      )}
      <div className="rg__actions">
        {c.lance ? (
          <span className="rg__ok">✓ Lancé dans le projet <b>{c.lance}</b> (Projets → ce projet)</span>
        ) : (
          <Lancer c={c} onFait={recharger} />
        )}
        <span className="rg__discuter rg__discuter--un">
          <select value={agentChat} onChange={(e) => setAgentChat(e.target.value)} aria-label="Agent pour discuter">
            {analyse.map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.titre.replace(/^(Whitelabeler|ShopFunnels|Shopfunnels)\s+/, "")}
              </option>
            ))}
          </select>
          <button type="button" className="cat-btn cat-btn--ghost" disabled={!agentChat} onClick={() => onDiscuter(agentChat, c, messageAgent(agentChat, c))} title={c.lance ? `Conversation sur ce produit dans son projet ${c.lance} : l'agent lit tout le projet` : "Conversation sur ce produit : l'agent reçoit sa fiche, tu n'as rien à recopier"}>
            💬 Discuter avec un seul agent
          </button>
        </span>
        {!moi && c.sources[0] && (
          <button type="button" className="cat-link" onClick={() => onOuvrir(c.sources[0].agent, { fichier: c.sources[0].fichier, pid: c.sources[0].pid, nom: c.nom })}>
            Voir le résultat complet de l'agent
          </button>
        )}
        {moi && (
          <button type="button" className="cat-link" onClick={() => setEdit(true)}>
            Modifier
          </button>
        )}
        {moi ? (
          <button type="button" className="cat-link" onClick={async () => window.confirm(`Supprimer « ${c.nom} » ? Il sera supprimé de tous les dossiers (en attente, à lancer, écartés). Les projets et les rapports ne sont pas touchés.`) && (await action({ action: "retirer" })) && onRetire()}>
            Retirer
          </button>
        ) : (
          <>
          <button type="button" className="cat-link rg__suppr-txt" onClick={async () => window.confirm(`Supprimer « ${c.nom} » ? Il sera supprimé de tous les dossiers (en attente, à lancer, écartés) et ne reviendra pas, même si un agent le retrouve. Les projets et les rapports ne sont pas touchés.`) && (await action({ action: "supprimer" })) && onRetire()}>
            Supprimer
          </button>{" "}
          <button type="button" className="cat-link" onClick={async () => (await action({ action: "statut", statut: c.statut === "écarté" ? null : "écarté" })) && recharger()}>
            {c.statut === "écarté" ? "Remettre dans la grille" : "Écarter"}
          </button>
          </>
        )}
      </div>
      {msg && <p className="cat-flash is-error">{msg}</p>}
    </section>
  );
}

function Lancer({ c, onFait, classe = "cat-btn" }) {
  // 2026-12-02 : « Lancer ce produit » le range dans « Produits à lancer » ; c'est de
  // là qu'on l'envoie vers un projet (existant ou à créer) pour les Fondations.
  const [etat, setEtat] = useState(null); // null | "…" | "ok" | "deja" | message d'erreur
  async function go() {
    setEtat("…");
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lancer", id: c.id }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setEtat(`⚠ ${b?.error ?? "Échec"}`);
    setEtat(b.deja ? "deja" : "ok");
    onFait?.();
  }
  if (etat === "ok" || etat === "deja")
    return (
      <span className="rg__ok">
        ✓ {etat === "deja" ? "Déjà dans" : "Rangé dans"} <b>📁 Produits à lancer</b> : c'est de là que tu l'envoies vers un projet.
      </span>
    );
  return (
    <>
      <button type="button" className={classe} disabled={etat === "…"} onClick={go} title="Range ce produit dans « Produits à lancer », avec tout ce qui a été trouvé ; tu l'enverras ensuite vers un projet (existant ou à créer)">
        {etat === "…" ? "…" : "Lancer ce produit"}
      </button>
      {etat && etat.startsWith("⚠") && <span className="rg__err" role="alert">{etat}</span>}
    </>
  );
}

// Sous une réponse d'agent dans le chat de la Recherche : « Ajouter à la
// grille » (produits proposés) et « Ajouter à cette piste » (infos sur le
// produit étudié). Un petit appel ChatGPT range la réponse ; tu coches.
// Coller des contenus Amazon / Reddit (2026-11-25) : les agents n'ont pas
// accès à ces sites. Avis, descriptif produit (texte) et images Amazon ; pas
// de lien (inutile : personne ne peut ouvrir ces pages).
const ONGLETS_COLLAGE = [
  ["avis-Amazon", "Avis Amazon", "Colle ici les avis copiés, de toutes les étoiles : les 5 étoiles montrent ce que les clients aiment, les 1 à 3 étoiles ce qui les déçoit. Colle un groupe d'étoiles à la fois et choisis sa note au-dessus."],
  ["descriptif-Amazon", "Contenu Amazon", "Colle ici le contenu de la page Amazon du produit : titre, points clés, description, caractéristiques…"],
  ["images-Amazon", "Images Amazon", ""],
  ["avis-Reddit", "Reddit", "Colle ici le fil ou les commentaires copiés…"],
];
// Téléverse une image (fichier ou image collée) dans /medias/<dossier>/.
export async function televerser(dossier, file) {
  const dataUrl = await new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = ko;
    r.readAsDataURL(file);
  });
  const res = await fetch(`/api/medias/${dossier}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name || "amazon", dataUrl }) });
  const b = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(b.error ?? "Image refusée.");
  return b.url;
}
export function CollerAvis({ onColler, onImages = null, compact = false, onFermer = null, importer = null }) {
  const [ouvert, setOuvert] = useState(!compact);
  const [onglet, setOnglet] = useState("avis-Amazon");
  const [texte, setTexte] = useState("");
  // Note des avis collés (2026-12-16) : Amazon ne copie pas les étoiles, on les écrit sur chaque avis.
  const [etoiles, setEtoiles] = useState(0);
  const [fichiers, setFichiers] = useState([]);
  const [etat, setEtat] = useState(null);
  const [busy, setBusy] = useState(false);
  const onglets = ONGLETS_COLLAGE.filter(([k]) => k !== "images-Amazon" || onImages);
  if (!ouvert)
    return (
      <button type="button" className="cat-btn cat-btn--ghost" onClick={() => setOuvert(true)} title="Colle des avis, un descriptif ou des images copiés sur Amazon, ou des commentaires Reddit : les agents n'ont pas accès à ces sites">
        📋 Avis et contenu Amazon / Reddit
      </button>
    );
  const [type, source] = onglet.split("-");
  const fini = (r) => {
    setEtat(r?.message ?? "✓ Ajouté.");
    if (compact) setTimeout(() => (setOuvert(false), setEtat(null)), 2500);
    if (onFermer) setTimeout(onFermer, 2500);
  };
  async function ok() {
    if (type === "images") {
      if (!fichiers.length) return setEtat("⚠ Choisis ou colle d'abord une image.");
      setBusy(true);
      const r = await onImages(fichiers).catch((e) => ({ erreur: e.message }));
      setBusy(false);
      if (r?.erreur) return setEtat(`⚠ ${r.erreur}`);
      setFichiers([]);
      return fini(r);
    }
    if (!texte.trim()) return setEtat("⚠ Colle d'abord le texte.");
    const envoi = onglet === "avis-Amazon" && etoiles ? marquerEtoiles(texte, etoiles) : texte;
    if (envoi.length > MAX_FICHIER) return setEtat(`⚠ Texte trop long (${envoi.length.toLocaleString("fr-CA")} caractères, ${MAX_FICHIER.toLocaleString("fr-CA")} au plus) : colle-le en deux fois.`);
    setBusy(true);
    const r = await onColler({ source, type, texte: envoi });
    setBusy(false);
    if (r?.erreur) return setEtat(`⚠ ${r.erreur}`);
    setTexte("");
    setEtoiles(0);
    fini(r);
  }
  const ajouterFichiers = (l) => {
    const imgs = [...(l ?? [])].filter((f) => /^image\/(png|jpe?g|webp|gif)$/.test(f.type));
    if (imgs.length) (setFichiers((f) => [...f, ...imgs].slice(0, 20)), setEtat(null));
  };
  return (
    <div className="rg-coller" onPaste={(e) => type === "images" && ajouterFichiers(e.clipboardData?.files)}>
      <div className="rg-coller__bar">
        <span className="rg-coller__src" role="group" aria-label="Type de contenu">
          {onglets.map(([k, l]) => (
            <button key={k} type="button" className={onglet === k ? "is-on" : ""} onClick={() => (setOnglet(k), setEtat(null))}>
              {l}
            </button>
          ))}
        </span>
        {importer}
      </div>
      {onglet === "avis-Amazon" && (
        <div className="rg-coller__bar">
          <span className="cat-muted">Note de ces avis :</span>
          <span className="rg-coller__src" role="group" aria-label="Note des avis collés">
            {[0, 5, 4, 3, 2, 1].map((n) => (
              <button key={n} type="button" className={etoiles === n ? "is-on" : ""} aria-pressed={etoiles === n} onClick={() => setEtoiles(n)}>
                {n ? `${n} ★` : "Mélangées"}
              </button>
            ))}
          </span>
        </div>
      )}
      {type === "images" ? (
        <div className="rg-coller__images" tabIndex={0} onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), ajouterFichiers(e.dataTransfer?.files))}>
          <span className="cat-muted">Glisse des images ici, colle-les (Ctrl + V après « Copier l'image » sur Amazon), ou </span>
          <label className="cat-link">
            choisis des fichiers
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={(e) => (ajouterFichiers(e.target.files), (e.target.value = ""))} />
          </label>
          {fichiers.length > 0 && (
            <span className="rg-coller__vignettes">
              {fichiers.map((f, i) => (
                <span key={i}>
                  <img src={URL.createObjectURL(f)} alt="" />
                  <button type="button" className="rg__suppr" aria-label="Enlever" onClick={() => setFichiers((l) => l.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </span>
              ))}
            </span>
          )}
        </div>
      ) : (
        <textarea rows={5} value={texte} onChange={(e) => (setTexte(e.target.value), setEtat(null))} placeholder={onglets.find(([k]) => k === onglet)?.[2]} aria-label="Texte collé" />
      )}
      <span className="rg-coller__btns">
        <button type="button" className="cat-btn" disabled={busy} onClick={ok}>
          {busy ? "…" : type === "images" ? `Ajouter ${fichiers.length || ""} image(s)` : "Ajouter"}
        </button>
        {(compact || onFermer) && (
          <button type="button" className="cat-link" onClick={() => (onFermer ? onFermer() : (setOuvert(false), setEtat(null)))}>
            Fermer
          </button>
        )}
        {etat && <span className={etat.startsWith("⚠") ? "rg__err" : "rg__ok"}>{etat}</span>}
      </span>
    </div>
  );
}

// auto (2026-12-01) : « envoie vers produits sauvegardés » tapé dans la
// discussion → l'aperçu à cocher s'ouvre tout seul sur la dernière réponse.
export function RangerReponse({ texte, agent, candidat, auto = false, onFait = null }) {
  const [mode, setMode] = useState(null);
  const [items, setItems] = useState(null);
  const [coches, setCoches] = useState([]);
  const [etat, setEtat] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (auto) extraire("sauves");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  async function extraire(m) {
    if (busy) return;
    setBusy(true);
    setMode(m);
    setItems(null);
    setEtat("Rangement de la réponse…");
    // « sauves » : mêmes produits que pour la grille, rangés dans « Produits à lancer ».
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "extraire", mode: m === "sauves" ? "produits" : m, texte, id: candidat?.id }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setEtat(`⚠ ${b?.error ?? "Échec"}`);
    // Conversation sur un produit : ce produit lui-même est proposé en premier.
    const liste = m === "sauves" && candidat ? [{ nom: candidat.nom, notes: "Le produit de cette discussion", lui: true }, ...b.items] : b.items;
    setItems(liste);
    setCoches(m === "sauves" && candidat ? [0] : []);
    setEtat(liste.length ? null : m === "produits" || m === "sauves" ? "Aucun produit précis dans cette réponse." : "Rien d'utilisable sur ce produit dans cette réponse.");
  }
  async function valider() {
    if (busy) return;
    setBusy(true);
    const choisis = items.filter((_, i) => coches.includes(i));
    if (mode === "sauves") {
      let n = 0;
      const deja = [];
      for (const x of choisis) {
        const r = await fetch("/api/candidats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            x.lui
              ? { action: "sauver", produit: { nom: candidat.nom, image: candidat.image, lien: candidat.lien, verdict: candidat.verdict, mesures: candidat.mesures, notes: candidat.notes }, source: { type: "grille", candidat: candidat.id, agent } }
              : { action: "sauver", produit: { nom: x.nom, notes: x.notes }, source: { type: "agent", agent } },
          ),
        }).catch(() => null);
        const b = await r?.json().catch(() => null);
        if (r?.ok && !b?.ou) n++;
        else if (b?.ou) deja.push(`« ${b.nom} » (${b.ou})`);
      }
      setBusy(false);
      setItems(null);
      return setEtat(`✓ ${n} produit(s) envoyé(s) vers 📁 Produits à lancer.${deja.length ? ` Déjà présents : ${deja.join(", ")}.` : ""}`);
    }
    const corps = mode === "produits" ? { action: "ajouterProduits", items: choisis, agent } : { action: "ajouts", id: candidat.id, items: choisis, agent };
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setEtat(`⚠ ${b?.error ?? "Échec"}`);
    setItems(null);
    onFait?.();
    setEtat(mode === "produits" ? `✓ ${b.n} produit(s) ajouté(s) dans « Produits en attente ».${b.dejaLa?.length ? ` Déjà présents : ${b.dejaLa.map((d) => `« ${d.nom} » (${d.ou})`).join(", ")}.` : ""}` : b.projet ? `✓ ${b.n} info(s) ajoutée(s) à la cellule de « ${candidat.nom} » et au projet ${b.projet} (notes de recherche + ${b.brouillons ?? 0} proposition(s) à accepter dans Fondations).` : `✓ ${b.n} info(s) ajoutée(s) à la cellule de « ${candidat.nom} ».`);
  }
  return (
    <div className="rg-ranger">
      {!items && (
        <span className="rg-ranger__btns">
          <button type="button" className="cat-link" disabled={busy} onClick={() => extraire("produits")} title="Les produits proposés dans cette réponse deviennent des cellules (≈ 1 centime ChatGPT)">
            Ajouter aux produits en attente
          </button>
          <button type="button" className="cat-link" disabled={busy} onClick={() => extraire("sauves")} title="Les produits de cette réponse (et le produit discuté) vont dans « Produits à lancer » ; aperçu à cocher (≈ 1 centime ChatGPT). Tu peux aussi écrire « envoie vers produits sauvegardés ».">
            Produits à lancer
          </button>
          {candidat && (
            <button type="button" className="cat-link" disabled={busy} onClick={() => extraire("piste")} title={candidat.projet ? "Concurrents, prix, mots des clients, risques… rangés dans la cellule et ajoutés aux notes de recherche du projet (≈ 1 centime ChatGPT)" : "Concurrents, prix, mots des clients, risques… rangés dans la cellule de ce produit (≈ 1 centime ChatGPT)"}>
              Ajouter à cette piste
            </button>
          )}
        </span>
      )}
      {etat && <span className="cat-muted"> {etat}</span>}
      {items?.length > 0 && (
        <div className="rg-ranger__liste">
          {items.length > 1 && (
            <span className="rg-ranger__tout">
              <button type="button" className="cat-link" onClick={() => setCoches(coches.length === items.length ? [] : items.map((_, i) => i))}>
                {coches.length === items.length ? "Tout décocher" : `Tout cocher (${items.length})`}
              </button>
            </span>
          )}
          {items.map((x, i) => (
            <label key={i}>
              <input type="checkbox" checked={coches.includes(i)} onChange={() => setCoches((c) => (c.includes(i) ? c.filter((y) => y !== i) : [...c, i]))} />
              {mode === "produits" || mode === "sauves" ? (
                <span>
                  <b>{x.nom}</b> {x.notes && <span className="cat-muted">· {x.notes}</span>}
                </span>
              ) : (
                <span>
                  <small>{x.rubrique}</small> {x.texte} <span className="cat-muted">[{x.source}]</span>
                </span>
              )}
            </label>
          ))}
          <span>
            <button type="button" className="cat-btn" disabled={!coches.length || busy} onClick={valider}>
              {mode === "sauves" ? "Envoyer vers Produits à lancer" : "Ajouter"} ({coches.length})
            </button>{" "}
            <button type="button" className="cat-link" onClick={() => (setItems(null), setEtat(null))}>
              Annuler
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

// Contenus collés (Amazon, Reddit) et images Amazon d'un produit de la grille : bloc partagé
// par la fiche de la grille et celle de « Produits à lancer » (2026-12-08).
// pleine (2026-12-12) : dans sa propre partie de la fiche, la zone de collage est ouverte.
export function ContenusColles({ c, action, recharger, pleine = false, sid = null, avantAvis = null }) {
  const [tour, setTour] = useState(0);
  // Classement par l'IA des seuls contenus collés ou importés de la fiche.
  const classer = async (ids) => {
    const r = await fetch("/api/candidats/infos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ids, type: "collage" }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    return r?.ok ? {} : { erreur: b?.error ?? "Le classement n'a pas démarré." };
  };
  const date = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");
  // Toute la liste se replie d'un clic (2026-12-13) ; repliée à l'ouverture, comme les autres volets.
  const nbDeja = (c.collages?.length ?? 0) + (c.imagesAmazon?.length ?? 0);
  const deja = (
    <>
    {(c.collages ?? []).map((x, i) => (
      <details key={i} className="rg__collage">
        <summary>
          <b>{x.type === "descriptif" ? (x.source === "Amazon" ? "Contenu Amazon" : `Descriptif ${x.source}`) : x.source === "Amazon" ? "Avis Amazon" : x.source}</b> · {date(x.le)} · {x.texte.length.toLocaleString("fr-FR")} car. — {x.texte.slice(0, 80)}…
          <button type="button" className="rg__suppr" aria-label="Retirer ce collage" title="Retirer ce collage de la fiche (déjà copié dans un projet, il y reste)" onClick={async (e) => (e.preventDefault(), (await action({ action: "retirerCollage", index: i, debut: x.texte.slice(0, 40) })) && recharger())}>
            ✕
          </button>
        </summary>
        <div className="rg__collagetxt">{x.texte}</div>
      </details>
    ))}
    {c.imagesAmazon?.length > 0 && (
      <div className="rg__imgsamazon">
        {c.imagesAmazon.map((x) => (
          <span key={x.url}>
            <a href={x.url} target="_blank" rel="noopener noreferrer">
              <img src={x.url} alt="Image Amazon" />
            </a>
            <button type="button" className="rg__suppr" aria-label="Retirer cette image" onClick={async () => (await action({ action: "retirerImage", url: x.url })) && recharger()}>
              ✕
            </button>
          </span>
        ))}
      </div>
    )}
    </>
  );
  return (
  <div className={pleine ? "fp-collages" : "rg__collages"}>
    {pleine ? (
      <>
        <SitesAmazon
          pages={c.pagesSites}
          onTirer={async (produit) => {
            const b = await action({ action: "sites", ...(produit ? { produit } : {}) }, true);
            if (!b || b.error) return { erreur: b?.error ?? "La recherche n'a pas abouti. Réessaie." };
            const soucis = b.erreurs?.length ? ` Pas pu lire : ${[...new Set(b.erreurs)].join(" ; ")}.` : "";
            if (!b.pages.length) return { vide: true, message: produit ? `Aucune page lisible sur « ${produit} ». Vérifie le nom et la marque, ou essaie un autre modèle.${soucis}` : `Aucune page sur ce produit dans ces sites. Essaie avec le nom d'un produit vendu sur Amazon, juste au-dessous.${soucis}` };
            const r = await classer({ cid: b.id ?? c.id, sid });
            recharger();
            setTour((n) => n + 1);
            const lu = `${b.pages.length} page${b.pages.length > 1 ? "s lues" : " lue"}.`;
            return { message: `${lu} ${r.erreur ? `Pas classé : ${r.erreur}` : "Le classement apparaît plus bas dans une à deux minutes."}${soucis}` };
          }}
          onRetirer={async (url) => (await action({ action: "retirerSite", url })) && recharger()}
        />
        {avantAvis}
        <AvisClasses cid={c.id} sid={sid} version={`${tour}-${c.collages?.length ?? 0}-${c.pagesSites?.length ?? 0}`} lancer={classer} />
        {!nbDeja && <h3>Déjà collé ou importé</h3>}
        {!nbDeja && <p className="fp-doux">Rien pour ce produit. Commence par 10 à 20 avis Amazon d'un concurrent, les bons et les mauvais.</p>}
      </>
    ) : (
      <>
    <b>Contenus collés (Amazon, Reddit)</b>{" "}
    <span className="cat-muted">Les agents n'ont pas accès à ces sites : ce que tu colles ici est lu par tous les agents qui étudient ce produit{c.lance ? ", et copié dans les Fondations de son projet" : ""}.</span>
      </>
    )}
    {!pleine && deja}
    {pleine && nbDeja > 0 && (
      <details className="fp-deja">
        <summary>
          <Icone nom="droite" />
          <h3>Déjà collé ou importé</h3> <span className="fp-doux">{nbDeja}</span>
        </summary>
        {deja}
      </details>
    )}
    <CollerAvis
      compact={!pleine}
      importer={
        pleine && (
          <ImporterFichier
            onAjouter={async (x, aClasser) => {
              const b = await action({ action: "coller", ...x }, true);
              if (!b || b.error) return { erreur: b?.error ?? "Échec de l'enregistrement." };
              const r = aClasser ? await classer({ cid: b.id ?? c.id, sid }) : {};
              recharger();
              setTour((n) => n + 1);
              if (r.erreur) return { message: `Ajouté à la fiche, mais pas classé : ${r.erreur}` };
              return { message: aClasser ? "Ajouté à la fiche. Le classement apparaît plus bas dans une à deux minutes." : "Ajouté à la fiche : les agents le liront." };
            }}
          />
        )
      }
      onImages={async (fichiers) => {
        const urls = [];
        for (const f of fichiers) urls.push(await televerser(`recherche-${c.id ?? "produit"}`.slice(0, 80), f));
        const b = await action({ action: "images", urls });
        if (!b) return { erreur: "Échec de l'enregistrement." };
        recharger();
        return { message: `✓ ${urls.length} image(s) ajoutée(s) à la fiche${c.lance ? " et aux médias du projet" : ""} : tu peux les joindre à un message dans le chat (bouton Images).` };
      }}
      onColler={async (x) => {
        const b = await action({ action: "coller", ...x });
        if (!b) return { erreur: "Échec de l'enregistrement." };
        recharger();
        return { message: b.projet ? `✓ Ajouté à la fiche et aux Fondations du projet ${b.projet}.` : "✓ Ajouté à la fiche : les agents le liront." };
      }}
    />
  </div>
  );
}
