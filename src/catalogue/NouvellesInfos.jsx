// « Nouvelles infos » en tête de « Avis des agents » (2026-12-20) : ce que tu as appris depuis leur analyse.
// Gardées avec leur date sur le produit, données à tous les agents, puis relance de ceux que tu coches.
import { useState } from "react";

const jour = (d) => new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" });

export function NouvellesInfos({ x, idBrouillon, enregistrer, onChange, lancement, agents, nomCourt, dejaVenus, coutAgent }) {
  const cle = `atl-infos-${idBrouillon}`;
  const [texte, setTexte] = useState(() => sessionStorage.getItem(cle) ?? "");
  const [choix, setChoix] = useState(null); // null : ceux qui ont déjà répondu
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState("");
  const infos = x.infosAgents ?? [];
  const coches = new Set(choix ?? agents.map((a) => a.slug).filter((s) => dejaVenus.has(s)));
  const n = coches.size;
  const ecrire = (v) => (setTexte(v), setOk(""), v ? sessionStorage.setItem(cle, v) : sessionStorage.removeItem(cle));
  async function garder() {
    if (!texte.trim()) return infos;
    const r = await enregistrer({ action: "infosAgents", ajouter: texte });
    if (!r) return null;
    ecrire("");
    return r.infos;
  }
  async function faire(relancer) {
    setBusy(true);
    setOk("");
    const liste = await garder();
    if (liste && relancer) await lancement.lancer({ produit: { ...x, infosAgents: liste }, slugs: [...coches] });
    else if (liste) setOk("Enregistré. Les agents le liront à leur prochain lancement.");
    if (liste) onChange();
    setBusy(false);
  }
  const prix = (v) => v.toLocaleString("fr-CA", { minimumFractionDigits: 2 });
  return (
    <section className="ni" aria-label="Nouvelles infos pour les agents">
      <h3>Nouvelles infos pour les agents</h3>
      <p className="fp-doux">Ce que tu as appris depuis leur analyse : un vrai coût, un délai, un concurrent, une correction. Ils en tiendront compte et diront ce que ça change.</p>
      {infos.length > 0 && (
        <ul>
          {infos.map((i) => (
            <li key={i.id}>
              <span>
                <small className="fp-doux">{jour(i.le)}</small>
                {i.texte}
              </span>
              <button type="button" className="fp-lien" disabled={busy || lancement.enCours} onClick={async () => window.confirm("Retirer cette info ? Les agents ne la liront plus.") && (await enregistrer({ action: "infosAgents", retirer: i.id })) && onChange()}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea className="psf-zone" rows={4} maxLength={3000} value={texte} aria-label="Nouvelles infos" placeholder="Exemple : le fournisseur me fait 9,80 $ US livré aux États-Unis, en 8 jours. Le modèle existe aussi en 16 pouces." onChange={(e) => ecrire(e.target.value)} />
      {agents.length > 0 && (
        <fieldset disabled={busy || lancement.enCours}>
          <legend>Agents à relancer</legend>
          {agents.map((a) => (
            <label key={a.slug}>
              <input
                type="checkbox"
                checked={coches.has(a.slug)}
                onChange={() => {
                  const s = new Set(coches);
                  s.has(a.slug) ? s.delete(a.slug) : s.add(a.slug);
                  setChoix(s);
                }}
              />
              {nomCourt(a.titre)}
            </label>
          ))}
        </fieldset>
      )}
      <div className="ni__actions">
        {agents.length > 0 && (
          <button type="button" className="fp-btn is-p" disabled={busy || lancement.enCours || !n || (!texte.trim() && !infos.length)} onClick={() => faire(true)}>
            {lancement.enCours ? "Agents en cours…" : `${texte.trim() ? "Enregistrer et relancer" : "Relancer"} ${n > 1 ? `${n} agents` : "1 agent"}`}
          </button>
        )}
        <button type="button" className="fp-btn" disabled={busy || !texte.trim()} onClick={() => faire(false)}>
          Enregistrer seulement
        </button>
        {agents.length > 0 && n > 0 && !lancement.enCours && <span className="fp-petit fp-doux">Environ {prix(n * coutAgent[0])} à {prix(n * coutAgent[1])} $ US.</span>}
      </div>
      {ok && <p className="fp-petit" role="status">{ok}</p>}
      {lancement.err && <p className="cat-error" role="alert">{lancement.err}</p>}
    </section>
  );
}
