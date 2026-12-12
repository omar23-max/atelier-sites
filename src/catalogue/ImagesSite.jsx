// Images du site du produit (2026-12-11) : sous « Pubs à modeler ». La page du produit
// est lue côté serveur (gratuit, /api/fondations-site), on coche les images voulues,
// elles sont rangées dans les fichiers du produit et suivent dans la médiathèque du projet.
import { useEffect, useState } from "react";
import { domaineDe } from "./StatsPubs.jsx";
import "./stats-pubs.css";

const complete = (u) => {
  const s = String(u ?? "").trim();
  return !s ? "" : /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

// autres : sites concurrents [{ nom, url }] (classés « Concurrent direct », résumé) — 2026-12-11.
export function ImagesSite({ id, lien = "", projet = null, autres = [], onNb = null }) {
  const [adresse, setAdresse] = useState(complete(lien));
  const [autre, setAutre] = useState("");
  // Marque des images affichées (2026-12-11) : nom du concurrent choisi, sinon le site lu.
  const [marque, setMarque] = useState("");
  const [fichiers, setFichiers] = useState([]);
  const [meta, setMeta] = useState({});
  const recu = (d) => {
    setFichiers(d.fichiers ?? []);
    onNb?.(d.fichiers?.length ?? 0);
    setMeta(d.meta ?? {});
  };
  const [trouvees, setTrouvees] = useState(null);
  const [choix, setChoix] = useState([]);
  const [occupe, setOccupe] = useState(null);
  const [msg, setMsg] = useState(null);
  const [grande, setGrande] = useState(null);
  const base = `/api/candidats/pubs/${encodeURIComponent(id)}`;

  useEffect(() => {
    setAdresse(complete(lien));
    setTrouvees(null);
    setChoix([]);
    setMsg(null);
    fetch(`${base}/site`).then((r) => r.json()).then(recu).catch(() => recu({}));
  }, [id]);
  useEffect(() => {
    if (!grande) return;
    const k = (e) => {
      if (e.key === "Escape") setGrande(null);
      if (e.key === "ArrowLeft") aller(-1);
      if (e.key === "ArrowRight") aller(1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [grande]);

  const aller = (d) => setGrande((g) => (g ? { ...g, i: (g.i + d + g.liste.length) % g.liste.length } : g));
  async function chercher(force, nomMarque = "") {
    const url = complete(force || adresse);
    if (force) setAdresse(url);
    let hote = url;
    try {
      hote = new URL(url).hostname.replace(/^www\./, "");
    } catch {}
    setMarque(nomMarque || hote);
    if (!url) return;
    setOccupe("cherche");
    setMsg(null);
    setChoix([]);
    try {
      const r = await fetch("/api/fondations-site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, genre: "image" }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Page illisible.");
      setTrouvees(d.medias ?? []);
      if (!d.medias?.length) setMsg("Aucune image trouvée sur cette page (site qui bloque la lecture, ou page sans photos) : essaie l adresse d une de ses pages produit dans le champ du haut.");
    } catch (e) {
      setTrouvees(null);
      setMsg(`Lecture impossible : ${e.message}`);
    } finally {
      setOccupe(null);
    }
  }
  async function ajouter() {
    setOccupe("ajoute");
    setMsg(null);
    try {
      const r = await fetch(`${base}/site`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: choix, projet, marque }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Échec.");
      recu(d);
      setChoix([]);
      setMsg(`${d.ajoutees} image${d.ajoutees > 1 ? "s" : ""} gardée${d.ajoutees > 1 ? "s" : ""}${d.projet ? `, copiée${d.ajoutees > 1 ? "s" : ""} dans la médiathèque du projet « ${d.projet} »` : ""}.${d.ko?.length ? ` ${d.ko.length} refusée${d.ko.length > 1 ? "s" : ""} (${d.ko[0].error}).` : ""}`);
    } catch (e) {
      setMsg(`Erreur : ${e.message}`);
    } finally {
      setOccupe(null);
    }
  }
  async function retirer(f) {
    const r = await fetch(`${base}/site/retirer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fichier: f }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) recu(d);
  }
  const src = (f) => `${base}/media/${f}`;

  return (
    <section className="sp sp-site">
      <div className="sp-entete">
        <div>
          <h3>Images du site</h3>
          <p className="sp-muted">Les photos de la page du produit (lecture gratuite, sans crédit WinningHunter). Coche celles à garder : elles vont dans les fichiers du produit, puis dans la médiathèque du projet{projet ? ` (« ${projet} »)` : " quand tu l'envoies vers un projet"}.</p>
        </div>
      </div>
      <div className="sp-site__barre">
        <input type="text" className="sp-site__adresse" value={adresse} placeholder="Adresse de la page produit (ex. https://boutique.com/products/…)" onChange={(e) => setAdresse(e.target.value)} onKeyDown={(e) => e.key === "Enter" && chercher()} />
        <button type="button" className="sp-btn" disabled={!!occupe || !adresse.trim()} onClick={() => chercher()}>
          {occupe === "cherche" ? "Lecture de la page…" : "Chercher les images"}
        </button>
      </div>
      {autres.length > 0 && (
        <div className="sp-site__barre sp-site__autres">
          <b>Autres sites concurrents</b>
          <select className="sp-site__adresse" value={autre} onChange={(e) => setAutre(e.target.value)}>
            <option value="">Choisis un concurrent ({autres.length})…</option>
            {autres.map((a) => (
              <option key={a.url} value={a.url}>
                {a.nom} — {a.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}
              </option>
            ))}
          </select>
          <button type="button" className="sp-btn" disabled={!!occupe || !autre} onClick={() => chercher(autre, autres.find((a) => a.url === autre)?.nom || "")}>
            Chercher les images
          </button>
        </div>
      )}
      {msg && <p className="sp-msg">{msg}</p>}
      {fichiers.length > 0 && (
        <>
          <h4 className="sp-site__titre">Gardées ({fichiers.length})</h4>
          {/* Une rangée par marque (2026-12-11) ; les images gardées avant n'ont pas de marque. */}
          {[...new Set(fichiers.map((f) => meta[f]?.marque || ""))].sort((x, y) => (x ? 0 : 1) - (y ? 0 : 1)).map((mq) => {
            const groupe = fichiers.filter((f) => (meta[f]?.marque || "") === mq);
            return (
              <div key={mq || "-"} className="sp-site__groupe">
                <h5 className="sp-site__marque sp-site__gmarque">
                  {mq || "Gardées avant le classement par marque"} <small>· {groupe.length} image{groupe.length > 1 ? "s" : ""}</small>
                </h5>
                <div className="sp-site__grille">
                  {groupe.map((f) => (
                    <figure key={f} className="sp-site__img sp-site__img--gardee">
                      <button type="button" className="sp-site__voir" onClick={() => setGrande({ liste: groupe.map(src), i: groupe.indexOf(f) })} title="Voir en grand">
                        {/\.(mp4|webm|mov)$/.test(f) ? <video src={src(f)} muted preload="metadata" /> : <img src={src(f)} alt="" loading="lazy" />}
                      </button>
                      <figcaption>
                        <b className="sp-boutique">{mq || domaineDe(meta[f]?.origine) || "Boutique non indiquée"}</b>
                        <a className="sp-lien" href={`${src(f)}?telecharger`}>Télécharger</a>
                        <button type="button" className="sp-lien" onClick={() => retirer(f)}>Retirer</button>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}
      {trouvees?.length > 0 && (
        <>
          {/* Garder la sélection à côté de la marque affichée (2026-12-11) : on voit qu'il porte sur ces images-là. */}
          <div className="sp-site__entete">
            <h4 className="sp-site__titre sp-site__marque">
              {marque || "Images trouvées"} <small>· {trouvees.length} image{trouvees.length > 1 ? "s" : ""} · clique sur une image pour la cocher</small>
            </h4>
            <button type="button" className="sp-lien" onClick={() => setChoix(choix.length ? [] : trouvees.map((m) => m.url).slice(0, 30))}>
              {choix.length ? "Tout décocher" : "Tout cocher"}
            </button>
            <button type="button" className="sp-btn" disabled={!!occupe || !choix.length} onClick={ajouter}>
              {occupe === "ajoute" ? "Enregistrement…" : `Garder ${choix.length || ""} image${choix.length > 1 ? "s" : ""} de ${marque || "ce site"}`}
            </button>
          </div>
          <div className="sp-site__grille">
            {trouvees.map((m) => {
              const on = choix.includes(m.url);
              return (
                <figure key={m.url} className={`sp-site__img${on ? " is-on" : ""}`}>
                  <button type="button" className="sp-site__voir sp-site__cocher" onClick={() => setChoix((c) => (c.includes(m.url) ? c.filter((x) => x !== m.url) : c.length < 30 ? [...c, m.url] : c))} title={on ? "Décocher" : "Cocher pour garder"}>
                    <img src={m.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.closest("figure").style.display = "none")} />
                    {on && <span className="sp-site__ok">✓</span>}
                  </button>
                  <figcaption>
                    <b className="sp-boutique">{marque || "Ce site"}</b>
                    <label className="sp-coche">
                      <input type="checkbox" checked={on} disabled={!on && choix.length >= 30} onChange={() => setChoix(on ? choix.filter((x) => x !== m.url) : [...choix, m.url])} /> Garder
                    </label>
                    <button type="button" className="sp-site__ouvrir" onClick={() => setGrande({ liste: trouvees.map((t) => t.url), i: trouvees.indexOf(m) })}>
                      Ouvrir
                    </button>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </>
      )}
      {grande && (
        <div className="sp-lecteur" onClick={() => setGrande(null)}>
          <div className="sp-lecteur__boite" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="sp-lecteur__x" onClick={() => setGrande(null)} aria-label="Fermer">×</button>
            {(() => {
              const u = grande.liste[grande.i];
              return /\.(mp4|webm|mov)$/.test(u) ? <video key={u} src={u} controls autoPlay playsInline /> : <img key={u} src={u} alt="" referrerPolicy="no-referrer" />;
            })()}
            {grande.liste.length > 1 && (
              <>
                <button type="button" className="sp-lecteur__fl is-g" onClick={() => aller(-1)} aria-label="Image précédente">‹</button>
                <button type="button" className="sp-lecteur__fl is-d" onClick={() => aller(1)} aria-label="Image suivante">›</button>
                <span className="sp-lecteur__num">{grande.i + 1} / {grande.liste.length}</span>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
