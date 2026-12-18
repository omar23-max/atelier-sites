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

// « Avatar principal : … » écrit par la recherche n'est pas une décision : le préfixe part.
const sansPrefixe = (t) => String(t ?? "").replace(/^\s*avatar\s+[^\s:]+\s*:\s*/i, "").replace(/^./, (c) => c.toUpperCase());
const texteDe = (x) => sansPrefixe(typeof x === "string" ? x : [x?.nom ?? x?.titre, x?.detail].filter(Boolean).join(" : "));

// Doublons (2026-12-17) : deux avatars sont le même quand les mots de leur
// intitulé (avant le premier « . » ou « : ») se recoupent à 60 % ou plus.
const VIDES = new Set("avec dans pour plus cette personne elle elles qui son ses sans une des les sur par pas tout moins veut cherche travaille entre alterne vite devient comme".split(" "));
const motsCles = (t) =>
  new Set(
    sansPrefixe(t)
      .split(/[.:]/)[0]
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !VIDES.has(w))
      .map((w) => w.slice(0, 6)),
  );
export function memeAvatar(a, b) {
  const A = motsCles(a);
  const B = motsCles(b);
  if (!A.size || !B.size) return false;
  const n = [...A].filter((x) => B.has(x)).length;
  return n >= 2 && n / Math.min(A.size, B.size) >= 0.6;
}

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
    // Même avatar sous un autre nom : rangé avec le premier (« aussi proposé par »).
    const meme = !deja && out.find((a) => memeAvatar(a.texte, texte) || (a.aussi ?? []).some((v) => memeAvatar(v.texte, texte)));
    if (meme) {
      meme.aussi = [...(meme.aussi ?? []), { texte, source }];
      return;
    }
    out.push(deja ? { ...deja } : { id, texte, source, statut: "a-trier" });
  };
  // Fusionné (2026-12-17) : même personne qu'un autre avatar ; rangé sous lui.
  const fusions = decisionsAvatars(p).filter((d) => d.statut === "fusionne");
  for (const d of fusions) vus.add(d.id);
  for (const d of decisionsAvatars(p)) if (d.statut !== "fusionne") add(d.texte, d.source, d);
  for (const d of fusions) {
    const k = out.find((a) => a.id === d.dans);
    if (k) k.aussi = [...(k.aussi ?? []), { texte: d.texte, source: `${d.source} (fusionné)` }];
  }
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

// Avatar fusionné dans un autre : le texte de l'avatar gardé (sinon le texte tel quel).
export function avatarResolu(p, texte) {
  const l = decisionsAvatars(p);
  const id = cleAvatar(texte);
  const n = norm(texte);
  let d = l.find((x) => x.statut === "fusionne" && (x.id === id || norm(x.texte) === n));
  for (let i = 0; d && i < 5; i++) {
    const k = l.find((x) => x.id === d.dans);
    if (!k) break;
    if (k.statut !== "fusionne") return sansPrefixe(k.texte);
    d = k;
  }
  return texte;
}

// Avatar écarté par l'utilisateur (2026-12-18) : un angle qui le vise ne doit plus
// partir comme cible active chez l'IA qui écrit.
export function avatarEcarte(p, texte) {
  if (!String(texte ?? "").trim()) return false;
  const vise = avatarResolu(p, texte);
  const l = decisionsAvatars(p);
  const id = cleAvatar(vise);
  const n = norm(vise);
  const d = l.find((x) => x.id === id || norm(x.texte) === n);
  return d?.statut === "ecarte";
}

// Doublons repérés sans IA : deux avatars décidés dont l'intitulé se recoupe.
export function doublonsEvidents(p) {
  const l = decisionsAvatars(p).filter((x) => x.statut !== "fusionne");
  const out = [];
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (memeAvatar(l[i].texte, l[j].texte)) out.push({ a: l[i].id, b: l[j].id, raison: "Intitulés presque identiques." });
  return out;
}

// Pages à relire (2026-12-17) : écrites avant le dernier changement d'avatars,
// ou bâties sur un angle dont l'avatar est écarté. pages : [{ info }].
export function pagesARelire(p, pages = []) {
  const quand = p?.fondations?.reponses?.avatarsChangesLe;
  const decides = avatarsDecides(p);
  const ecarte = (t) => decides && estEcarte(p, avatarResolu(p, t));
  const out = [];
  for (const x of pages) {
    const i = x?.info ?? x ?? {};
    const angle = (p?.angles ?? []).find((a) => a?.titre && i.profil && norm(a.titre) === norm(i.profil));
    // Relue par l'utilisateur après le dernier changement : plus signalée.
    const relue = p?.pagesRelues?.[i.name];
    if (relue && (!quand || String(relue) >= String(quand))) continue;
    const raisons = [];
    if (quand && i.modifieLe && String(i.modifieLe) < String(quand)) raisons.push("écrite avant le dernier changement d'avatars");
    if (angle?.avatar && ecarte(angle.avatar)) raisons.push(`son angle « ${angle.titre} » vise un avatar écarté`);
    if (raisons.length) out.push({ name: i.name, nom: i.nom || i.title || i.name, raisons });
  }
  return out;
}

// Un avatar proposé par un agent qui reprend un avatar écarté.
export function estEcarte(p, texte) {
  const id = cleAvatar(texte);
  const n = norm(texte);
  return decisionsAvatars(p).some((x) => x.statut === "ecarte" && (x.id === id || norm(x.texte) === n));
}
