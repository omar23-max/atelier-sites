// Page Recherche produits, lot 6 (2026-12-09) : menu par rubriques (PILOTER · EXPLORER ·
// ANALYSER · TRANSMETTRE), comme Projet, et trois vues de pilotage sans IA (0 $) :
// Vue d'ensemble, Décisions à relire, Passés en projet. Rien n'est retiré : les dossiers
// et les agents d'avant restent dans le menu.
import { useEffect, useState } from "react";
import { CoutsPanneau } from "./Couts.jsx";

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
      // Une source illisible : signalée, jamais affichée comme « 0 ».
      const manque = [!cand && "produits", !relire && "décisions à relire", !Array.isArray(valid) && "validations"].filter(Boolean);
      setT({
        manque,
        // Comme la grille : les écartés à part.
        grille: (cand?.candidats ?? []).filter((c) => !ailleurs.has(c.id) && !ecarte(c)).length,
        ecartes: (cand?.candidats ?? []).filter((c) => !ailleurs.has(c.id) && ecarte(c)).length,
        aValider: sauves.filter((x) => x.dossier === "whitelabeler" && !x.ecarte).length,
        aLancer: sauves.filter((x) => x.dossier !== "whitelabeler" && !x.ecarte && !x.projet).length,
        projets: sauves.filter((x) => x.projet),
        relire: relire?.relire ?? [],
        extraites: relire?.extraites ?? 0,
        validations: Array.isArray(valid) ? valid : [],
        recherches: cand?.enCours ?? [],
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
        <B id="__grille" titre="La grille des résultats des agents et de tes produits">Grille</B>
        <B id="__wl" titre="Produits trouvés par Whitelabeler, à trier : garder, écarter, passer à lancer">Whitelabeler à valider</B>
        <B id="__sauves" titre="Les produits gardés pour un lancement (avec leur fiche complète)">Produits à lancer</B>
        <B id="__projets" titre="Produits déjà envoyés dans un projet">Passés en projet</B>
      </div>
      <div className="rpm-groupe">
        <p className="rpm-groupe__titre">ANALYSER AVEC AGENTS IA</p>
        {omar.length > 0 && <p className="rpm-sous">Agents WinningHunter (payant)</p>}
        {omar.map((a) => (
          <B key={a.slug} id={a.slug} titre={`${a.titre} : ${a.accroche ?? ""}`}>
            {court(a.titre)}
          </B>
        ))}
        {wl.length > 0 && <p className="rpm-sous">Agents Whitelabeler (conversation)</p>}
        {wl.map((a) => (
          <B key={a.slug} id={a.slug} titre={`${a.titre} : ${a.accroche ?? ""}`}>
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
    ["__grille", t.grille, "Grille", `dans la grille${t.ecartes ? ` (+ ${t.ecartes} écartés)` : ""}`],
    ["__wl", t.aValider, "Whitelabeler à valider", "à trier : garder ou écarter"],
    ["__sauves", t.aLancer, "Produits à lancer", "gardés, pas encore en projet"],
    ["__projets", t.projets.length, "Passés en projet", "déjà envoyés dans un projet"],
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
        <p className="cat-muted">Les fiches dont la synthèse proposée par l'IA attend ta décision (accepter ou écarter chaque ligne). Les produits Whitelabeler à trier sont dans « Whitelabeler à valider ».</p>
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

export function PassesEnProjet() {
  const t = useTableau();
  if (!t) return <p className="cat-muted" style={{ padding: 20 }}>Chargement…</p>;
  if (t.manque.includes("produits")) return <p className="psf-msg" style={{ padding: 20 }}>⚠ Impossible de lire les produits : recharge la page.</p>;
  return (
    <div className="rpi">
      <header>
        <h2>Passés en projet</h2>
        <p className="cat-muted">Produits déjà envoyés dans un projet. Ils restent aussi dans « Produits à lancer » avec le lien vers leur projet (pas de second envoi possible) ; la fiche peut encore renvoyer de nouvelles infos au projet (« 4 · Passer au projet »).</p>
      </header>
      {!t.projets.length ? (
        <p className="cat-muted">Aucun produit envoyé dans un projet pour l'instant.</p>
      ) : (
        <ul className="rpi__liste">
          {t.projets.map((x) => (
            <li key={x.id}>
              {x.image ? <img src={x.image} alt="" /> : null}
              <span>
                <b>{x.nom}</b>
                <br />
                <small className="cat-muted">
                  projet « {x.projet} »{x.envoi?.le ? ` · envoyé le ${date(x.envoi.le)}` : ""}
                </small>
              </span>
              <a className="psf-lien" href={`/recherche.html?agent=__sauves&fiche=${encodeURIComponent(x.id)}`}>
                Fiche
              </a>
              <a className="psf-btn" href={`/catalogue.html#projet-${encodeURIComponent(x.projet)}`}>
                Ouvrir le projet ↗
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
