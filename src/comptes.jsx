// Atelier à deux (2026-12-23), côté écran : qui est connecté, à qui est chaque
// chose, bouton « Autoriser », message quand le serveur refuse une modification.
// Tant que les comptes ne sont pas activés, rien de tout cela n'apparaît.
import { useEffect, useReducer, useState } from "react";
import "./comptes.css";

let etat = null;
const abonnes = new Set();
export let comptesPrets = Promise.resolve();
export const comptes = () => etat;
export async function rechargerComptes() {
  const d = await fetch("/api/comptes").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (d) {
    etat = d;
    document.documentElement.classList.toggle("atl-deux", Boolean(d.actif));
    abonnes.forEach((f) => f());
  }
  return d;
}
export function useComptes() {
  const [, maj] = useReducer((n) => n + 1, 0);
  useEffect(() => (abonnes.add(maj), etat && maj(), () => void abonnes.delete(maj)), []);
  return etat;
}

const nom = (id) => etat?.personnes?.[id]?.nom ?? id;
export const proprioDe = (cle) => etat?.proprietaires?.[cle] ?? "omar";
export const cleDePage = (page, projet) => (projet ? `projet:${projet}` : `page:${page}`);
export function peutModifier(cle) {
  if (!etat?.actif) return true;
  return proprioDe(cle) === etat.moi.id || (etat.autorisations?.[cle] ?? []).includes(etat.moi.id);
}
// Qui a proposé ce produit : « toi » tant que l'atelier est à une seule personne.
export function proposePar(id) {
  if (!etat?.actif) return ["moi", "Proposé par toi"];
  const p = proprioDe(`fiche:${id}`);
  return [p === "omar" ? "moi" : p, `Proposé par ${nom(p)}`];
}
export const proposes = () => (etat?.actif ? [["moi", `Proposés par ${nom("omar")}`], ["reda", `Proposés par ${nom("reda")}`]] : [["moi", "Proposés par toi"]]);
export const avecProposes = (liste) => liste.flatMap((l) => (l[0] === "moi" ? proposes() : [l]));

// Refus du serveur : dit une fois en bas de l'écran, où que ce soit dans l'atelier.
let dernier = "";
function dire(texte) {
  if (texte === dernier) return;
  dernier = texte;
  setTimeout(() => (dernier = ""), 6000);
  document.querySelector(".atl-verrou-toast")?.remove();
  const d = document.createElement("div");
  d.className = "atl-verrou-toast";
  d.setAttribute("role", "alert");
  d.textContent = `🔒 ${texte}`;
  document.body.append(d);
  setTimeout(() => d.remove(), 6000);
}
if (typeof window !== "undefined" && !window.__atlVerrou) {
  window.__atlVerrou = true;
  const vrai = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const r = await vrai(input, init);
    if (r.status === 403 && String(typeof input === "string" ? input : input?.url ?? "").includes("/api/")) {
      const d = await r.clone().json().catch(() => null);
      if (d?.verrou) dire(d.error);
    }
    return r;
  };
  comptesPrets = rechargerComptes();
}

export function QuiSuisJe() {
  const c = useComptes();
  if (!c?.actif) return null;
  return (
    <span className={`atl-moi is-${c.moi.id}`} title={`Connecté comme ${c.moi.nom}`}>
      {c.moi.nom}
    </span>
  );
}

// « À Omar » + autoriser l'autre (propriétaire) ou « lecture seule » (l'autre).
export function Proprio({ sorte, id, court = false }) {
  const c = useComptes();
  const [occupe, setOccupe] = useState(false);
  if (!c?.actif || !id) return null;
  const cle = `${sorte}:${id}`;
  const p = proprioDe(cle);
  const aMoi = p === c.moi.id;
  const autre = Object.keys(c.personnes).find((x) => x !== p);
  const ouvert = (c.autorisations[cle] ?? []).includes(autre);
  const etiquette = <span className={`atl-proprio is-${p}`}>{aMoi ? "À toi" : `À ${nom(p)}`}</span>;
  if (court) return <span className="atl-proprio-l">{etiquette}{!aMoi && !ouvert && <span className="atl-proprio__lec">🔒 lecture seule</span>}</span>;
  async function basculer() {
    setOccupe(true);
    await fetch("/api/comptes/autoriser", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sorte, id, a: autre, oui: !ouvert }) }).catch(() => null);
    await rechargerComptes();
    setOccupe(false);
  }
  return (
    <span className="atl-proprio-l">
      {etiquette}
      {aMoi ? (
        <button type="button" className="atl-proprio__btn" disabled={occupe} onClick={basculer} title={ouvert ? `${nom(autre)} ne pourra plus que regarder` : `${nom(autre)} pourra aussi modifier, jusqu'à ce que tu retires l'accès`}>
          {ouvert ? `Retirer l'accès de ${nom(autre)}` : `Autoriser ${nom(autre)} à modifier`}
        </button>
      ) : (
        <span className="atl-proprio__lec">{ouvert ? "✓ tu peux modifier" : `🔒 lecture seule · demande à ${nom(p)} de t'autoriser`}</span>
      )}
    </span>
  );
}
