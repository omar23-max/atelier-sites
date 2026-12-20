// « Trouvé dans ta recherche » (2026-12-20) : au bas de chaque onglet du projet, ce que la fiche produit
// a trouvé sur ce sujet. En lecture : la source reste la fiche, rien n'est validé d'ici.
import { Markdown } from "../mirror-pub-ui.jsx";
import { trouveIci } from "../engine/recherche-lieux.js";

export const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");

export function ListeInfos({ l, bouton = null }) {
  return (
    <ul className="ar__l">
      {l.map((x, i) => (
        <li key={i}>
          <div>
            <p>{x.texte}</p>
            {x.extrait && <q>{x.extrait}</q>}
            {x.source && <small>{x.source}</small>}
            {x.aVerifier && <small className="ar__verif">Chiffre à vérifier dans la phrase d'origine</small>}
          </div>
          {bouton?.(x)}
        </li>
      ))}
    </ul>
  );
}
export function Volet({ v }) {
  return (
    <details>
      <summary>
        {v.nom}, par les agents <span>{v.l.length}</span>
      </summary>
      {v.l.map((a) => (
        <details key={a.fichier} className="ar__agent">
          <summary>
            {a.agent} <span>{jour(a.le)}{a.ancien ? ", analyse ancienne" : ""}</span>
          </summary>
          <div className="psf-rech"><Markdown text={a.texte} liens /></div>
        </details>
      ))}
    </details>
  );
}
export function Groupes({ r, bouton = null, ouvert = false }) {
  return (
    <>
      {r.infos.map((g) => (
        <details key={g.sous} open={ouvert}>
          <summary>{g.sous} <span>{g.l.length}</span></summary>
          <ListeInfos l={g.l} bouton={bouton} />
        </details>
      ))}
      {r.volets.map((v) => <Volet key={v.cle} v={v} />)}
    </>
  );
}
export function RechercheLieu({ project, lieu }) {
  const r = trouveIci(project, lieu);
  if (!r.nb) return null;
  return (
    <section className="cat-panel ar">
      <h3>Trouvé dans ta recherche</h3>
      <p className="cat-muted">Ce que la fiche produit dit sur ce sujet. C'est de la recherche sur des produits semblables, pas des faits prouvés sur le tien.</p>
      <Groupes r={r} />
    </section>
  );
}
