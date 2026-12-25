// « Amazon et Reddit » (2026-12-12) : importer un fichier d'avis ou de description, puis les voir
// classés par l'IA. Même classement que « Informations classées » (server/infos-fiche.mjs),
// limité ici aux contenus collés ou importés.
import { useEffect, useRef, useState } from "react";
import { lireFichier, texteFichier } from "./fichier-avis.js";
import { Icone } from "./FicheParties.jsx";

const jour = (d) => (d ? new Date(`${d}T12:00`).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");

export function ImporterFichier({ onAjouter }) {
  const [f, setF] = useState(null); // { nom, lu }
  const [source, setSource] = useState("Amazon");
  const [produit, setProduit] = useState("");
  const [busy, setBusy] = useState(false);
  const [etat, setEtat] = useState(null); // { texte, err }
  const champ = useRef(null);
  async function choisir(fichier) {
    if (!fichier) return;
    setEtat(null);
    setF(null);
    try {
      const XLSX = await import("xlsx");
      const book = /\.csv$/i.test(fichier.name) ? XLSX.read(await fichier.text(), { type: "string" }) : XLSX.read(await fichier.arrayBuffer(), { type: "array" });
      const lus = book.SheetNames.map((n) => lireFichier(XLSX.utils.sheet_to_json(book.Sheets[n], { header: 1, raw: false, defval: "" })));
      const lu = lus.find((x) => !x.erreur) ?? lus[0];
      if (!lu || lu.erreur) return setEtat({ err: true, texte: lu?.erreur ?? "Fichier vide." });
      setF({ nom: fichier.name, lu });
    } catch {
      setEtat({ err: true, texte: "Je n'arrive pas à lire ce fichier. Exporte-le en Excel (.xlsx) ou en CSV." });
    }
  }
  async function ajouter(classer) {
    setBusy(true);
    const { texte } = texteFichier(f.lu, produit);
    const r = await onAjouter({ source, type: f.lu.type, texte, fichier: true }, classer).catch(() => ({ erreur: "Le serveur n'a pas répondu." }));
    setBusy(false);
    if (r?.erreur) return setEtat({ err: true, texte: r.erreur });
    setF(null);
    setProduit("");
    setEtat({ texte: r?.message ?? "Ajouté à la fiche." });
  }
  const lu = f?.lu;
  const { gardes = null } = lu ? texteFichier(lu, produit) : {};
  return (
    <div className="fp-import">
      <div className="fp-import__haut">
        <button type="button" className="fp-btn" disabled={busy} onClick={() => champ.current?.click()}>
          Importer un fichier
        </button>
        <span className="fp-doux">Avis ou description, en Excel ou CSV (ex. Thunderbit).</span>
        <input ref={champ} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => (choisir(e.target.files?.[0]), (e.target.value = ""))} />
      </div>
      {lu && (
        <div className="fp-import__apercu">
          <p>
            <b>{lu.type === "avis" ? `${lu.avis.length} avis trouvés` : "Description de produit trouvée"}</b> <span className="fp-doux">dans {f.nom}</span>
          </p>
          {lu.type === "avis" ? (
            <>
              {lu.notees > 0 && (
                <ul className="fp-import__notes">
                  {lu.notes.map(([n, c]) => (
                    <li key={n}>
                      <b>{c}</b> à {n} étoile{n > 1 ? "s" : ""}
                    </li>
                  ))}
                </ul>
              )}
              <p className="fp-doux">
                {[lu.du && `Du ${jour(lu.du)} au ${jour(lu.au)}`, lu.pays.join(", "), lu.doublons > 0 && `${lu.doublons} ligne(s) vide(s) ou en double retirée(s)`, gardes < lu.avis.length && `les ${gardes} avis les plus utiles seront gardés (les critiques d'abord)`].filter(Boolean).join(" ; ")}
              </p>
            </>
          ) : (
            <p className="fp-import__extrait">{lu.texte.slice(0, 400)}{lu.texte.length > 400 ? "…" : ""}</p>
          )}
          <div className="fp-import__champs">
            <label>
              <span>
                De quel produit ? <span className="fp-doux">(nom ou lien, facultatif)</span>
              </span>
              <input type="text" value={produit} onChange={(e) => setProduit(e.target.value)} placeholder="ex. gant concurrent à 13,99 $" />
            </label>
            <label>
              <span>Copié de</span>
              <select value={source} onChange={(e) => setSource(e.target.value)}>
                <option>Amazon</option>
                <option>Reddit</option>
              </select>
            </label>
          </div>
          <div className="fp-import__btns">
            <button type="button" className="fp-btn is-p" disabled={busy} onClick={() => ajouter(true)}>
              {busy ? "Ajout…" : "Ajouter et classer avec Claude"}
            </button>
            <button type="button" className="fp-btn" disabled={busy} onClick={() => ajouter(false)}>
              Ajouter sans classer
            </button>
            <button type="button" className="fp-lien is-gris" disabled={busy} onClick={() => setF(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {etat && (
        <p role={etat.err ? "alert" : "status"} className={etat.err ? "fp-alerte" : "fp-import__ok"}>
          {etat.texte}
        </p>
      )}
    </div>
  );
}

// Pages de sites qui résument Amazon ou la demande : trouvées, lues puis classées en un clic.
export function SitesAmazon({ pages = [], onTirer, onRetirer }) {
  const [busy, setBusy] = useState(false);
  const [etat, setEtat] = useState(null);
  const [nom, setNom] = useState("");
  async function tirer(produit) {
    setBusy(produit ? "nom" : "sites");
    setEtat(null);
    const r = await onTirer(produit).catch(() => ({ erreur: "Le serveur n'a pas répondu. Réessaie." }));
    setBusy(false);
    setEtat(r.erreur ? { err: true, texte: r.erreur } : { texte: r.message });
  }
  return (
    <div className="fp-import">
      <div className="fp-import__haut">
        <button type="button" className="fp-btn" disabled={!!busy} onClick={() => tirer()}>
          {busy === "sites" ? "Recherche…" : pages.length ? "Relire les sites" : "Tirer les infos des sites"}
        </button>
        <span className="fp-doux">Trendosaur et les tendances WinningHunter pour la demande, Trevor's Reviews pour les meilleures ventes Amazon et ce qu'en disent les acheteurs.</span>
      </div>
      <form className="fp-nomamz" onSubmit={(e) => (e.preventDefault(), nom.trim() && !busy && tirer(nom.trim()))}>
        <label htmlFor="fp-nomamz">Rien trouvé ? Donne un produit vendu sur Amazon</label>
        <div>
          <input id="fp-nomamz" type="text" value={nom} maxLength={1500} onChange={(e) => setNom(e.target.value)} placeholder="Marque et modèle, ou lien Amazon" />
          <button type="submit" className="fp-btn" disabled={!!busy || nom.trim().length < 3}>
            {busy === "nom" ? "Recherche…" : "Chercher ce produit"}
          </button>
        </div>
        <span className="fp-doux">Claude lit des tests et des comparatifs qui parlent de ce produit. Amazon lui-même refuse l'IA : pour ses avis, passe par « Importer un fichier ».</span>
      </form>
      {busy && (
        <p role="status" className="fp-import__ok">
          Claude cherche les pages qui parlent de ce produit. Compte moins d'une minute.
        </p>
      )}
      {etat && (
        <p role={etat.err ? "alert" : "status"} className={etat.err ? "fp-alerte" : "fp-import__ok"}>
          {etat.texte}
        </p>
      )}
      {pages.length > 0 && (
        <ul className="fp-sites">
          {pages.map((p) => (
            <li key={p.url}>
              <b>{p.site}</b>{" "}
              <a href={p.url} target="_blank" rel="noopener noreferrer">
                {p.titre}
              </a>{" "}
              <span className="fp-doux">lu le {new Date(p.le).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" })}</span>
              <button type="button" className="fp-lien is-gris" onClick={() => onRetirer(p.url)}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// [sous-rubrique, titre affiché]. Le reste va dans « Autres ».
const GROUPES = {
  avis: ["Ce que disent les avis", [["Frustrations", "Ce qui les fâche"], ["Résultat recherché", "Ce qu'ils aiment"], ["Avis rapportés", "Comment ils s'en servent"], ["Objections", "Leurs doutes avant d'acheter"], ["Avatars", "Qui ils sont"], ["Limites et compatibilité", "Là où ça marche mal"], ["Verbatims clients", "Leurs phrases les plus fortes"], ["Angles proposés", "Idées d'angles"]]],
  site: ["Ce que disent les sites", [["Demande et tendance", "La demande"], ["Concurrents directs", "Les meilleures ventes"], ["Prix observés", "Prix"], ["Frustrations", "Plaintes des acheteurs"], ["Résultat recherché", "Ce que les acheteurs aiment"], ["Avatars", "Qui achète"], ["Limites et compatibilité", "Limites et compatibilité"], ["Angles proposés", "Idées d'angles"]]],
  descriptif: ["Ce que dit la description", [["Caractéristiques", "Caractéristiques"], ["Fonctionnement", "Comment ça marche"], ["Limites et compatibilité", "Limites et compatibilité"], ["Positionnement", "Promesses du vendeur"], ["Offres observées", "Offre"], ["Prix observés", "Prix"], ["Affirmations à éviter", "Promesses à ne pas reprendre sans preuve"]]],
};

// Sites lus pour ce produit (titre d'un document : « Trendosaur · … »), puis les habituels sans résultat.
const SITES_HABITUELS = ["Trendosaur", "Tendances WinningHunter", "Trevor's Reviews"];
function nomsDesSites(docs) {
  const lus = [...new Set(docs.filter((x) => x.genre === "site").map((x) => String(x.titre ?? "").split(" · ")[0].trim()).filter(Boolean))];
  const sans = SITES_HABITUELS.filter((n) => !lus.includes(n));
  return `${lus.join(", ")}${lus.length && sans.length ? ` (rien de ${sans.join(" ni de ")})` : ""}`;
}

// Partie « Clients » (2026-12-20) : tout ce que la fiche sait des acheteurs, au même endroit. Le résumé,
// puis les informations classées (avis, sites, comptes rendus) ; les passages des agents suivent.
const SUR_CLIENTS = ["Avatars", "Frustrations", "Résultat recherché", "Objections", "Verbatims clients", "Avis rapportés"];
export function ClientsFiche({ cid, sid, version, avatars = [], allerInfos }) {
  const [d, setD] = useState(null);
  const q = new URLSearchParams(Object.entries({ cid, sid }).filter(([, v]) => v)).toString();
  useEffect(() => {
    if (!q) return;
    let fini = false;
    fetch(`/api/candidats/infos?${q}`).then((r) => (r.ok ? r.json() : null)).then((x) => !fini && setD(x)).catch(() => {});
    return () => ((fini = true), undefined);
  }, [q, version]);
  const infos = (d?.infos ?? []).filter((x) => x.rubrique === "Clients et problème" && !x.ecartee);
  const groupes = [...new Set([...SUR_CLIENTS, ...infos.map((x) => x.sous)])].map((s) => [s, infos.filter((x) => x.sous === s)]).filter(([, g]) => g.length);
  const aLire = (d?.documents ?? []).filter((x) => x.etat !== "traité").length;
  return (
    <>
      {avatars.length > 0 && (
        <section className="fp-doc fp-idees">
          <h3>Avatars du résumé</h3>
          <ul className="fp-classes__liste">
            {avatars.map((a, i) => (
              <li key={i}>
                <p><b>{a.nom}</b>{a.detail ? ` : ${a.detail}` : ""}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="fp-doc fp-idees">
        <h3>Relevé dans les avis, les sites et les comptes rendus</h3>
        {!groupes.length && <p className="fp-doc__info fp-doux">Rien de classé sur les acheteurs pour le moment.</p>}
        {aLire > 0 && (
          <p className="fp-doc__info fp-doux">
            {aLire} document{aLire > 1 ? "s" : ""} pas encore classé{aLire > 1 ? "s" : ""} :{" "}
            <button type="button" className="fp-lien" onClick={allerInfos}>
              voir Informations classées
            </button>
            .
          </p>
        )}
        {groupes.map(([s, g]) => (
          <details key={s} className="fp-volet" open={s === "Avatars"}>
            <summary>
              <Icone nom="droite" />
              {s} <span className="fp-doux">{g.length}</span>
            </summary>
            <ul className="fp-classes__liste">
              {g.map((x) => (
                <li key={x.id}>
                  <p>
                    {x.texte} <span className="fp-doux">({x.sources[0]?.titre ?? x.origine})</span>
                  </p>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>
    </>
  );
}

// Les mêmes idées d'angles dans la partie « Angles » (2026-12-20) : même source, rien n'est recopié.
export function IdeesAngles({ cid, sid, version, aller }) {
  const [d, setD] = useState(null);
  const q = new URLSearchParams(Object.entries({ cid, sid }).filter(([, v]) => v)).toString();
  useEffect(() => {
    if (!q) return;
    let fini = false;
    fetch(`/api/candidats/infos?${q}`).then((r) => (r.ok ? r.json() : null)).then((x) => !fini && setD(x)).catch(() => {});
    return () => ((fini = true), undefined);
  }, [q, version]);
  if (!d) return null;
  const docs = new Map(d.documents.filter((x) => x.type === "collage").map((x) => [x.cle, x]));
  const l = d.infos.filter((x) => x.sous === "Angles proposés" && !x.ecartee).map((x) => ({ x, doc: docs.get(x.sources.find((s) => docs.has(s.doc))?.doc) })).filter((y) => y.doc);
  if (!l.length) return null;
  const groupes = [["Des avis", l.filter((y) => (y.doc.genre ?? "avis") === "avis")], ["Des sites", l.filter((y) => y.doc.genre === "site")], ["De la description", l.filter((y) => y.doc.genre === "descriptif")]].filter(([, g]) => g.length);
  return (
    <section className="fp-doc fp-idees">
      <h3>Tirés des avis et des sites</h3>
      <p className="fp-doc__info fp-doux">
        Idées classées par l'IA, avec la phrase d'origine. Les mêmes que dans{" "}
        <button type="button" className="fp-lien" onClick={aller}>
          Amazon et Reddit
        </button>
        .
      </p>
      {groupes.map(([t, g]) => (
        <details key={t} className="fp-volet" open>
          <summary>
            <Icone nom="droite" />
            {t} <span className="fp-doux">{g.length}</span>
          </summary>
          <ul className="fp-classes__liste">
            {g.map(({ x }) => (
              <li key={x.id}>
                <p>{x.texte}</p>
                {(x.sources[0].extraits ?? []).map((e, j) => (
                  <q key={j}>{e.replace(/^#\d+ /, "")}</q>
                ))}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

export function AvisClasses({ cid, sid, version, lancer }) {
  const [d, setD] = useState(null);
  const [tour, setTour] = useState(0);
  const [err, setErr] = useState(null);
  const q = new URLSearchParams(Object.entries({ cid, sid }).filter(([, v]) => v)).toString();
  useEffect(() => {
    if (!q) return;
    let fini = false;
    let t;
    const lire = () =>
      fetch(`/api/candidats/infos?${q}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((x) => {
          if (fini || !x) return;
          setD(x);
          if (x.enCours) t = setTimeout(lire, 4000);
        })
        .catch(() => {});
    lire();
    return () => ((fini = true), clearTimeout(t));
  }, [q, version, tour]);
  if (!d) return null;
  const docs = d.documents.filter((x) => x.type === "collage");
  if (!docs.length) return null;
  const aClasser = docs.filter((x) => x.etat !== "traité");
  const genre = (x) => (docs.find((y) => x.sources.some((s) => s.doc === y.cle))?.genre ?? "avis");
  const infos = d.infos.filter((x) => x.sources.some((s) => docs.some((y) => y.cle === s.doc)));
  async function classer() {
    setErr(null);
    const r = await lancer({ cid, sid });
    if (r?.erreur) setErr(r.erreur);
    setTour((n) => n + 1);
  }
  return (
    <section className="fp-classes">
      {d.enCours ? (
        <p role="status" className="fp-classes__etat">
          <b>Classement en cours…</b> <span className="fp-doux">Compte une à deux minutes. Tu peux continuer à travailler.</span>
        </p>
      ) : (
        aClasser.length > 0 && (
          <p className="fp-classes__etat">
            <button type="button" className="fp-btn" onClick={classer}>
              Classer {aClasser.length > 1 ? `les ${aClasser.length} contenus` : "ce contenu"}
              {" avec Claude"}
            </button>{" "}
            <span className="fp-doux">Compris dans ton forfait. Claude range ce que disent {aClasser.length > 1 ? "ces contenus" : "cette source"} : frustrations, envies, doutes, caractéristiques.</span>
          </p>
        )
      )}
      {(err || d.erreurCollages) && (
        <p role="alert" className="fp-alerte">
          {err || d.erreurCollages}
        </p>
      )}
      {["avis", "site", "descriptif"].map((g) => {
        const l = infos.filter((x) => genre(x) === g);
        if (!l.length) return null;
        const [titre, rubriques] = GROUPES[g];
        const connus = new Set(rubriques.map(([k]) => k));
        const volets = [...rubriques.map(([k, t]) => [t, l.filter((x) => x.sous === k)]), ["Autres", l.filter((x) => !connus.has(x.sous))]].filter(([, y]) => y.length);
        return (
          <div key={g} className="fp-classes__bloc">
            <h3>
              {titre}
              {g === "site" && <span className="fp-doux fp-classes__sites">{nomsDesSites(docs)}</span>}
            </h3>
            <p className="fp-doux">Classé par l'IA, avec les phrases exactes. {g === "avis" ? "À utiliser pour comprendre les clients, pas comme preuve pour ton produit." : g === "site" ? "Ces sites résument des avis et des estimations : utile pour te situer, pas comme preuve." : "C'est le vendeur qui parle : à vérifier sur ton produit."}</p>
            {volets.map(([t, y]) => (
              <details key={t} className="fp-volet">
                <summary>
                  <Icone nom="droite" />
                  {t} <span className="fp-doux">{y.length}</span>
                </summary>
                <ul className="fp-classes__liste">
                  {[...y].sort((a, b) => (b.nbAvis ?? 0) - (a.nbAvis ?? 0)).map((x) => (
                    <li key={x.id}>
                      <p>
                        {x.texte}
                        {x.nbAvis > 0 && <span className="fp-classes__n">{x.nbAvis} avis sur {x.totalAvis}</span>}
                      </p>
                      {x.sources[0].extraits.map((e, j) => (
                        <q key={j}>{e.replace(/^#\d+ /, "")}</q>
                      ))}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        );
      })}
    </section>
  );
}
