// Chapitre « Pubs TikTok » de la fiche (2026-12-12). Les pubs viennent de WinningHunter, trouvées par
// « Décortiquer avec Claude » ou cherchées ici (server/pubs-tiktok.mjs). WinningHunter connaît peu de pubs
// TikTok, souvent anciennes : la date où chacune a été vue pour la dernière fois est toujours affichée.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Lecteur, Provenance, domaineDe, estDomaine, jour, nomCourt } from "./StatsPubs.jsx";
import "./stats-pubs.css";

const nb = (v) => (v == null ? null : v.toLocaleString("fr-CA"));
const MODE = { analyse: "analyse des pubs de", sujet: "sujet demandé à Claude :", boutique: "boutique", "mot-cle": "recherche" };
// « 2026-03-05 » est un jour, pas une heure : midi évite de tomber la veille au Québec.
const OU = { dite: "dite dans la vidéo", "écran": "écrite à l'écran", texte: "tirée du texte" };
const PRIX_ANGLE = 0.01; // $ par vidéo, mesuré le 2026-12-12 : environ 2 100 jetons lus et 700 écrits
const leJour = (d) => (d ? jour(`${d}T12:00:00`) : "date inconnue");

function Media({ p, onOuvrir }) {
  const [sansImage, setSansImage] = useState(false);
  const [rate, setRate] = useState(false);
  useEffect(() => (setSansImage(false), setRate(false)), [p.image, p.video]);
  if (p.image && !sansImage)
    return (
      <button type="button" className="sp-tt__voir" onClick={onOuvrir} title="Voir la pub ici" aria-label={`Voir la pub de ${p.marque}`}>
        <img src={p.image} alt="" loading="lazy" onError={() => setSansImage(true)} onLoad={(e) => e.currentTarget.naturalWidth < 20 && setSansImage(true)} />
        {p.video && <span className="sp-tt__lire" aria-hidden="true">▶</span>}
      </button>
    );
  // Certains aperçus sont une image vide d'un point : la vidéo montre alors sa première image.
  if (p.video && !rate) return <video src={p.video} controls preload="metadata" playsInline onError={() => setRate(true)} />;
  return <span className="sp-muted sp-tt__vide">Aperçu non fourni par WinningHunter</span>;
}

export function PubsTiktok({ id, aussi = null, version = 0, domaine = "", nom = "", projet = null, fente = null }) {
  const [etat, setEtat] = useState(null);
  const [saisie, setSaisie] = useState(() => domaine || nomCourt(nom));
  const [msg, setMsg] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [lecteur, setLecteur] = useState(null);
  const [marque, setMarque] = useState("");
  const [tri, setTri] = useState("vue");
  const [coches, setCoches] = useState([]);
  const [toutes, setToutes] = useState(false);
  const [voirRetirees, setVoirRetirees] = useState(false);
  const [msgAngle, setMsgAngle] = useState(null);
  const q = aussi ? `?aussi=${aussi}` : "";
  const charger = () =>
    fetch(`/api/candidats/pubs/${id}/tiktok${q}`)
      .then((r) => r.json())
      .then((e) => setEtat(e.error ? { pubs: [], retirees: [], recherches: [], erreur: e.error } : e))
      .catch(() => setEtat({ pubs: [], retirees: [], recherches: [], erreur: "lecture impossible" }));
  useEffect(() => {
    charger();
  }, [id, aussi, version]);

  const envoyer = (ou, action, corps) => fetch(`/api/candidats/pubs/${ou}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).then((x) => x.json());
  // Les pubs peuvent être rangées sous la fiche ou sous sa case de la grille : une demande par endroit.
  const parLieu = (pubs) => Object.entries(pubs.reduce((o, p) => ({ ...o, [p.ou]: [...(o[p.ou] ?? []), p.cle] }), {}));
  async function faire(texte, travail) {
    setOccupe(true);
    setMsg(texte);
    try {
      setMsg(await travail());
    } catch (e) {
      setMsg(`⚠ ${e.message || "La demande n'a pas abouti."}`);
    } finally {
      setOccupe(false);
    }
  }
  const boutique = estDomaine(saisie);
  const chercher = () =>
    faire(`Recherche en cours chez WinningHunter (${boutique ? "1 crédit" : "2 crédits"})…`, async () => {
      const r = await envoyer(id, `tiktok${q}`, boutique ? { domaine: saisie } : { motCle: saisie });
      if (r.error) throw new Error(r.error);
      setEtat(r);
      setMarque("");
      const n = r.recherche.nouvelles;
      if (!r.recherche.trouvees) return `WinningHunter ne connaît aucune pub TikTok pour « ${saisie} ». ${boutique ? "Essaie le nom de la marque, ou des mots en anglais." : "Essaie des mots plus courts, en anglais."}`;
      return `${r.recherche.trouvees} pub${r.recherche.trouvees > 1 ? "s" : ""} trouvée${r.recherche.trouvees > 1 ? "s" : ""}, dont ${n || "aucune"} nouvelle${n > 1 ? "s" : ""}.${boutique ? "" : " Une recherche par mots ramène aussi du hors-sujet : retire ce qui ne te sert pas."}`;
    });
  const surOrdinateur = (url) => {
    const a = document.createElement("a");
    a.href = `${url}?telecharger`;
    a.download = "";
    document.body.append(a);
    a.click();
    a.remove();
  };
  // Une seule pub (2026-12-12) : aussi enregistrée sur l'ordinateur, comme pour les pubs Meta.
  const telecharger = (pubs, ordinateur = false) =>
    faire(`Téléchargement de ${pubs.length} pub${pubs.length > 1 ? "s" : ""}…`, async () => {
      let ok = 0;
      const ko = [];
      for (const [ou, cles] of parLieu(pubs)) {
        const r = await envoyer(ou, "telecharger", { cles, projet });
        if (r.error) throw new Error(r.error);
        ok += r.items.filter((i) => i.ok).length;
        const f = ordinateur && r.items[0]?.ok && (r.telecharges ?? []).find((x) => x.startsWith(`wh-${cles[0]}.`) && /\.(mp4|webm|mov)$/.test(x));
        if (f) surOrdinateur(`/api/candidats/pubs/${ou}/media/${f}`);
        ko.push(...r.items.filter((i) => !i.ok));
      }
      setCoches([]);
      await charger();
      return `${ok} pub${ok > 1 ? "s" : ""} ${ordinateur && ok ? "téléchargée et " : ""}rangée${ok > 1 ? "s" : ""} dans les fichiers du produit${projet ? ` et dans la médiathèque du projet « ${projet} »` : ""}.${ko.length ? ` ${ko.length} n'a pas pu être téléchargée (${ko[0].error}).` : ""}`;
    });
  const changer = (action, pubs) =>
    faire(null, async () => {
      for (const [ou, cles] of parLieu(pubs)) {
        const r = await envoyer(ou, action, { cles });
        if (r.error) throw new Error(r.error);
      }
      setCoches((l) => l.filter((c) => !pubs.some((p) => p.cle === c)));
      await charger();
      return `${pubs.length} pub${pubs.length > 1 ? "s" : ""} ${action === "retirer" ? "retirée" : "remise"}${pubs.length > 1 ? "s" : ""}.`;
    });

  if (!etat) return <section className="sp"><p className="sp-muted">Lecture des pubs TikTok…</p></section>;
  const { pubs, retirees, recherches } = etat;
  const comptes = pubs.reduce((m, p) => m.set(p.marque, (m.get(p.marque) ?? 0) + 1), new Map());
  const marques = [...comptes].sort((a, b) => b[1] - a[1]);
  const choisie = comptes.has(marque) ? marque : ""; // une marque retirée ne laisse pas une liste vide
  const liste = pubs
    .filter((p) => !choisie || p.marque === choisie)
    .sort((a, b) => (tri === "aimes" ? (b.aimes ?? 0) - (a.aimes ?? 0) : tri === "depense" ? (b.depense_estimee_usd ?? 0) - (a.depense_estimee_usd ?? 0) : String(b.derniere_vue).localeCompare(String(a.derniere_vue))));
  const montrees = toutes ? liste : liste.slice(0, 8);
  const selection = pubs.filter((p) => coches.includes(p.cle));
  const aTelecharger = selection.filter((p) => !p.telechargee); // jamais deux fois la même
  const derniere = recherches[0];
  // Angles (2026-12-12) : la sélection si des pubs sont choisies, sinon la marque affichée. Jamais deux fois la même.
  const aAnalyser = (selection.length ? selection : liste).filter((p) => !p.angle).slice(0, 30);
  async function chercherAngles() {
    const n = aAnalyser.length;
    if (!window.confirm(`L'IA (Gemini Flash) va regarder et écouter ${n} vidéo${n > 1 ? "s" : ""} TikTok pour proposer leur angle et leur accroche. Coût estimé : environ ${Math.max(0.01, n * PRIX_ANGLE).toLocaleString("fr-CA", { maximumFractionDigits: 2 })} $ (aucun crédit WinningHunter). Continuer ?`)) return;
    setOccupe(true);
    let faites = 0;
    const ko = [];
    try {
      for (const [ou, cles] of parLieu(aAnalyser))
        for (let i = 0; i < cles.length; i += 6) {
          setMsgAngle(`Analyse en cours : ${faites + ko.length} sur ${n}… Garde cette page ouverte.`);
          const r = await envoyer(ou, "angles-tiktok", { cles: cles.slice(i, i + 6) });
          if (r.error) throw new Error(r.error);
          faites += Object.keys(r.angles).length;
          ko.push(...r.erreurs);
        }
      if (!faites && ko.length) throw new Error(`Gemini a répondu : « ${ko[0].erreur} »`);
      setMsgAngle(`✓ ${faites} pub${faites > 1 ? "s" : ""} analysée${faites > 1 ? "s" : ""}.${ko.length ? ` ${ko.length} pub${ko.length > 1 ? "s" : ""} non analysée${ko.length > 1 ? "s" : ""} : ${ko[0].erreur}` : ""}`);
    } catch (e) {
      setMsgAngle(`⚠ Arrêté après ${faites} pub${faites > 1 ? "s" : ""} : ${e.message || "la demande n'a pas abouti"}`);
    } finally {
      await charger();
      setOccupe(false);
    }
  }
  const boutonAngles = (
    <div className="sp-angles-action">
      <button type="button" className="sp-btn sp-btn--doux" disabled={occupe || !aAnalyser.length} onClick={chercherAngles} title={selection.length ? "Seulement les pubs choisies" : choisie ? `Seulement les pubs de ${choisie}` : "Toutes les pubs TikTok gardées"}>
        {aAnalyser.length ? `Trouver l'angle ${selection.length ? "de la sélection" : "des pubs TikTok"} (${aAnalyser.length})` : "Angles déjà trouvés"}
      </button>
      {msgAngle && <span className="sp-msg" role="status">{msgAngle}</span>}
    </div>
  );
  const parType = [...liste.filter((p) => p.angle).reduce((m, p) => m.set(p.angle.type, [...(m.get(p.angle.type) ?? []), p]), new Map())]
    .map(([type, l]) => ({ type, n: l.length, actives: l.filter((p) => p.etat === "en cours").length, mieux: [...l].sort((a, b) => Boolean(b.angle.accroche) - Boolean(a.angle.accroche) || (b.aimes ?? 0) - (a.aimes ?? 0))[0] }))
    .sort((a, b) => b.n - a.n || (b.mieux.aimes ?? 0) - (a.mieux.aimes ?? 0));
  const blocAngles = pubs.length > 0 && (
    <div className="sp sp-angles-fiche sp-tt__angles">
      <h4>Angle de chaque pub{choisie ? ` de ${choisie}` : ""}, par Gemini</h4>
      <p className="sp-muted">
        {parType.length
          ? "L'IA a regardé et écouté les vidéos ; l'angle est sa proposition. WinningHunter ne mesure pas de façon sûre la durée des pubs TikTok : le classement se fait par nombre de pubs."
          : "Leurs angles ne sont pas encore cherchés. L'IA regarde et écoute chaque vidéo, puis propose son angle et recopie son accroche."}
      </p>
      {parType.length > 0 && (
        <table className="fp-table fp-angles">
          <thead>
            <tr>
              <th>Angle</th>
              <th className="fp-n">Pubs</th>
              <th className="fp-n">En cours</th>
              <th>Accroche de la pub la plus aimée</th>
            </tr>
          </thead>
          <tbody>
            {parType.map((g) => (
              <tr key={g.type}>
                <td><b>{g.type}</b></td>
                <td className="fp-n">{g.n}</td>
                <td className="fp-n">{g.actives}</td>
                <td>
                  {g.mieux.angle.accroche ? <>« {g.mieux.angle.accroche} » </> : `${g.mieux.angle.angle} `}
                  <span className="fp-petit fp-doux">{[g.mieux.marque, g.mieux.angle.accroche && OU[g.mieux.angle.ou], g.mieux.aimes != null && `${nb(g.mieux.aimes)} j'aime`].filter(Boolean).join(", ")}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {boutonAngles}
    </div>
  );

  return (
    <section className="sp">
      {fente && blocAngles && createPortal(blocAngles, fente)}
      {lecteur && <Lecteur {...lecteur} onFermer={() => setLecteur(null)} />}
      <div className="sp-entete">
        <div>
          <p className="sp-muted">
            {derniere
              ? `${pubs.length} pub${pubs.length > 1 ? "s" : ""} TikTok gardée${pubs.length > 1 ? "s" : ""}. Dernier ajout le ${jour(derniere.le)} (${MODE[derniere.mode] ?? "recherche"} « ${derniere.valeur} »).`
              : "Aucune pub TikTok pour l'instant. Cherche ici, ou lance « Décortiquer avec Claude » dans la partie Angles : les pubs qu'il trouve arrivent ici et leur analyse va dans « Angles »."}{" "}
            WinningHunter connaît peu de pubs TikTok et beaucoup sont anciennes : regarde la date de chacune.
          </p>
        </div>
        <div className="sp-commande">
          <div className="sp-releve sp-releve--barre">
            <input value={saisie} onChange={(e) => setSaisie(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !occupe && etat.cle && saisie.trim().length > 2 && chercher()} placeholder="adresse d'une boutique (mantasleep.com) ou mots en anglais (sleep headphones)" aria-label="Boutique ou mots à chercher sur TikTok" />
            <button type="button" className="sp-btn" disabled={occupe || saisie.trim().length < 3 || !etat.cle} onClick={chercher}>
              {boutique ? `Chercher les pubs de ${domaineDe(saisie).slice(0, 30)} (1 crédit)` : "Chercher avec ces mots (2 crédits)"}
            </button>
          </div>
        </div>
        {etat.cle === false && <p className="sp-alerte">La clé WinningHunter n'est pas enregistrée : colle-la une fois dans le Canvas (bouton WH).</p>}
        {etat.erreur && <p className="sp-alerte">Pubs TikTok non lues : {etat.erreur}</p>}
        {msg && <p className="sp-msg" role="status">{msg}</p>}
      </div>
      {pubs.length > 0 && (
        <div className="sp-modeler">
          <div className="sp-releve">
            {marques.length > 1 && (
              <label className="sp-tt__marque">
                Marque{" "}
                <select value={choisie} onChange={(e) => setMarque(e.target.value)}>
                  <option value="">toutes ({pubs.length})</option>
                  {marques.map(([m, n]) => (
                    <option key={m} value={m}>{m} ({n})</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Trier par{" "}
              <select value={tri} onChange={(e) => setTri(e.target.value)}>
                <option value="vue">vue le plus récemment</option>
                <option value="aimes">mentions « j'aime »</option>
                <option value="depense">dépense estimée</option>
              </select>
            </label>
            <button type="button" className="sp-btn" disabled={occupe || !aTelecharger.length} onClick={() => telecharger(aTelecharger)} title="Ranger ces pubs dans les fichiers du produit, sans les enregistrer sur ton ordinateur">Télécharger la sélection ({aTelecharger.length})</button>
            <button type="button" className="sp-dl sp-retirer" disabled={occupe || !selection.length} onClick={() => changer("retirer", selection)} title="Les enlever de la fiche (tu pourras les remettre)">Retirer la sélection ({selection.length})</button>
          </div>
          {boutonAngles}
          <div className="sp-pubs">
            {montrees.map((p) => (
              <figure key={p.cle} className={`sp-pub${coches.includes(p.cle) ? " sp-pub--coche" : ""}`}>
                <div className="sp-media">
                  <Media p={p} onOuvrir={() => setLecteur({ video: p.video, image: p.image })} />
                  {p.telechargee && <span className="sp-deja" title="Déjà rangée dans les fichiers du produit">✓ Déjà téléchargée</span>}
                </div>
                <figcaption>
                  <Provenance adresse={/tiktok\.com/.test(p.page_de_vente || "") ? "" : p.page_de_vente} page={p.marque} nomPage="Compte" />
                  <span>{p.etat === "en cours" ? "En cours" : `Vue pour la dernière fois le ${leJour(p.derniere_vue)}`}</span>
                  <span>{[p.aimes != null && `${nb(p.aimes)} j'aime`, p.depense_estimee_usd != null && `environ ${nb(p.depense_estimee_usd)} $ US`].filter(Boolean).join(" · ")}</span>
                  {p.angle && (
                    <span className="sp-angle" title={p.angle.vu === "vidéo" ? "Proposé par l'IA après avoir regardé et écouté la vidéo" : "Proposé par l'IA sans la vidéo, qui n'a pas pu être lue"}>
                      <i>{p.angle.type}</i> {p.angle.angle}
                      {p.angle.accroche && <small> « {p.angle.accroche} » ({OU[p.angle.ou]})</small>}
                    </span>
                  )}
                  {p.texte && <span className="sp-muted sp-tt__texte" title={p.texte}>{p.texte}</span>}
                  <span className="sp-actions-pub">
                    {p.telechargee ? (
                      <a className="sp-dl" style={{ textDecoration: "none" }} href={`${p.telechargee}?telecharger`} download title="Enregistrer la pub sur ton ordinateur">Enregistrer à nouveau</a>
                    ) : (
                      p.video && <button type="button" className="sp-dl" disabled={occupe} onClick={() => telecharger([p], true)} title="Enregistrer la pub sur ton ordinateur (elle est aussi rangée dans les fichiers du produit)">Télécharger</button>
                    )}
                    <button type="button" className="sp-dl sp-retirer" disabled={occupe} onClick={() => changer("retirer", [p])} title="Enlever cette pub de la fiche (tu pourras la remettre)">Retirer</button>
                    {/^https?:/.test(p.page_de_vente) && <a className="sp-voirfb" href={p.page_de_vente} target="_blank" rel="noreferrer">Page de vente ↗</a>}
                    <a className="sp-voirfb" href={p.lien} target="_blank" rel="noreferrer" title="Il faut être connecté à ton compte WinningHunter">WinningHunter ↗</a>
                  </span>
                  <label className="sp-coche">
                    <input type="checkbox" checked={coches.includes(p.cle)} disabled={!coches.includes(p.cle) && coches.length >= 12} onChange={(e) => setCoches(e.target.checked ? [...coches, p.cle] : coches.filter((c) => c !== p.cle))} /> Choisir
                  </label>
                </figcaption>
              </figure>
            ))}
          </div>
          {liste.length > 8 && <button type="button" className="sp-lien" onClick={() => setToutes(!toutes)}>{toutes ? "Voir seulement les 8 premières" : `Voir les ${liste.length} pubs`}</button>}
          <p className="sp-muted">La dépense est une estimation de WinningHunter. Les pubs téléchargées vont dans les fichiers du produit, puis dans la médiathèque du projet.</p>
        </div>
      )}
      {retirees.length > 0 && (
        <div className="sp-retirees">
          <button type="button" className="sp-lien" aria-expanded={voirRetirees} onClick={() => setVoirRetirees(!voirRetirees)}>{voirRetirees ? "Cacher" : "Voir"} {retirees.length > 1 ? `les ${retirees.length} pubs retirées` : "la pub retirée"}</button>
          {voirRetirees && (
            <ul>
              {retirees.map((p) => (
                <li key={p.cle}>
                  <span><b>{p.marque} · </b>{p.texte?.slice(0, 60) || "Pub sans texte"}</span>
                  <button type="button" className="sp-dl" disabled={occupe} onClick={() => changer("remettre", [p])}>Remettre</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
