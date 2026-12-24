// Ordre d'apparition dans les dossiers de produits (2026-12-14) : un choix « Afficher en premier »
// gardé par dossier dans ce navigateur, et « Mon ordre » (glisser une carte, ou « Mettre en premier »)
// gardé sur le serveur (agents/omar-winninghunter/_ordres.json).
import { useState } from "react";
import { comptes, proposes } from "../comptes.jsx";

export const PREMIERS = {
  moi: "Mes propositions",
  whitelabeler: "Whitelabeler",
  agents: "Trouvés par les agents",
  verdict: "Meilleur verdict",
  note: "Meilleure note",
  recent: "Plus récents",
  ancien: "Plus anciens",
  nom: "Ordre alphabétique",
  perso: "Mon ordre",
};

// Les produits rangés à la main d'abord, dans leur ordre ; les autres suivent, dans l'ordre reçu.
export function ranger(liste, ids = []) {
  const rang = new Map(ids.map((x, i) => [x, i]));
  return [...liste].sort((a, b) => (rang.get(a.id) ?? 1e9) - (rang.get(b.id) ?? 1e9));
}
// La carte tirée prend la place de celle sur laquelle on la dépose ; sans cible, elle passe en premier.
export function deplacer(affiches, id, cible) {
  const i = cible == null ? 0 : affiches.indexOf(cible);
  if (i < 0 || !affiches.includes(id)) return affiches;
  const ordre = affiches.filter((x) => x !== id);
  ordre.splice(i, 0, id);
  return ordre;
}

// dossier : attente, lancer, ecartes ou projets. tous : la liste entière (sans filtre), déjà classée par défaut.
export function useOrdre(dossier, choix, defaut, recus) {
  const cle = `atl-premier-${dossier}`;
  const [premier, setP] = useState(() => {
    const v = localStorage.getItem(cle);
    return choix.includes(v) ? v : defaut;
  });
  const [local, setLocal] = useState(null); // ordre changé ici, affiché sans attendre le serveur
  const [err, setErr] = useState(null);
  const [vise, setVise] = useState(null);
  const [tire, setTire] = useState(null);
  const ids = local ?? recus?.[dossier] ?? [];
  const setPremier = (v) => (localStorage.setItem(cle, v), setP(v));
  // tous : le dossier entier dans l'ordre affiché. Ce que tu vois devient « Mon ordre ».
  async function placer(tous, id, cible = null) {
    if (id === cible) return;
    if (premier !== "perso" && ids.length && !window.confirm("Tu as déjà un ordre à toi dans ce dossier. Le remplacer par ce que tu vois, avec cette carte déplacée ?\n\nPour modifier ton ordre actuel, choisis d'abord « Mon ordre ».")) return;
    const suite = deplacer(tous.map((x) => x.id), id, cible);
    const avantCa = ids;
    setLocal(suite);
    setPremier("perso");
    setErr(null);
    const r = await fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ordonner", dossier, ids: suite }) }).catch(() => null);
    if (!r?.ok) (setLocal(avantCa), setErr("Ordre pas enregistré : le serveur n'a pas répondu. Réessaie."));
  }
  // À mettre sur chaque carte : on la tire, on la dépose sur celle dont elle prend la place.
  const glisser = (tous, id) => ({
    draggable: true,
    // Dans une zone de texte, la souris sélectionne le texte : elle ne tire pas la carte.
    onMouseDown: (e) => (e.currentTarget.draggable = !e.target.closest("textarea, input, select")),
    "data-vise": vise === id && tire !== id ? (tous.findIndex((x) => x.id === tire) < tous.findIndex((x) => x.id === id) ? "apres" : "avant") : undefined,
    "data-tire": tire === id ? "" : undefined,
    onDragStart: (e) => (e.dataTransfer.setData("text/plain", id), (e.dataTransfer.effectAllowed = "move"), setTire(id)),
    onDragEnd: () => (setTire(null), setVise(null)),
    onDragOver: (e) => tire && (e.preventDefault(), vise !== id && setVise(id)),
    onDrop: (e) => tire && (e.preventDefault(), placer(tous, tire, id), setTire(null), setVise(null)),
  });
  return { premier, setPremier, ids, placer, glisser, err, choix };
}

export function ChoixPremier({ o }) {
  return (
    <label className="ordre__choix">
      Afficher en premier
      <select value={o.premier} onChange={(e) => o.setPremier(e.target.value)}>
        {o.choix.map((k) => (
          <option key={k} value={k}>
            {k === "moi" && comptes()?.actif ? proposes()[0][1] : PREMIERS[k]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function MettreEnPremier({ nom, faire }) {
  const agir = (e) => (e.preventDefault(), e.stopPropagation(), faire());
  return (
    <span role="button" tabIndex={0} className="ordre__haut" title="Mettre en premier dans ce dossier" aria-label={`Mettre « ${nom} » en premier`} onClick={agir} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && agir(e)}>
      <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 2.5h10M8 13.5V6M4.8 9 8 5.8 11.2 9" />
      </svg>
    </span>
  );
}

export function AideOrdre({ o }) {
  return (
    <>
      <p className="cat-muted ordre__aide">Pour changer l'ordre, tire une carte et dépose-la où tu veux, ou clique sur sa flèche pour la mettre en premier.</p>
      {o.err && (
        <p className="cat-error" role="alert">
          ⚠ {o.err}
        </p>
      )}
    </>
  );
}
