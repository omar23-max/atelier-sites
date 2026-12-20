// Liens fournisseurs d'un produit (2026-12-20) : une case par site, sur la fiche, avant les agents.
// Rangés à UN endroit : le produit sauvegardé s'il existe (Teemdrop garde son champ d'origine,
// « teemdrop »), sinon l'état de la case dans la grille. Lu par la fiche, les agents et le projet.
export const FOURNISSEURS = [
  { cle: "teemdrop", nom: "Teemdrop", domaine: /(^|\.)teemdrop\./, exemple: "https://seller.teemdrop.com/…", info: "lienFournisseur" },
  { cle: "cj", nom: "CJ Dropshipping", domaine: /(^|\.)cjdropshipping\./, exemple: "https://cjdropshipping.com/product/…", info: "lienCj" },
  { cle: "alibaba", nom: "Alibaba", domaine: /(^|\.)alibaba\./, exemple: "https://www.alibaba.com/product-detail/…", info: "lienAlibaba" },
];
export const liensFournisseurs = (x) => Object.fromEntries(FOURNISSEURS.map(({ cle }) => [cle, x?.fournisseurs?.[cle] || (cle === "teemdrop" && x?.teemdrop) || ""]).filter(([, v]) => v));
export const texteFournisseurs = (x) => {
  const l = liensFournisseurs(x);
  return FOURNISSEURS.filter((f) => l[f.cle]).map((f) => `${f.nom} ${l[f.cle]}`).join(" ; ");
};
// Infos ajoutées par l'utilisateur après l'analyse des agents : une ligne datée par ajout.
export const texteInfos = (x) => (x?.infosAgents ?? []).map((i) => `- (${String(i.le ?? "").slice(0, 10)}) ${i.texte}`).join("\n");
// Adresse nettoyée, ou la raison du refus. Vide = le lien est retiré.
export function lireLien(cle, brut) {
  let t = String(brut ?? "").trim();
  if (!t) return { lien: "" };
  if (!/^[a-z]+:/i.test(t)) t = `https://${t}`;
  let u = null;
  try {
    u = new URL(t);
  } catch {}
  if (!u || !/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || /\s/.test(t) || t.length > 1000) return { erreur: "Ce n'est pas une adresse web valide. Copie l'adresse complète de la page du produit." };
  const autre = FOURNISSEURS.find((f) => f.domaine.test(u.hostname));
  if (autre && autre.cle !== cle) return { erreur: `C'est un lien ${autre.nom} : colle-le dans la case ${autre.nom}.` };
  return { lien: t };
}
// Écrit les cases reçues (les autres ne bougent pas) dans un objet { teemdrop?, fournisseurs? }.
// Les prix Teemdrop décrivent l'ancien article : mis de côté si le lien change, remis s'il revient.
export function poserFournisseurs(cible, liens, sauve = false) {
  for (const { cle } of FOURNISSEURS) {
    if (typeof liens?.[cle] !== "string") continue;
    const v = liens[cle];
    if (cle === "teemdrop" && sauve) {
      if ((cible.teemdrop || "") === v) continue;
      if (cible.teemdropInfo) cible.teemdropAvant = { lien: cible.teemdrop || "", info: cible.teemdropInfo };
      delete cible.teemdropInfo;
      if (v) cible.teemdrop = v;
      else delete cible.teemdrop;
      if (v && cible.teemdropAvant?.lien === v) (cible.teemdropInfo = cible.teemdropAvant.info), delete cible.teemdropAvant;
      continue;
    }
    const f = { ...(cible.fournisseurs ?? {}) };
    if (v) f[cle] = v;
    else delete f[cle];
    if (Object.keys(f).length) cible.fournisseurs = f;
    else delete cible.fournisseurs;
  }
}
