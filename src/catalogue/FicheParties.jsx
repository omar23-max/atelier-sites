// Nouvelle fiche produit (2026-12-12, lot 3) : en-tête collé, menu des parties, « Décision ».
// Les blocs de recherche (résumé, angles, avis, pubs, images) gardent leurs fichiers ; ici, ce
// qui les entoure. Aucun appel IA : tout vient des données déjà dans la fiche.
import { nomIA } from "./moteur-agents.jsx";
import { useEffect, useRef, useState } from "react";
import { Markdown } from "../mirror-pub-ui.jsx";
import { passagesDecision, derniersAvis, titreDecision, docDeAvis } from "./passages-decision.js";

const TRACES = { bas: "m6 9 6 6 6-6", droite: "m9 6 6 6-6 6", points: "M5 12h.01M12 12h.01M19 12h.01", fermer: "m6 6 12 12M18 6 6 18" };
export const Icone = ({ nom }) => (
  <svg className="fp-ic" viewBox="0 0 24 24" aria-hidden="true">
    <path d={TRACES[nom]} strokeWidth={nom === "points" ? 3 : undefined} />
  </svg>
);
const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");
const nombre = (n) => String(n).replace(".", ",");
const majuscule = (t) => t[0].toUpperCase() + t.slice(1);
const TAG = { "feu vert": "is-vert", "à surveiller": "is-orange", "écarté": "is-rouge" };

// Menu déroulant : clic dehors ou Échap le ferme (Échap ne ferme pas la fiche tant qu'il est ouvert).
export function Menu({ libelle, titre, ouvert, setOuvert, className = "", children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ouvert) return;
    const clic = (e) => !ref.current?.contains(e.target) && setOuvert(false);
    // preventDefault : la fiche sait que cet Échap a déjà servi.
    const touche = (e) => e.key === "Escape" && !e.defaultPrevented && (e.preventDefault(), setOuvert(false), ref.current?.querySelector("button")?.focus());
    document.addEventListener("mousedown", clic);
    document.addEventListener("keydown", touche);
    return () => (document.removeEventListener("mousedown", clic), document.removeEventListener("keydown", touche));
  }, [ouvert]);
  return (
    <div className={`fp-menu ${className}${ouvert ? " is-ouvert" : ""}`} ref={ref}>
      <button type="button" className="fp-btn" aria-label={titre} aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        {libelle}
      </button>
      {ouvert && <div className="fp-menu__boite">{children}</div>}
    </div>
  );
}

// « Pas maintenant » (2026-12-24) : la ligne quitte le rouge et le compteur, sans être remplie.
export function PasMaintenant({ m, nom = m.texte }) {
  if (!m.plusTard) return null;
  return (
    <button type="button" className="fp-tard" aria-label={`Pas maintenant : ${nom}`} title="Retire cette ligne du rouge. Tu pourras la remettre." onClick={() => m.plusTard(true)}>
      Pas maintenant
    </button>
  );
}
export function MisDeCote({ liste = [] }) {
  if (!liste.length) return null;
  return (
    <ul className="fp-decote" aria-label="Mis de côté">
      {liste.map((m) => (
        <li key={m.texte}>
          <span>Plus tard : {m.texte}</span>
          <button type="button" className="fp-lien" aria-label={`Remettre : ${m.texte}`} onClick={() => m.plusTard(false)}>Remettre</button>
        </li>
      ))}
    </ul>
  );
}

// Menu des parties, à gauche (en bande sur téléphone).
// manques : { <partie>: [{ texte, action, faire }] }, en rouge dans le menu et en tête de la partie (2026-12-24).
export function MenuParties({ parties, active, aller, tout, setTout, manques = {} }) {
  const bande = useRef(null);
  // Sur téléphone, la bande glisse pour montrer la partie ouverte.
  useEffect(() => {
    const b = bande.current;
    const on = b?.querySelector("[aria-current]");
    if (on && b.scrollWidth > b.clientWidth) b.scrollLeft = on.offsetLeft - b.offsetLeft - (b.clientWidth - on.offsetWidth) / 2;
  }, [active]);
  return (
    <nav className="fp-nav" aria-label="Parties de la fiche">
      <div className="fp-nav__fixe" ref={bande}>
        {parties.map(([cle, nom, n]) => (
          <button key={cle} type="button" className={cle === "idees" || cle === (parties.some(([k]) => k === "pubs") ? "pubs" : "clients") ? "is-debut" : undefined} aria-current={active === cle ? "true" : undefined} onClick={() => aller(cle)}>
            {nom}
            {cle === "questions" && manques[cle]?.length ? (
              <small className="is-manque" title={`Il manque ${manques[cle].length} réponse${manques[cle].length > 1 ? "s" : ""}`}>{n}</small>
            ) : (
              <span className="fp-nav__nb">
                {n ? <small>{n}</small> : null}
                {manques[cle]?.length > 0 && <small className="is-manque" title={`Il manque : ${manques[cle].map((m) => m.texte.replace(/\.$/, "")).join(" ; ")}`}>{manques[cle].length}</small>}
              </span>
            )}
          </button>
        ))}
        <label>
          <input type="checkbox" checked={tout} onChange={(e) => setTout(e.target.checked)} /> Tout afficher à la suite
        </label>
      </div>
    </nav>
  );
}

export function Partie({ cle, titre, intro = null, active, tout, manques = {}, decote = {}, children }) {
  return (
    <section id={`fp-${cle}`} className="fp-partie" hidden={!tout && active !== cle}>
      <h2>{titre}</h2>
      {intro && <p className="fp-intro">{intro}</p>}
      {cle !== "questions" && manques[cle]?.length > 0 && (
        <ul className="fp-manquant">
          {manques[cle].map((m) => (
            <li key={m.texte}>
              <span>{m.texte} {m.action && <button type="button" className="fp-lien" onClick={m.faire}>{m.action}</button>}</span>
              <PasMaintenant m={m} />
            </li>
          ))}
        </ul>
      )}
      {cle !== "questions" && <MisDeCote liste={decote[cle]} />}
      {children}
    </section>
  );
}

function Echelle({ notes }) {
  const min = Math.min(...notes);
  const max = Math.max(...notes);
  const texte = min === max ? `${nombre(min)} sur 10` : `${nombre(min)} à ${nombre(max)} sur 10`;
  const milieu = Math.min(88, Math.max(12, ((min + max) / 2) * 10));
  return (
    <div className="fp-ech" role="img" aria-label={`Notes des agents : ${notes.map(nombre).join(", ")} sur 10`}>
      <b style={{ left: `${milieu}%` }}>{texte}</b>
      <div className="fp-ech__l" />
      {notes.map((n, i) => (
        <i key={i} style={{ left: `${n * 10}%` }} />
      ))}
      <span style={{ left: 0 }}>0</span>
      <span className="is-milieu" style={{ left: "50%" }}>5</span>
      <span className="is-fin" style={{ left: "100%" }}>10</span>
    </div>
  );
}

// Sous-titres d'un passage long : montrés sur le volet fermé, pour savoir ce qu'il contient.
const sousTitres = (textes) => [...textes.join("\n").matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => m[1].replace(/[*_`]/g, "").replace(/^\W*\d+[.)]\s*/, "").trim());

// Passages des comptes rendus, un volet par document, tous repliés à l ouverture.
function Passages({ liste, nomRapport }) {
  return liste.map(({ d, textes, note }) => (
    <details key={d.fichier} className="fp-volet">
      <summary>
        <Icone nom="droite" />
        <span>
          {nomRapport(d)} <span className="fp-doux">{[jour(d.le), note].filter(Boolean).join(", ")}</span>
          {sousTitres(textes).length > 0 && <small>{sousTitres(textes).join(" · ")}</small>}
        </span>
      </summary>
      <div className="psf-rech fp-md">
        {textes.map((t, j) => (
          <Markdown key={j} text={t} liens />
        ))}
      </div>
    </details>
  ));
}

export function Decision({ x, cand, cartes, manque, decote = [], ailleurs = [], docs, nomRapport, tops, sourceTops, nbPubs, aller, onDiscuter, projet, perime }) {
  const avis = derniersAvis(cand?.analyses, docs);
  const rendus = avis.filter((g) => g.avis);
  const attentes = avis.filter((g) => g.attente);
  const notes = rendus.map((g) => g.avis.score).filter((s) => typeof s === "number" && s >= 0 && s <= 10);
  const sansNote = rendus.length - notes.length;
  const verdicts = rendus.map((g) => g.avis.verdict).filter(Boolean);
  const desaccord = new Set(verdicts).size > 1;
  // Derniers avis d'accord entre eux : ne rappeler que les avis passés qui disaient autre chose.
  const anciens = desaccord || !verdicts.length ? [] : (cand?.desaccord ?? []).filter((d) => d.verdict !== verdicts[0]);
  const positions = new Map();
  for (const g of rendus) if (g.avis.verdict) positions.set(g.avis.verdict, [...(positions.get(g.avis.verdict) ?? []), `${g.agent} (${jour(g.avis.le)})`]);
  const marches = new Set(rendus.map((g) => g.avis.marche).filter(Boolean));
  // Comptes rendus qui étudient ce produit. À part : les recherches de pubs, et ceux qui déconseillent
  // un autre produit (aucun avis de cette fiche ne leur correspond).
  const lus = docs
    .filter((d) => !d.entier && !(d.ecarte && !(cand?.analyses ?? []).some((a) => a.verdict && docDeAvis(a, [d]))))
    .map((d) => ({ d, p: passagesDecision(d.texte), note: docs.some((y) => y !== d && y.agent && y.agent === d.agent && !y.entier && String(y.le) > String(d.le)) ? "ancien : cet agent a refait son analyse depuis" : "" }));
  const prendre = (sorte) => {
    const l = lus.filter((y) => y.p[sorte].length).map((y) => ({ d: y.d, textes: y.p[sorte], note: y.note }));
    return [...l.filter((y) => !y.note), ...l.filter((y) => y.note)];
  };
  const conditions = prendre("conditions");
  const alertes = prendre("alertes");
  const inconnues = prendre("inconnues");
  const prochaine = cand?.prochaineEtape || /prochaine étape\s*:\s*([^\n]+)/i.exec(x.notes ?? "")?.[1] || "";
  const dernier = rendus.map((g) => g.avis.le).sort().pop();
  const compte = [
    rendus.length ? `${rendus.length} agent${rendus.length > 1 ? "s ont" : " a"} rendu un avis, le dernier le ${jour(dernier)}.` : `Aucun agent n'a encore rendu d'avis noté sur ce produit.${docs.length ? ` ${docs.length} compte${docs.length > 1 ? "s rendus sont" : " rendu est"} à lire dans « Avis des agents ».` : ""}`,
    sansNote > 0 && rendus.length ? `${sansNote} sans note.` : "",
    x.verdict && verdicts.length && !verdicts.includes(x.verdict) ? `Verdict noté dans la fiche : ${x.verdict}.` : "",
    !verdicts.length && x.verdict ? "Ce verdict est celui noté dans la fiche." : "",
  ].filter(Boolean);
  return (
    <>
      <div className="fp-deux">
        <div>
          <h2>{titreDecision(rendus, x.verdict, docs)}</h2>
          <p className="fp-intro">{compte.join(" ")}</p>
          {docs.erreurs > 0 && (
            <p className="fp-alerte" role="alert">
              Des comptes rendus n'ont pas pu être lus : cette page est incomplète. Recharge la page pour réessayer.
            </p>
          )}
          {notes.length > 0 && <Echelle notes={notes} />}
          {desaccord && (
            <p className="fp-alerte">
              <b>Avis opposés.</b> {[...positions].map(([v, l]) => `${majuscule(v)} : ${l.join(", ")}`).join(". ")}. Lis leurs raisons avant de trancher.
            </p>
          )}
          {anciens.length > 0 && (
            <p className="fp-alerte">
              <b>Avis plus anciens, différents.</b> {anciens.map((d) => `${d.titre} (${jour(d.le)}) : ${d.verdict}`).join(". ")}.
            </p>
          )}
          {perime && (
            <p className="fp-alerte">
              Le résumé du produit date d'avant les derniers avis.{" "}
              <button type="button" className="fp-lien" onClick={() => aller("produit")}>Le revoir</button>
            </p>
          )}
          {(rendus.length > 0 || attentes.length > 0) && (
            <>
              <h3>Ce que dit chaque agent</h3>
              <table className="fp-table">
                <tbody>
                  {rendus.map(({ agent, avis: a }) => (
                    <tr key={agent}>
                      <td className="fp-qui"><b>{agent}</b>{a.slug && <small className="fp-doux"> {nomIA(a.moteur)}</small>}</td>
                      <td className="fp-n">{a.score != null ? <b>{nombre(a.score)}</b> : <span className="fp-doux">sans note</span>}</td>
                      <td>{a.verdict ? <span className={`fp-tag ${TAG[a.verdict] ?? ""}`}>{a.verdict}</span> : <span className="fp-doux">pas d'avis tranché</span>}{marches.size > 1 && a.marche ? <small className="fp-doux"> {a.marche}</small> : null}</td>
                      <td>{a.resume || <button type="button" className="fp-lien" onClick={() => aller("avis")}>Lire son compte rendu</button>}</td>
                    </tr>
                  ))}
                  {attentes.map(({ agent, attente }) => (
                    <tr key={`att-${agent}`}>
                      <td className="fp-qui"><b>{agent}</b></td>
                      <td className="fp-n" />
                      <td><span className="fp-tag is-orange">attend ta réponse</span></td>
                      <td>
                        L'agent t'a posé une question le {jour(attente.le)} et n'a pas fait l'analyse.{" "}
                        {attente.slug && onDiscuter && (
                          <button type="button" className="fp-lien" onClick={() => onDiscuter(attente.slug)}>Ouvrir la conversation</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {prochaine && (
            <>
              <h3>Prochaine étape{cand?.prochaineEtape ? " conseillée par l'agent" : ", d'après tes notes"}</h3>
              <p>{majuscule(prochaine)}</p>
            </>
          )}
          {conditions.length > 0 && (
            <>
              <h3>Conditions avant de lancer un test</h3>
              <p className="fp-doux">Recopiées mot pour mot des comptes rendus.</p>
              <Passages liste={conditions} nomRapport={nomRapport} />
            </>
          )}
          {(alertes.length > 0 || cand?.risques?.length > 0) && (
            <>
              <h3>Risques et signaux d'alerte</h3>
              {cand?.risques?.length > 0 && <p>{cand.risques.join(" · ")}</p>}
              <Passages liste={alertes} nomRapport={nomRapport} />
            </>
          )}
          {/* Les points manquants sont dans la colonne de droite, avec leurs actions (2026-12-20). */}
          {inconnues.length > 0 && <h3>Ce que les agents ne savent pas encore</h3>}
          <Passages liste={inconnues} nomRapport={nomRapport} />
        </div>
        <aside className="fp-cote">
          <dl>
            {cartes.map((c) => (
              <div key={c.label}>
                <dt>{c.label}</dt>
                <dd>
                  {c.val}
                  {c.tendance && <small>{c.tendance}</small>}
                  {c.sous && <small>{c.sous}</small>}
                </dd>
              </div>
            ))}
            {x.prix && (
              <div>
                <dt>Prix</dt>
                <dd>{x.prix}</dd>
              </div>
            )}
          </dl>
          <p className="fp-petit fp-doux">{cartes.length ? "Estimations relevées à la date de la recherche, à vérifier avant de décider." : "Aucun chiffre de ventes, de visites ou de pubs n'a été relevé pour ce produit."}</p>
          {projet}
          {manque.length > 0 && (
            <p className="is-manque">
              <b>{manque.length > 1 ? `${manque.length} points manquent.` : "1 point manque."}</b>{" "}
            </p>
          )}
          {manque.length > 0 && (
            <ul className="fp-manque">
              {manque.map((m) => (
                <li key={m.texte}>
                  {m.texte} {m.action && <button type="button" className="fp-lien" onClick={m.faire}>{m.action}</button>}
                  <PasMaintenant m={m} />
                </li>
              ))}
            </ul>
          )}
          <MisDeCote liste={decote} />
          {ailleurs.length > 0 && (
            <p className="fp-ailleurs">
              À compléter dans :{" "}
              {ailleurs.map((a, i) => (
                <span key={a.cle}>
                  {i > 0 && ", "}
                  <button type="button" className="fp-lien" onClick={() => aller(a.cle)}>{a.nom} ({a.n})</button>
                </span>
              ))}
            </p>
          )}
        </aside>
      </div>
      {tops.length > 0 && (
        <>
          <div className="fp-tete2">
            <h3>Les pubs qui durent le plus{sourceTops ? ` (${sourceTops})` : ""}</h3>
            <button type="button" className="fp-lien" onClick={() => aller("pubs")}>Voir {nbPubs > 1 ? `les ${nbPubs} pubs` : "la pub"}</button>
          </div>
          <div className="fp-bande">
            {tops.map((p) => (
              <button key={p.cle} type="button" onClick={() => aller("pubs")}>
                <Vignette src={p.image} />
                <b>{p.jours} jour{p.jours > 1 ? "s" : ""}</b>
                {p.type && <span>{p.type}</span>}
                {p.page && <span className="fp-doux">{p.page}</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Vignette({ src }) {
  const [rate, setRate] = useState(false);
  useEffect(() => setRate(false), [src]);
  return <span className="fp-vignette">{src && !rate ? <img src={src} alt="" loading="lazy" onError={() => setRate(true)} /> : "Aperçu absent"}</span>;
}

// Télécharge plusieurs fichiers l'un après l'autre (le navigateur peut demander une fois l'autorisation).
export async function toutTelecharger(liens) {
  for (const u of liens) {
    const a = document.createElement("a");
    a.href = u;
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
    await new Promise((r) => setTimeout(r, 400));
  }
}

// Tous les documents du produit : comptes rendus (agents, Claude) et fichiers joints, une seule liste.
// Retirer (2026-12-12) : le document quitte la fiche, avec l'avis de l'agent qui va avec ; rien n'est
// supprimé, « Remettre » le ramène. onChanger(action, lignes) enregistre et rend un message d'erreur.
const avisDe = (r, avis) => {
  const ecart = (a) => Math.abs(Date.parse(a.le) - Date.parse(r.le));
  return (avis ?? []).filter((a) => a.agent === r.agent && ecart(a) < 600000).sort((a, b) => ecart(a) - ecart(b))[0] ?? null;
};
export function Documents({ ids, version, nomRapport, onNb, avis = [], onChanger }) {
  const [liste, setListe] = useState(null);
  const [retires, setRetires] = useState([]);
  const [voirRetires, setVoirRetires] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [info, setInfo] = useState(null); // { texte, err }
  const [rate, setRate] = useState(false); // une liste n'a pas pu être lue
  const [lu, setLu] = useState({});
  const cle = ids.filter(Boolean).join("|");
  useEffect(() => {
    let fini = false;
    Promise.all(
      cle.split("|").filter(Boolean).map((id) =>
        fetch(`/api/candidats/rapports/${id}`)
          .then((r) => r.json())
          .then((d) => ({ id, ...d }))
          .catch(() => ({ id, rate: true }))
      )
    ).then((l) => {
      if (fini) return;
      setRate(l.some((d) => d.rate));
      const vus = new Set();
      const ranger = (cleR, cleA, avisDeLa) => {
        const out = [];
        for (const d of l) {
          for (const r of d[cleR] ?? []) {
            if (vus.has(r.fichier)) continue;
            vus.add(r.fichier);
            const u = `/api/candidats/rapport/${r.candidat ?? d.id}/${encodeURIComponent(r.fichier)}`;
            out.push({ fichier: r.fichier, nom: nomRapport(r), sorte: /claude/i.test(r.agent ?? r.fichier) ? "compte rendu de Claude" : "compte rendu d'agent", le: r.le, taille: r.taille, lire: u, tel: `${u}?telecharger`, ligne: { candidat: r.candidat ?? d.id, fichier: r.fichier, avis: avisDe(r, avisDeLa) } });
          }
          for (const a of d[cleA] ?? []) {
            const u = `/api/candidats/fichier/${d.id}/${encodeURIComponent(a.fichier)}`;
            out.push({ fichier: `${d.id}/${a.fichier}`, nom: a.fichier, sorte: "fichier joint", taille: a.taille, ouvrir: u, tel: `${u}?telecharger`, ligne: { candidat: d.id, fichier: a.fichier } });
          }
        }
        out.sort((a, b) => String(b.le ?? "").localeCompare(String(a.le ?? "")));
        return out;
      };
      const out = ranger("rapports", "autres", avis);
      setRetires(ranger("retires", "autresRetires", l.flatMap((d) => d.avisRetires ?? [])));
      setListe(out);
      onNb?.(out.length);
    });
    return () => {
      fini = true;
    };
  }, [cle, version]);
  async function lire(d) {
    if (lu[d.fichier] != null) return setLu((o) => ({ ...o, [d.fichier]: undefined }));
    const t = await fetch(d.lire)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .catch(() => "Ce document n'a pas pu être lu. Réessaie dans un moment.");
    setLu((o) => ({ ...o, [d.fichier]: t }));
  }
  async function changer(action, d) {
    setOccupe(true);
    setInfo(null);
    const { avis: a, ...f } = d.ligne;
    const err = await onChanger(action, [{ ...f, ...(a ? { avis: { agent: a.agent, le: a.le } } : {}) }]);
    setOccupe(false);
    setInfo(err ? { err: true, texte: err } : { texte: action === "retirerAnalyses" ? `« ${d.nom} » est retiré${a ? ", avec l'avis de l'agent" : ""}. Tu peux le remettre sous la liste.` : `« ${d.nom} » est remis dans la fiche.` });
  }
  if (!liste) return <p className="fp-doux">Lecture des documents…</p>;
  const ligne = (d, retire = false) => (
    <li key={d.fichier}>
      <div className="fp-docs__l" title={d.fichier}>
        <b>{d.nom}</b>
        <span className="fp-doux">{[d.sorte, jour(d.le), d.taille ? `${Math.max(1, Math.round(d.taille / 1024))} Ko` : ""].filter(Boolean).join(", ")}</span>
        <span className="fp-act">
          {d.lire ? (
            <button type="button" className="fp-lien" aria-expanded={lu[d.fichier] != null} onClick={() => lire(d)}>
              {lu[d.fichier] != null ? "Replier" : "Lire"}
            </button>
          ) : (
            <a className="fp-lien" href={d.ouvrir} target="_blank" rel="noreferrer">
              Ouvrir
            </a>
          )}
          <a className="fp-lien is-gris" href={d.tel}>
            Télécharger
          </a>
          {onChanger && (
            <button
              type="button"
              className={retire ? "fp-lien" : "fp-lien is-gris"}
              disabled={occupe}
              aria-label={`${retire ? "Remettre" : "Retirer"} ${d.nom}, ${jour(d.le)}`}
              title={retire ? "Remet le document dans la fiche" : `Retire le document de la fiche${d.ligne.avis ? ", avec l'avis de l'agent" : ""} (tu peux le remettre)`}
              onClick={() => changer(retire ? "remettreAnalyses" : "retirerAnalyses", d)}
            >
              {retire ? "Remettre" : "Retirer"}
            </button>
          )}
        </span>
      </div>
      {lu[d.fichier] != null && (
        <div className="psf-rech fp-md fp-lecture">
          <Markdown text={lu[d.fichier]} liens />
        </div>
      )}
    </li>
  );
  return (
    <>
      <div className="fp-tete2">
        <h3>Tous les documents du produit</h3>
        {liste.length > 1 && (
          <button type="button" className="fp-btn" onClick={() => toutTelecharger(liste.map((d) => d.tel))}>
            Tout télécharger ({liste.length})
          </button>
        )}
      </div>
      {rate && (
        <p className="fp-alerte" role="alert">
          La liste des documents n'a pas pu être lue en entier. Recharge la page pour réessayer.
        </p>
      )}
      {!liste.length && !rate && <p className="fp-doux">Aucun document pour l'instant. Les comptes rendus des agents arrivent ici dès qu'ils ont fini.</p>}
      <p role="status" aria-live="polite" className={info?.err ? "fp-alerte" : "fp-petit fp-doux"}>
        {info?.texte}
      </p>
      <ul className="fp-docs">{liste.map((d) => ligne(d))}</ul>
      {retires.length > 0 && (
        <div className="fp-retirees">
          <button type="button" className="cat-linkbtn" aria-expanded={voirRetires} onClick={() => setVoirRetires(!voirRetires)}>
            {voirRetires ? "Masquer" : "Voir"} les documents retirés ({retires.length})
          </button>
          {voirRetires && <ul className="fp-docs is-retires">{retires.map((d) => ligne(d, true))}</ul>}
        </div>
      )}
    </>
  );
}
