// Faire valider plusieurs produits d'un coup (2026-12-14) : les produits cochés de « En attente » ou de
// « À lancer », les mêmes agents pour tous. Le serveur en traite deux à la fois (server/validation.mjs),
// les autres attendent leur tour : on peut fermer la page.
import { useEffect, useRef, useState } from "react";
import { ChoixIA, useMoteur } from "./moteur-agents.jsx";
import { candidatPour, COUT_AGENT, messageAgent, nomCourt } from "./ProduitsSauvegardes.jsx";

const CLE = "atl-validation-lot";
const MAX = 20;
const s = (n) => (n > 1 ? "s" : "");
const argent = (v) => `${v.toLocaleString("fr-CA", { maximumFractionDigits: v < 10 ? 2 : 0 })}`;
const envoyer = (corps) =>
  fetch("/api/agents/validation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
    .then((r) => r.json())
    .catch(() => ({ error: "le serveur n'a pas répondu" }));

// produits : [{ nom, cid (produit de la grille) ou x (fiche d'un dossier) }]
export function PanneauLot({ produits, agentsChat, validations, onLance, onFermer }) {
  const [choix, setChoix] = useState(() => {
    try {
      const m = JSON.parse(localStorage.getItem(CLE) ?? "null");
      if (Array.isArray(m) && m.length) return new Set(m);
    } catch {}
    return new Set(["whitelabeler-product-validator-v-1"]);
  });
  const [refaire, setRefaire] = useState(false);
  const [avance, setAvance] = useState(null);
  const [echecs, setEchecs] = useState([]);
  const agents = agentsChat.filter((a) => choix.has(a.slug));
  const etatDe = (p) => validations[p.cid ?? p.x?.source?.candidat];
  // Pour chaque produit, les agents à lancer : ceux qui ont déjà répondu sont sautés, sauf demande contraire.
  const plan = produits.map((p) => {
    const v = etatDe(p);
    const occupe = v?.statut === "en cours";
    return { ...p, occupe, agents: occupe ? [] : agents.filter((a) => refaire || !(v?.agentsFaits ?? []).includes(a.slug)) };
  });
  const aFaire = plan.filter((p) => p.agents.length);
  const occupes = plan.filter((p) => p.occupe).length;
  const sautes = agents.length ? plan.length - occupes - aFaire.length : 0;
  const n = aFaire.reduce((t, p) => t + p.agents.length, 0);
  const dejaVus = plan.some((p) => !p.occupe && (etatDe(p)?.agentsFaits ?? []).some((a) => choix.has(a)));
  const minutes = Math.max(3, Math.round((n * 2.5) / Math.min(2, aFaire.length || 1)));
  const ia = useMoteur();
  const parClaude = ia.moteur === "claude";
  const cout = parClaude ? "compris dans le forfait Claude" : `environ ${argent(n * COUT_AGENT[0])} à ${argent(n * COUT_AGENT[1])} $ US`;
  const trop = aFaire.length > MAX;
  const cocher = (slug) =>
    setChoix((c) => {
      const t = new Set(c);
      t.has(slug) ? t.delete(slug) : t.add(slug);
      localStorage.setItem(CLE, JSON.stringify([...t]));
      return t;
    });
  async function lancer() {
    const rates = [];
    setEchecs([]);
    for (const [i, p] of aFaire.entries()) {
      setAvance(`${i + 1} sur ${aFaire.length}`);
      let cid = p.cid;
      try {
        cid ??= await candidatPour(p.x);
      } catch {}
      const r = cid ? await envoyer({ candidat: cid, marche: "CA+US", garder: true, moteur: ia.moteur, agents: p.agents.map((a) => ({ slug: a.slug, titre: nomCourt(a.titre), message: messageAgent(a.slug, { ...(p.x ?? p.c), cout: p.x?.cout || p.c?.cout || "" }) })) }) : { error: "produit introuvable" };
      if (r.error) rates.push(`${p.nom} : ${r.error}`);
    }
    setAvance(null);
    await onLance(aFaire.length - rates.length);
    if (rates.length) setEchecs(rates);
    else onFermer();
  }
  return (
    <section className="vlot" aria-label="Faire valider les produits cochés">
      <div className="vlot__tete">
        <h3>
          Faire valider {produits.length} produit{s(produits.length)}
        </h3>
        <button type="button" className="cat-link" onClick={onFermer}>
          Fermer
        </button>
      </div>
      <div className="vlot__agents" role="group" aria-label="Agents">
        {agentsChat.map((a) => (
          <label key={a.slug} className={choix.has(a.slug) ? "is-on" : ""}>
            <input type="checkbox" checked={choix.has(a.slug)} onChange={() => cocher(a.slug)} />
            <span>
              <b>{nomCourt(a.titre)}</b>
              {a.accroche && <small>{a.accroche}</small>}
            </span>
          </label>
        ))}
      </div>
      {dejaVus && (
        <label className="vlot__refaire">
          <input type="checkbox" checked={refaire} onChange={(e) => setRefaire(e.target.checked)} /> Refaire aussi les analyses déjà faites
        </label>
      )}
      <p>
        Avec <ChoixIA {...ia} />
      </p>
      <p className="vlot__bilan" role="status">
        {!agents.length
          ? "Coche au moins un agent."
          : !n
            ? "Rien à lancer : ces agents ont déjà répondu sur ces produits, ou travaillent déjà dessus."
            : trop
              ? `${MAX} produits au plus à la fois : décoche-en ${aFaire.length - MAX}.`
              : (
                  <>
                    <b>
                      {n} analyse{s(n)} sur {aFaire.length} produit{s(aFaire.length)} : {cout}
                    </b>
                    , environ {minutes} minutes. {aFaire.length > 2 ? "Deux produits à la fois, les autres attendent leur tour. " : ""}Tu peux fermer la page.
                  </>
                )}
        {sautes > 0 && n > 0 && ` ${sautes} produit${s(sautes)} déjà fait${s(sautes)}, sauté${s(sautes)}.`}
        {occupes > 0 && n > 0 && ` ${occupes} déjà en cours, sauté${s(occupes)}.`}
      </p>
      {echecs.length > 0 && (
        <div className="cat-error" role="alert">
          Pas lancé pour {echecs.length} produit{s(echecs.length)} :
          <ul>
            {echecs.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="cat-btn" disabled={Boolean(avance) || !n || trop || !ia.pret} onClick={lancer}>
        {avance ? `Envoi ${avance}…` : parClaude ? "Lancer avec Claude" : `Lancer avec ChatGPT, ${cout}`}
      </button>
    </section>
  );
}

// Ce que les agents font en ce moment, en haut du dossier ; noms des produits et bouton d'arrêt.
export function SuiviLot({ validations, onAvance }) {
  const [arret, setArret] = useState(false);
  const [err, setErr] = useState(null);
  const tous = Object.values(validations).filter((v) => v.statut === "en cours");
  const cours = tous.filter((v) => !v.enFile);
  const file = tous.filter((v) => v.enFile).sort((a, b) => String(a.le).localeCompare(String(b.le)));
  const faits = Object.values(validations).reduce((t, v) => t + v.faits + v.erreurs, 0);
  const avant = useRef(null);
  useEffect(() => {
    if (!Object.keys(validations).length) return;
    if (avant.current != null && avant.current !== faits) onAvance?.();
    avant.current = faits;
  }, [faits, validations]);
  useEffect(() => {
    if (!tous.length) setArret(false);
  }, [tous.length]);
  if (!tous.length) return null;
  async function arreter() {
    if (!window.confirm("Arrêter les validations ?\n\nLes agents qui répondent en ce moment finissent leur réponse (elle est gardée). Le reste ne sera pas lancé, donc pas payé.")) return;
    setErr(null);
    const r = await envoyer({ arreter: true });
    r.error ? setErr(`Pas arrêté : ${r.error}`) : setArret(true);
  }
  return (
    <div className="vlot-suivi" role="status">
      <div>
        <b>
          Agents au travail sur {cours.length} produit{s(cours.length)}
          {file.length ? `, ${file.length} en attente` : ""}
        </b>
        <span>{cours.map((v) => `${v.nom} (${v.faits + v.erreurs} sur ${v.total})`).join(" · ")}</span>
        {file.length > 0 && <span className="cat-muted">Ensuite : {file.map((v) => v.nom).join(", ")}</span>}
        {err && <span className="cat-error">{err}</span>}
      </div>
      <button type="button" className="cat-btn cat-btn--ghost" disabled={arret} onClick={arreter}>
        {arret ? "Arrêt demandé…" : "Arrêter"}
      </button>
    </div>
  );
}
