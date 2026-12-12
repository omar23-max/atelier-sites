// Bouton « Mettre à jour » de la fiche produit (2026-12-12). Montre ce qui ne suit plus le contenu
// de la fiche, avec le coût, et refait d'un coup ce qui est coché. Rien ne part sans un clic ; un
// résumé refait reste une proposition à valider, et le projet n'est jamais modifié d'ici.
import { useEffect, useRef, useState } from "react";
import { Menu } from "./FicheParties.jsx";

const dollars = (n) => `≈ ${n.toFixed(2).replace(".", ",")} $`;
const poster = async (url, corps) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
    .then((x) => x.json())
    .catch(() => ({ error: "le serveur n'a pas répondu" }));
  if (r.error) throw new Error(r.error);
  return r;
};

export function MajFiche({ cid = null, sid = null, version, projet = null, ouvert, setOuvert, onEtape, aller }) {
  const q = new URLSearchParams({ ...(cid ? { cid } : {}), ...(sid ? { sid } : {}) }).toString();
  const [etapes, setEtapes] = useState(null);
  const [rate, setRate] = useState(false);
  const [choix, setChoix] = useState({}); // clé → coché par toi
  const [cours, setCours] = useState(null); // { i, n, titre }
  const [bilan, setBilan] = useState([]); // [{ titre, cle, erreur }]
  const [tour, setTour] = useState(0);
  const vivant = useRef(true);
  useEffect(() => {
    vivant.current = true;
    return () => {
      vivant.current = false;
    };
  }, []);
  useEffect(() => {
    if (cours) return;
    let fini = false;
    // Petit délai : plusieurs changements de suite ne font qu'une lecture.
    const t = setTimeout(() => {
      fetch(`/api/candidats/maj?${q}`)
        .then((r) => r.json())
        .then((d) => !fini && (setRate(!d.etapes), setEtapes(d.etapes ?? [])))
        .catch(() => !fini && setRate(true));
    }, 300);
    return () => {
      fini = true;
      clearTimeout(t);
    };
  }, [q, version, tour, Boolean(cours)]);

  const coche = (e) => choix[e.cle] ?? e.coche;
  const liste = etapes ?? [];
  const prises = liste.filter(coche);
  const attente = liste.filter((e) => e.coche).length;
  const sansPrix = prises.filter((e) => e.cout == null).length;
  const total = prises.reduce((n, e) => n + (e.cout ?? 0), 0);

  async function attendreInfos() {
    for (let i = 0; i < 450; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const d = await fetch(`/api/candidats/infos?${q}`).then((r) => r.json()).catch(() => null);
      if (d && !d.enCours) {
        if (d.erreurSynthese) throw new Error(d.erreurSynthese);
        const reste = (d.documents ?? []).filter((x) => x.etat !== "traité").length;
        if (reste) throw new Error(`${reste} document${reste > 1 ? "s" : ""} pas lu${reste > 1 ? "s" : ""}`);
        return;
      }
    }
    throw new Error("la lecture continue encore : regarde « Informations classées » plus tard");
  }
  const FAIRE = {
    variantes: () => poster("/api/candidats", { action: "trierVariantes", id: cid }),
    angles: async (e) => {
      let rates = 0;
      for (const l of e.lots)
        for (let i = 0; i < l.cles.length; i += 30) rates += (await poster(`/api/candidats/pubs/${l.id}/angles`, { cles: l.cles.slice(i, i + 30) })).erreurs?.length ?? 0;
      if (rates) throw new Error(`${rates} pub${rates > 1 ? "s" : ""} non analysée${rates > 1 ? "s" : ""}`);
    },
    resume: () => poster("/api/candidats", { action: "resumer", ...(sid ? { sid } : { cid }) }),
    infos: async (e) => {
      const ids = { cid, sid, ...(cid ? { id: cid } : {}) };
      if (e.lire !== false) {
        await poster("/api/candidats/infos", ids);
        await attendreInfos();
      }
      if (e.synthese) {
        await poster("/api/candidats/infos", { ...ids, action: "synthese" });
        await attendreInfos();
      }
    },
  };
  async function lancer() {
    const aFaire = prises;
    const faits = [];
    setBilan([]);
    for (const [i, e] of aFaire.entries()) {
      if (!vivant.current) return; // fiche fermée : le reste attendra
      setCours({ i: i + 1, n: aFaire.length, titre: e.titre });
      const erreur = await FAIRE[e.cle](e).then(() => null, (x) => x.message);
      faits.push({ cle: e.cle, titre: e.titre, erreur });
      if (vivant.current) (setBilan([...faits]), onEtape?.());
    }
    if (!vivant.current) return;
    setChoix({});
    setCours(null);
    setTour((t) => t + 1);
  }
  const PARTIE = { variantes: "idees", angles: "angles", resume: "produit", infos: "infos" };
  return (
    <Menu
      className="fp-menu--maj"
      titre={cours ? `Mise à jour en cours, ${cours.i} sur ${cours.n}` : attente ? `Mettre à jour la fiche, ${attente} à refaire` : "Mettre à jour la fiche"}
      libelle={
        cours ? (
          `Mise à jour ${cours.i}/${cours.n}…`
        ) : (
          <>
            Mettre à jour
            {attente > 0 && <span className="fp-pastille">{attente}</span>}
          </>
        )
      }
      ouvert={ouvert}
      setOuvert={setOuvert}
    >
      <div className="fp-maj">
        <h3>Mettre à jour la fiche</h3>
        {rate && <p className="fp-alerte">L'état de la fiche n'a pas pu être lu. Ferme puis rouvre ce menu.</p>}
        {!etapes && !rate && <p className="fp-doux">Lecture de la fiche…</p>}
        {bilan.length > 0 && (
          <ul className="fp-maj__bilan" role="status">
            {bilan.map((b) => (
              <li key={b.cle} className={b.erreur ? "is-rate" : ""}>
                {b.erreur ? `${b.titre} : ${b.erreur}` : `${b.titre} : fait.`}{" "}
                <button type="button" className="fp-lien" onClick={() => aller(PARTIE[b.cle])}>
                  {b.cle === "resume" && !b.erreur ? "Relire et valider" : "Voir"}
                </button>
              </li>
            ))}
          </ul>
        )}
        {cours ? (
          <p role="status">
            <b>{cours.titre}</b>, étape {cours.i} sur {cours.n}. Laisse la fiche ouverte ; tu peux changer de partie.
          </p>
        ) : (
          etapes &&
          !rate &&
          (liste.length ? (
            <>
              {liste.map((e) => (
                <label key={e.cle} className="fp-maj__l">
                  <input type="checkbox" checked={coche(e)} onChange={(ev) => setChoix({ ...choix, [e.cle]: ev.target.checked })} />
                  <span>
                    <b>{e.titre}</b>
                    <small>{e.pourquoi}</small>
                  </span>
                  <span className="fp-maj__prix">{e.cout == null ? "coût inconnu" : dollars(e.cout)}</span>
                </label>
              ))}
              <button type="button" className="fp-btn is-p" disabled={!prises.length} onClick={lancer}>
                {prises.length ? `Tout mettre à jour (${sansPrix === prises.length ? "coût inconnu" : `${dollars(total)}${sansPrix ? " + coût inconnu" : ""}`})` : "Coche au moins une ligne"}
              </button>
            </>
          ) : (
            <p>Tout est à jour.</p>
          ))
        )}
        <p className="fp-petit fp-doux">
          La liste des concurrents et les chiffres suivent tout seuls. Les relevés de pubs se refont dans « Pubs » (crédits WinningHunter).
          {projet ? " Le projet n'est pas modifié : il te propose lui-même les changements de sa fiche." : ""}
        </p>
      </div>
    </Menu>
  );
}
