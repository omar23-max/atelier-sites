// « À demander au fournisseur » (2026-12-20) : ce que la recherche ne peut pas savoir sur TON produit.
// Réponses rangées à UN endroit, avec les liens fournisseurs (fiche sauvegardée, sinon case de la grille) :
// reponsesFournisseur = { <cle>: { texte, le } }. Lues par la fiche, les agents et le projet.
// lieu : page/onglet du projet où la réponse se lit (recherche-lieux.js). en : question à envoyer.
export const QUESTIONS = [
  { cle: "modele", qui: "fournisseur", nom: "Modèle exact et variantes", aide: "Référence, tailles et couleurs en stock", lieu: "produit/produit", en: "What is the exact model reference, and which sizes and colors do you have in stock?" },
  { cle: "contenu", qui: "fournisseur", nom: "Contenu du colis", aide: "Tout ce que le client reçoit dans la boîte", lieu: "produit/produit", en: "What exactly is included in the package (product, accessories, manual, packaging)?" },
  { cle: "caracteristiques", qui: "fournisseur", nom: "Caractéristiques confirmées", aide: "Dimensions, poids, matières, limites, certificats", lieu: "produit/produit", en: "Please confirm the dimensions, weight, materials and limits of each variant, and send any certificate or test report." },
  { cle: "cout", qui: "fournisseur", nom: "Coût livré", aide: "Pour 1, 2 et 3 unités, au Canada et aux États-Unis, avec la devise", lieu: "produit/marge", interne: true, en: "What is the total cost including shipping for 1, 2 and 3 units, to Canada and to the United States (please state the currency, and whether duties and taxes are included)?" },
  { cle: "delai", qui: "fournisseur", nom: "Délais de livraison", aide: "Préparation puis transport, au Canada et aux États-Unis", lieu: "message/offre", en: "What are the processing time and the delivery time to Canada and to the United States, with tracking?" },
  { cle: "retours", qui: "fournisseur", nom: "Retours et défauts", aide: "Article brisé, erreur, retour : que fait-il et qui paie ?", lieu: "message/offre", interne: true, en: "What do you do for defective, damaged or wrong items, and who pays for returns?" },
  { cle: "photos", qui: "fournisseur", nom: "Photos et vidéos du vrai modèle", aide: "Où les trouver, et as-tu le droit de les utiliser ?", lieu: "produit/produit", interne: true, en: "Can you send photos and videos of this exact model without any logo, and may I use them in my store and ads?" },
  { cle: "echantillon", qui: "toi", nom: "Ton essai de l'échantillon", aide: "Ce que tu as testé, ce qui marche, ce qui déçoit", lieu: "produit/produit" },
];
const net = (t) => String(t ?? "").replace(/\r/g, "").trim();
export const lireReponses = (x) => QUESTIONS.filter((q) => net(x?.reponsesFournisseur?.[q.cle]?.texte)).map((q) => ({ ...q, texte: net(x.reponsesFournisseur[q.cle].texte), le: x.reponsesFournisseur[q.cle].le ?? null }));
export const texteReponses = (x) => lireReponses(x).map((r) => `- ${r.nom} (${r.qui === "toi" ? "essai de l'utilisateur" : "fournisseur"}, ${String(r.le ?? "").slice(0, 10)}) : ${r.texte}`).join("\n");
export function poserReponse(cible, cle, texte, le = new Date().toISOString()) {
  if (!QUESTIONS.some((q) => q.cle === cle)) return false;
  const r = { ...(cible.reponsesFournisseur ?? {}) };
  const t = net(texte).slice(0, 2000);
  if (t) r[cle] = { texte: t, le };
  else delete r[cle];
  if (Object.keys(r).length) cible.reponsesFournisseur = r;
  else delete cible.reponsesFournisseur;
  return true;
}
// Message prêt à envoyer : seulement les questions encore sans réponse.
export function messageFournisseur(x) {
  const vues = new Set(lireReponses(x).map((r) => r.cle));
  const l = QUESTIONS.filter((q) => q.en && !vues.has(q.cle));
  return l.length ? `Hello,\n\nI am interested in this product for my online store. Could you please answer these questions?\n\n${l.map((q, i) => `${i + 1}. ${q.en}`).join("\n")}\n\nThank you.` : "";
}
// Dans le dossier du projet : une info « fourn-<cle> » par réponse.
export const estReponse = (i) => /^fourn-/.test(i?.cle ?? "");
export const questionDe = (i) => QUESTIONS.find((q) => `fourn-${q.cle}` === i?.cle);
// Pour l'IA : ce qui est dit du VRAI produit. publiques : sans coût ni détail interne (rédaction des pages).
export const produitConfirme = (dossiers, { publiques = false } = {}) => dossiers.flatMap((d) => (d?.infos ?? []).filter(estReponse).filter((i) => !(publiques && questionDe(i)?.interne)).map((i) => `${i.libelle}${dossiers.length > 1 ? ` (${d.produit?.nom ?? "fiche"})` : ""} : ${i.valeur}${questionDe(i)?.interne ? " [interne, jamais affiché au client]" : ""}`));
