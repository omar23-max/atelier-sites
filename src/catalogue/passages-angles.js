// Passages « angles, accroches, pubs, scripts » d'un compte rendu (2026-12-12), recopiés mot
// pour mot : aucune IA, aucun résumé. Une recherche consacrée aux pubs est gardée entière.
const MOT = /(?<!\p{L})(angles?|accroches?|hooks?|pubs?|publicitaires?|scripts?|leviers?|créas?|créatives?|créatifs?|winner|positionnement|ce que je lancerais)(?!\p{L})/iu;
const SAUF = /(?<!\p{L})(risques?|contribution|marge|politiques?|calcul|sources|coûts?)(?!\p{L})/iu;

export function passagesAngles(texte, fichier = "") {
  const t = String(texte ?? "");
  // En-tête du fichier (titre, date) retiré : il est déjà sur la ligne du compte rendu.
  const m = /^\s*#[^\n]*\n[\s\S]{0,900}?\n---\s*\n/.exec(t);
  const lignes = (m ? t.slice(m[0].length) : t).split("\n");
  // Seulement dans un titre : « je descendrais à CONSIDER ALTERNATIVES si… » n'est pas un verdict.
  const ecarte = /^#{1,6}\s.*(CHERCHER AUTRE CHOSE|CONSIDER ALTERNATIVES|CONSID[EÈ]RER? (DES |D['’]AUTRES )?ALTERNATIVES)/m.test(t);
  if (/-claude-(sujet-|.*(pubs|scripts|angles|accroches))/.test(fichier)) return { entier: true, ecarte, passages: [t.replace(/^\s*#[^\n]*\n/, "").replace(/\n---\s*\n/, "\n").trim()] };
  const passages = [];
  let code = false;
  let niveau = 0; // niveau du titre du passage en cours (0 = aucun)
  let bloc = [];
  const fermer = () => {
    const p = bloc.join("\n").replace(/(\n\s*---\s*)+$/, "").trim();
    if (p.split("\n").length > 1) passages.push(p);
    bloc = [];
    niveau = 0;
  };
  for (const l of lignes) {
    if (/^```/.test(l)) code = !code;
    const h = code ? null : /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) {
      const n = h[1].length;
      if (niveau && n <= niveau) fermer();
      if (!niveau && MOT.test(h[2]) && !SAUF.test(h[2])) niveau = n;
    }
    if (niveau) bloc.push(l);
  }
  fermer();
  return { entier: false, ecarte, passages };
}
