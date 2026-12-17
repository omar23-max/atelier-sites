// Fichier d'avis ou de description (Thunderbit, Excel, CSV ; 2026-12-12) → un texte propre pour la fiche.
// Reconnaît seul un fichier d'avis, une description de produit ou une liste de produits (refusée).
// Les avis sont numérotés : le classement peut dire « 12 avis sur 100 » et on peut le vérifier.
import { DATE_AVIS } from "../engine/savoir-page.js";
export const MAX_FICHIER = 40000;
const plat = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const propre = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
const estLien = (v) => /^(https?:\/\/|data:)/i.test(propre(v));

const note = (v) => {
  const m = /(\d(?:[.,]\d)?)/.exec(String(v ?? ""));
  const n = m ? Number(m[1].replace(",", ".")) : NaN;
  return n >= 1 && n <= 5 ? n : null;
};

// lignes : tableau de tableaux, la première ligne = les titres des colonnes.
export function lireFichier(lignes) {
  const l = (lignes ?? []).filter((r) => r?.some((c) => propre(c)));
  if (l.length < 2) return { erreur: "Ce fichier est vide, ou n'a qu'une ligne de titres." };
  const titres = l[0].map((t) => propre(t));
  const corps = l.slice(1);
  const col = titres.map((t, i) => {
    const v = corps.map((r) => propre(r[i])).filter(Boolean);
    return { i, t, p: plat(t), v, long: v.length ? v.reduce((n, x) => n + x.length, 0) / v.length : 0, liens: v.length > 0 && v.filter(estLien).length > v.length / 2 };
  });
  const utiles = col.filter((c) => !c.liens && c.v.length);
  const trouve = (re, non) => utiles.find((c) => re.test(c.p) && !non?.test(c.p));
  const cNote = utiles.find((c) => /rating|note|score|etoile|star/.test(c.p) && !/nombre|number|count|total/.test(c.p) && c.v.filter((v) => note(v) != null).length > c.v.length * 0.8);
  const cPrix = trouve(/price|prix/);
  const candidats = utiles.filter((c) => c !== cNote && !/title|titre|date|country|pays|author|auteur|nom|name|helpful|utile|variant|format/.test(c.p)).sort((a, b) => b.long - a.long);
  const cTexte = candidats.find((c) => /review|avis|comment|texte|text|body|content|contenu|description/.test(c.p)) ?? candidats[0];
  const deAvis = col.some((c) => /review|avis|comment/.test(c.p) && !/nombre|number|count|total|evaluations/.test(c.p));
  if (cTexte && !cPrix && (deAvis || (cNote && corps.length >= 3 && cTexte.long > 25))) {
    const cTitre = trouve(/title|titre|headline/);
    const cDate = trouve(/date/);
    const cPays = trouve(/country|pays/);
    const vus = new Set();
    const avis = [];
    for (const r of corps) {
      const texte = propre(r[cTexte.i]);
      const titre = cTitre ? propre(r[cTitre.i]) : "";
      const cle = plat(`${titre}|${texte}`);
      if ((!texte && !titre) || vus.has(cle)) continue;
      vus.add(cle);
      avis.push({ note: cNote ? note(r[cNote.i]) : null, titre, texte, date: cDate ? propre(r[cDate.i]).slice(0, 40) : "", pays: cPays ? propre(r[cPays.i]) : "" });
    }
    if (!avis.length) return { erreur: "Aucun texte d'avis dans ce fichier." };
    const notes = [5, 4, 3, 2, 1].map((n) => [n, avis.filter((a) => a.note != null && Math.round(a.note) === n).length]);
    const dates = avis.map((a) => a.date).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d)).map((d) => d.slice(0, 10)).sort();
    return { type: "avis", avis, notes, notees: notes.reduce((n, [, x]) => n + x, 0), du: dates[0] ?? "", au: dates.at(-1) ?? "", pays: [...new Set(avis.map((a) => a.pays).filter(Boolean))].slice(0, 5), doublons: corps.length - avis.length };
  }
  if (corps.length > 5) return { erreur: `C'est une liste de ${corps.length} produits, pas des avis ni la description d'un produit. Ouvre la page d'un seul produit dans Thunderbit, puis recommence.` };
  const blocs = corps.map((r) => utiles.filter((c) => propre(r[c.i]) && !estLien(r[c.i])).map((c) => `${c.t} : ${String(r[c.i]).replace(/[ \t]+/g, " ").trim()}`).join("\n")).filter(Boolean);
  const texte = blocs.join("\n\n");
  if (texte.length < 40) return { erreur: "Je ne trouve ni avis ni description dans ce fichier." };
  return { type: "descriptif", blocs, texte };
}

// Amazon ne copie pas les étoiles : la note choisie est écrite sous la date de chaque avis
// (ou en tête si le texte n'a pas de date). Un avis qui a déjà sa note n'est pas touché.
export function marquerEtoiles(texte, n) {
  const l = String(texte ?? "").replace(/\r/g, "").split("\n");
  if (!(n >= 1 && n <= 5) || l.some((x) => /\b[1-5]([.,]\d)? (out of 5|sur 5)/i.test(x))) return String(texte ?? "");
  if (!l.some((x) => DATE_AVIS.test(x.trim()))) return `Note de tous ces avis : ${n}/5\n${texte}`;
  return l.flatMap((x) => (DATE_AVIS.test(x.trim()) ? [x, `Note : ${n}/5`] : [x])).join("\n");
}

// Texte gardé dans la fiche. Positifs, critiques et moyens à tour de rôle, les plus détaillés
// d'abord : si un agent n'en lit qu'une partie, il voit les deux côtés (2026-12-16).
export function texteFichier(f, produit = "") {
  const de = propre(produit).slice(0, 160);
  if (f.type === "descriptif") return { texte: `${de ? `Produit décrit : ${de}\n` : ""}${f.texte}`.slice(0, MAX_FICHIER), gardes: null };
  const groupe = (a) => (a.note == null ? 2 : a.note >= 5 ? 0 : a.note <= 3 ? 1 : 2);
  const groupes = [0, 1, 2].map((g) => f.avis.filter((a) => groupe(a) === g).sort((a, b) => b.texte.length - a.texte.length));
  const tries = [];
  for (let i = 0; tries.length < f.avis.length; i++) for (const g of groupes) if (g[i]) tries.push(g[i]);
  const lignes = [];
  let n = 400;
  for (const a of tries) {
    const x = `#${lignes.length + 1} ${a.note != null ? `${a.note}/5 ` : ""}${a.date ? `(${a.date}) ` : ""}${a.titre && !plat(a.texte).startsWith(plat(a.titre)) ? `${a.titre} — ` : ""}${a.texte || a.titre}`.slice(0, 1500);
    if (n + x.length + 1 > MAX_FICHIER) break;
    n += x.length + 1;
    lignes.push(x);
  }
  const tete = [
    `Produit de ces avis : ${de || "non précisé (pas forcément le produit étudié)"}`,
    `${f.avis.length} avis dans le fichier${f.notees ? ` : ${f.notes.filter(([, c]) => c).map(([k, c]) => `${k} étoiles = ${c}`).join(", ")}` : ""}${f.du ? ` ; du ${f.du} au ${f.au}` : ""}${f.pays.length ? ` ; ${f.pays.join(", ")}` : ""}`,
  ];
  return { texte: `${tete.join("\n")}\n${lignes.join("\n")}`, gardes: lignes.length };
}
