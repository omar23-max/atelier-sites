// Bloc « Angles » de la fiche (2026-12-12) : le seul endroit des angles venus des pubs.
// 1. angles mesurés (StatsPubs les dessine ici, dans « fente ») ; 2. recherches complètes de
// Claude, mot pour mot ; 3. « Décortiquer avec Claude ». Les passages des autres agents sont
// sous leur ligne, dans « Avis des agents ».
import { useEffect, useState } from "react";
import { Markdown } from "../mirror-pub-ui.jsx";
import { passagesAngles } from "./passages-angles.js";

const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");

// Passages « angles, pubs, scripts » de tous les comptes rendus du produit.
export function useAngles(ids, version) {
  const [docs, setDocs] = useState([]);
  const cle = ids.filter(Boolean).join("|");
  useEffect(() => {
    let fini = false;
    (async () => {
      const l = [];
      for (const id of new Set(cle.split("|").filter(Boolean))) {
        const d = await fetch(`/api/candidats/rapports/${id}`).then((r) => r.json()).catch(() => ({}));
        for (const r of d.rapports ?? []) if (!/claude-fiche-/.test(r.fichier) && !l.some((x) => x.fichier === r.fichier)) l.push({ ...r, candidat: id });
      }
      const lus = await Promise.all(
        l.map(async (r) => {
          const t = await fetch(`/api/candidats/rapport/${r.candidat}/${encodeURIComponent(r.fichier)}`).then((x) => (x.ok ? x.text() : "")).catch(() => "");
          return { ...r, texte: t, ...passagesAngles(t, r.fichier) };
        })
      );
      if (!fini) setDocs(lus.filter((x) => x.texte).sort((a, b) => String(b.le).localeCompare(String(a.le))));
    })();
    return () => {
      fini = true;
    };
  }, [cle, version]);
  return docs;
}

export function PassagesAngles({ passages }) {
  return (
    <div className="psf-rech psf-ang__texte">
      {passages.map((p, i) => (
        <Markdown key={i} text={p} liens />
      ))}
    </div>
  );
}

// outils(d) : liens de la ligne (télécharger, retirer) ; pied(d) : sous le texte ; children : « Décortiquer avec Claude ».
export function AnglesFiche({ docs, nom, setFente = null, outils, pied, children }) {
  const recherches = docs.filter((d) => d.entier);
  return (
    <section className="psf-carte psf-ang">
      <h3>Angles</h3>
      {setFente && (
        <>
          <h4>Mesurés dans les pubs : ceux qui durent</h4>
          <div className="psf-ang__mesures" ref={setFente} />
        </>
      )}
      {recherches.length > 0 && (
        <>
          <h4>Recherches de Claude : pourquoi ils marchent, scripts et accroches</h4>
          {recherches.map((d) => {
            const titres = [...d.texte.matchAll(/^## (.+)$/gm)].map((m) => m[1].replace(/[*_`]/g, ""));
            return (
              <details key={d.fichier} className="psf-ang__doc">
                <summary>
                  <b>{nom(d)}</b> <span className="psf-avis__date">{jour(d.le)} · recherche complète</span>
                  {titres.length > 0 && <span className="psf-ang__titres">{titres.slice(0, 9).join(" · ")}</span>}
                </summary>
                <div className="psf-ang__outils">{outils(d)}</div>
                <PassagesAngles passages={d.passages} />
                {pied(d)}
              </details>
            );
          })}
        </>
      )}
      {children}
    </section>
  );
}
