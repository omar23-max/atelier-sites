// Aperçu d'un produit trouvé par un agent (2026-12-14) : voir ce que c'est avant de lui créer une fiche.
// La pub et les chiffres viennent du résultat de l'agent ; le reste est lu sur la page de la boutique (gratuit).
import { useEffect, useRef, useState } from "react";
import { lireApercu } from "./Couverture.jsx";
import { Verdict } from "./RechercheGrille.jsx";

const propre = (u) => String(u ?? "").replace(/^http:\/\//, "https://");

export function ApercuProduit({ e, supprime = false, occupe = false, onFermer, onAttente, onLancer, onSupprimer }) {
  const [d, setD] = useState(null); // null = lecture en cours
  const [photo, setPhoto] = useState(null); // photo choisie : elle devient la couverture de la fiche
  const [mienne, setMienne] = useState(null); // image téléversée (data:image/…)
  const [errImage, setErrImage] = useState("");
  const [cassees, setCassees] = useState(() => new Set());
  const boite = useRef(null);
  const cherche = Boolean(e.lien || e.boutique);
  useEffect(() => {
    if (!cherche) return setD({ trouve: false });
    let fini = false;
    lireApercu(e).then((x) => !fini && setD(x));
    return () => void (fini = true);
  }, [e.cle]);
  useEffect(() => {
    const avant = document.activeElement;
    boite.current?.focus();
    const k = (ev) => ev.key === "Escape" && onFermer();
    document.addEventListener("keydown", k);
    return () => (document.removeEventListener("keydown", k), avant?.focus?.());
  }, []);
  const duProduit = d?.sorte === "produit";
  const images = [...new Set([mienne, ...(duProduit ? d.images : []), ...e.images.map(propre), ...(duProduit ? [] : [...(d?.images ?? []), ...(d?.produits ?? []).map((x) => x.image)])])].filter((u) => u && !cassees.has(u)).slice(0, 10);
  const vue = images.includes(photo) ? photo : images[0];
  async function televerser(file) {
    setErrImage("");
    if (!file) return;
    try {
      const im = await createImageBitmap(file);
      const k = Math.min(1, 800 / Math.max(im.width, im.height));
      const cv = Object.assign(document.createElement("canvas"), { width: Math.round(im.width * k), height: Math.round(im.height * k) });
      const x = cv.getContext("2d");
      x.fillStyle = "#fff";
      x.fillRect(0, 0, cv.width, cv.height);
      x.drawImage(im, 0, 0, cv.width, cv.height);
      const u = cv.toDataURL("image/jpeg", 0.86);
      setMienne(u);
      setPhoto(u);
    } catch {
      setErrImage("Cette image ne peut pas être lue. Choisis un fichier JPG, PNG ou WebP.");
    }
  }
  const page = e.lien || (e.boutique ? `https://${e.boutique}` : "");
  const q = encodeURIComponent((duProduit && d.nom) || e.nom);
  const p = e.p;
  return (
    <div className="ap" onClick={(ev) => ev.target === ev.currentTarget && onFermer()}>
      <section className="ap__boite" role="dialog" aria-modal="true" aria-label={`Aperçu de « ${e.nom} »`} ref={boite} tabIndex={-1}>
        <header className="ap__tete">
          <div>
            <h2>{(duProduit && d.nom) || e.nom}</h2>
            <p>
              <Verdict v={e.verdict} />
              {e.boutique && <span>{e.marque && e.marque !== e.boutique ? `${e.marque} · ${e.boutique}` : e.boutique}</span>}
              {d?.prix && (
                <b>
                  {d.prix} {d.devise}
                </b>
              )}
            </p>
          </div>
          <button type="button" className="ps-act" onClick={onFermer}>
            Fermer
          </button>
        </header>
        <div className="ap__corps">
          <div className="ap__photos">
            <div className="ap__photo">{vue ? <img src={vue} alt="" referrerPolicy="no-referrer" onError={() => setCassees((c) => new Set(c).add(vue))} /> : <span>{d === null ? "Recherche de l'image…" : "Pas d'image trouvée"}</span>}</div>
            {images.length > 1 && (
              <div className="ap__mini">
                {images.map((u, i) => (
                  <button key={u} type="button" className={u === vue ? "is-on" : ""} aria-label={`Image ${i + 1}`} aria-pressed={u === vue} onClick={() => setPhoto(u)}>
                    <img src={u} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setCassees((c) => new Set(c).add(u))} />
                  </button>
                ))}
              </div>
            )}
            <p className="ap__couv">
              {vue && <span>Image de couverture de la fiche{images.length > 1 ? " : clique sur une autre photo pour la changer." : "."}</span>}
              <label className="ps-act">
                {vue ? "Mettre ma propre image" : "Ajouter une image"}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(ev) => televerser(ev.target.files?.[0])} />
              </label>
            </p>
            {errImage && <p className="cat-error" role="alert">{errImage}</p>}
            <p className="ap__liens">
              {page && (
                <a href={page} target="_blank" rel="noreferrer noopener">
                  {e.lien ? "Ouvrir la page de la pub" : "Ouvrir la boutique"} ↗
                </a>
              )}
              {page && (
                <a href={`https://translate.google.com/translate?sl=auto&tl=fr&u=${encodeURIComponent(page)}`} target="_blank" rel="noreferrer noopener">
                  La lire en français ↗
                </a>
              )}
              {(p?.concurrents?.sites ?? []).slice(e.lien ? 1 : 0, 6).map((s) => (
                <a key={s.domaine} href={s.lien} target="_blank" rel="noreferrer noopener" title={`Annonceur vu : ${s.nom}`}>
                  {s.domaine} ↗
                </a>
              ))}
              <a href={`https://www.google.com/search?q=${q}`} target="_blank" rel="noreferrer noopener">
                Chercher sur Google ↗
              </a>
              <a href={`https://www.amazon.com/s?k=${q}`} target="_blank" rel="noreferrer noopener">
                Chercher sur Amazon ↗
              </a>
            </p>
          </div>
          <div className="ap__texte">
            {d === null && (
              <p className="cat-muted" role="status">
                Lecture de la page de la boutique…
              </p>
            )}
            {d?.description && (
              <>
                <h3>{duProduit ? "Ce que dit la page du produit" : "Ce que dit la page"}</h3>
                {!duProduit && d.nom && <p className="ap__page">{d.nom}</p>}
                <p className="ap__long">{d.description}</p>
              </>
            )}
            {d?.produits?.length > 0 && (
              <>
                <h3>Produits vus sur cette page</h3>
                {!duProduit && e.lien && <p className="cat-muted">La pub mène à une page qui présente plusieurs produits, pas à un seul.</p>}
                <ul className="ap__produits">
                  {d.produits.map((x) => (
                    <li key={x.lien}>
                      <a href={x.lien} target="_blank" rel="noreferrer noopener">
                        {x.image && <img src={x.image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                        <span>{x.nom}</span>
                        {x.prix && (
                          <small>
                            {x.prix} {d.devise}
                          </small>
                        )}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {d && !d.trouve && cherche && <p className="cat-muted">La page de la boutique n'a rien donné : elle est fermée, protégée ou trop pauvre en texte. Essaie de l'ouvrir avec le lien sous l'image.</p>}
            {e.texte && (
              <>
                <h3>Texte de la pub</h3>
                <p className="ap__long">{e.texte}</p>
              </>
            )}
            {p && (p.produitConcret || p.pourquoi || p.angle || p.risques?.length > 0) && (
              <>
                <h3>Ce qu'en dit l'agent</h3>
                {p.produitConcret && <p><b>Produit :</b> {p.produitConcret}</p>}
                {p.pourquoi && <p><b>Pourquoi :</b> {p.pourquoi}</p>}
                {p.angle && <p><b>Angle :</b> {p.angle}</p>}
                {p.risques?.length > 0 && <p><b>Risques :</b> {p.risques.join(" · ")}</p>}
              </>
            )}
            {e.mesures.length > 0 && (
              <>
                <h3>Chiffres de l'agent</h3>
                <dl className="ap__chiffres">
                  {e.mesures.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </div>
        </div>
        <footer className="ap__pied">
          <button type="button" className="ps-act ps-act--suppr" disabled={occupe} onClick={onSupprimer}>
            {supprime ? "Supprimer définitivement" : "Supprimer"}
          </button>
          {!supprime && (
            <button type="button" className="ps-act" disabled={occupe} onClick={() => onLancer(vue)}>
              Ranger dans « Produits à lancer »
            </button>
          )}
          <button type="button" className="ps-act is-p" disabled={occupe} onClick={() => onAttente(vue)}>
            Envoyer vers « Produits en attente »
          </button>
        </footer>
      </section>
    </div>
  );
}
