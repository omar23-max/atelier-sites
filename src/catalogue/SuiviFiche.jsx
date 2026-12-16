// « La fiche a changé » (lot 2, 2026-12-12). À l'ouverture du projet, les nouveautés de
// la fiche produit rejoignent le dossier toutes seules (recherche, sans IA) ; ici
// s'affiche ce qui demande ton accord : changements, retraits, cases à remplir.
import { useState } from "react";

const appel = async (corps) => {
  const r = await fetch("/api/candidats/fiche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
export const suivreFiche = (projet, reponse = {}) => appel({ action: "suivreFiche", projet, ...reponse });
export const fichePrincipale = (projet, sid) => appel({ action: "fichePrincipale", projet, sid });

function Point({ p, busy, onPrendre, onGarder }) {
  const retrait = p.type === "retrait";
  return (
    <li className="sf-point">
      <div className="sf-point__texte">
        <b>{p.libelle}</b>
        {p.type === "change" && p.details.length === 0 && (
          <span className="sf-diff">
            <span><em>Dans le projet</em> {p.avant}</span>
            <span><em>Dans la fiche</em> {p.apres}</span>
          </span>
        )}
        {retrait && p.details.length === 0 && <span className="sf-diff"><span><em>Dans le projet</em> {p.avant}</span></span>}
        {p.type === "case" && <span className="sf-diff"><span><em>À ajouter</em> {p.apres}</span></span>}
        {p.details.length > 0 && (
          <details>
            <summary>Voir le détail</summary>
            <ul>
              {p.details.map((d, i) => (
                <li key={i}>{retrait ? d.avant : <>{d.avant} <b aria-label="devient">→</b> {d.apres}</>}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <div className="sf-point__choix">
        <button type="button" className="cat-btn" disabled={busy} onClick={onPrendre}>
          {retrait ? "Retirer aussi ici" : p.type === "case" ? "Remplir" : "Prendre"}
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" disabled={busy} onClick={onGarder}>
          {p.type === "case" ? "Laisser" : "Garder"}
        </button>
      </div>
    </li>
  );
}

export function SuiviFiche({ projet, suivi, onSuivi, onChange, onMessage, dossierOuvert = false }) {
  const [busy, setBusy] = useState(false);
  const fiches = (suivi?.fiches ?? []).filter((f) => f.points.length);
  const total = fiches.reduce((n, f) => n + f.points.length, 0);
  async function repondre(fiche, ids, garder) {
    setBusy(true);
    try {
      const r = await suivreFiche(projet, { sid: fiche.sid, ids, garder });
      onSuivi(r);
      onMessage?.({ text: r.traites < ids.length ? "La fiche vient encore de changer : regarde la liste à jour." : garder ? "Gardé comme avant dans le projet." : "Projet mis à jour depuis la fiche." });
      if (!garder) onChange?.();
    } catch (e) {
      onMessage?.({ error: true, text: `Fiche produit : ${e.message}` });
    } finally {
      setBusy(false);
    }
  }
  async function reprendre() {
    setBusy(true);
    try {
      await appel({ action: "reprendreFiche", projet });
      onMessage?.({ text: "Fiche reprise en entier : le projet la suivra maintenant." });
      onSuivi(await suivreFiche(projet));
      onChange?.();
    } catch (e) {
      onMessage?.({ error: true, text: `Reprendre la fiche : ${e.message}` });
    } finally {
      setBusy(false);
    }
  }
  if (suivi?.ancien && dossierOuvert)
    return (
      <section className="cat-panel sf">
        <h2>Ce projet ne suit pas encore sa fiche</h2>
        <p>Il a reçu sa fiche avant le suivi automatique. Reprends-la une fois : il aura la recherche complète, et les prochains ajouts arriveront tout seuls. Tes textes ne seront pas remplacés.</p>
        <div className="sf-pied">
          <button type="button" className="cat-btn" disabled={busy} onClick={reprendre}>{busy ? "Reprise…" : "Reprendre la fiche"}</button>
        </div>
      </section>
    );
  // Pubs gardées dont la vidéo ou l'image arrive dans les Médias (2026-12-16).
  const mp = suivi?.mediasPubs;
  const pubs = mp?.enCours && mp.ok + mp.enleves + mp.echecs < mp.total
    ? `Les vidéos et images des pubs arrivent dans tes Médias : ${mp.ok} sur ${mp.total}. Recharge la page dans quelques minutes.`
    : mp?.total && dossierOuvert
      ? `Pubs dans tes Médias : ${mp.ok} sur ${mp.total}.${mp.enleves ? ` ${mp.enleves} supprimée(s) par toi.` : ""}${mp.echecs ? ` ${mp.echecs} pas récupérée(s) à la source.` : ""}`
      : "";
  // Ce qui n'a pas pu être lu ou copié, et une fiche supprimée : dit, jamais caché.
  const soucis = (suivi?.fiches ?? []).flatMap((f) => (f.absente ? [`La fiche « ${f.nom ?? "du produit"} » n'est plus dans « Produits à lancer » : le projet garde sa copie, sans nouveautés.`] : f.echecs ?? []));
  const etats = (
    <>
      {pubs && <p role="status">{pubs}</p>}
      {soucis.length > 0 && <p role="alert">⚠ {[...new Set(soucis)].slice(0, 5).join(" ")}</p>}
    </>
  );
  if (!total) return pubs || soucis.length ? <div className="cat-panel sf-pubs">{etats}</div> : null;
  return (
    <section className="cat-panel sf" aria-busy={busy}>
      <h2>La fiche a changé</h2>
      <p>{total > 1 ? `${total} points attendent` : "1 point attend"} ta réponse. Les nouveautés de la recherche sont déjà dans le projet. Tes textes ne seront pas remplacés.</p>
      {etats}
      {fiches.map((f) => (
        <div key={f.sid} className="sf-fiche">
          {suivi.fiches.length > 1 && <h3>{f.nom}</h3>}
          <ul className="sf-liste">
            {f.points.map((p) => (
              <Point key={p.id} p={p} busy={busy} onPrendre={() => repondre(f, [p.id], false)} onGarder={() => repondre(f, [p.id], true)} />
            ))}
          </ul>
          <div className="sf-pied">
            {f.points.length > 1 && (
              <>
                <button type="button" className="cat-btn cat-btn--ghost" disabled={busy} onClick={() => repondre(f, f.points.map((p) => p.id), false)}>Tout prendre</button>
                <button type="button" className="cat-btn cat-btn--ghost" disabled={busy} onClick={() => repondre(f, f.points.map((p) => p.id), true)}>Tout garder comme avant</button>
              </>
            )}
            <a className="cat-link" href={`/recherche.html?agent=__sauves&fiche=${encodeURIComponent(f.sid)}`} target="_blank" rel="noopener noreferrer">Ouvrir la fiche produit ↗</a>
          </div>
        </div>
      ))}
    </section>
  );
}
