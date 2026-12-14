// Résumé en tête de fiche (2026-12-11) : ce qu'est le produit, à quoi il sert, ses
// caractéristiques, son site et ses concurrents. Texte proposé par ChatGPT à partir des
// sources de la fiche (page produit, relevé, contenus collés), à valider. Les concurrents
// relevés par WinningHunter (« Toutes les marques ») s'ajoutent sans IA.
import { useEffect, useState } from "react";
import { concurrentsAmazon, estRetire, regrouperConcurrents, vuSurAmazon } from "./concurrents.js";

const post = (body) => fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const domaine = (u) => {
  try {
    return new URL(/^https?:\/\//.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export function ResumeFiche({ x, cid = null, infos = [], derniereAnalyse = null, onChange }) {
  const cle = cid ? { cid } : { sid: x.id };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const rs = x.resume;
  // Analyses retirées ou refaites depuis la rédaction : le texte reste affiché, mais signalé.
  const perime = rs && (rs.perime || (derniereAnalyse && String(derniereAnalyse) > String(rs.le)));
  const soi = domaine(x.lien || x.boutique);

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
    <div className="psf-resume">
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
          {perime && <p className="psf-resume__avis">Les analyses des agents ont changé depuis ce résumé : clique sur « Refaire le résumé » pour repartir des comptes rendus actuels.</p>}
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
          {rs.avatars?.length > 0 ? (
            <>
              <b>Avatars (les clients types)</b>
              <ul>
                {rs.avatars.map((a, i) => (
                  <li key={i}>
                    <b>{a.nom}</b>
                    {a.detail && ` : ${a.detail}`} <span className="fp-doux">(d'après : {a.source})</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>
              <b>Avatars : </b>
              <span className="fp-doux">{rs.avatars ? "aucun client type décrit dans les sources." : "pas encore dans ce résumé. Clique sur « Refaire le résumé » pour les ajouter."}</span>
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
      <div className="psf-resume__actions">
        <button type="button" className="psf-btn" disabled={busy} onClick={rediger}>
          {busy ? "ChatGPT rédige… (jusqu'à 1 min)" : rs ? "Refaire le résumé" : "Rédiger le résumé (ChatGPT)"}
        </button>
        {rs && !rs.valide && (
          <button type="button" className="psf-btn is-plein" disabled={busy} onClick={() => action("resumeValider")}>
            Valider le résumé
          </button>
        )}
        {rs && (
          <button type="button" className="psf-lien" disabled={busy} onClick={() => action("resumeEffacer")}>
            Effacer
          </button>
        )}
        {err && <span className="psf-resume__err" role="alert">{err}</span>}
      </div>
    </div>
  );
}

// Places de marché et réseaux : pas la boutique d'une marque.
const PLACES = /(^|\.)(amazon\.[a-z.]+|ebay\.[a-z.]+|etsy\.com|walmart\.(com|ca)|aliexpress\.[a-z.]+|alibaba\.com|temu\.com|facebook\.com|instagram\.com|tiktok\.com|youtube\.com|reddit\.com|google\.[a-z.]+|myshopify\.com)$/;

// Concurrents (2026-12-12) : une ligne par marque, avec toutes les remarques et leurs sources.
export function ConcurrentsFiche({ x, cle, infosDe, cites = [], ids = [], version = "", onNb, onListe, onChange }) {
  const [voirRetires, setVoirRetires] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [info, setInfo] = useState(null); // { texte, err }
  const [marques, setMarques] = useState([]);
  const [relevees, setRelevees] = useState([]); // boutiques dont les pubs ont été relevées
  const [amazon, setAmazon] = useState([]);
  const [seulAmazon, setSeulAmazon] = useState(false);
  // Marques vues sur Amazon, tirées des informations classées de la fiche, sans IA (2026-12-13).
  const qInfos = new URLSearchParams(Object.entries(infosDe).filter(([, v]) => v)).toString();
  useEffect(() => {
    let fini = false;
    let t;
    const lire = () =>
      fetch(`/api/candidats/infos?${qInfos}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (fini || !d) return;
          setAmazon(concurrentsAmazon(d.infos, d.documents, x.nom));
          if (d.enCours) t = setTimeout(lire, 6000);
        })
        .catch(() => {});
    lire();
    return () => ((fini = true), clearTimeout(t));
  }, [qInfos, version]);
  const rs = x.resume;
  const soi = domaine(x.lien || x.boutique);
  // Marques relevées par WinningHunter (fiche ou produit de la grille), sans IA.
  useEffect(() => {
    let fini = false;
    (async () => {
      const out = [];
      const bout = [];
      for (const id of ids.filter(Boolean)) {
        const d = await fetch(`/api/candidats/pubs/${encodeURIComponent(id)}`).then((r) => r.json()).catch(() => null);
        for (const b of d?.releves?.boutiques ?? []) bout.push(b.releve.domaine);
        for (const k of ["mot-cle", "boutique"]) for (const m of d?.releves?.[k]?.releve?.marques ?? []) out.push({ nom: m.nom, site: m.domaine || "", pubs: m.pubs });
      }
      if (!fini) (setMarques(out), setRelevees(bout));
    })();
    return () => {
      fini = true;
    };
  }, [ids.join("|"), version]);

  const classes = cites.map((v) => ({ nom: v.nom, site: domaine(v.lien || ""), lien: v.lien || "", note: v.notes || "", source: `classé · ${v.agent || "agent"}` }));
  const concurrents = regrouperConcurrents([...classes, ...marques.map((m) => ({ ...m, source: "WinningHunter" })), ...(rs?.concurrents ?? []), ...amazon], soi);
  const origine = (v) => (v.source === "WinningHunter" ? "pubs (WinningHunter)" : v.source?.startsWith("classé") ? v.source.slice(9) : v.source || "résumé");
  const pubsDe = (c) => Math.max(0, ...c.avis.filter((v) => v.source === "WinningHunter").map((v) => v.pubs ?? 0));
  const notesDe = (c) => c.avis.filter((v) => v.note).length;
  const retires = x.concurrentsRetires ?? [];
  const ranges = concurrents.filter((c) => !estRetire(retires, c)).sort((a, b) => notesDe(b) - notesDe(a) || pubsDe(b) - pubsDe(a));
  const nbAmazon = ranges.filter(vuSurAmazon).length;
  const affiches = seulAmazon && nbAmazon ? ranges.filter(vuSurAmazon) : ranges;
  useEffect(() => {
    onNb?.(ranges.length);
  }, [ranges.length]);
  // Les mêmes concurrents, pour le menu de « Décortiquer avec Claude » (2026-12-12) : ceux dont
  // l'adresse est connue et qui ont leur propre boutique, puis les boutiques relevées non citées.
  const cite = (c) => c.avis.some((v) => v.source !== "WinningHunter"); // nommé par un agent, le résumé ou Amazon
  const menu = [];
  for (const c of [...ranges.filter((c) => c.sur).map((c) => ({ nom: c.nom || "", site: domaine(c.site || ""), pubs: pubsDe(c), cite: cite(c) })), ...relevees.filter((site) => !estRetire(retires, { site })).map((site) => ({ nom: "", site, pubs: 0 }))])
    if (c.site && c.site !== soi && !PLACES.test(c.site) && !menu.some((m) => m.site === c.site)) menu.push(c);
  for (const c of ranges) if (!c.sur && c.nom) menu.push({ nom: c.nom, site: "", pubs: 0, cite: cite(c) }); // adresse à écrire à la main
  const cleMenu = JSON.stringify(menu);
  useEffect(() => {
    onListe?.(menu);
  }, [cleMenu]);
  async function changer(action, c) {
    setOccupe(true);
    setInfo(null);
    const r = await post({ action, ...cle, noms: c.noms, site: c.site }).catch(() => ({ error: "le serveur n'a pas répondu" }));
    setOccupe(false);
    const nom = c.noms[0] || c.site;
    setInfo(r.error ? { err: true, texte: `Pas enregistré : ${r.error}` } : { texte: action === "retirerConcurrent" ? `${nom} est retiré. Tu peux le remettre sous la liste.` : `${nom} est remis dans la liste.` });
    if (!r.error) onChange?.();
  }
  const bas = (
    <>
      <p role="status" aria-live="polite" className={info?.err ? "fp-alerte" : "fp-petit fp-doux"}>
        {info?.texte}
      </p>
      {retires.length > 0 && (
        <div className="fp-retirees">
          <button type="button" className="cat-linkbtn" aria-expanded={voirRetires} onClick={() => setVoirRetires(!voirRetires)}>
            {voirRetires ? "Masquer" : "Voir"} les concurrents retirés ({retires.length})
          </button>
          {voirRetires && (
            <ul className="fp-docs is-retires">
              {retires.map((c, i) => (
                <li key={i} className="fp-conc__retire">
                  <span>
                    <b>{c.noms?.[0] || c.site}</b> {c.noms?.[0] && c.site && <span className="fp-doux">{c.site}</span>}
                  </span>
                  <button type="button" className="fp-lien" disabled={occupe} onClick={() => changer("remettreConcurrent", c)} aria-label={`Remettre ${c.noms?.[0] || c.site}`}>
                    Remettre
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
  if (!ranges.length)
    return (
      <>
        <p className="fp-doux">{retires.length ? "Tous les concurrents sont retirés." : "Aucun concurrent connu. Ils arrivent avec le résumé du produit, les avis des agents et le relevé des pubs « Toutes les marques »."}</p>
        {bas}
      </>
    );
  return (
    <>
    {nbAmazon > 0 && (
      <label className="fp-conc__filtre">
        <input type="checkbox" checked={seulAmazon} onChange={(e) => setSeulAmazon(e.target.checked)} /> Seulement les marques vues sur Amazon ({nbAmazon})
      </label>
    )}
    <table className="fp-table fp-conc">
      <thead>
        <tr>
          <th>Marque</th>
          <th className="fp-n">Pubs trouvées</th>
          <th>À retenir</th>
          <th>Cité par</th>
        </tr>
      </thead>
      <tbody>
        {affiches.map((c, i) => {
          const avec = c.avis.filter((v) => v.note);
          return (
            <tr key={i}>
              <td className="fp-qui">
                <span className="fp-conc__nom">
                  <b>{c.nom || c.site}</b>
                  <button
                    type="button"
                    className="fp-lien is-gris"
                    disabled={occupe}
                    aria-label={`Retirer ${c.nom || c.site}`}
                    title="Retire ce concurrent de la fiche (tu peux le remettre)"
                    onClick={() => changer("retirerConcurrent", { noms: [c.nom, ...c.autres].filter(Boolean), site: c.sur ? domaine(c.site) : "" })}
                  >
                    Retirer
                  </button>
                </span>
                {vuSurAmazon(c) && (
                  <a className="fp-conc__amz" href={`https://www.amazon.com/s?k=${encodeURIComponent(c.nom)}`} target="_blank" rel="noreferrer noopener" title="Cherche cette marque sur Amazon, dans un nouvel onglet">
                    Sur Amazon
                  </a>
                )}
                {c.avis.some((v) => v.source && v.source !== "WinningHunter" && !v.amazon) && <span className="fp-decouvert">découvert par les agents</span>}
                {c.site && !c.sur && <span className="fp-petit fp-doux">boutique inconnue, cité sur</span>}
                {c.site && (
                  <a className="fp-petit" href={c.lien || `https://${c.site}`} target="_blank" rel="noreferrer noopener" title="Ouvre la boutique dans un nouvel onglet">
                    {c.site}
                  </a>
                )}
                {c.autres.length > 0 && <span className="fp-petit fp-doux">aussi : {c.autres.join(", ")}</span>}
              </td>
              <td className="fp-n">{pubsDe(c) || ""}</td>
              <td>
                {avec.map((v, j) => (
                  <p key={j}>
                    {avec.length > 1 && <b>{v.source.replace(/^classé · /, "")} : </b>}
                    {v.note}
                  </p>
                ))}
              </td>
              <td className="fp-doux">{[...new Set(c.avis.map(origine))].join(", ")}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
    {bas}
    </>
  );
}
