// Sous chaque case (2026-12-16) : « Écrit par l'IA, à valider », avec Valider et
// Retirer, au même endroit que le texte. Les actions viennent des Fondations
// (usePreremplies) par ce contexte.
import { createContext, useContext } from "react";
import { CHOIX_BRIEF_AUTO } from "../engine/remplissage-auto.js";

export const IAContexte = createContext(null);
const net = (s) => String(s ?? "").trim();
const court = (s) => (s.length > 220 ? `${s.slice(0, 220)}…` : s);

//   valeur : ce que contient la case ; filtre : seulement certaines propositions ;
//   cite : toujours rappeler le texte ; montre : pareil quand la case est trop petite ; entier : pas de comparaison (fiche d'offre).
export function EtatIA({ champ, valeur, filtre = null, cite = false, montre = false, entier = null }) {
  const ia = useContext(IAContexte);
  if (!ia) return null;
  const garde = (b) => b.champ === champ && (!filtre || filtre(b));
  const items = ia.pre.filter(garde);
  const v = net(valeur);
  const k = champ.split(".")[1];
  const choix = champ.startsWith("brief.") && CHOIX_BRIEF_AUTO[k];
  const dedans = (b) => {
    const t = net(b.ajoute ?? b.texte);
    if (entier || cite) return true;
    if (choix) return Boolean(v) && t.toLowerCase().includes(v.toLowerCase());
    return Boolean(t) && v.includes(t);
  };
  if (!items.length) {
    const ok = ia.acceptes.some((b) => garde(b) && (entier || (v && !cite)) && dedans(b));
    return ok ? <p className="cat-ia is-ok">✓ Validé par toi</p> : null;
  }
  return items.map((b) => {
    const t = net(b.ajoute ?? b.texte);
    const la = dedans(b);
    const alts = items.length === 1 ? ia.alts(champ) : [];
    return (
      <div key={b.id} className="cat-ia" data-ia-id={b.id}>
        <div className="cat-ia__ligne">
          <span>
            <b>{la ? "Écrit par l'IA, à valider" : v ? "Cette case contient ton texte, plus celui de l'IA" : "Case vidée : le texte de l'IA n'y est plus"}</b>
            {entier ? ` : ${entier}` : cite || montre || (la && !choix && v !== t) ? ` : « ${court(t)} »` : ""}
          </span>
          <button type="button" className="cat-btn" onClick={() => ia.valider([b.id])}>
            {la ? "Valider" : v ? "Garder le mien" : "Laisser vide"}
          </button>
          {la && (
            <button type="button" className="cat-btn cat-btn--ghost" onClick={() => ia.retirer(b)}>
              Retirer
            </button>
          )}
        </div>
        {alts.length > 0 && (
          <details>
            <summary>{alts.length} autre(s) option(s)</summary>
            {alts.map((o) => (
              <div key={o.id} className="cat-ia__ligne">
                <span>{o.texte}</span>
                <button type="button" className="cat-btn cat-btn--ghost" onClick={() => ia.choisir(b, o)}>
                  Prendre celle-ci
                </button>
              </div>
            ))}
          </details>
        )}
        {ia.err?.id === b.id && <p className="cat-flash is-error">⚠ {ia.err.texte}</p>}
      </div>
    );
  });
}
