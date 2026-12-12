// Bloc « Angles » de la fiche (2026-12-12) : le seul endroit des angles venus des pubs.
// 1. angles mesurés (StatsPubs les dessine ici, dans « fente ») ; 2. recherches complètes de
// Claude, mot pour mot ; 3. « Décortiquer avec Claude ». Les passages des autres agents sont
// sous leur ligne, dans « Avis des agents ».
import { useEffect, useState } from "react";
import { Markdown } from "../mirror-pub-ui.jsx";
import { passagesAngles } from "./passages-angles.js";
import { Icone } from "./FicheParties.jsx";

const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");

// Titre écrit en tête du compte rendu (avec ses accents), plutôt que le nom du fichier : deux recherches
// sur la même marque portaient le même titre (2026-12-12). La date les distingue toujours.
const titreDoc = (d, nom) => {
  const t = /^#\s+(?:Claude\s*:\s*)?(.+)$/m.exec(String(d.texte ?? "").split("\n").slice(0, 5).join("\n"))?.[1]?.replace(/[*_`]/g, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : nom(d);
};

// Passages « angles, pubs, scripts » de tous les comptes rendus du produit.
export function useAngles(ids, version) {
  const [docs, setDocs] = useState([]);
  const cle = ids.filter(Boolean).join("|");
  useEffect(() => {
    let fini = false;
    (async () => {
      const l = [];
      let erreurs = 0;
      for (const id of new Set(cle.split("|").filter(Boolean))) {
        const d = await fetch(`/api/candidats/rapports/${id}`).then((r) => r.json()).catch(() => (erreurs++, {}));
        for (const r of d.rapports ?? []) if (!/claude-fiche-/.test(r.fichier) && !l.some((x) => x.fichier === r.fichier)) l.push({ ...r, candidat: id });
      }
      const lus = await Promise.all(
        l.map(async (r) => {
          const t = await fetch(`/api/candidats/rapport/${r.candidat}/${encodeURIComponent(r.fichier)}`).then((x) => (x.ok ? x.text() : Promise.reject(x.status))).catch(() => (erreurs++, ""));
          return { ...r, texte: t, ...passagesAngles(t, r.fichier) };
        })
      );
      if (!fini) setDocs(Object.assign(lus.filter((x) => x.texte).sort((a, b) => String(b.le).localeCompare(String(a.le))), { erreurs }));
    })();
    return () => {
      fini = true;
    };
  }, [cle, version]);
  return docs;
}

export function PassagesAngles({ passages }) {
  return (
    <div className="psf-rech fp-md fp-lecture">
      {passages.map((p, i) => (
        <Markdown key={i} text={p} liens />
      ))}
    </div>
  );
}

// Une recherche complète, une rubrique par volet (2026-12-12) : le texte reste mot pour mot.
function Rubriques({ texte }) {
  const morceaux = [{ titre: null, lignes: [] }];
  let code = false;
  for (const l of texte.split("\n")) {
    if (/^```/.test(l)) code = !code;
    const h = code ? null : /^## (.+)$/.exec(l);
    if (h) morceaux.push({ titre: h[1].replace(/[*_`]/g, ""), lignes: [] });
    else morceaux.at(-1).lignes.push(l);
  }
  return morceaux.map((m, i) => {
    const t = m.lignes.join("\n").trim();
    const corps = t ? (
      <div className="psf-rech fp-md">
        <Markdown text={t} liens />
      </div>
    ) : null;
    if (!m.titre) return corps && <div key={i}>{corps}</div>;
    return (
      <details key={i} className="fp-volet" open={/accroche/i.test(m.titre)}>
        <summary>
          <Icone nom="droite" />
          {m.titre}
        </summary>
        {corps}
      </details>
    );
  });
}

// outils(d) : liens du document (télécharger, retirer) ; pied(d) : sous le texte ; children : « Décortiquer avec Claude ».
export function AnglesFiche({ docs, nom, setFente, allerPubs, outils, pied, children }) {
  const recherches = docs.filter((d) => d.entier);
  return (
    <div className="psf-ang">
      {/* Variante : pas de relevé de pubs à elle, seulement les recherches. */}
      {setFente && (
        <>
          <h3>Mesurés dans les pubs : ceux qui durent</h3>
          <div className="fp-mesures" ref={setFente} />
          <p className="fp-doux fp-sans">
            Pas encore d'angles mesurés : il faut d'abord un relevé des pubs.{" "}
            <button type="button" className="fp-lien" onClick={allerPubs}>
              Aller aux pubs
            </button>
          </p>
        </>
      )}
      {recherches.map((d) => (
        <section key={d.fichier} className="fp-doc">
          <h3>
            {titreDoc(d, nom)} <span className="fp-doux fp-doc__date">{jour(d.le)}</span>
          </h3>
          <p className="fp-doc__info">
            <span className="fp-doux">Recherche complète de Claude, mot pour mot.</span> {outils(d)}
          </p>
          <Rubriques texte={d.passages.join("\n\n")} />
          {pied(d)}
        </section>
      ))}
      {children}
    </div>
  );
}
