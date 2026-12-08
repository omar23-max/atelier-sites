// Statistiques des pubs d'un produit + « Pubs à modeler » (2026-12-08), sur le
// modèle de la page produit de Whitelabeler. Tout vient d'un relevé
// WinningHunter daté (server/pubs-produit.mjs) ou des chiffres déjà gardés dans
// la fiche (Whitelabeler) : rien n'est calculé au-delà de ce qu'ils contiennent,
// une donnée absente s'affiche « non relevée ».
import { useEffect, useState } from "react";
import "./stats-pubs.css";

const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");
const jourCourt = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) : "");
const ecart = (avant, apres) => (avant > 0 && apres != null ? Math.round(((apres - avant) / avant) * 100) : null);
const signe = (v) => (v == null ? "" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} %`);
const argent = (v) => (v == null ? "" : v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(".", ",")} M$` : v >= 1e3 ? `${Math.round(v / 1e3)} k$` : `${Math.round(v)} $`);
const drapeau = (c) => String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0)));
const NOM_PAYS = { US: "États-Unis", CA: "Canada", GB: "Royaume-Uni", AU: "Australie", NZ: "Nouvelle-Zélande", FR: "France", DE: "Allemagne", IT: "Italie", ES: "Espagne", IE: "Irlande", NO: "Norvège", AE: "Émirats arabes unis", NL: "Pays-Bas", BE: "Belgique", CH: "Suisse", AT: "Autriche", SE: "Suède", DK: "Danemark" };
const NIVEAU = { winning: "Gagnante", established: "Gagnante", scaling: "En montée", potential: "En montée", testing: "En test", unestablished: "En test" };
const niveau = (s) => NIVEAU[String(s ?? "").toLowerCase()] ?? "";
const mesure = (mesures, nom) => (mesures ?? []).find(([k]) => k === nom)?.[1] ?? null;

export function StatsPubs({ id, aussi = null, lien = "", mesures = [], projet = null, onReleve = null }) {
  const [etat, setEtat] = useState(null);
  const [domaine, setDomaine] = useState("");
  const [msg, setMsg] = useState(null);
  const [msgTel, setMsgTel] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [coches, setCoches] = useState([]);
  const [toutes, setToutes] = useState(false);
  const charger = () =>
    fetch(`/api/candidats/pubs/${id}${aussi ? `?aussi=${aussi}` : ""}`)
      .then((r) => r.json())
      .then((e) => {
        setEtat(e);
        setDomaine((d) => d || e.releve?.domaine || domaineDe(lien));
      })
      .catch(() => setEtat({ releve: null, telecharges: [] }));
  useEffect(() => {
    setEtat(null);
    setCoches([]);
    setDomaine("");
    charger();
  }, [id, aussi]);

  async function relever() {
    setOccupe(true);
    setMsg("Relevé en cours chez WinningHunter (1 crédit)…");
    try {
      const r = await fetch(`/api/candidats/pubs/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domaine }) }).then((x) => x.json());
      if (r.error) return setMsg(`⚠ ${r.error}`);
      setMsg(r.releve.trouvees ? null : "Aucune pub active trouvée pour cette adresse chez WinningHunter. Vérifie l'adresse de la boutique.");
      setCoches([]);
      await charger();
      onReleve?.();
    } catch {
      setMsg("⚠ Le relevé n'a pas abouti. Réessaie dans un moment.");
    } finally {
      setOccupe(false);
    }
  }
  async function telecharger() {
    setOccupe(true);
    setMsgTel(`Téléchargement de ${coches.length} pub(s)…`);
    try {
      const r = await fetch(`/api/candidats/pubs/${etat.id}/telecharger`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cles: coches, projet }) }).then((x) => x.json());
      if (r.error) return setMsgTel(`⚠ ${r.error}`);
      const ko = r.items.filter((i) => !i.ok);
      setMsgTel(`${r.items.length - ko.length} pub(s) rangée(s) dans les fichiers du produit${r.projet ? ` et dans la médiathèque du projet « ${r.projet} »` : ""}.${ko.length ? ` ${ko.length} n'a pas pu être téléchargée (${ko[0].error}).` : ""}`);
      setCoches([]);
      await charger();
    } catch {
      setMsgTel("⚠ Le téléchargement n'a pas abouti.");
    } finally {
      setOccupe(false);
    }
  }

  if (!etat) return <section className="sp"><p className="sp-muted">Lecture des statistiques des pubs…</p></section>;
  const r = etat.releve;
  const fichiers = etat.telecharges ?? [];
  const local = (p) => {
    const v = fichiers.find((f) => f.startsWith(`wh-${p.cle}.`) && /\.(mp4|webm|mov)$/.test(f));
    const im = fichiers.find((f) => f.startsWith(`wh-${p.cle}.`) && /\.(jpg|png|webp|gif)$/.test(f));
    const url = (f) => (f ? `/api/candidats/pubs/${etat.id}/media/${f}` : null);
    return v || im ? { video: url(v), image: url(im) } : null;
  };
  const venteWL = mesure(mesures, "Ventes estimées (30 j)");
  const dateWL = mesure(mesures, "Repéré par Whitelabeler");

  const entete = (
    <div className="sp-entete">
      <div>
        <h3>Statistiques des pubs</h3>
        <p className="sp-muted">
          {r
            ? `Relevé WinningHunter du ${jour(r.le)} · ${r.domaine} · ${r.trouvees} pub${r.trouvees > 1 ? "s" : ""} active${r.trouvees > 1 ? "s" : ""} relevée${r.trouvees > 1 ? "s" : ""} (les mieux classées par WinningHunter). Les chiffres sont ceux de ce jour-là.`
            : "Pas encore de relevé pour ce produit. Un relevé lit chez WinningHunter les 30 meilleures pubs actives de la boutique (Facebook et Instagram) et coûte 1 crédit."}
        </p>
      </div>
      <div className="sp-releve">
        <input value={domaine} onChange={(e) => setDomaine(e.target.value)} placeholder="adresse de la boutique (ex. mindlyplay.com)" aria-label="Adresse de la boutique" />
        <button type="button" className="sp-btn" disabled={occupe || !domaine || !etat.cle} onClick={relever}>
          {r ? "↻ Mettre à jour (1 crédit)" : "📊 Relever les pubs (1 crédit)"}
        </button>
      </div>
      {!etat.cle && <p className="sp-alerte">La clé WinningHunter n'est pas enregistrée : colle-la une fois dans le Canvas (bouton WH).</p>}
      {msg && <p className="sp-msg">{msg}</p>}
    </div>
  );
  if (!r || !r.trouvees) return <section className="sp">{entete}</section>;

  // ---- Chiffres tirés du relevé ----
  const a = r.actives ?? {};
  const top = [...r.pubs].sort((x, y) => (x.rang ?? 999) - (y.rang ?? 999)).slice(0, 8);
  const parDuree = [...top].filter((p) => p.jours != null).sort((x, y) => y.jours - x.jours);
  const max = Math.max(90, ...parDuree.map((p) => p.jours));
  const plus90 = top.filter((p) => (p.jours ?? 0) >= 90).length;
  const comptePays = {};
  for (const p of r.pubs) for (const c of new Set(p.pays)) comptePays[c] = (comptePays[c] ?? 0) + 1;
  const pays = Object.entries(comptePays).sort((x, y) => y[1] - x[1]).slice(0, 6);
  const depuis30 = r.pubs.filter((p) => p.debut && new Date(r.le) - new Date(p.debut) <= 30 * 86400000);
  const affichees = toutes ? [...r.pubs].sort((x, y) => (x.rang ?? 999) - (y.rang ?? 999)) : top;

  return (
    <section className="sp">
      {entete}

      <div className="sp-tuiles">
        <div className="sp-tuile">
          <small>Pubs actives</small>
          <b>{a.maintenant ?? "non relevé"}</b>
          {a.maintenant != null && a.m1 != null && <span className={ecart(a.m1, a.maintenant) < 0 ? "sp-bas" : "sp-haut"}>{signe(ecart(a.m1, a.maintenant))} en 1 mois</span>}
        </div>
        <div className="sp-tuile">
          <small>Évolution sur 3 mois</small>
          <b>{a.m3 != null && a.maintenant != null ? signe(ecart(a.m3, a.maintenant)) || "non calculable" : "non relevé"}</b>
          {a.m3 != null && a.maintenant != null && <span className="sp-muted">{a.m3} → {a.maintenant} pubs</span>}
        </div>
        <div className="sp-tuile">
          <small>Tournent depuis 90 jours ou plus</small>
          <b>{plus90} sur {top.length}</b>
          <span className="sp-muted">des meilleures pubs</span>
        </div>
        <div className="sp-tuile">
          <small>Chiffre d'affaires estimé</small>
          {venteWL ? (
            <>
              <b>{venteWL.replace(/\s*\(.*$/, "")}</b>
              <span className="sp-muted">sur 30 jours · {/\(/.test(venteWL) ? `fourchette ${venteWL.replace(/^[^(]*\(|\)$/g, "")} · ` : ""}estimation Whitelabeler{dateWL ? ` du ${dateWL}` : ""}</span>
            </>
          ) : r.estimation ? (
            <>
              <b>{argent(r.estimation.revenu)}{r.estimation.revenuMax ? ` à ${argent(r.estimation.revenuMax)}` : ""}</b>
              <span className="sp-muted">estimation WinningHunter{r.estimation.produit ? ` pour « ${r.estimation.produit} »` : ""}, période non précisée par WinningHunter</span>
            </>
          ) : (
            <>
              <b>non relevé</b>
              <span className="sp-muted">pas d'estimation dans nos données</span>
            </>
          )}
        </div>
      </div>

      <div className="sp-grille2">
        <div className="sp-carte">
          <h4>Pubs actives</h4>
          <Courbe a={a} le={r.le} />
          <p className="sp-muted">Nombre de pubs actives des pages Facebook de la boutique{r.pages?.length ? ` (${r.pages.join(", ")})` : ""}, aux 5 dates données par WinningHunter.</p>
        </div>
        <div className="sp-carte">
          <h4>Depuis combien de temps tournent les meilleures pubs</h4>
          <ul className="sp-durees">
            {parDuree.map((p) => (
              <li key={p.cle}>
                <span className="sp-mini">{p.poster || p.image ? <img src={p.poster || p.image} alt="" loading="lazy" /> : null}</span>
                <span className="sp-piste">
                  <span className={`sp-barre${p.jours >= 90 ? " sp-barre--fort" : ""}`} style={{ width: `${Math.max(3, (p.jours / max) * 100)}%` }} />
                  <span className="sp-repere" style={{ left: `${(90 / max) * 100}%` }} title="90 jours" />
                </span>
                <b>{p.jours} j</b>
              </li>
            ))}
          </ul>
          <p className="sp-muted">Les {top.length} pubs les mieux classées par WinningHunter. Le trait marque 90 jours : une pub qui dure aussi longtemps est en général rentable.</p>
        </div>
        <div className="sp-carte">
          <h4>Où les pubs tournent</h4>
          {pays.length ? (
            <ul className="sp-pays">
              {pays.map(([c, n]) => (
                <li key={c}>
                  <span>{drapeau(c)} {NOM_PAYS[c] ?? c}</span>
                  <span className="sp-piste"><span className="sp-barre" style={{ width: `${(n / r.pubs.length) * 100}%` }} /></span>
                  <b>{Math.round((n / r.pubs.length) * 100)} %</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sp-muted">Pays non relevés.</p>
          )}
          <p className="sp-muted">Part des {r.pubs.length} pubs relevées qui visent chaque pays (une pub vise souvent plusieurs pays).</p>
        </div>
        <div className="sp-carte">
          <h4>Pubs récentes</h4>
          <p className="sp-gros"><b>{depuis30.length}</b> sur {r.pubs.length} ont démarré dans les 30 jours avant le relevé.</p>
          {depuis30.length > 0 && (
            <ul className="sp-recentes">
              {depuis30.slice(0, 6).map((p) => (
                <li key={p.cle}>{jourCourt(p.debut)} · {p.titre || p.texte.slice(0, 80) || "pub sans texte"}{niveau(p.score) ? ` · ${niveau(p.score)}` : ""}</li>
              ))}
            </ul>
          )}
          {r.visites != null && <p className="sp-muted">Visites de la boutique : environ {r.visites.toLocaleString("fr-CA")} par mois (WinningHunter).</p>}
        </div>
      </div>

      <div className="sp-modeler">
        <div className="sp-entete">
          <div>
            <h3>Pubs à modeler</h3>
            <p className="sp-muted">Les meilleures pubs actives de la marque, dans l'ordre de WinningHunter. Coche celles à garder : elles vont dans les fichiers du produit, puis dans la médiathèque du projet{projet ? ` (« ${projet} »)` : " quand tu l'envoies vers un projet"}.</p>
          </div>
          <div className="sp-releve">
            <button type="button" className="sp-lien" onClick={() => setCoches(coches.length ? [] : affichees.map((p) => p.cle).filter((c) => !local({ cle: c })).slice(0, 12))}>
              {coches.length ? "Tout décocher" : "Tout cocher"}
            </button>
            <button type="button" className="sp-btn" disabled={occupe || !coches.length} onClick={telecharger}>
              ⬇ Télécharger la sélection ({coches.length})
            </button>
          </div>
          {msgTel && <p className="sp-msg">{msgTel}</p>}
        </div>
        <div className="sp-pubs">
          {affichees.map((p) => {
            const l = local(p);
            const video = l?.video || p.video;
            const image = l?.image || p.poster || p.image;
            return (
              <figure key={p.cle} className={`sp-pub${coches.includes(p.cle) ? " sp-pub--coche" : ""}`}>
                <div className="sp-media">
                  {video ? <video src={video} poster={image || undefined} controls preload="none" playsInline /> : image ? <img src={image} alt="" loading="lazy" /> : <span className="sp-muted">Fichier non disponible chez WinningHunter</span>}
                  {p.rang != null && <span className="sp-rang">n° {p.rang}</span>}
                </div>
                <figcaption>
                  <span>En ligne depuis le {jourCourt(p.debut)}{p.jours != null ? ` · ${p.jours} j` : ""}{niveau(p.score) ? ` · ${niveau(p.score)}` : ""}</span>
                  {p.titre && <span className="sp-muted">{p.titre}</span>}
                  {l ? (
                    <span className="sp-ok">✓ téléchargée</span>
                  ) : (
                    <label className="sp-coche">
                      <input type="checkbox" checked={coches.includes(p.cle)} disabled={!coches.includes(p.cle) && coches.length >= 12} onChange={(e) => setCoches(e.target.checked ? [...coches, p.cle] : coches.filter((c) => c !== p.cle))} /> Garder
                    </label>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
        {r.pubs.length > top.length && (
          <button type="button" className="sp-lien" onClick={() => setToutes(!toutes)}>
            {toutes ? `Voir seulement les ${top.length} meilleures` : `Voir les ${r.pubs.length} pubs relevées`}
          </button>
        )}
      </div>
    </section>
  );
}

function domaineDe(t) {
  try {
    const s = String(t ?? "").trim();
    return s ? new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, "").toLowerCase() : "";
  } catch {
    return "";
  }
}

// Courbe des pubs actives : seulement les points donnés par WinningHunter.
function Courbe({ a, le }) {
  const t = new Date(le).getTime();
  const pts = [
    ["il y a 3 mois", a.m3, 90],
    ["il y a 1 mois", a.m1, 30],
    ["il y a 2 sem.", a.s2, 14],
    ["il y a 1 sem.", a.s1, 7],
    ["relevé", a.maintenant, 0],
  ].filter(([, v]) => v != null);
  if (pts.length < 2) return <p className="sp-muted">Pas assez de points pour une courbe (non relevés).</p>;
  const W = 520, H = 190, G = 34, D = 14, HAUT = 18, BAS = 30;
  const vmax = Math.max(...pts.map(([, v]) => v)) * 1.15 || 1;
  const x = (j) => G + ((90 - j) / 90) * (W - G - D);
  const y = (v) => HAUT + (1 - v / vmax) * (H - HAUT - BAS);
  const ligne = pts.map(([, v, j], i) => `${i ? "L" : "M"}${x(j).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const aire = `${ligne} L${x(pts.at(-1)[2]).toFixed(1)},${H - BAS} L${x(pts[0][2]).toFixed(1)},${H - BAS} Z`;
  const variations = [["1 sem.", a.s1], ["2 sem.", a.s2], ["1 mois", a.m1], ["3 mois", a.m3]].filter(([, v]) => v != null && a.maintenant != null);
  return (
    <>
      <svg className="sp-courbe" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Évolution du nombre de pubs actives">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={G} x2={W - D} y1={y(vmax * f)} y2={y(vmax * f)} className="sp-grille-l" />
            <text x={G - 6} y={y(vmax * f) + 4} textAnchor="end">{Math.round(vmax * f)}</text>
          </g>
        ))}
        <path d={aire} className="sp-aire" />
        <path d={ligne} className="sp-ligne" />
        {pts.map(([lab, v, j]) => (
          <g key={lab}>
            <circle cx={x(j)} cy={y(v)} r="4" className="sp-point" />
            <text x={x(j)} y={y(v) - 9} textAnchor="middle" className="sp-val">{v}</text>
            <text x={x(j)} y={H - 12} textAnchor="middle">{jourCourt(t - j * 86400000)}</text>
          </g>
        ))}
      </svg>
      <p className="sp-variations">
        {variations.map(([lab, v]) => {
          const e = ecart(v, a.maintenant);
          return (
            <span key={lab}>
              {lab} <b className={e < 0 ? "sp-bas" : "sp-haut"}>{e == null ? "—" : signe(e)}</b>
            </span>
          );
        })}
      </p>
    </>
  );
}
