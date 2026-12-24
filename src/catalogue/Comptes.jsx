// Catalogue › Comptes (2026-12-23) : le tableau Omar / Reda. Seul Omar le
// modifie (le serveur le vérifie) ; Reda ne reçoit et ne voit que sa colonne.
import { useEffect, useState } from "react";
import { rechargerComptes, useComptes } from "../comptes.jsx";

const LIGNES = [
  ["openai", "OpenAI", "Agents, textes et images ChatGPT"],
  ["google", "Google", "Nano Banana, vidéos, analyse de pubs"],
  ["winninghunter", "WinningHunter", "Pubs et boutiques"],
  ["claude", "Claude", "Rédaction des pages et analyses"],
];
const ETATS = { perso: "Sa propre clé", omar: "Le compte d'Omar", bloque: "Bloqué" };
const CHOIX = { openai: ["perso", "omar", "bloque"], google: ["perso", "omar", "bloque"], winninghunter: ["omar", "bloque"], claude: ["perso", "bloque"] };
const CLAUDE = { connecte: "Connecté à son compte", absent: "Pas encore connecté", meme: "Connecté au compte d'Omar : à refaire avec le sien", illisible: "Connexion impossible à vérifier" };
const poster = async (route, corps) => {
  const r = await fetch(`/api/comptes/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "L'atelier n'a pas répondu.");
  return d;
};

export function ComptesView({ onMessage }) {
  const c = useComptes();
  const [f, setF] = useState(null);
  const [cles, setCles] = useState({});
  const [occupe, setOccupe] = useState(false);
  const [claude, setClaude] = useState(null);
  useEffect(() => void rechargerComptes(), []);
  useEffect(() => {
    fetch("/api/comptes/claude").then((r) => (r.ok ? r.json() : null)).then((d) => setClaude(d?.reda ?? null)).catch(() => {});
  }, []);
  useEffect(() => {
    if (c && !f) setF({ omar: (c.personnes.omar.courriels ?? []).join(", "), reda: (c.personnes.reda.courriels ?? []).join(", "), services: { ...c.services.reda }, pOmar: c.plafonds.omar ?? "", pReda: c.plafonds.reda ?? 0 });
  }, [c]);
  if (!c || !f) return <p className="cat-muted">Chargement…</p>;
  const admin = c.moi.admin;
  const qui = admin ? ["omar", "reda"] : [c.moi.id];
  const faire = async (fn, texte) => {
    setOccupe(true);
    try {
      await fn();
      await rechargerComptes();
      onMessage({ text: texte });
    } catch (e) {
      onMessage({ error: true, text: e.message });
    }
    setOccupe(false);
  };
  const liste = (s) => s.split(/[,;\s]+/).filter(Boolean);
  const enregistrer = (plus = {}, texte = "Comptes enregistrés.") =>
    faire(() => poster("reglages", { courriels: { omar: liste(f.omar), reda: liste(f.reda) }, services: { reda: f.services }, plafonds: { omar: f.pOmar === "" ? null : Number(f.pOmar), reda: Number(f.pReda) }, ...plus }), texte);
  const garderCle = (service, cle) => faire(async () => (await poster("cle", { personne: "reda", service, cle }), setCles({ ...cles, [service]: "" })), cle ? "Clé vérifiée et gardée." : "Clé retirée.");
  const depense = (p) => {
    const d = c.depenses[p];
    const max = c.plafonds[p];
    return (
      <>
        <b className={max != null && d.dollars >= max ? "is-plein" : ""}>≈ {d.dollars.toFixed(2).replace(".", ",")} $</b>
        {max != null ? ` sur ${max} $` : ""}
        <br />
        <small>
          {d.appels} appels à l'IA et aux recherches{d.wh ? `, dont ${d.wh} à WinningHunter` : ""}
        </small>
      </>
    );
  };
  const cellule = (service, p) => {
    if (p === "omar") return service === "claude" ? "Ton forfait Claude" : <>Ton compte {c.cles.omar[service] && <small>(clé {c.cles.omar[service]})</small>}</>;
    if (service === "claude")
      return (
        <>
          {admin ? (
            <select aria-label="claude pour Reda" value={f.services.claude} onChange={(e) => setF({ ...f, services: { ...f.services, claude: e.target.value } })}>
              <option value="perso">Son propre compte</option>
              <option value="bloque">Bloqué</option>
            </select>
          ) : c.services.reda.claude === "perso" ? "Son propre compte" : "Bloqué"}
          {claude && <><br /><small>{CLAUDE[claude.etat]}{claude.forfait ? ` (${claude.forfait[0].toUpperCase()}${claude.forfait.slice(1)})` : ""}</small></>}
        </>
      );
    if (!admin) return ETATS[c.services.reda[service]];
    const clef = c.cles.reda[service];
    return (
      <>
        <select aria-label={`${service} pour Reda`} value={f.services[service]} onChange={(e) => setF({ ...f, services: { ...f.services, [service]: e.target.value } })}>
          {CHOIX[service].map((k) => (
            <option key={k} value={k}>{ETATS[k]}</option>
          ))}
        </select>
        {f.services[service] === "perso" && (
          <>
            <span className="cpt__cle">
              <input type="password" autoComplete="off" aria-label={`Clé ${service} de Reda`} placeholder={clef ? `Clé en place : ${clef}` : "Colle sa clé ici"} value={cles[service] ?? ""} onChange={(e) => setCles({ ...cles, [service]: e.target.value })} />
              <button type="button" className="cat-btn cat-btn--ghost" disabled={occupe || !cles[service]} onClick={() => garderCle(service, cles[service])}>Vérifier</button>
            </span>
            {clef && <button type="button" className="cat-link" disabled={occupe} onClick={() => window.confirm("Retirer cette clé de l'atelier ?") && garderCle(service, "")}>Retirer la clé</button>}
          </>
        )}
      </>
    );
  };
  return (
    <>
      <h1>Comptes</h1>
      <p className="cat-lead">{admin ? "Qui se connecte, avec quels services, et combien chacun dépense. Toi seul peux modifier ce tableau." : "Tes services et ta dépense du mois. C'est Omar qui règle ce tableau."}</p>
      <table className="cpt">
        <thead>
          <tr>
            <th scope="col">Service</th>
            {qui.map((p) => <th key={p} scope="col" className={`is-${p}`}>{c.personnes[p].nom}</th>)}
          </tr>
        </thead>
        <tbody>
          {admin && (
            <tr>
              <th scope="row">Courriel de connexion<small>Celui où le code est envoyé</small></th>
              {qui.map((p) => <td key={p}><input type="text" inputMode="email" autoComplete="off" aria-label={`Courriel de ${c.personnes[p].nom}`} value={f[p]} onChange={(e) => setF({ ...f, [p]: e.target.value })} /></td>)}
            </tr>
          )}
          {LIGNES.map(([id, titre, aide]) => (
            <tr key={id}>
              <th scope="row">{titre}<small>{aide}</small></th>
              {qui.map((p) => <td key={p}>{cellule(id, p)}</td>)}
            </tr>
          ))}
          <tr>
            <th scope="row">Plafond par mois<small>OpenAI et Google ensemble</small></th>
            {qui.map((p) => (
              <td key={p}>
                {admin ? <><input type="number" min="0" step="5" aria-label={`Plafond de ${c.personnes[p].nom}`} placeholder="aucun" value={p === "omar" ? f.pOmar : f.pReda} onChange={(e) => setF({ ...f, [p === "omar" ? "pOmar" : "pReda"]: e.target.value })} /> $</> : `${c.plafonds[p]} $`}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Dépensé ce mois-ci<small>Estimation de l'atelier</small></th>
            {qui.map((p) => <td key={p}>{depense(p)}</td>)}
          </tr>
        </tbody>
      </table>
      {admin && (
        <div className="cpt__pied">
          <button type="button" className="cat-btn" disabled={occupe} onClick={() => enregistrer()}>Enregistrer</button>
          {c.actif ? <span className="cat-muted">L'atelier à deux est activé.</span> : (
            <>
              <button type="button" className="cat-btn cat-btn--ghost" disabled={occupe || !c.acces} onClick={() => enregistrer({ actif: true }, "L'atelier à deux est activé.")}>Activer l'atelier à deux</button>
              <span className="cat-muted">{c.acces ? "Pas encore activé : tout fonctionne comme avant." : "Pas encore activé : il reste à relier la connexion sur le serveur."}</span>
            </>
          )}
        </div>
      )}
    </>
  );
}
