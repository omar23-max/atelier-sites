// « Angles et accroches » de la fiche (2026-12-12) : les passages des comptes rendus sur les
// pubs, angles, accroches et scripts, tels quels. Les données ne changent pas.
import { useEffect, useState } from "react";
import { Markdown } from "../mirror-pub-ui.jsx";
import { passagesAngles } from "./passages-angles.js";

const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");

export function AnglesFiche({ ids, version, nom }) {
  const [docs, setDocs] = useState([]);
  const cle = ids.filter(Boolean).join("|");
  useEffect(() => {
    let fini = false;
    (async () => {
      const l = [];
      for (const id of new Set(cle.split("|").filter(Boolean))) {
        const d = await fetch(`/api/candidats/rapports/${id}`).then((r) => r.json()).catch(() => ({}));
        for (const r of d.rapports ?? []) if (!/claude-fiche-/.test(r.fichier) && !l.some((x) => x.fichier === r.fichier)) l.push({ ...r, id });
      }
      const lus = await Promise.all(
        l.map(async (r) => {
          const t = await fetch(`/api/candidats/rapport/${r.id}/${encodeURIComponent(r.fichier)}`).then((x) => (x.ok ? x.text() : "")).catch(() => "");
          return { ...r, ...passagesAngles(t, r.fichier) };
        })
      );
      if (!fini) setDocs(lus.filter((x) => x.passages.length).sort((a, b) => b.entier - a.entier || String(b.le).localeCompare(String(a.le))));
    })();
    return () => {
      fini = true;
    };
  }, [cle, version]);
  if (!docs.length) return null;
  const gardes = docs.filter((d) => !d.ecarte);
  const ecartes = docs.filter((d) => d.ecarte);
  const ligne = (d, ouvert) => (
    <details key={d.fichier} className="psf-ang__doc" open={ouvert}>
      <summary>
        <b>{nom(d)}</b> <span className="psf-avis__date">{jour(d.le)} · {d.entier ? "recherche complète" : `${d.passages.length} passage${d.passages.length > 1 ? "s" : ""}`}</span>
      </summary>
      <div className="psf-rech psf-ang__texte">
        {d.passages.map((p, i) => (
          <Markdown key={i} text={p} liens />
        ))}
      </div>
    </details>
  );
  return (
    <section className="psf-carte psf-ang">
      <h3>Angles et accroches</h3>
      <p className="psf-avis__date">Recopiés mot pour mot des comptes rendus : pubs, angles, accroches et scripts. Chiffres = estimations des agents, à vérifier.</p>
      {gardes.map((d, i) => ligne(d, i === 0))}
      {ecartes.length > 0 && (
        <>
          <h4>Conseillé de chercher autre chose</h4>
          <p className="psf-avis__date">Ces comptes rendus déconseillent le produit qu'ils étudient (parfois un autre produit que celui de la fiche).</p>
          {ecartes.map((d) => ligne(d, false))}
        </>
      )}
    </section>
  );
}
