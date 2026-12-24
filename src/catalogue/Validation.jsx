// Étape « Validation produit » (refonte guidée, lot 3, 2026-11-23) et
// étape « Publicités » (entrée vers Studio, Canvas et Mirror ; lot 4 à venir).
import { ChoixIA, moteurChoisi, useMoteur } from "./moteur-agents.jsx";
import { useEffect, useState } from "react";

const VERDICT = {
  GO: ["GO", "Le produit tient la route : on peut lancer.", "is-go"],
  GO_CONDITIONS: ["GO avec conditions", "Possible, à condition de régler les points ci-dessous.", "is-cond"],
  ALTERNATIVES: ["Chercher mieux", "Signal faible : possible, mais un autre produit ou un autre angle ferait sans doute mieux.", "is-cond"],
  NO_GO: ["NON", "Trop de signaux contre : mieux vaut changer de produit ou attendre.", "is-no"],
};
const liste = (a) => (Array.isArray(a) ? a.filter(Boolean) : a ? [a] : []);

export function ValidationTab({ project, pages = [], onSave, onMessage }) {
  const [etat, setEtat] = useState(null);
  const [err, setErr] = useState(null);
  async function charger() {
    const e = await fetch(`/api/validation/${project.id}`).then((r) => r.json()).catch(() => null);
    setEtat(e);
    return e;
  }
  useEffect(() => {
    charger();
  }, [project.id]);
  const enCours = etat?.statut === "en cours";
  useEffect(() => {
    if (!enCours) return;
    const t = setInterval(async () => {
      const e = await charger();
      if (e?.statut === "pret" && e.resultat?.verdict) {
        onSave({ validation: { verdict: e.resultat.verdict, score: e.resultat.score ?? null, le: e.le } });
        onMessage?.({ text: `Validation terminée : ${VERDICT[e.resultat.verdict]?.[0] ?? e.resultat.verdict}.` });
      }
    }, 4000);
    return () => clearInterval(t);
  }, [enCours, project.id]);
  // Garder le verdict malgré un changement (2026-11-25).
  async function confirmer() {
    setErr(null);
    const r = await fetch(`/api/validation/${project.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmer: true }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(b.error ?? `Erreur ${r.status}`);
    charger();
  }
  // Reprendre la validation déjà faite dans la Recherche (2026-11-25).
  async function reprendre() {
    setErr(null);
    const r = await fetch(`/api/validation/${project.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reprendre: true }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok && r.status !== 409) return setErr(b.error ?? `Erreur ${r.status}`);
    charger();
  }
  async function lancer() {
    setErr(null);
    const r = await fetch(`/api/validation/${project.id}`, { method: "POST" });
    const b = await r.json().catch(() => ({}));
    if (!r.ok && r.status !== 409) return setErr(b.error ?? `Erreur ${r.status}`);
    charger();
  }
  const R = etat?.resultat;
  const v = R ? VERDICT[R.verdict] : null;
  return (
    <section className="cat-card cat-val">
      <h3>Validation produit</h3>
      <p className="cat-muted">
        Avant de dépenser en pubs : l'agent <b>Product Validator</b> examine ton produit avec la recherche web (demande réelle, tendance, concurrents, prix du marché, coût d'achat) et rend un verdict. Il s'appuie sur tes Fondations ; ce qu'il a observé est sourcé, ce qu'il estime est dit comme une estimation.
      </p>
      {etat?.recherche && !enCours && (
        <div className="cat-val__reprise">
          <b>Déjà validé dans la Recherche</b> : « {etat.recherche.nom} »
          <ul>
            {[...etat.recherche.analyses].reverse().map((a, i) => (
              <li key={i}>
                {a.agent} · {new Date(a.le).toLocaleDateString("fr-CA")} : <b>{a.verdict ?? "pas d'avis tranché"}</b>
                {a.score != null ? ` ${a.score}/10` : ""}
                {a.marche ? ` · marché ${a.marche}` : ""}
                {a.resume ? <span className="cat-muted"> — {a.resume}</span> : null}
              </li>
            ))}
            {etat.recherche.verdictTrouve && <li className="cat-muted">Piste trouvée par l'agent de recherche : {etat.recherche.verdictTrouve}</li>}
          </ul>
          <div className="cat-actions">
            {etat.repris?.de === "recherche" ? (
              <span className="cat-muted">✓ Verdict ci-dessous repris de la Recherche{etat.repris.agent ? ` (${etat.repris.agent})` : ""}.</span>
            ) : (
              <button type="button" className="cat-btn" onClick={reprendre} title="Remet en forme le rapport complet du Product Validator déjà payé dans la Recherche : un petit appel IA (≈ 0,05 $), sans nouvelle recherche web ni crédits WinningHunter">
                Reprendre ce verdict
              </button>
            )}
            {etat.recherche.rapport && (
              <a className="cat-link" href={`/api/candidats/rapport/${etat.recherche.candidat}/${etat.recherche.rapport.fichier}`} target="_blank" rel="noopener noreferrer">
                rapport complet du {etat.recherche.rapport.agent}
              </a>
            )}
          </div>
          <p className="cat-muted">Relance une validation complète (plus bas) seulement si le marché, le produit ou l'offre ont changé depuis.</p>
        </div>
      )}
      <label className="cat-val__mots">
        <span className="cat-fd__label">Mots-clés WinningHunter (en anglais, type de produit, séparés par des virgules)</span>
        <input defaultValue={(project.validationMotsCles ?? []).join(", ")} placeholder="vide = trouvés automatiquement, ex. nfc business card, digital business card" onBlur={(e) => onSave({ validationMotsCles: e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 3) })} />
      </label>
      <div className="cat-actions">
        <button type="button" className="cat-btn" disabled={enCours} onClick={lancer}>
          {enCours ? "Analyse en cours… (1 à 3 min)" : R ? "Refaire la validation" : "Lancer la validation"}
        </button>
        {etat?.le && !enCours && <span className="cat-muted">Dernière analyse : {new Date(etat.le).toLocaleString("fr-CA")}{etat.porteSur ? (etat.aRelire?.length ? "" : " · porte sur la version actuelle du produit et de l'offre") : ""}</span>}
        {etat?.aRelire?.length > 0 && !enCours && (
          <span className="cat-vl__relire">
            ⚠ Depuis cette analyse, {etat.aRelire.map((k) => ({ produit: "le produit", commercial: "les prix ou les packs", marche: "le marché visé" })[k] ?? k).join(", ")} {etat.aRelire.length > 1 ? "ont" : "a"} changé : ce verdict porte sur l'ancienne version.{etat.aRelire.includes("commercial") ? " Relis la marge et les offres." : ""} Relance l'analyse si le changement compte.{" "}
            <button type="button" className="cat-link" onClick={confirmer} title="Le changement ne remet pas le verdict en cause : l'alerte disparaît, sans nouvelle analyse ni coût">
              Le verdict reste valable
            </button>
          </span>
        )}
      </div>
      {(err || etat?.statut === "erreur") && <p className="cat-flash is-error">⚠ {err ?? etat.erreur}</p>}
      {R && (
        <>
          <div className={`cat-val__verdict ${v?.[2] ?? ""}`}>
            <b>{v?.[0] ?? R.verdict}</b>
            {R.score != null && <span className="cat-val__score">{R.score}/10</span>}
            <p>{R.resume || v?.[1]}</p>
          </div>
          {R.signaux?.length > 0 && (
            <div className="cat-val__signaux">
              {R.signaux.map((x, i) => (
                <div key={i}>
                  <span className="cat-fd__label">{x.nom}</span>
                  <b>{x.note}/10</b> <em>{x.source}</em>
                  <p>{x.constat}</p>
                </div>
              ))}
            </div>
          )}
          {etat.winninghunter?.resume?.length > 0 && (
            <div className="cat-val__bloc">
              <span className="cat-fd__label">WinningHunter (pubs Meta actives, observées)</span>
              <ul>
                {etat.winninghunter.resume.map((w) => (
                  <li key={w.mot}>
                    « {w.mot} » : {w.pubs} pubs actives de vrais concurrents{w.releves ? ` (sur ${w.releves})` : ""}, {w.annonceurs} annonceurs{w.exclus?.length ? ` (${w.exclus.length} hors sujet écartés)` : ""}, durée médiane {w.median ?? "?"} j, {w.longues} depuis 30 j ou plus
                    {w.marques?.length > 0 && <> · en tête : {w.marques.slice(0, 4).map((m) => `${m.marque} (${m.joursMax} j)`).join(", ")}</>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="cat-val__grid">
            <Bloc titre="Demande" niveau={R.demande?.niveau} items={R.demande?.constats} />
            <Bloc titre="Tendance" niveau={R.tendance?.direction} sous={R.tendance?.saison} items={R.tendance?.constats} />
            <Bloc titre="Concurrence" niveau={R.concurrence?.niveau} items={[...liste(R.concurrence?.acteurs).map((a) => `${a.nom}${a.prix ? ` · ${a.prix}` : ""}${a.angle ? ` · ${a.angle}` : ""}`), ...liste(R.concurrence?.constats)]} />
            <Bloc titre="Marge (estimation de l'IA)" items={[R.marge?.prixMarche && `Prix du marché : ${R.marge.prixMarche}`, R.marge?.coutEstime && `Coût estimé : ${R.marge.coutEstime}`, R.marge?.commentaire]} />
            <Bloc titre="Risques" items={R.risques} />
            <Bloc titre="Conditions pour réussir" items={R.conditions} />
            <Bloc titre="À vérifier" items={R.aVerifier} />
            <Bloc titre="Prochaines actions" items={R.prochainesActions} />
          </div>
          {etat.sources?.length > 0 && (
            <p className="cat-val__sources">
              Sources :{" "}
              {etat.sources.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.titre || new URL(s.url).hostname}
                </a>
              ))}
            </p>
          )}
        </>
      )}
      <Marge project={project} onSave={onSave} recherche={etat?.recherche ?? null} page={pages[0]?.info?.name ?? null} />
    </section>
  );
}

function Bloc({ titre, niveau, sous, items }) {
  const l = liste(items);
  if (!niveau && !l.length) return null;
  return (
    <div className="cat-val__bloc">
      <span className="cat-fd__label">{titre}</span>
      {niveau && <b className="cat-val__niveau">{niveau}{sous ? ` · ${sous}` : ""}</b>}
      {l.length > 0 && (
        <ul>
          {l.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Calcul de marge (tes vrais chiffres), comme le tableau « Sourcing Strategy & Margins ».
// Calcul de marge seul (2026-12-04) : remis dans « Produit et faisabilité »
// sans le bloc Product Validator.
export function MargeTab({ project, pages = [], onSave }) {
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    fetch(`/api/validation/${project.id}`).then((r) => r.json()).then(setEtat).catch(() => setEtat(null));
  }, [project.id]);
  return (
    <section className="cat-card cat-val">
      <Marge project={project} onSave={onSave} recherche={etat?.recherche ?? null} page={pages[0]?.info?.name ?? null} />
    </section>
  );
}

function Marge({ project, onSave, recherche = null, page = null }) {
  const [m, setM] = useState(() => {
    // Rien à retaper (2026-12-16) : coût livré de la fiche, frais de 3 %, 30 $ de pub
    // par commande (règle de l'utilisateur). Enregistré seulement s'il corrige.
    const infos = project.dossier?.infos ?? [];
    const decide = String(infos.find((i) => i.cle === "coutAchat")?.valeur ?? "").match(/\d+(?:[.,]\d+)?/)?.[0];
    const livre = decide ?? infos.find((i) => i.cle === "coutLivre")?.valeur;
    const sauve = Object.fromEntries(Object.entries(project.validationMarge ?? {}).filter(([, v]) => String(v ?? "").trim() !== ""));
    return { prix: "", livraison: "0", ...(livre != null && livre !== "" ? { cout: String(livre) } : { cout: "" }), paiement: "3", cpa: "30", ...sauve };
  });
  // Supplier Scout (2026-11-26) : ses chiffres remplissent le calcul, que tu corriges ensuite.
  const scout = (recherche?.rapports ?? []).filter((x) => /supplier scout/i.test(x.agent ?? "")).sort((x, y) => String(y.le).localeCompare(String(x.le)))[0] ?? null;
  const avisScout = [...(recherche?.analyses ?? [])].reverse().find((a) => /supplier scout/i.test(a.agent ?? ""));
  const [fourn, setFourn] = useState(null); // { busy, err, note, voie }
  async function reprendreFournisseur() {
    setFourn({ busy: true });
    const r = await fetch(`/api/validation/${project.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fournisseur: true }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setFourn({ err: b?.error ?? "Échec" });
    const neuf = { ...m, ...(b.prix != null ? { prix: String(b.prix) } : {}), ...(b.cout != null ? { cout: String(b.cout) } : {}), ...(b.livraison != null ? { livraison: String(b.livraison) } : {}), source: "Supplier Scout" };
    setM(neuf);
    onSave({ validationMarge: neuf });
    setFourn({ note: b.note, voie: b.voie });
  }
  const n = (k) => Number(String(m[k] ?? "").replace(",", ".")) || 0;
  const unite = n("cout") + n("livraison");
  const arg = (x) => `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(2).replace(".", ",")} $`;
  const nb = (v) => Number(String(v ?? "").replace(",", ".")) || 0;
  const packs = (project.offreFiche?.packs ?? []).filter((x) => nb(x.prix) > 0);
  const lignes = (packs.length ? packs.map((x) => ({ nom: x.nom || "Pack", prix: nb(x.prix), q: (nb(x.quantite) || 1) + nb(x.offertes) })) : n("prix") ? [{ nom: "Une unité", prix: n("prix"), q: 1 }] : []).map((x) => {
    const cout = unite * x.q;
    const frais = (x.prix * n("paiement")) / 100;
    return { ...x, cout, frais, reste: x.prix - cout - frais - n("cpa") };
  });
  const champ = (k, label) => (
    <label key={k}>
      <span className="cat-fd__label">{label}</span>
      <input inputMode="decimal" value={m[k]} onChange={(e) => setM((o) => ({ ...o, [k]: e.target.value }))} onBlur={() => onSave({ validationMarge: m })} />
    </label>
  );
  return (
    <div className="cat-val__marge">
      <h3>Marge</h3>
      <p className="cat-muted cat-fd__aide">Ce qu'il te reste sur chaque pack, une fois tout payé. Les prix viennent de « Offre et prix » ; corrige les coûts ici si besoin.</p>
      {(scout || fourn) && <div className="cat-val__fourn">
        <b>Coût fournisseur</b>{" "}
        {scout && (
          <>
            <span className="cat-muted">
              Supplier Scout du {new Date(scout.le).toLocaleDateString("fr-CA")}
              {avisScout?.resume ? ` : ${avisScout.resume}` : ""}
            </span>{" "}
            <a className="cat-link" href={`/api/candidats/rapport/${recherche.candidat}/${scout.fichier}`} target="_blank" rel="noopener noreferrer">
              rapport complet
            </a>
            <div className="cat-actions">
              <button type="button" className="cat-btn" disabled={fourn?.busy} onClick={reprendreFournisseur} title="Un petit appel IA (≈ 0,01 $) relève le coût produit et la livraison par unité dans son rapport ; tu corriges ensuite si besoin">
                {fourn?.busy ? "Lecture du rapport…" : "Reprendre ses chiffres dans le calcul"}
              </button>
            </div>
          </>
        )}
        {fourn?.err && <p className="cat-flash is-error">⚠ {fourn.err}</p>}
        {fourn?.note && <p className="cat-muted">Repris : {fourn.voie ? `${fourn.voie}. ` : ""}{fourn.note} Corrige les cases si tes devis sont différents.</p>}
      </div>}
      <div className="cat-val__margeChamps">
        {champ("cout", "Coût d'une unité, livrée ($ US)")}
        {champ("livraison", "Autres frais par unité ($ US)")}
        {champ("paiement", "Frais de paiement (%)")}
        {champ("cpa", "Pub par commande ($ US)")}
      </div>
      {lignes.length ? (
        <table className="cat-val__packs">
          <thead>
            <tr>
              <th>Pack</th>
              <th>Prix</th>
              <th>Produit livré</th>
              <th>Paiement</th>
              <th>Pub</th>
              <th>Il te reste</th>
              <th>Avis</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((x, i) => (
              <tr key={i} className={x.reste < 10 ? "is-faible" : ""}>
                <td>{x.nom}</td>
                <td>{arg(x.prix)}</td>
                <td>{arg(-x.cout)}</td>
                <td>{arg(-x.frais)}</td>
                <td>{arg(-n("cpa"))}</td>
                <td><b>{n("cout") ? arg(x.reste) : "—"}</b></td>
                <td>{!n("cout") ? "Il manque le coût" : x.reste < 0 ? "Tu perds de l'argent" : x.reste < 10 ? "Trop faible" : "Correct"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="cat-muted">Écris d'abord tes prix dans Offre & message › Offre et prix.</p>
      )}
      {n("cout") > 0 && (
        <p className="cat-val__mini">
          Pour garder 10 $ par commande, une unité seule doit se vendre au moins <b>{arg(Math.ceil((unite + n("cpa") + 10) / (1 - n("paiement") / 100)))}</b>.
        </p>
      )}
      <p className="cat-muted">Calcul en $ US, si les prix de l'offre sont aussi en $ US. Le coût livré est compté pour chaque unité : un envoi groupé peut coûter moins cher.</p>
    </div>
  );
}

// ---- Registre des pubs (lot D du plan images et vidéos, 2026-11-24) ----
// Toutes les pubs du projet, images et vidéos, d'où qu'elles viennent (étape
// Publicités, Canvas, médiathèque) : suivi, angle, accroche, agent, pub
// d'origine. Actions : ouvrir dans le Canvas, variante, télécharger, retirer.
const SUIVI = { idee: "Idée", brouillon: "Brouillon", prete: "Prête", "en-test": "En test", gagnante: "Gagnante", arretee: "Arrêtée" };
const AGENT_PUB = { rebuild: "AI Ad Rebuilder V3", replicator: "AI Winning Ad Replicator", ugc: "Hyper Realistic UGC Image Studio", mockup: "Product Mockup Generator", marque: "Branded Image Creator", scroll: "Scroll-Stopping Image Ad Specialists", transformation: "AI Transformation Image Ad Generator" };
// Relecture du plan d'une vidéo avant de filmer (avis ChatGPT, 2026-11-26) :
// rien n'est filmé (ni facturé chez Gemini Omni) sans ce clic.
const PRIX_SECONDE = { "360p": 0.025, "720p": 0.075, "1080p": 0.11 };
function PlansVideo({ project, data, charger }) {
  const plans = (data.pubs ?? []).filter((x) => x.statut === "plan" && data.modes?.[x.mode]?.kind === "video");
  const [edits, setEdits] = useState({});
  const [msg, setMsg] = useState(null);
  if (!plans.length) return null;
  async function filmer(x) {
    setMsg(null);
    const e = edits[x.id] ?? {};
    const r = await fetch(`/api/publicites/${project.id}/${x.id}/generer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: { voix: e.voix ?? x.plan?.voix ?? "", prompt: e.prompt ?? x.plan?.prompt ?? "" }, duree: e.duree ?? x.duree, qualite: e.qualite ?? x.qualite ?? "720p", format: x.format }) }).catch(() => null);
    const b = await r?.json().catch(() => ({}));
    if (!r?.ok) return setMsg(`⚠ ${b?.error ?? "Échec"}`);
    charger();
  }
  return (
    <div className="cat-pub__plans">
      <h4>Plans vidéo à relire avant de filmer</h4>
      {msg && <p className="cat-flash is-error">{msg}</p>}
      {plans.map((x) => {
        const e = edits[x.id] ?? {};
        const duree = e.duree ?? x.duree ?? x.plan?.duree ?? 6;
        const qualite = e.qualite ?? x.qualite ?? "720p";
        const set = (patch) => setEdits((o) => ({ ...o, [x.id]: { ...e, ...patch } }));
        return (
          <div key={x.id} className="cat-pub__plan">
            <b>{data.modes[x.mode]?.label}</b> {x.plan?.idee && <span className="cat-muted">· {x.plan.idee}</span>}
            {x.plan?.accroche && <p>Accroche : « {x.plan.accroche} »</p>}
            <label>
              <span className="cat-fd__label">Voix off (dite pendant le plan, vide = sans voix)</span>
              <textarea rows={2} value={e.voix ?? x.plan?.voix ?? ""} onChange={(ev) => set({ voix: ev.target.value })} />
            </label>
            <details>
              <summary>Consigne envoyée à Gemini Omni (anglais)</summary>
              <textarea rows={5} value={e.prompt ?? x.plan?.prompt ?? ""} onChange={(ev) => set({ prompt: ev.target.value })} />
            </details>
            <div className="cat-pub__row">
              <label>
                <span className="cat-fd__label">Durée</span>
                <select value={duree} onChange={(ev) => set({ duree: Number(ev.target.value) })}>
                  {[4, 6, 8, 10, 12, 15].map((d) => (
                    <option key={d} value={d}>
                      {d} s
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="cat-fd__label">Qualité</span>
                <select value={qualite} onChange={(ev) => set({ qualite: ev.target.value })}>
                  <option value="360p">360p (essai)</option>
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
              </label>
              <button type="button" className="cat-btn" onClick={() => filmer(x)}>
                Filmer (≈ {(duree * (PRIX_SECONDE[qualite] ?? 0.075)).toFixed(2)} $)
              </button>
              <button type="button" className="cat-link" onClick={() => window.confirm("Abandonner ce plan ? (rien n'a été filmé)") && fetch(`/api/publicites/${project.id}/${x.id}`, { method: "DELETE" }).then(charger)}>
                Abandonner
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Types de pub rangés par point de départ (2026-12-17).
const GROUPES = [
  ["À partir d'une pub existante", (x) => x.source && x.kind !== "video"],
  ["Une image, à partir de ton projet", (x) => !x.source && x.kind !== "video"],
  ["Une vidéo, à partir de tes photos", (x) => x.kind === "video"],
];
// Nom lisible de l'agent de chaque mode (mêmes noms que les fiches des médias).
const AGENTS_PUB = { ugcVideo: "UGC Video Producer V2", pubVideo: "AI Video Ad Generator", rebuild: "AI Ad Rebuilder V3", replicator: "AI Winning Ad Replicator", ugc: "Hyper Realistic UGC Image Studio", mockup: "Product Mockup Generator", marque: "Branded Image Creator", scroll: "Scroll-Stopping Image Ad Specialists", transformation: "Transformation Image Ad Generator", concept: "ChatGPT 2.0 Image Ad Generator", rebuildWL: "AI Ad Rebuilder V1 (WL)", maquetteMarque: "Brand Mockup Studio V1" };
const nomAgent = (k, x) => AGENTS_PUB[k] ?? String(x?.agent ?? "").replace(/^(whitelabeler|shopfunnels)-/, "").replace(/-v-(\d)/, " V$1").replace(/-/g, " ");

function RegistrePubs({ project, page, data, charger }) {
  const [f, setF] = useState({ type: "", suivi: "", angle: "" });
  const [local, setLocal] = useState({});
  const angles = (project.angles ?? []).filter((a) => a.choisi || a.choisie || a.statut === "choisi").map((a) => a.titre).filter(Boolean);
  const tousAngles = angles.length ? angles : (project.angles ?? []).map((a) => a.titre).filter(Boolean).slice(0, 12);
  const pubs = data.pubs.map((x) => ({ ...x, ...(local[x.id] ?? {}) }));
  const list = pubs.filter((x) => (!f.type || x.type === f.type) && (!f.suivi || x.suivi === f.suivi) && (!f.angle || x.angle === f.angle));
  const compte = (k) => pubs.filter((x) => x.suivi === k).length;
  async function maj(x, set) {
    const avant = local[x.id];
    setLocal((l) => ({ ...l, [x.id]: { ...(l[x.id] ?? {}), ...set } }));
    // Audit F18 (2026-11-25) : refus du serveur → on revient à l'état d'avant et on le dit.
    const r = await fetch(`/api/publicites/${project.id}/${x.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(set) }).catch(() => null);
    if (!r?.ok) {
      setLocal((l) => ({ ...l, [x.id]: avant }));
      alert("Le changement n'a pas été enregistré (le serveur l'a refusé ou ne répond pas). Réessaie.");
    }
  }
  async function variante(x) {
    const note = window.prompt("Variante : que veux-tu changer ? (ex. « l'accroche », « le décor », « une personne plus âgée »)", "l'accroche et la mise en scène");
    if (note === null) return;
    await fetch(`/api/publicites/${project.id}/${x.id}/variante`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note, ia: moteurChoisi() }) });
    charger();
  }
  const ouvrirCanvas = () => page && (location.href = `/canvas.html?page=${encodeURIComponent(page)}`);
  return (
    <div className="cat-reg">
      <div className="cat-reg__head">
        <h3>Mes pubs</h3>
        {pubs.length > 0 && <div className="cat-reg__counts">
          {Object.entries(SUIVI).map(([k, l]) => (
            <button key={k} type="button" className={`cat-reg__chip is-${k}${f.suivi === k ? " is-on" : ""}`} onClick={() => setF({ ...f, suivi: f.suivi === k ? "" : k })}>
              {l} <b>{compte(k)}</b>
            </button>
          ))}
        </div>}
      </div>
      {pubs.length > 0 && <div className="cat-reg__filters">
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          <option value="">Images et vidéos</option>
          <option value="image">Images</option>
          <option value="video">Vidéos</option>
        </select>
        <select value={f.angle} onChange={(e) => setF({ ...f, angle: e.target.value })}>
          <option value="">Tous les angles</option>
          {tousAngles.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <span className="cat-muted">{list.length} pub{list.length > 1 ? "s" : ""}</span>
      </div>}
      {!pubs.length && <p className="cat-muted">Aucune pub pour l'instant. Crée la première juste au-dessus, ou ajoute une image depuis Médias avec « En faire une pub ».</p>}
      <div className="cat-reg__grid">
        {list.map((x) => {
          const media = x.type === "video" ? x.video : x.image;
          return (
            <article key={x.id} className={`cat-reg__card is-${x.suivi}`}>
              <div className="cat-reg__media">
                {media ? x.type === "video" ? <video src={media} poster={x.poster ?? undefined} controls preload="metadata" /> : <img src={media} alt="" loading="lazy" /> : <span className="cat-muted">{x.statut === "erreur" ? `⚠ ${x.erreur ?? "Échec"}` : x.statut === "plan" ? "Proposition à relire avant de générer (plus bas, ou dans le Canvas)" : x.etape || "En cours…"}</span>}
                <span className="cat-reg__type">{x.type === "video" ? "Vidéo" : "Image"}{x.format ? ` · ${x.format}` : ""}</span>
                {x.versions?.length > 1 && (() => {
                  const cur = x.versionCourante ?? x.versions.at(-1).n;
                  const i = x.versions.findIndex((v) => v.n === cur);
                  const aller = async (v) => {
                    if (!v) return;
                    const r = await fetch(`/api/publicites/${project.id}/${x.id}/version`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ n: v.n }) }).catch(() => null);
                    if (!r?.ok) return alert("Impossible de revenir à cette version (pub en cours ?).");
                    charger();
                  };
                  return (
                    <span className="cat-reg__versions" title="Chaque génération est gardée avec son plan, ses références et son modèle">
                      <button type="button" disabled={i <= 0} onClick={() => aller(x.versions[i - 1])} aria-label="Version précédente">◀</button>
                      version {cur} / {x.versions.at(-1).n}
                      <button type="button" disabled={i < 0 || i >= x.versions.length - 1} onClick={() => aller(x.versions[i + 1])} aria-label="Version suivante">▶</button>
                    </span>
                  );
                })()}
                {media && x.statut === "plan" && <span className="cat-reg__redo">Proposition corrigée : à regénérer (Canvas → Créer). Image précédente affichée.</span>}
              </div>
              <div className="cat-reg__info">
                <select className={`cat-reg__suivi is-${x.suivi}`} value={x.suivi} onChange={(e) => maj(x, { suivi: e.target.value })} aria-label="Suivi de la pub">
                  {Object.entries(SUIVI).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
                <b>{x.plan?.accroche ? `« ${x.plan.accroche} »` : x.titre || "Sans accroche"}</b>
                <small className="cat-muted">
                  {x.mode === "ajoutee" ? `Depuis Médias${x.origineMedia?.source ? ` · ${x.origineMedia.source}` : ""}` : `${data.modes[x.mode]?.label ?? x.mode} · ${AGENT_PUB[x.mode] ?? ""}`}
                  {x.origine === "canvas" ? " · Canvas" : ""}
                  {x.parent ? " · variante" : ""} · {new Date(x.le).toLocaleDateString("fr-CA")}
                </small>
                <select value={x.angle ?? ""} onChange={(e) => maj(x, { angle: e.target.value })} aria-label="Angle">
                  <option value="">Angle : non précisé</option>
                  {[...new Set([...tousAngles, ...(x.angle ? [x.angle] : [])])].map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                {x.source && (
                  <small className="cat-reg__orig">
                    <img src={x.source} alt="" /> d'après une pub existante
                  </small>
                )}
                {x.plan?.remplacements?.length > 0 && (
                  <details>
                    <summary>Promesses remplacées ({x.plan.remplacements.length})</summary>
                    <ul>
                      {x.plan.remplacements.map((r, i) => (
                        <li key={i}>
                          <s>{r.origine}</s> → {r.remplacement}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="cat-actions">
                  {media && (
                    <a className="cat-btn cat-btn--ghost" href={media} download>
                      Télécharger
                    </a>
                  )}
                  <button type="button" className="cat-link" onClick={ouvrirCanvas} disabled={!page}>
                    Canvas
                  </button>
                  {AGENT_PUB[x.mode] && x.statut === "pret" && (
                    <button type="button" className="cat-link" onClick={() => variante(x)}>
                      Variante
                    </button>
                  )}
                  <button type="button" className="cat-link" onClick={() => window.confirm("Retirer cette pub du registre ? (l'image ou la vidéo reste dans Médias)") && fetch(`/api/publicites/${project.id}/${x.id}`, { method: "DELETE" }).then(charger)}>
                    Retirer
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

// Choix d'images dans la médiathèque (2026-12-17) : classées comme dans Médias,
// les images choisies restent visibles même quand la liste est repliée.
const CLASSES_IMG = [["projet", "Mon produit et ma marque"], ["creee", "Créées par l'IA"], ["pubs", "Pubs des concurrents"], ["sites", "Photos de leurs sites"]];
const classeImg = (x) => (x.provenance !== "reference" ? x.provenance : ["site", "origine"].includes(x.sous) ? "sites" : "pubs");
const VUES_IMG = 16;
function ChoixImages({ medias, depart, choisies, onPick }) {
  const nb = (k) => medias.filter((x) => classeImg(x) === k).length;
  const [classe, setClasse] = useState(() => (nb(depart) ? depart : CLASSES_IMG.find(([k]) => nb(k))?.[0] ?? depart));
  const [tout, setTout] = useState(false);
  const liste = medias.filter((x) => classeImg(x) === classe);
  const vues = tout ? liste : liste.filter((x, i) => i < VUES_IMG || choisies.includes(x.url));
  return (
    <div className="pub-choix">
      <div className="pub-choix__classes">
        {CLASSES_IMG.filter(([k]) => nb(k)).map(([k, l]) => (
          <button key={k} type="button" className={classe === k ? "is-on" : ""} aria-pressed={classe === k} onClick={() => (setClasse(k), setTout(false))}>
            {l} <b>{nb(k)}</b>
          </button>
        ))}
      </div>
      <div className="pub-choix__grille">
        {vues.map((x) => {
          const i = choisies.indexOf(x.url);
          return (
            <button key={x.url} type="button" className={i >= 0 ? "is-on" : ""} aria-pressed={i >= 0} onClick={() => onPick(x.url)} aria-label={x.origine?.marque ? `Image de ${x.origine.marque}` : "Image du projet"} title={x.origine?.marque || undefined}>
              <img src={x.url} alt="" loading="lazy" />
              {i >= 0 && <span>{choisies.length > 1 ? i + 1 : "✓"}</span>}
            </button>
          );
        })}
      </div>
      {liste.length > VUES_IMG && (
        <button type="button" className="cat-link" onClick={() => setTout(!tout)}>
          {tout ? "Montrer moins" : `Voir les ${liste.length} images`}
        </button>
      )}
    </div>
  );
}

// Étape « Publicités » (lot 4, 2026-11-23) : pubs images guidées par un agent
// (contexte du projet + contrôle des promesses) et suivi des vidéos Mirror.
export function PublicitesTab({ project, pages }) {
  const page = pages[0]?.info?.name;
  const [data, setData] = useState({ modes: {}, pubs: [] });
  const [medias, setMedias] = useState(null);
  const [mirrors, setMirrors] = useState([]);
  const [mode, setMode] = useState("rebuild");
  const ia = useMoteur();
  const [source, setSource] = useState(null);
  const [refs, setRefs] = useState([]);
  const [format, setFormat] = useState("4:5");
  const [duree, setDuree] = useState(8);
  const [qualite, setQualite] = useState("720p");
  const [consigne, setConsigne] = useState("");
  const [err, setErr] = useState(null);
  const charger = () =>
    fetch(`/api/publicites/${project.id}`)
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  useEffect(() => {
    charger();
    fetch(`/api/mediatheque/projet-${project.id}`)
      .then((r) => r.json())
      .then((d) => setMedias((d.items ?? []).filter((x) => x.type === "image" && x.choix !== "ecartee" && /\.(png|jpe?g|webp)$/i.test(x.url))))
      .catch(() => {});
    fetch(`/api/mirror?page=projet-${project.id}`)
      .then((r) => r.json())
      .then((d) => setMirrors(d.mirrors ?? []))
      .catch(() => {});
  }, [project.id]);
  const enCours = data.pubs.some((x) => x.statut === "en cours");
  useEffect(() => {
    if (!enCours) return;
    const t = setInterval(charger, 4000);
    return () => clearInterval(t);
  }, [enCours, project.id]);
  const m = data.modes[mode];
  const video = m?.kind === "video";
  // Vidéo (2026-11-26) : les 2 modes vidéo du Canvas aussi ici ; format vertical ou horizontal seulement.
  const choisirMode = (k) => {
    setMode(k);
    const v = data.modes[k]?.kind === "video";
    if (v) setRefs((l) => l.slice(0, 3));
    setFormat((f) => (v ? (f === "16:9" ? "16:9" : "9:16") : ["4:5", "1:1", "9:16"].includes(f) ? f : "4:5"));
  };
  async function creer() {
    setErr(null);
    const r = await fetch(`/api/publicites/${project.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ia: ia.moteur, mode, source: m?.source ? source : null, refs, format, consigne, ...(video ? { duree, qualite, arret: "plan" } : {}) }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(b.error ?? `Erreur ${r.status}`);
    setConsigne("");
    charger();
  }
  const maxRefs = video ? 3 : 6;
  const manque = !m ? "Choisis un type de pub." : m.source && !source ? "Choisis d'abord la pub à refaire." : video && !refs.length ? "Choisis au moins une photo de ton produit." : "";
  const toggleRef = (u) => setRefs((l) => (l.includes(u) ? l.filter((x) => x !== u) : [...l, u].slice(0, maxRefs)));
  const ouvrir = (espace) => page && (location.href = espace === "canvas" ? `/canvas.html?page=${encodeURIComponent(page)}` : `/?page=${encodeURIComponent(page)}&ouvrir=${espace}`);
  return (
    <div className={`pub-ecran${data.pubs?.length ? "" : " is-vide"}`}>
      <section className="pub-carte pub-carte--registre">
        <RegistrePubs project={project} page={page} data={data} charger={charger} />
      </section>

      <section className="pub-carte">
        <h3>Créer une pub</h3>
        <p className="pub-intro">L'IA part de ton produit, de ton offre et de ta marque. Elle n'affiche que tes preuves à toi : les promesses d'une pub concurrente sont remplacées ou retirées, et tu vois la liste.</p>

        <h4 className="pub-pas"><span>1</span> Quel type de pub ?</h4>
        {GROUPES.map(([titre, garde]) => {
          const l = Object.entries(data.modes).filter(([, x]) => garde(x));
          return l.length > 0 && (
            <div key={titre} className="pub-groupe">
              <h5>{titre}</h5>
              <div className="pub-modes">
                {l.map(([k, x]) => (
                  <button key={k} type="button" className={mode === k ? "is-on" : ""} aria-pressed={mode === k} onClick={() => choisirMode(k)}>
                    <b>{x.label}</b>
                    <small>{nomAgent(k, x)}</small>
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        <h4 className="pub-pas"><span>2</span> Quelles images ?</h4>
        {medias?.length === 0 && <p className="cat-flash">Aucune image dans ce projet. Ajoute d'abord tes photos dans Médias.</p>}
        {medias?.length > 0 && m?.source && (
          <div className="pub-groupe">
            <h5>La pub à refaire <em>{source ? "1 choisie" : "choisis-en une"}</em></h5>
            <ChoixImages key="source" medias={medias} depart="pubs" choisies={source ? [source] : []} onPick={(u) => setSource(source === u ? null : u)} />
          </div>
        )}
        {medias?.length > 0 && (
          <div className="pub-groupe">
            <h5>{video ? "Les photos de ton produit" : "Ton produit et ta marque"} <em>{refs.length ? `${refs.length} sur ${maxRefs}` : `jusqu'à ${maxRefs}`}</em></h5>
            {video && <p className="pub-intro">La première photo sert d'image de départ. Évite les enfants et les marques concurrentes : le filtre de Gemini les refuse.</p>}
            <ChoixImages key={`refs-${video}`} medias={medias} depart="projet" choisies={refs} onPick={toggleRef} />
          </div>
        )}

        <h4 className="pub-pas"><span>3</span> Réglages</h4>
      <div className="cat-pub__row pub-reglages">
        <label>
          <span className="cat-fd__label">Format</span>
          {video ? (
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="9:16">9:16 (Reels, TikTok, Stories)</option>
              <option value="16:9">16:9 (horizontal)</option>
            </select>
          ) : (
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="4:5">4:5 (fil Meta)</option>
              <option value="1:1">1:1 (carré)</option>
              <option value="9:16">9:16 (Stories, Reels)</option>
            </select>
          )}
        </label>
        {video && (
          <>
            <label>
              <span className="cat-fd__label">Durée</span>
              <select value={duree} onChange={(e) => setDuree(Number(e.target.value))}>
                {[4, 6, 8, 10, 12, 15].map((d) => (
                  <option key={d} value={d}>
                    {d} s
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="cat-fd__label">Qualité</span>
              <select value={qualite} onChange={(e) => setQualite(e.target.value)}>
                <option value="360p">360p (essai, moins cher)</option>
                <option value="720p">720p</option>
                <option value="1080p">1080p (plus cher)</option>
              </select>
            </label>
          </>
        )}
        <label className="cat-pub__consigne">
          <span className="cat-fd__label">Précision (facultatif)</span>
          <input value={consigne} onChange={(e) => setConsigne(e.target.value)} placeholder="Ex. : table de café, lumière du matin, angle travail hybride" />
        </label>
      </div>
        <p className="cat-muted">
          L'agent écrit avec <ChoixIA {...ia} />
        </p>
        <div className="pub-lancer">
          <button type="button" className="cat-btn" disabled={Boolean(manque) || !ia.pret} onClick={creer}>
            {video ? "Préparer le plan vidéo" : "Créer la pub"}
          </button>
          <span>{manque || (video ? `${ia.moteur === "claude" ? "Plan compris dans ton forfait Claude." : "Environ 0,05 $ pour le plan."} Tu le relis avant de filmer, avec le prix affiché.` : ia.moteur === "claude" ? "Environ 0,07 $ pour l'image, créée tout de suite. Pour relire la proposition avant, passe par le Canvas." : "Environ 0,12 $, image comprise. L'image est créée tout de suite. Pour relire la proposition avant, passe par le Canvas.")}</span>
        </div>
        {err && <p className="cat-flash is-error">⚠ {err}</p>}
        <PlansVideo project={project} data={data} charger={charger} />
      </section>

      <div className="pub-duo">
      <section className="pub-carte">
      <h3>Lancer sur Meta</h3>
      <p className="pub-intro">Une fois tes pubs prêtes : budget de départ, quand couper, quand monter. C'est une conversation avec un agent qui connaît ton projet. Rien n'est dépensé chez Meta.</p>
      <div className="cat-actions">
        <a className={`cat-btn${page ? "" : " is-disabled"}`} href={page ? `/agents.html?agent=shopfunnels-ai-andromeda-ad-strategist&page=${encodeURIComponent(page)}` : undefined} title="AI Andromeda Ad Strategist (ShopFunnels) : plan de lancement et de montée en budget, adapté au système Andromeda de Meta">
          Préparer le plan de lancement
        </a>
        <a className={`cat-btn cat-btn--ghost${page ? "" : " is-disabled"}`} href={page ? `/agents.html?agent=whitelabeler-facebook-ad-strategist-v-2&page=${encodeURIComponent(page)}` : undefined} title="Facebook Ad Strategist V2 (Whitelabeler) : analyse des pubs des concurrents">
          Analyser les pubs concurrentes
        </a>
      </div>

      </section>

      <section className="pub-carte">
      <h3>Refaire une vidéo concurrente</h3>
      <p className="pub-intro">Dans le Canvas, Mirror analyse la vidéo (plans, script), l'adapte à ton produit, puis prépare les consignes pour TopView ou Seedance.</p>
      {mirrors.filter((x) => x.kind !== "image").length > 0 ? (
        <ul className="cat-pub__mirrors">
          {mirrors
            .filter((x) => x.kind !== "image")
            .map((x) => (
              <li key={x.id}>
                <b>{String(x.video ?? x.id).split("/").pop()}</b> <span className="cat-muted">· {new Date(x.cree).toLocaleDateString("fr-CA")} · analyse : {x.analyse ?? "—"}</span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="cat-muted">Aucune vidéo analysée pour l'instant.</p>
      )}
      <div className="cat-actions">
        <button type="button" className="cat-btn" disabled={!page} onClick={() => ouvrir("canvas")}>
          Ouvrir le Canvas
        </button>
        <button type="button" className="cat-btn cat-btn--ghost" disabled={!page} onClick={() => ouvrir("studio")}>
          Ouvrir le Studio
        </button>
      </div>
      </section>
      </div>
    </div>
  );
}
