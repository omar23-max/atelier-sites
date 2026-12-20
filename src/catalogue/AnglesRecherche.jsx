// « Angles trouvés dans ta recherche » (2026-12-20), page « Angles & campagne » du projet : tout ce que
// la fiche produit a trouvé, en lecture. « Ajouter » le met dans les angles du projet, non coché.
import { Markdown } from "../mirror-pub-ui.jsx";
import { anglesRecherche, titrePromesse } from "../engine/angles-recherche.js";
import { trouveIci } from "../engine/recherche-lieux.js";
import { Groupes, jour } from "./RechercheLieu.jsx";

const s = (n) => (n > 1 ? "s" : "");

export function AnglesRecherche({ project, angles, onAjouter }) {
  const r = anglesRecherche(project);
  const nbDiff = r.pubs.reduce((n, t) => n + t.l.length, 0);
  // Le reste de cet onglet : angles à éviter, prompts, angles relevés par les agents dans les pubs.
  const tout = trouveIci(project, "angles/angles");
  const reste = { infos: tout.infos.filter((g) => g.sous !== "Angles proposés"), volets: tout.volets.filter((v) => v.cle !== "angles") };
  if (!tout.nb && !r.nbPubs) return null;
  const la = new Set(angles.map((a) => a.recherche).filter(Boolean));
  const bouton = (cle, a) =>
    la.has(cle) ? <span className="ar__fait">✓ Dans tes angles</span> : <button type="button" className="cat-link" onClick={() => onAjouter({ ...a, recherche: cle })}>Ajouter à mes angles</button>;
  const idee = (x, i) => (
    <li key={i}>
      <div>
        <p>{x.texte}</p>
        {x.extrait && <q>{x.extrait}</q>}
        {x.source && <small>{x.source}</small>}
      </div>
      {bouton(x.texte, titrePromesse(x.texte))}
    </li>
  );
  return (
    <section className="cat-panel ar">
      <h3>Angles trouvés dans ta recherche</h3>
      <p className="cat-muted">Tout ce que la fiche produit a trouvé. « Préparer les angles » les lit ; toi, tu ajoutes ceux que tu veux à ta liste. Ce sont des idées, pas des preuves pour ton produit.</p>
      {r.avis.length > 0 && (
        <details open>
          <summary>Tirés des avis et des sites <span>{r.avis.length}</span></summary>
          <ul className="ar__l">{r.avis.map(idee)}</ul>
        </details>
      )}
      {(r.agents.length > 0 || r.isoles.length > 0) && (
        <details>
          <summary>Proposés par les agents <span>{r.agents.length + r.isoles.length}</span></summary>
          {r.agents.map((a) => (
            <details key={a.fichier} className="ar__agent">
              <summary>{a.agent} <span>{jour(a.le)}{a.ancien ? ", analyse ancienne" : ""}</span></summary>
              <div className="psf-rech"><Markdown text={a.texte} liens /></div>
            </details>
          ))}
          {r.isoles.length > 0 && <><h4>En bref, classés par l'IA</h4><ul className="ar__l">{r.isoles.map(idee)}</ul></>}
        </details>
      )}
      {r.nbPubs > 0 && (
        <details>
          <summary>Vus dans les pubs des concurrents <span>{r.nbPubs} pub{s(r.nbPubs)}, {nbDiff} accroche{s(nbDiff)} différente{s(nbDiff)}</span></summary>
          {r.pubs.map((t) => (
            <div key={t.type}>
              <h4>{t.type}</h4>
              <ul className="ar__l">
                {t.l.map((p, i) => (
                  <li key={i}>
                    <div>
                      <p>{p.angle}</p>
                      {p.accroche && <q>{p.accroche}</q>}
                      <small>{p.tiktok ? "TikTok" : "Meta"} · {p.n} pub{s(p.n)}{p.jours ? ` · ${p.jours} j` : ""}</small>
                    </div>
                    {bouton(p.angle, { titre: titrePromesse(p.angle).titre, promesse: p.angle })}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </details>
      )}
      <Groupes r={reste} />
    </section>
  );
}
