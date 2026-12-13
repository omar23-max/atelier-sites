// « Décortiquer avec Claude » (2026-12-12) : deux recherches à lancer depuis la fiche.
// Affiché dans le bloc « Angles » ; le compte rendu arrive juste au-dessus.
import { useEffect, useRef, useState } from "react";

export function DecortiquerClaude({ id, domaine = "", concurrents: tous = [], onFini }) {
  const concurrents = tous.filter((c) => c.site);
  const sansAdresse = tous.filter((c) => !c.site);
  const [dom, setDom] = useState(domaine);
  const [sujet, setSujet] = useState("");
  const [t, setT] = useState(null);
  const [err, setErr] = useState(null);
  const [demande, setDemande] = useState(null); // « pubs » ou « sujet » : le dernier bouton cliqué
  const [tour, setTour] = useState(0);
  const suivi = useRef(false);
  const fini = useRef(onFini);
  fini.current = onFini;
  const enCours = Boolean(t && !t.fin);
  useEffect(() => {
    let stop = false;
    fetch(`/api/candidats/decortiquer/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (stop) return;
        // Plus de travail côté serveur alors qu'on en suivait un : le serveur a redémarré.
        if (suivi.current && !d.travail) setErr("La recherche a été interrompue (serveur redémarré) : relance-la.");
        if (suivi.current && d.travail?.fin) (d.travail.fichier && fini.current?.(), d.travail.type === "sujet" && d.travail.fichier && setSujet(""));
        suivi.current = Boolean(d.travail && !d.travail.fin);
        setT(d.travail ?? null);
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [id, tour]);
  useEffect(() => {
    if (!enCours) return;
    const h = setInterval(() => setTour((x) => x + 1), 4000);
    return () => clearInterval(h);
  }, [enCours]);
  async function lancer(corps) {
    setErr(null);
    setDemande(corps.type);
    const r = await fetch(`/api/candidats/decortiquer/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then((x) => x.json())
      .catch(() => ({ error: "Le serveur ne répond pas." }));
    if (r.error) return setErr(r.error);
    suivi.current = true;
    setT(r.travail);
  }
  const min = enCours ? Math.floor((Date.now() - Date.parse(t.debut)) / 60000) : 0;
  // L'avancement s'affiche sous le bouton cliqué (2026-12-12), pas en bas du bloc.
  const ici = t?.type ?? demande ?? "pubs";
  const suiviDe = (type) => (
    <div role="status" aria-live="polite">
      {ici === type && (
        <>
          {enCours && (
            <div className="psf-dec__etat est-cours">
              <span className="psf-dec__roue" aria-hidden="true" />
              <p>
                <b>Claude travaille : {t.etape.charAt(0).toLowerCase() + t.etape.slice(1)}…</b>
                <br />
                <span className="psf-avis__date">{[t.quoi, min > 0 ? `depuis ${min} min` : "vient de commencer", "compte de 5 à 15 minutes, tu peux fermer la fiche"].filter(Boolean).join(" · ")}</span>
              </p>
            </div>
          )}
          {t?.fin && t.fichier && <p className="psf-dec__etat est-ok">Compte rendu ajouté à la fiche{t.credits !== null ? ` (${t.credits} crédit${t.credits > 1 ? "s" : ""} WinningHunter)` : ""}.</p>}
        </>
      )}
      {(err ? (demande ?? ici) === type : ici === type && t?.fin && t.erreur) && <p className="psf-dec__etat est-err">{err || t.erreur}</p>}
    </div>
  );
  const travaille = (type) => enCours && ici === type;
  return (
    <div className="psf-dec">
      <h3>Décortiquer avec Claude</h3>
      <form className="psf-dec__l" onSubmit={(e) => (e.preventDefault(), lancer({ type: "pubs", domaine: dom }))}>
        <label htmlFor={`dec-d-${id}`}>Les pubs d'une marque</label>
        <p className="psf-avis__date">Pour ses meilleures pubs : la personne visée, les accroches (dite, écrite, montrée), la structure seconde par seconde, les objections, les preuves et l'offre. Puis ses tests, ses pages, ses pubs TikTok, ce que disent les autres marques, les trous du marché et des accroches pour ton produit.</p>
        {concurrents.length > 0 && (
          <div className="psf-dec__rang">
            <select aria-label="Choisir une marque de la fiche" value={dom === domaine || concurrents.some((c) => c.site === dom) ? dom : ""} onChange={(e) => setDom(e.target.value)} disabled={enCours}>
              {domaine ? <option value={domaine}>Boutique du produit · {domaine}</option> : <option value="">Choisis un concurrent de la fiche ({concurrents.length})…</option>}
              {domaine && dom !== domaine && !concurrents.some((c) => c.site === dom) && <option value="">Autre adresse</option>}
              <optgroup label="Concurrents de la fiche">
                {concurrents.map((c) => (
                  <option key={c.site} value={c.site}>
                    {c.nom && c.nom.toLowerCase() !== c.site ? `${c.nom} · ${c.site}` : c.site}
                    {c.pubs > 0 ? ` (${c.pubs} pub${c.pubs > 1 ? "s" : ""} relevée${c.pubs > 1 ? "s" : ""})` : ""}
                  </option>
                ))}
              </optgroup>
              {sansAdresse.length > 0 && (
                <optgroup label="Boutique inconnue : écris l'adresse en dessous">
                  {sansAdresse.map((c) => (
                    <option key={c.nom} disabled>
                      {c.nom}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        )}
        <div className="psf-dec__rang">
          <input id={`dec-d-${id}`} type="text" value={dom} onChange={(e) => setDom(e.target.value)} placeholder={concurrents.length ? "ou écris une autre adresse, ex. snoozeband.com" : "adresse de la boutique, ex. snoozeband.com"} disabled={enCours} />
          <button type="submit" className="psf-dec__go" disabled={enCours || !dom.trim()}>{travaille("pubs") ? "Claude travaille…" : "Décortiquer les pubs avec Claude"}</button>
        </div>
        {suiviDe("pubs")}
      </form>
      <form className="psf-dec__l" onSubmit={(e) => (e.preventDefault(), lancer({ type: "sujet", sujet }))}>
        <label htmlFor={`dec-s-${id}`}>Un sujet de ton choix</label>
        <p className="psf-avis__date">Claude lit la fiche, cherche dans WinningHunter, creuse ce qu'il a trouvé, complète avec le web, puis écrit un compte rendu.</p>
        <textarea id={`dec-s-${id}`} rows={3} maxLength={1500} value={sujet} onChange={(e) => setSujet(e.target.value)} placeholder="Ex. : compare les offres et les garanties des 3 plus gros concurrents" disabled={enCours} />
        <button type="submit" className="psf-dec__go" disabled={enCours || sujet.trim().length < 10}>{travaille("sujet") ? "Claude travaille…" : "Décortiquer ce sujet"}</button>
        {suiviDe("sujet")}
      </form>
      <p className="psf-avis__date">Recherche approfondie : environ 55 crédits WinningHunter pour les pubs, environ 30 pour un sujet, et une partie de ton forfait Claude. Compte de 5 à 15 minutes ; tu peux fermer la fiche pendant ce temps.</p>
    </div>
  );
}
