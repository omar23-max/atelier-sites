// « À demander au fournisseur » (2026-12-20) : une case par question, enregistrée en quittant la case.
import { useState } from "react";
import { PasMaintenant } from "./FicheParties.jsx";
import { QUESTIONS, lireReponses, messageFournisseur } from "../engine/questions-fournisseur.js";

const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "long", year: "numeric" }) : "");

function Case({ q, r, enregistrer, tard, plusTard }) {
  const valeur = r?.texte ?? "";
  const [v, setV] = useState(valeur);
  const [etat, setEtat] = useState(null);
  async function poser() {
    if (v.trim() === valeur) return;
    setEtat({ ok: "Enregistrement…" });
    setEtat((await enregistrer(q.cle, v)) ? { ok: v.trim() ? "Enregistré" : "Réponse retirée" } : { erreur: "Pas enregistré : réessaie." });
  }
  const id = `fp-q-${q.cle}`;
  return (
    <div className={`fp-q__case${v.trim() || tard ? "" : " is-manquant"}`}>
      <label htmlFor={id}>
        {q.nom}
        <small>{q.aide}</small>
      </label>
      <div>
        {!v.trim() && (
          <span className="fp-q__tard">
            {tard ? <>Plus tard <button type="button" className="fp-lien" aria-label={`Remettre : ${q.nom}`} onClick={() => plusTard(false)}>Remettre</button></> : <PasMaintenant m={{ texte: q.nom, plusTard }} />}
          </span>
        )}
        <textarea id={id} rows={Math.min(8, Math.max(2, v.split("\n").length))} maxLength={2000} value={v} aria-describedby={`${id}-etat`} onChange={(e) => (setV(e.target.value), setEtat(null))} onBlur={poser} />
        <small id={`${id}-etat`} role="status" className={etat?.erreur ? "is-erreur" : ""}>
          {etat?.erreur ?? etat?.ok ?? (r ? `Répondu le ${jour(r.le)}` : "")}
        </small>
      </div>
    </div>
  );
}

export function QuestionsFournisseur({ x, enregistrer, estTard, plusTard }) {
  const rep = new Map(lireReponses(x).map((r) => [r.cle, r]));
  const message = messageFournisseur(x);
  const [copie, setCopie] = useState("");
  async function copier() {
    try {
      await navigator.clipboard.writeText(message);
      setCopie("Copié : colle-le dans ta conversation avec le fournisseur.");
    } catch {
      setCopie("La copie n'a pas marché : ouvre le message et copie-le à la main.");
    }
  }
  return (
    <div className="fp-q">
      {message && (
        <div className="fp-q__envoi">
          <button type="button" className="fp-btn is-p" onClick={copier}>
            Copier les questions en anglais
          </button>
          <span role="status">{copie || "Seulement celles qui n'ont pas encore de réponse."}</span>
          <details>
            <summary>Voir le message</summary>
            <pre>{message}</pre>
          </details>
        </div>
      )}
      {[["fournisseur", "Réponses du fournisseur"], ["toi", "De ton côté"]].map(([qui, titre]) => (
        <section key={qui}>
          <h3>{titre}</h3>
          {QUESTIONS.filter((q) => q.qui === qui).map((q) => (
            <Case key={`${q.cle}-${rep.get(q.cle)?.le ?? ""}`} q={q} r={rep.get(q.cle)} enregistrer={enregistrer} tard={estTard(`q-${q.cle}`)} plusTard={(oui) => plusTard(`q-${q.cle}`, oui)} />
          ))}
        </section>
      ))}
    </div>
  );
}
