// « La fiche a changé » (lot 2, 2026-12-12). À l'ouverture du projet, les nouveautés de
// la fiche produit rejoignent le dossier toutes seules (recherche, sans IA) ; ici
// s'affiche ce qui demande ton accord : changements, retraits, cases à remplir.
import { useState } from "react";
import { comptesPrets, peutModifier } from "../comptes.jsx";
import { avatarsDecides, candidatsAvatars, cleAvatar, memeAvatar } from "../engine/avatars-projet.js";

const appel = async (corps) => {
  const r = await fetch("/api/candidats/fiche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erreur ${r.status}`);
  return j;
};
export async function suivreFiche(projet, reponse = {}) {
  await comptesPrets;
  // Projet de l'autre personne (2026-12-23) : on regarde, rien ne se met à jour tout seul.
  if (!peutModifier(`projet:${projet}`)) throw new Error("Lecture seule");
  return appel({ action: "suivreFiche", projet, ...reponse });
}
export const fichePrincipale = (projet, sid) => appel({ action: "fichePrincipale", projet, sid });

// Résumé du produit mis en forme (2026-12-18) : le texte arrive en une ligne
// (« Phrase. Phrase.. Caractéristiques : a · b. Avatars : X (détail) · Y »).
const TITRES_RESUME = ["Caractéristiques", "Avatars", "Concurrents", "Usage"];
function blocsResume(t) {
  const parts = String(t ?? "").split(new RegExp(`\\.+\\s+(?=(?:${TITRES_RESUME.join("|")}) : )`));
  return parts.flatMap((x, i) => {
    const m = x.match(new RegExp(`^(${TITRES_RESUME.join("|")}) : ([\\s\\S]*)$`));
    if (!m) {
      // Description : phrases rangées par sujet, dans l'ordre (« Elle sert… » / « Elle vise… »).
      const phrases = x.replace(/\.{2,}/g, ".").split(/(?<=\.)\s+(?=[A-ZÀ-Ý])/).map((ph) => (/[.!?]$/.test(ph) ? ph : `${ph}.`));
      const sujet = (ph) => (/^(Elle|Il) sert\b/.test(ph) ? "À quoi il sert" : /^(Elle|Il) vise\b/.test(ph) ? "Pour qui" : i === 0 ? "Le produit" : null);
      const blocs = [];
      for (const ph of phrases) {
        const t = sujet(ph);
        if (blocs.length && blocs.at(-1).titre === t) blocs.at(-1).phrases.push(ph);
        else blocs.push({ titre: t, phrases: [ph] });
      }
      return blocs.map((b) => ({ ...b, phrases: [b.phrases.join(" ")] }));
    }
    const items = m[2].replace(/\.+$/, "").split(" · ").map((y) => y.trim()).filter(Boolean);
    return { titre: m[1], items: m[1] === "Usage" ? null : items, phrases: m[1] === "Usage" ? [m[2]] : null };
  });
}
// Décision du projet pour un avatar écrit dans le résumé de la fiche.
const ETIQ_AVATAR = { principal: "ton avatar principal", secondaire: "avatar secondaire du projet", ecarte: "écarté dans le projet", "a-trier": "à trier dans Clients & preuves" };
function decisionAvatar(project, texte) {
  if (!project) return null;
  const nom = String(texte).split(" (")[0];
  const c = candidatsAvatars(project).find((a) => a.id === cleAvatar(texte) || memeAvatar(a.texte, nom) || (a.aussi ?? []).some((v) => memeAvatar(v.texte, nom)));
  if (!c) return { statut: "a-trier", texte: null };
  const meme = !memeAvatar(c.texte, nom) || null;
  return { statut: c.statut, texte: meme && String(c.texte).split(/[.:]/)[0].slice(0, 90) };
}
function TexteResume({ texte, project = null }) {
  return (
    <div className="sf-resume">
      {blocsResume(texte).map((b, i) => (
        <div key={i} className="sf-resume__bloc">
          {b.titre && <h4>{b.titre === "Avatars" ? "Avatars proposés par la fiche" : b.titre}</h4>}
          {b.phrases && b.phrases.map((ph, j) => <p key={j}>{ph}</p>)}
          {b.items && (
            <ul>
              {b.items.map((it, j) => {
                const a = it.match(/^([^(]{2,80}) \(([\s\S]+)\)$/);
                const d = b.titre === "Avatars" ? decisionAvatar(project, it) : null;
                return (
                  <li key={j}>
                    {a ? <><b>{a[1]}</b> : {a[2]}</> : it}
                    {d && <span className={`sf-avdec is-${d.statut}`}>{ETIQ_AVATAR[d.statut] ?? d.statut}{d.texte ? ` (même personne que « ${d.texte} »)` : ""}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

function AvatarsDuProjet({ project }) {
  const d = project ? avatarsDecides(project) : null;
  const court = (t) => String(t).replace(/^\s*avatar\s+[^\s:]+\s*:\s*/i, "");
  return (
    <div className="sf-avprojet">
      <h4>Avatars choisis pour ton projet</h4>
      {d ? (
        <ul>
          <li><b>Principal</b> : {court(d.principal)}</li>
          {d.secondaires.map((t, i) => <li key={i}><b>Secondaire</b> : {court(t)}</li>)}
        </ul>
      ) : (
        <p>Pas encore d'avatar principal : choisis-le dans Clients & preuves → Ce que l'IA a trouvé.</p>
      )}
      <p className="sf-avprojet__note">C'est cette liste que lisent les agents et l'IA qui écrit. Prendre ou garder le résumé ne la change pas : un avatar nouveau de la fiche arrive « à trier ».</p>
    </div>
  );
}

function Point({ p, busy, onPrendre, onGarder, project = null }) {
  const retrait = p.type === "retrait";
  return (
    <li className="sf-point">
      <div className="sf-point__texte">
        <b>{p.libelle}</b>
        {p.type === "change" && p.details.length === 0 && /^Résumé/.test(p.libelle ?? "") && (
          <div className="sf-diff sf-diff--resume">
            <section><em>Dans le projet</em><TexteResume texte={p.avant} project={project} /></section>
            <section><em>Dans la fiche</em><TexteResume texte={p.apres} project={project} /></section>
            <AvatarsDuProjet project={project} />
          </div>
        )}
        {p.type === "change" && p.details.length === 0 && !/^Résumé/.test(p.libelle ?? "") && (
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

export function SuiviFiche({ projet, project = null, suivi, onSuivi, onChange, onMessage, dossierOuvert = false }) {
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
              <Point key={p.id} p={p} project={project} busy={busy} onPrendre={() => repondre(f, [p.id], false)} onGarder={() => repondre(f, [p.id], true)} />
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
