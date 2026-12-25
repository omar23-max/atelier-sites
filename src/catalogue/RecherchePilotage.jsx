// Page Recherche produits, lot 6 (2026-12-09) : menu par rubriques (PILOTER · EXPLORER ·
// ANALYSER · TRANSMETTRE), comme Projet, et trois vues de pilotage sans IA (0 $) :
// Vue d'ensemble, Décisions à relire, Passés en projet. Rien n'est retiré : les dossiers
// et les agents d'avant restent dans le menu.
import { useEffect, useState } from "react";
import { AideOrdre, ChoixPremier, MettreEnPremier, ranger, useOrdre } from "./OrdreProduits.jsx";
import { CoutsPanneau } from "./Couts.jsx";
import { FicheSeule } from "./ProduitsSauvegardes.jsx";

const date = (s) => (s ? new Date(s).toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) : "");
const ecarte = (c) => c.statut === "écarté" || (!c.dernierAvis && c.verdict === "écarté"); // même règle que RechercheGrille
const lireJson = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// Compteurs partagés (menu + vue d'ensemble), relus toutes les 60 s.
function useTableau() {
  const [t, setT] = useState(null);
  useEffect(() => {
    let off = false;
    const charger = async () => {
      const [cand, relire, valid] = await Promise.all([lireJson("/api/candidats"), lireJson("/api/candidats/infos/tableau"), lireJson("/api/agents/validation")]);
      if (off) return;
      const sauves = cand?.sauvegardes ?? [];
      const ailleurs = new Set(sauves.map((x) => x.source?.candidat).filter(Boolean));
      const lancerIds = new Set(sauves.filter((x) => !x.dossier).map((x) => x.source?.candidat).filter(Boolean));
      // Une source illisible : signalée, jamais affichée comme « 0 ».
      const manque = [!cand && "produits", !relire && "décisions à relire", !Array.isArray(valid) && "validations"].filter(Boolean);
      setT({
        manque,
        ordres: cand?.ordres ?? {},
        // Comme la grille : les écartés à part.
        attente: (cand?.candidats ?? []).filter((c) => !ailleurs.has(c.id) && !ecarte(c) && !c.lance).length + sauves.filter((x) => x.dossier === "whitelabeler" && !x.ecarte && !x.projet && !lancerIds.has(x.source?.candidat)).length,
        ecartes: (cand?.candidats ?? []).filter((c) => !ailleurs.has(c.id) && ecarte(c)).length + sauves.filter((x) => x.ecarte).length,
        aLancer: sauves.filter((x) => x.dossier !== "whitelabeler" && !x.ecarte && !x.projet).length,
        projets: [
          ...sauves.filter((x) => x.projet && !x.ecarte),
          ...(cand?.candidats ?? []).filter((c) => c.lance && !ailleurs.has(c.id) && !ecarte(c)).map((c) => ({ id: c.id, nom: c.nom, image: c.image, projet: c.lance, case: true })),
        ],
        relire: relire?.relire ?? [],
        extraites: relire?.extraites ?? 0,
        validations: Array.isArray(valid) ? valid : [],
        recherches: cand?.enCours ?? [],
        groupes: [...new Set(sauves.filter((x) => !x.ecarte).map((x) => x.groupe).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")),
      });
    };
    charger();
    const i = setInterval(charger, 60000);
    return () => {
      off = true;
      clearInterval(i);
    };
  }, []);
  return t;
}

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

export function MenuRecherche({ cur, agents, onPick }) {
  const t = useTableau();
  const enCours = (t?.validations ?? []).filter((v) => v.statut !== "terminée").length;
  const B = ({ id, children, n = 0, titre }) => (
    <button type="button" className={`rpm-btn${cur === id ? " is-on" : ""}`} onClick={() => onPick(id)} title={titre}>
      <span>{children}</span>
      {n > 0 && <i>{n}</i>}
    </button>
  );
  const court = (s = "") => s.replace(/^Omar[-_ ]?W(?:hunter|inninghunter)[_ -]*/i, "").replace(/^Whitelabeler\s+/i, "") || s;
  const omar = agents.filter((a) => a.omar);
  // À quoi sert l'agent (au survol) et « en cours » : repris des cartes retirées de la grille (2026-12-24).
  const aide = (a) => `${a.titre} : ${UTILITE[a.slug] ?? a.accroche ?? ""}`;
  const tourne = (a) => ((t?.recherches ?? []).some((e) => e.agent === a.slug) ? " ⏳" : "");
  const wl = agents.filter((a) => !a.omar);
  return (
    <>
      <div className="rpm-groupe">
        <p className="rpm-groupe__titre">PILOTER</p>
        <B id="__vue" n={enCours} titre="Compteurs, validations en cours, dépenses de la recherche">Vue d'ensemble</B>
        <B id="__relire" n={t?.relire.length ?? 0} titre="Fiches dont la synthèse proposée par l'IA attend ta relecture">Décisions à relire</B>
      </div>
      <div className="rpm-groupe">
        <p className="rpm-groupe__titre">EXPLORER</p>
        <B id="__grille" titre="Tes propositions, les trouvailles des agents et les produits Whitelabeler, à trier">Produits en attente de validation</B>
        <B id="__sauves" titre="Les produits gardés pour un lancement (avec leur fiche complète)">Produits à lancer</B>
        <B id="__ecartes" titre="Produits mis de côté, pas supprimés : tu peux les remettre">Produits écartés</B>
        <B id="__projets" titre="Produits déjà envoyés dans un projet">Produits passés en projet</B>
      </div>
      <div className="rpm-groupe">
        <p className="rpm-groupe__titre">ANALYSER AVEC AGENTS IA</p>
        {omar.length > 0 && <p className="rpm-sous">Agents WinningHunter (payant)</p>}
        {omar.map((a) => (
          <B key={a.slug} id={a.slug} titre={aide(a)}>
            {court(a.titre)}{tourne(a)}
          </B>
        ))}
        {wl.length > 0 && <p className="rpm-sous">Agents Whitelabeler (conversation)</p>}
        {wl.map((a) => (
          <B key={a.slug} id={a.slug} titre={aide(a)}>
            {court(a.titre)}
          </B>
        ))}
      </div>
    </>
  );
}

export function VueEnsembleRecherche({ onPick }) {
  const t = useTableau();
  if (!t) return <p className="cat-muted" style={{ padding: 20 }}>Chargement…</p>;
  const enCours = t.validations.filter((v) => v.statut !== "terminée");
  const tuiles = [
    ["__grille", t.attente, "Produits en attente de validation", "à trier : garder ou écarter"],
    ["__sauves", t.aLancer, "Produits à lancer", "gardés, pas encore en projet"],
    ["__ecartes", t.ecartes, "Produits écartés", "mis de côté, pas supprimés"],
    ["__projets", t.projets.length, "Produits passés en projet", "déjà envoyés dans un projet"],
  ];
  return (
    <div className="rpi">
      <header>
        <h2>Vue d'ensemble</h2>
        <p className="cat-muted">Où en est la recherche, sans appel IA. Un clic sur un compteur ouvre la liste.</p>
      </header>
      {t.manque.length > 0 && <p className="psf-msg">⚠ Impossible de lire : {t.manque.join(", ")}. Les chiffres concernés peuvent être faux : recharge la page.</p>}
      <div className="rpi__tuiles">
        {tuiles.map(([id, n, titre, sous]) => (
          <button key={id} type="button" className="rpi__tuile" onClick={() => onPick(id)}>
            <b>{n}</b>
            {titre}
            <br />
            <small className="cat-muted">{sous}</small>
          </button>
        ))}
      </div>
      <section className="psf-carte">
        <h3>Décisions à relire</h3>
        {t.relire.length ? (
          <p>
            {t.relire.length} fiche(s) ont une synthèse proposée qui attend ta relecture.{" "}
            <button type="button" className="psf-btn is-primaire" onClick={() => onPick("__relire")}>
              Les relire
            </button>
          </p>
        ) : (
          <p className="cat-muted">Rien à relire. {t.extraites} fiche(s) ont des informations classées.</p>
        )}
      </section>
      <section className="psf-carte">
        <h3>En cours</h3>
        {!enCours.length && !t.recherches.length && <p className="cat-muted">Aucune validation d'agents ni recherche en cours.</p>}
        <ul className="rpi__liste">
          {enCours.map((v) => (
            <li key={v.candidat}>
              <span>
                Validation par les agents : <b>{v.nom ?? v.candidat}</b>
              </span>
              <small className="cat-muted">
                {v.faits ?? 0}/{v.total ?? "?"} · depuis le {date(v.le)}
              </small>
            </li>
          ))}
          {t.recherches.map((r, i) => (
            <li key={i}>
              <span>Recherche d'agent : {r.agent ?? "?"}</span>
            </li>
          ))}
        </ul>
        {t.validations.filter((v) => v.statut === "terminée").length > 0 && (
          <p className="cat-muted">
            Dernières validations terminées :{" "}
            {t.validations
              .filter((v) => v.statut === "terminée")
              .slice(0, 4)
              .map((v) => `${v.nom ?? v.candidat} (${date(v.fin ?? v.le)})`)
              .join(" · ")}
          </p>
        )}
      </section>
      <section className="psf-carte">
        <CoutsPanneau cle="recherche" titre="Dépenses IA de la recherche (agents WinningHunter)" compact />
        <p className="cat-muted">Les dépenses propres à un produit (validation, informations classées, synthèse) sont dans sa fiche.</p>
      </section>
    </div>
  );
}

export function DecisionsRelire() {
  const t = useTableau();
  if (!t) return <p className="cat-muted" style={{ padding: 20 }}>Chargement…</p>;
  if (t.manque.includes("décisions à relire")) return <p className="psf-msg" style={{ padding: 20 }}>⚠ Impossible de lire les fiches à relire : recharge la page.</p>;
  const ouvrir = (x) => {
    try {
      localStorage.setItem("atl-fiche-onglet", "infos");
    } catch {}
    location.href = x.sid ? `/recherche.html?agent=__sauves&fiche=${encodeURIComponent(x.sid)}&infos=relire` : `/recherche.html?agent=__grille&produit=${encodeURIComponent(x.cid ?? x.id)}&infos=relire`;
  };
  return (
    <div className="rpi">
      <header>
        <h2>Décisions à relire</h2>
        <p className="cat-muted">Les fiches dont la synthèse proposée par l'IA attend ta décision (accepter ou écarter chaque ligne). Les produits à trier sont dans « Produits en attente de validation ».</p>
      </header>
      {!t.relire.length ? (
        <p className="cat-muted">Rien à relire pour l'instant.</p>
      ) : (
        <ul className="rpi__liste">
          {t.relire.map((x) => (
            <li key={x.id}>
              <span>
                <b>{x.nom}</b>
                <br />
                <small className="cat-muted">
                  {x.n} proposition(s) · proposées le {date(x.le)}
                  {x.sid ? " · Produits à lancer" : " · grille"}
                </small>
              </span>
              <button type="button" className="psf-btn is-primaire" onClick={() => ouvrir(x)}>
                Relire
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PassesEnProjet({ onDiscuter = null, agentsChat = [], onGrille = null }) {
  const t = useTableau();
  // Fiche ouverte ici même, gardée dans l'adresse : la fermer ramène à cette liste (2026-12-16).
  const [ouvert, setOuvert] = useState(() => new URLSearchParams(location.search).get("fiche"));
  const ouvrir = (id) => {
    const u = new URL(location.href);
    for (const k of ["fiche", "partie", "infos"]) u.searchParams.delete(k);
    if (id) u.searchParams.set("fiche", id);
    history.replaceState(history.state, "", u.href);
    setOuvert(id);
  };
  const ordre = useOrdre("projets", ["recent", "ancien", "nom", "perso"], "recent", t?.ordres);
  // Ranger la fiche dans un dossier de « Produits à lancer » : elle reste ici, le dossier la montre en plus.
  const [grp, setGrp] = useState({});
  const ranger1 = async (x, g) => {
    if (g === "__nouveau") {
      g = (window.prompt("Nom du nouveau dossier (ex. Boutique Tiltfold) :") ?? "").trim();
      if (!g) return;
    }
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "modifierSauve", sid: x.id, groupe: g }) }).then((q) => q.json()).catch(() => null);
    if (!r || r.erreur) return window.alert(`Le dossier n'a pas été enregistré${r?.erreur ? ` : ${r.erreur}` : ""}.`);
    setGrp((m) => ({ ...m, [x.id]: g }));
  };
  const tousGroupes = [...new Set([...(t?.groupes ?? []), ...Object.values(grp).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "fr"));
  const trier = (l, choix) => {
    const le = (x) => Date.parse(x.envoi?.le ?? x.le ?? "") || 0;
    const r = [...l].sort(choix === "nom" ? (a, b) => a.nom.localeCompare(b.nom, "fr") : choix === "ancien" ? (a, b) => le(a) - le(b) : (a, b) => le(b) - le(a));
    return choix === "perso" ? ranger(r, ordre.ids) : r;
  };
  if (!t) return <p className="cat-muted" style={{ padding: 20 }}>Chargement…</p>;
  if (t.manque.includes("produits")) return <p className="psf-msg" style={{ padding: 20 }}>⚠ Impossible de lire les produits : recharge la page.</p>;
  return (
    <div className="rpi">
      <header>
        <h2>Produits passés en projet</h2>
        <p className="cat-muted">Produits déjà envoyés dans un projet. Leur fiche reste ouverte : elle peut encore envoyer de nouvelles infos au projet.</p>
      </header>
      {!t.projets.length ? (
        <p className="cat-muted">Aucun produit envoyé dans un projet pour l'instant.</p>
      ) : (
        <>
        {t.projets.length > 1 && (
          <div className="rpi__tri">
            <AideOrdre o={ordre} />
            <ChoixPremier o={ordre} />
          </div>
        )}
        <ul className="rpi__projets">
          {trier(t.projets, ordre.premier).map((x) => (
            <li key={x.id} {...ordre.glisser(trier(t.projets, ordre.premier), x.id)}>
              <span className="rpi__photo">{x.image ? <img src={x.image} alt="" draggable={false} /> : "📦"}</span>
              <div className="rpi__nom">
                <b>{x.nom}</b>
                <small>
                  {[x.prix && `Prix vu : ${x.prix}`, x.envoi?.le && `Envoyé en projet le ${date(x.envoi.le)}`].filter(Boolean).join(" · ") || "Envoyé en projet"}
                </small>
              </div>
              <div className="rpi__actions">
                {x.case ? (
                  <a className="psf-btn" href={`/recherche.html?agent=__grille&produit=${encodeURIComponent(x.id)}`}>Voir la fiche</a>
                ) : (
                  <button type="button" className="psf-btn" onClick={() => ouvrir(x.id)}>Voir la fiche</button>
                )}
                {!x.case && (
                  <select className="rpi__dossier" value={grp[x.id] ?? x.groupe ?? ""} onChange={(e) => ranger1(x, e.target.value)} aria-label={`Dossier de « ${x.nom} »`} title="Dossier de « Produits à lancer » où la fiche apparaît aussi">
                    <option value="">{(grp[x.id] ?? x.groupe) ? "Sortir du dossier" : "Ranger dans un dossier…"}</option>
                    {tousGroupes.map((g) => (
                      <option key={g} value={g}>📁 {g}</option>
                    ))}
                    <option value="__nouveau">+ Nouveau dossier…</option>
                  </select>
                )}
                <a className="psf-btn is-primaire" href={`/catalogue.html#projet-${encodeURIComponent(x.projet)}`}>Ouvrir le projet</a>
                {t.projets.length > 1 && <MettreEnPremier nom={x.nom} faire={() => ordre.placer(trier(t.projets, ordre.premier), x.id)} />}
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
      {ouvert && <FicheSeule id={ouvert} onFermer={() => ouvrir(null)} onDiscuter={onDiscuter} agentsChat={agentsChat} onGrille={onGrille} />}
    </div>
  );
}
