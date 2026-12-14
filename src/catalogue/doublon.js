// Un produit, un seul endroit (2026-12-14) : reconnaît le même produit par le lien de sa page ou par son nom.
// Utilisé par le serveur (création d'une fiche) et par l'écran (résultats des agents).
export const cleNom = (t) =>
  String(t ?? "")
    .replace(/[™®©]/g, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// Seulement une vraie page produit : deux produits d'une même boutique ne sont pas des doublons.
export function cleLien(l) {
  let u;
  try {
    u = new URL(/^https?:/i.test(l) ? l : `https://${l}`);
  } catch {
    return "";
  }
  const h = u.hostname.replace(/^www\./, "").toLowerCase();
  const amazon = /(^|\.)amazon\./.test(h) && /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i.exec(u.pathname);
  if (amazon) return `amazon/${amazon[1].toUpperCase()}`;
  const page = /\/(?:products?|item)\/([^/]+)/i.exec(u.pathname);
  return page ? `${h}/${page[1].toLowerCase()}` : "";
}

export function memeProduit(a, b) {
  const la = cleLien(a?.lien ?? "");
  if (la && la === cleLien(b?.lien ?? "")) return true;
  const na = cleNom(a?.nom);
  return na.length >= 4 && na === cleNom(b?.nom);
}

// Message commun : true si le produit existait déjà (rien n'a été créé). On propose d'ouvrir sa fiche.
export function signalerDeja(r) {
  if (!r?.deja || !r.ou) return false;
  if (window.confirm(`« ${r.nom} » existe déjà dans « ${r.ou} ». Aucune deuxième fiche n'a été créée.\n\nOuvrir sa fiche ?`)) location.href = r.url;
  return true;
}

// Écarter un produit déjà envoyé dans un projet : on prévient d'abord.
export const accordEcarter = (nom, projet) => !projet || window.confirm(`« ${nom} » est déjà passé dans un projet.\n\nL'écarter quand même ? Il passera dans « Produits écartés ». Le projet et ses pages ne seront pas touchés.`);
