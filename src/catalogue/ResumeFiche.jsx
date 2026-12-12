// Résumé en tête de fiche (2026-12-11) : ce qu'est le produit, à quoi il sert, ses
// caractéristiques, son site et ses concurrents. Texte proposé par ChatGPT à partir des
// sources de la fiche (page produit, relevé, contenus collés), à valider. Les concurrents
// relevés par WinningHunter (« Toutes les marques ») s'ajoutent sans IA.
import { useEffect, useState } from "react";
import { regrouperConcurrents } from "./concurrents.js";

const post = (body) => fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const domaine = (u) => {
  try {
    return new URL(/^https?:\/\//.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export function ResumeFiche({ x, cid = null, cites = [], ids = [], infos = [], derniereAnalyse = null, onChange }) {
  const cle = cid ? { cid } : { sid: x.id };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [marques, setMarques] = useState([]);
  const rs = x.resume;
  // Analyses retirées ou refaites depuis la rédaction : le texte reste affiché, mais signalé.
  const perime = rs && (rs.perime || (derniereAnalyse && String(derniereAnalyse) > String(rs.le)));
  const soi = domaine(x.lien || x.boutique);

  // Marques relevées par WinningHunter (fiche ou produit de la grille), sans IA.
  useEffect(() => {
    let fini = false;
    (async () => {
      const out = [];
      for (const id of ids.filter(Boolean)) {
        const d = await fetch(`/api/candidats/pubs/${encodeURIComponent(id)}`).then((r) => r.json()).catch(() => null);
        for (const k of ["mot-cle", "boutique"]) for (const m of d?.releves?.[k]?.releve?.marques ?? []) out.push({ nom: m.nom, site: m.domaine || "", pubs: m.pubs });
      }
      if (!fini) setMarques(out);
    })();
    return () => {
      fini = true;
    };
  }, [ids.join("|")]);

  const classes = cites.map((v) => ({ nom: v.nom, site: domaine(v.lien || ""), lien: v.lien || "", note: v.notes || "", source: `classé · ${v.agent || "agent"}` }));
  const concurrents = regrouperConcurrents([...classes, ...marques.map((m) => ({ ...m, source: "WinningHunter" })), ...(rs?.concurrents ?? [])], soi);
  const origine = (v) => (v.source === "WinningHunter" ? `${v.pubs ?? "?"} pubs (WinningHunter)` : v.source?.startsWith("classé") ? `Concurrent direct (${v.source.slice(9)})` : `cité : ${v.source || "sources"}`);

  async function rediger() {
    setBusy(true);
    setErr(null);
    const r = await post({ action: "resumer", ...cle }).catch(() => ({ error: "Réseau." }));
    setBusy(false);
    if (r.error) setErr(r.error);
    else onChange?.();
  }
  async function action(a) {
    await post({ action: a, ...cle });
    onChange?.();
  }

  return (
    <section className="psf-carte psf-resume">
      <h3>Résumé</h3>
      <dl className="psf-tableau psf-resume__faits">
        {(x.lien || x.boutique) && (
          <div>
            <dt>Site web</dt>
            <dd>
              <a href={x.lien || `https://${x.boutique}`} target="_blank" rel="noreferrer noopener">{soi || x.boutique}</a>
            </dd>
          </div>
        )}
        {x.prix && (
          <div>
            <dt>Prix</dt>
            <dd>{x.prix}</dd>
          </div>
        )}
        {infos.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {rs ? (
        <div className="psf-resume__texte">
          {perime && <p className="psf-resume__avis">⚠ Les analyses des agents ont changé depuis ce résumé : clique sur « Refaire le résumé » pour repartir des comptes rendus actuels.</p>}
          {!rs.valide && <p className="psf-resume__avis">Proposé par {rs.modele || "l'IA"} le {new Date(rs.le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} à partir de : {rs.sources?.join(", ") || "la fiche"}. Vérifie, puis valide.</p>}
          {rs.produit && (
            <p>
              <b>Le produit : </b>
              {rs.produit}
            </p>
          )}
          {rs.usage && (
            <p>
              <b>À quoi il sert : </b>
              {rs.usage}
            </p>
          )}
          {rs.caracteristiques?.length > 0 && (
            <>
              <b>Caractéristiques</b>
              <ul>
                {rs.caracteristiques.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : (
        <p className="psf-vide">Pas encore de résumé. ChatGPT peut le rédiger à partir de la page du produit, du relevé et des contenus Amazon collés (rien d'inventé : seulement ce que disent ces sources).</p>
      )}
      {concurrents.length > 0 && (
        <div className="psf-resume__conc">
          <b>Concurrents ({concurrents.length})</b>
          <ul>
            {concurrents.map((c, i) => (
              <li key={i}>
                {c.site ? (
                  <a href={c.lien || `https://${c.site}`} target="_blank" rel="noreferrer noopener">{c.nom || c.site}</a>
                ) : (
                  <b>{c.nom}</b>
                )}
                {c.site && c.nom && c.site !== c.nom ? <span className="psf-resume__dom"> · {c.site}</span> : null}
                <span className="psf-resume__dom"> · {[...new Set(c.avis.map(origine))].join(" · ")}</span>
                {c.autres.length > 0 && <span className="psf-resume__dom"> · aussi : {c.autres.join(", ")}</span>}
                {c.avis.filter((v) => v.note).map((v, j, l) => (
                  <div key={j} className="psf-resume__note">
                    {l.length > 1 && <b>{v.source.replace(/^classé · /, "")} : </b>}
                    {v.note}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="psf-resume__actions">
        <button type="button" className="psf-btn" disabled={busy} onClick={rediger}>
          {busy ? "ChatGPT rédige… (jusqu'à 1 min)" : rs ? "↻ Refaire le résumé" : "✨ Rédiger le résumé (ChatGPT)"}
        </button>
        {rs && !rs.valide && (
          <button type="button" className="psf-btn is-plein" onClick={() => action("resumeValider")}>
            ✓ Valider
          </button>
        )}
        {rs && (
          <button type="button" className="psf-lien" onClick={() => action("resumeEffacer")}>
            Effacer
          </button>
        )}
        {err && <span className="psf-resume__err">⚠ {err}</span>}
      </div>
    </section>
  );
}
