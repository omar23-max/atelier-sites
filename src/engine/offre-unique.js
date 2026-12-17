// Un texte, un seul endroit (2026-12-16). Les anciens textes de l'offre
// (project.offre) répètent ce qui a déjà sa propre case. Quand cette case est
// remplie, c'est elle qui compte : le vieux texte reste gardé dans le projet,
// mais il n'est plus montré comme à valider, ni donné à l'IA qui écrit.
const plein = (v) => String(v ?? "").trim() !== "";
export const OU_EST = {
  promesse: "Offre & message › Message central",
  cible: "Clients & preuves › Qui achète",
  prix: "Offre & message › Offre et prix",
  packs: "Offre & message › Offre et prix",
  garantie: "Offre & message › Offre et prix",
  bonus: "Offre & message › Offre et prix",
  urgence: "Offre & message › Offre et prix",
  angles: "Angles & campagne › Les angles",
  objections: "Offre & message › Message central",
};
export function couvertesOffre(p) {
  const f = p?.fondations ?? {};
  const fiche = p?.offreFiche ?? {};
  const out = new Set();
  const packs = (fiche.packs ?? []).some((k) => Number(String(k?.prix ?? "").replace(",", ".")) > 0);
  if (plein(f.message?.promesse)) out.add("promesse");
  if (plein(f.reponses?.qui)) out.add("cible");
  // La fiche chiffrée fait foi pour tout ce qui est commercial, urgence comprise
  // (sans case « vraie limite » cochée, il n'y a pas d'urgence à annoncer).
  if (packs) for (const k of ["prix", "packs", "urgence"]) out.add(k);
  if (plein(fiche.garantie?.duree) || plein(fiche.garantie?.conditions)) out.add("garantie");
  if ((fiche.bonus ?? []).some((b) => plein(b?.nom))) out.add("bonus");
  if ((p?.angles ?? []).some((a) => a?.choisi)) out.add("angles");
  if ((f.message?.objections ?? []).some((o) => plein(typeof o === "string" ? o : o?.objection))) out.add("objections");
  return out;
}
export const champCouvert = (p, champ) => /^offre\./.test(champ ?? "") && couvertesOffre(p).has(String(champ).slice(6));
// Le texte de l'offre sans ses doublons (undefined s'il n'en reste rien).
export function offreUtile(p) {
  if (!p?.offre || typeof p.offre !== "object") return p?.offre;
  const c = couvertesOffre(p);
  const l = Object.entries(p.offre).filter(([k, v]) => !c.has(k) && (typeof v !== "string" || plein(v)));
  return l.length ? Object.fromEntries(l) : undefined;
}
