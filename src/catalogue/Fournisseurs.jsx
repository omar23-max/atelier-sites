// Cases « Fournisseurs » de la fiche produit (2026-12-20) : Teemdrop, CJ Dropshipping, Alibaba.
import { useState } from "react";
import { FOURNISSEURS, lireLien, liensFournisseurs } from "../engine/fournisseurs.js";

function Case({ f, valeur, enregistrer }) {
  const [v, setV] = useState(valeur);
  const [etat, setEtat] = useState(null); // { ok } | { erreur }
  async function poser() {
    const r = lireLien(f.cle, v);
    if (r.erreur) return setEtat(r);
    if (r.lien === valeur) return setEtat(null), setV(valeur);
    setV(r.lien);
    setEtat((await enregistrer({ [f.cle]: r.lien })) ? { ok: r.lien ? "Enregistré" : "Lien retiré" } : { erreur: "Pas enregistré : réessaie." });
  }
  const id = `fp-fourn-${f.cle}`;
  return (
    <div className="fp-fourn__case">
      <label htmlFor={id}>{f.nom}</label>
      <span>
        <input id={id} type="url" value={v} placeholder={f.exemple} aria-invalid={etat?.erreur ? true : undefined} aria-describedby={`${id}-etat`} onChange={(e) => (setV(e.target.value), setEtat(null))} onBlur={poser} onKeyDown={(e) => e.key === "Enter" && e.target.blur()} />
        {valeur && (
          <a className="fp-btn" href={valeur} target="_blank" rel="noreferrer noopener" aria-label={`Ouvrir la page ${f.nom}`}>
            Ouvrir
          </a>
        )}
      </span>
      <small id={`${id}-etat`} role="status" className={etat?.erreur ? "is-erreur" : ""}>
        {etat?.erreur ?? etat?.ok ?? ""}
      </small>
    </div>
  );
}

export function Fournisseurs({ x, enregistrer, tard = false }) {
  const liens = liensFournisseurs(x);
  return (
    <div id="fp-fournisseurs" className={`fp-fourn${tard || x.teemdropInfo || Object.values(liens).some(Boolean) ? "" : " is-manquant"}`}>
      <h3>Fournisseurs</h3>
      <p className="fp-doux">Colle le lien du produit chez un ou plusieurs fournisseurs. Les agents les reçoivent avec la fiche, et ils suivent le produit dans son projet.</p>
      {FOURNISSEURS.map((f) => (
        <Case key={`${f.cle}-${liens[f.cle] ?? ""}`} f={f} valeur={liens[f.cle] ?? ""} enregistrer={enregistrer} />
      ))}
    </div>
  );
}
