// Liste unique des avatars du projet (2026-12-17).
// Les avatars arrivaient de plusieurs endroits (recherche client, fiche produit,
// angles, brief) et chaque agent pouvait en reproposer d'autres. Ici, une seule
// liste : l'utilisateur choisit 1 avatar principal, des secondaires, et écarte
// les autres avec leur raison. Tous les agents la reçoivent et la respectent.
// Décisions rangées dans fondations.reponses.avatarsListe :
//   [{ id, texte, source, statut: "principal"|"secondaire"|"ecarte", raison }]

const norm = (s) =>
  String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function cleAvatar(s) {
  let h = 0;
  for (const c of norm(s).slice(0, 200)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `av${(h >>> 0).toString(36)}`;
}

const texteDe = (x) => (typeof x === "string" ? x : [x?.nom ?? x?.titre, x?.detail].filter(Boolean).join(" : "));

export const decisionsAvatars = (p) => (Array.isArray(p?.fondations?.reponses?.avatarsListe) ? p.fondations.reponses.avatarsListe.filter((x) => x?.id && x?.texte) : []);

// Toutes les propositions d'avatars du projet, décidées ou à trier, sans doublon.
export function candidatsAvatars(p) {
  const f = p?.fondations ?? {};
  const out = [];
  const vus = new Set();
  const add = (t, source, deja) => {
    const texte = String(t ?? "").trim();
    if (texte.length < 4) return;
    const id = deja?.id ?? cleAvatar(texte);
    if (vus.has(id)) return;
    vus.add(id);
    out.push(deja ? { ...deja } : { id, texte, source, statut: "a-trier" });
  };
  for (const d of decisionsAvatars(p)) add(d.texte, d.source, d);
  const res = f.resultats && typeof f.resultats === "object" ? f.resultats : {};
  for (const a of Array.isArray(res.avatars) ? res.avatars : res.avatars ? [res.avatars] : []) add(texteDe(a), "Recherche client");
  const fiches = [p?.dossier, ...(p?.dossier?.autres ?? [])].filter(Boolean);
  for (const d of fiches) for (const a of d?.resume?.avatars ?? []) add(texteDe(a), "Fiche produit");
  if (typeof f.brief?.avatar === "string") add(f.brief.avatar, "Brief");
  for (const a of p?.angles ?? []) if (a?.avatar) add(a.avatar, `Angle « ${String(a.titre ?? "").slice(0, 50)} »`);
  return out;
}

// Ce que l'utilisateur a décidé ; null tant qu'il n'y a pas d'avatar principal.
export function avatarsDecides(p) {
  const l = decisionsAvatars(p);
  const principal = l.find((x) => x.statut === "principal");
  if (!principal) return null;
  return {
    principal: principal.texte,
    secondaires: l.filter((x) => x.statut === "secondaire").map((x) => x.texte),
    ecartes: l.filter((x) => x.statut === "ecarte").map((x) => ({ texte: x.texte, raison: x.raison ?? "" })),
  };
}

export const REGLE_AVATARS =
  "Liste unique des avatars, décidée par l'utilisateur. Écris d'abord pour l'avatar principal ; un avatar secondaire seulement pour un angle ou une campagne qui le vise. Ne propose AUCUN autre avatar et ne reprends jamais un avatar écarté, même reformulé.";

// Pour les agents (contexte du projet).
export function avatarsPourAgents(p) {
  const d = avatarsDecides(p);
  if (!d) return undefined;
  return {
    principal: d.principal,
    secondaires: d.secondaires.length ? d.secondaires : undefined,
    ecartes: d.ecartes.length ? d.ecartes.map((x) => (x.raison ? `${x.texte} (écarté : ${x.raison})` : `${x.texte} (écarté)`)) : undefined,
    regle: REGLE_AVATARS,
  };
}

// Un avatar proposé par un agent qui reprend un avatar écarté.
export function estEcarte(p, texte) {
  const id = cleAvatar(texte);
  const n = norm(texte);
  return decisionsAvatars(p).some((x) => x.statut === "ecarte" && (x.id === id || norm(x.texte) === n));
}
