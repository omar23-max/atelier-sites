// Résumé des agents par Claude (2026-12-14), en tête de « Avis des agents ». Il se refait tout seul après chaque
// nouveau compte rendu (server/resume-agents.mjs). C'est une proposition : le verdict de la fiche ne change pas.
import { useEffect, useState } from "react";

const QUESTIONS = [
  ["copie", "Au moins 2 annonces du même produit à moins de 2 fois ton coût"],
  ["marge", "Il te reste moins de 10 $ par commande (lot) après 30 $ de pub"],
  ["marque", "Une marque domine, ou la vente repose sur des promesses santé (pour info, n'écarte pas)"],
  ["declin", "Le modèle copié baisse de plus de 40 % hors saison"],
  ["saison", "Le pic de ventes est passé ou la baisse est saisonnière"],
  ["cout", "Le coût d'achat est inconnu"],
];
const TAG = { "feu vert": "is-vert", "à surveiller": "is-orange", "écarté": "is-rouge" };
const BLOCS = [
  ["accord", "Ce que les agents disent tous"],
  ["reserves", "Ce qui se contredit ou reste fragile"],
  ["pistes", "Les pistes qu'ils proposent"],
  ["conditions", "Si tu veux quand même le tester"],
  ["verifier", "À vérifier avant de dépenser"],
];

export function ResumeAgents({ id, signal }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const lire = () =>
    fetch(`/api/candidats/synthese/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setD)
      .catch(() => {});
  async function refaire() {
    setErr("");
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "synthese", id }) })
      .then((x) => x.json())
      .catch(() => ({ error: "Le serveur n'a pas répondu." }));
    if (r.error) return setErr(r.error);
    lire();
  }
  useEffect(() => {
    lire();
  }, [id, signal]);
  // Suivi pendant l'écriture ; sinon un coup d'œil chaque minute (un agent peut finir pendant que la fiche est ouverte).
  useEffect(() => {
    const t = setInterval(() => !document.hidden && lire(), d?.etat ? 6000 : 60_000);
    return () => clearInterval(t);
  }, [id, d?.etat]);
  // Comptes rendus ajoutés ou retirés sans que le résumé ait suivi (serveur redémarré entre-temps) : on le relance.
  const change = Boolean(d?.resume) && d.nb > 0 && (d.nouveaux > 0 || d.retires > 0);
  const relancer = change && !d.etat && !d.erreur;
  useEffect(() => {
    if (relancer) refaire();
  }, [relancer, id]);

  if (!d || (!d.nb && !d.resume)) return null;
  const r = d.resume;
  const travail = d.etat === "en cours" ? `Claude lit ${d.nb > 1 ? `les ${d.nb} comptes rendus` : "le compte rendu"} et ${r ? "met le résumé à jour" : "rédige le résumé"}, 1 à 3 minutes. Tu peux fermer la fiche.` : d.etat ? "Le résumé se met à jour dès que les agents lancés ont répondu." : "";
  return (
    <section className="ra" aria-label="Résumé de Claude" aria-busy={Boolean(d.etat)}>
      <header className="ra__tete">
        <div>
          <h3>Résumé de Claude</h3>
          {r && (
            <p className="fp-doux">
              {r.agents > 1 ? `${r.agents} comptes rendus comparés` : "1 compte rendu lu"}, {new Date(r.le).toLocaleString("fr-CA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
          )}
        </div>
        {r?.verdict && <span className={`fp-tag ${TAG[r.verdict]}`}>{r.verdict}</span>}
        <button type="button" className="fp-btn" disabled={d.etat === "en cours"} onClick={refaire}>
          {r ? "Refaire" : "Faire le résumé"}
        </button>
      </header>
      {travail && <p className="ra__etat" role="status">{travail}</p>}
      {d.perime?.length > 0 && !d.etat && <p className="cat-error" role="status">Tu as changé {d.perime.join(" et ")} depuis ce résumé : sa marge et son verdict ne sont plus à jour. Clique sur « Refaire ».</p>}
      {(err || d.erreur) && <p className="cat-error" role="alert">Le résumé n'a pas pu être fait : {err || d.erreur}</p>}
      {!r && !d.etat && <p className="fp-doux">Claude compare tous les comptes rendus et te donne son avis. Ensuite, il se met à jour tout seul après chaque nouvel agent.</p>}
      {r && (
        <>
          <p className="ra__avis">{r.avis}</p>
          {r.grille && (
            <div className="ra__grille">
              <h4>Grille d'élimination{r.verdictClaude && r.verdictClaude !== r.verdict ? ` (verdict durci : Claude disait « ${r.verdictClaude} »)` : ""}</h4>
              <ul>
                {QUESTIONS.map(([k, q]) => (
                  <li key={k} className={`is-${r.grille[k]?.r ?? "inconnu"}`}>
                    <b>{r.grille[k]?.r === "oui" ? "Risque présent" : r.grille[k]?.r === "non" ? "Risque absent" : "À vérifier"}</b> {q}
                    {r.grille[k]?.preuve && <span className="fp-doux"> : {r.grille[k].preuve}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="ra__blocs">
            {BLOCS.filter(([k]) => r[k]?.length).map(([k, titre]) => (
              <div key={k} className={k === "pistes" ? "is-large" : ""}>
                <h4>{titre}</h4>
                <ul>
                  {r[k].map((x, i) =>
                    k === "pistes" ? (
                      <li key={i}>
                        <b>{x.nom}</b>
                        {x.agent && <span className="fp-doux"> ({x.agent})</span>}
                        {x.avis && ` : ${x.avis}`}
                      </li>
                    ) : (
                      <li key={i}>{x}</li>
                    ),
                  )}
                </ul>
              </div>
            ))}
          </div>
          {r.nonLus?.length > 0 && <p className="ra__etat">Pas lus, faute de place : {r.nonLus.length} compte(s) rendu(s) plus ancien(s) ({r.nonLus.join(", ")}).</p>}
          {r.coupes?.length > 0 && <p className="ra__etat">Très longs, lus en partie seulement : {r.coupes.join(", ")}.</p>}
          {r.inconnus?.length > 0 && <p className="ra__etat">Chiffres introuvables dans les comptes rendus, à ne pas croire sans vérifier : {r.inconnus.join(", ")}.</p>}
          <p className="fp-doux">Proposé à partir des comptes rendus des agents. Le verdict de la fiche reste le tien.</p>
        </>
      )}
    </section>
  );
}
