// Langue de la page (root.props.langue) : anglais par défaut. Tout ce que
// l'IA écrit pour la page (réécriture, section ajoutée ou refaite, adaptation)
// est dans cette langue.
export const LANGUES_PAGE = [
  { code: "en", court: "EN", nom: "anglais (américain)" },
  { code: "fr", court: "FR", nom: "français" },
];

// Règle décidée le 2026-12-25 : Fondations et fiches produits en français, pages en anglais.
// Ce que la page reprend tel quel reste donc en anglais dès les Fondations.
export const MOTS_ORIGINE = "Mots des clients : un avis, un commentaire, un témoignage ou une expression de client se recopie MOT POUR MOT dans sa langue d'origine (presque toujours l'anglais). Ne le traduis JAMAIS en français, même si tout le reste est en français, et ne présente jamais une traduction comme une citation. Un avis écrit en français par un client reste en français. Entre deux avis qui disent la même chose, prends celui en anglais. Ton explication autour reste en français.";
export const NOMS_PACKS = "Noms des packs : toujours en anglais américain, courts et naturels pour une Américaine ou un Américain, d'après ce que le pack contient ou permet pour CE produit, partout où tu les cites, même si le reste est en français. Un pack déjà nommé par l'utilisateur garde son nom exact.";

export const langueOf = (root) => LANGUES_PAGE.find((l) => l.code === root?.langue) ?? LANGUES_PAGE[0];

export const consigneLangue = (root) => `Langue : écris tous les textes en ${langueOf(root).nom}, même si le modèle ou les informations fournies sont dans une autre langue.`;
