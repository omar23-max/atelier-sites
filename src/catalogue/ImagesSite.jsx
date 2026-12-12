// Images du site du produit (2026-12-11) : sous « Pubs à modeler ». La page du produit
// est lue côté serveur (gratuit, /api/fondations-site), on coche les images voulues,
// elles sont rangées dans les fichiers du produit et suivent dans la médiathèque du projet.
import { useEffect, useState } from "react";
import "./stats-pubs.css";

const complete = (u) => {
  const s = String(u ?? "").trim();
  return !s ? "" : /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

// autres : sites concurrents [{ nom, url }] (classés « Concurrent direct », résumé) — 2026-12-11.
export function ImagesSite({ id, lien = "", projet = null, autres = [] }) {
  const [adresse, setAdresse] = useState(complete(lien));
  const [autre, setAutre] = useState("");
  // Marque des images affichées (2026-12-11) : nom du concurrent choisi, sinon le site lu.
  const [marque, setMarque] = useState("");
  const [fichiers, setFichiers] = useState([]);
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
    fetch(`${base}/site`).then((r) => r.json()).then((d) => setFichiers(d.fichiers ?? [])).catch(() => setFichiers([]));
  }, [id]);
  useEffect(() => {
    if (!grande) return;
    const k = (e) => e.key === "Escape" && setGrande(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [grande]);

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
      const r = await fetch(`${base}/site`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: choix, projet }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Échec.");
      setFichiers(d.fichiers ?? []);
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
    if (r.ok) setFichiers(d.fichiers ?? []);
  }
  const src = (f) => `${base}/media/${f}`;

  return (
    <section className="sp sp-site">
      <div className="sp-entete">
        <div>
          <h3>🖼 Images du site</h3>
          <p className="sp-muted">Les photos de la page du produit (lecture gratuite, sans crédit WinningHunter). Coche celles à garder : elles vont dans les fichiers du produit, puis dans la médiathèque du projet{projet ? ` (« ${projet} »)` : " quand tu l'envoies vers un projet"}.</p>
        </div>
      </div>
      <div className="sp-site__barre">
        <input type="text" className="sp-site__adresse" value={adresse} placeholder="Adresse de la page produit (ex. https://boutique.com/products/…)" onChange={(e) => setAdresse(e.target.value)} onKeyDown={(e) => e.key === "Enter" && chercher()} />
        <button type="button" className="sp-btn" disabled={!!occupe || !adresse.trim()} onClick={() => chercher()}>
          {occupe === "cherche" ? "Lecture de la page…" : "🔎 Chercher les images"}
        </button>
        {trouvees?.length > 0 && (
          <>
            <button type="button" className="sp-lien" onClick={() => setChoix(choix.length ? [] : trouvees.map((m) => m.url).slice(0, 30))}>
              {choix.length ? "Tout décocher" : "Tout cocher"}
            </button>
            <button type="button" className="sp-btn" disabled={!!occupe || !choix.length} onClick={ajouter}>
              {occupe === "ajoute" ? "Enregistrement…" : `＋ Garder la sélection (${choix.length})`}
            </button>
          </>
        )}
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
            🔎 Chercher les images
          </button>
        </div>
      )}
      {msg && <p className="sp-msg">{msg}</p>}
      {fichiers.length > 0 && (
        <>
          <h4 className="sp-site__titre">Gardées ({fichiers.length})</h4>
          <div className="sp-site__grille">
            {fichiers.map((f) => (
              <figure key={f} className="sp-site__img sp-site__img--gardee">
                <button type="button" className="sp-site__voir" onClick={() => setGrande(src(f))} title="Voir en grand">
                  {/\.(mp4|webm|mov)$/.test(f) ? <video src={src(f)} muted preload="metadata" /> : <img src={src(f)} alt="" loading="lazy" />}
                </button>
                <figcaption>
                  <a className="sp-lien" href={`${src(f)}?telecharger`}>⬇</a>
                  <button type="button" className="sp-lien" onClick={() => retirer(f)}>Retirer</button>
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
      {trouvees?.length > 0 && (
        <>
          <h4 className="sp-site__titre sp-site__marque">
            {marque || "Images trouvées"} <small>· {trouvees.length} image{trouvees.length > 1 ? "s" : ""} · clique sur une image pour la cocher</small>
          </h4>
          <div className="sp-site__grille">
            {trouvees.map((m) => {
              const on = choix.includes(m.url);
              return (
                <figure key={m.url} className={`sp-site__img${on ? " is-on" : ""}`}>
                  <button type="button" className="sp-site__voir sp-site__cocher" onClick={() => (on || choix.length < 30) && setChoix(on ? choix.filter((x) => x !== m.url) : [...choix, m.url])} title={on ? "Décocher" : "Cocher pour garder"}>
                    <img src={m.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.closest("figure").style.display = "none")} />
                    {on && <span className="sp-site__ok">✓</span>}
                  </button>
                  <figcaption>
                    <label className="sp-coche">
                      <input type="checkbox" checked={on} disabled={!on && choix.length >= 30} onChange={() => setChoix(on ? choix.filter((x) => x !== m.url) : [...choix, m.url])} /> Garder
                    </label>
                    <button type="button" className="sp-site__ouvrir" onClick={() => setGrande(m.url)}>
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
            {/\.(mp4|webm|mov)$/.test(grande) ? <video src={grande} controls autoPlay playsInline /> : <img src={grande} alt="" referrerPolicy="no-referrer" />}
          </div>
        </div>
      )}
    </section>
  );
}
