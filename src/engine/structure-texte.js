// Encadrés faits de plusieurs morceaux dans UN texte (2026-12-24) : nom, étiquette, prix, petit texte
// (« <b>Nom</b><span class="…prix">169 $</span>… »). Les remplacer d'un bloc casse la mise en page :
// on les découpe, chaque morceau est écrit à sa place, puis on remonte exactement les mêmes balises.
const SIMPLES = new Set(["b", "strong", "em", "i", "u", "a", "s", "br"]);
const visible = (t) => t.replace(/&[a-z#0-9]+;/gi, (e) => (e === "&nbsp;" ? " " : "x")).replace(/\s+/g, " ").trim();
const aEcrire = (t) => /[\p{L}\d]/u.test(visible(t));

function nomDuMorceau(pile, defaut) {
  const p = pile.at(-1);
  if (!p) return defaut;
  const c = p.classe;
  if (/(^|[-_ ])(pr|prix|price|amount)/i.test(c)) return p.tag === "s" ? "Ancien prix" : "Prix";
  if (/(^|[-_ ])(tag|badge|pill|label|flag)/i.test(c)) return "Étiquette";
  if (p.tag === "s" || p.tag === "del") return "Ancien prix";
  if (p.tag === "small") return "Petit texte";
  if (["b", "strong", "h3", "h4"].includes(p.tag)) return "Titre court";
  return defaut;
}

// → null si le texte se remplace d'un bloc ; sinon { morceaux: [{ texte, nom }], assembler(textes) }.
export function decouper(html, defaut = "Texte") {
  const s = String(html ?? "");
  if (!/<[a-z]/i.test(s)) return null;
  const jetons = s.split(/(<[^>]+>)/).filter((x) => x !== "");
  const ouvrants = jetons.map((j) => j.match(/^<([a-z][a-z0-9]*)([^>]*)>$/i)).filter((m) => m && m[1].toLowerCase() !== "br");
  if (!ouvrants.length) return null;
  // Mots en gras ou en italique au milieu d'une phrase : une phrase, pas un encadré.
  const simple = ouvrants.every((m) => SIMPLES.has(m[1].toLowerCase()) && !/\bclass=/.test(m[2]));
  const commence = /^\s*</.test(s);
  if (simple && !(commence && ouvrants.length === 1)) return null;
  const pile = [];
  const morceaux = [];
  jetons.forEach((j, i) => {
    const f = j.match(/^<\/([a-z][a-z0-9]*)/i);
    const o = j.match(/^<([a-z][a-z0-9]*)([^>]*?)(\/?)>$/i);
    if (f) pile.pop();
    else if (o) {
      if (!o[3] && !/^(br|img|input|hr|path|circle|use)$/i.test(o[1])) pile.push({ tag: o[1].toLowerCase(), classe: (o[2].match(/class="([^"]*)"/) ?? [])[1] ?? "" });
    } else if (aEcrire(j)) morceaux.push({ i, texte: visible(j), brut: j, nom: nomDuMorceau(pile, defaut) });
  });
  if (!morceaux.length) return null;
  return {
    morceaux,
    // textes[k] : null ou absent = laissé tel quel ; "" = morceau retiré avec sa balise.
    assembler(textes) {
      const out = [...jetons];
      morceaux.forEach((m, k) => {
        const t = textes[k];
        if (t == null) return;
        const [, avant, apres] = [null, m.brut.match(/^\s*/)[0], m.brut.match(/\s*$/)[0]];
        const net = String(t).replace(/<(?!\/?(?:em|br)\b)[^>]*>/gi, "").trim();
        out[m.i] = net ? avant + net + apres : "";
        if (!net && /^<[a-z]/i.test(out[m.i - 1] ?? "") && /^<\//.test(out[m.i + 1] ?? "")) out[m.i - 1] = out[m.i + 1] = "";
      });
      return out.join("");
    },
  };
}

// Page vierge : ce que le template garde hors des cases (2026-12-24) et qui parle du produit d'un autre.
//   - noms de colonnes d'un tableau repris sur téléphone (data-l) : ceux des vrais titres de colonnes ;
//   - ✓ ou ✗ d'une case : suit le texte écrit (Oui / Non) ;
//   - descriptions pour lecteurs d'écran qui reprennent l'ancien titre ou l'ancienne marque : retirées.
export function sansRestes(html) {
  let h = html.replace(/<table\b[\s\S]*?<\/table>/gi, (t) => {
    const noms = [...(t.match(/<thead\b[\s\S]*?<\/thead>/i)?.[0] ?? "").matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => visible(m[1].replace(/<[^>]+>/g, " ")).replace(/"/g, "&quot;"));
    if (noms.length < 2) return t;
    return t.replace(/<tr\b[\s\S]*?<\/tr>/gi, (l) => {
      let k = 0;
      return l.replace(/<t([dh])\b([^>]*)>/gi, (x, c, a) => {
        const nom = noms[k++];
        return nom && /\sdata-l="/.test(a) ? `<t${c}${a.replace(/\sdata-l="[^"]*"/, () => ` data-l="${nom}"`)}>` : x;
      });
    });
  });
  h = h.replace(/<span class="ic-(?:ck|x) ic-mk" role="img" aria-label="(?:Yes|No)"><\/span>(\s*<span[^>]*>\s*)(oui|yes|non|no)(?![\p{L}])/giu, (_, entre, mot) => {
    const oui = /^(oui|yes)$/i.test(mot);
    return `<span class="ic-${oui ? "ck" : "x"} ic-mk" role="img" aria-label="${oui ? "Yes" : "No"}"></span>${entre}${mot}`;
  });
  return h.replace(/<([a-z][\w-]*)\b([^>]*?)\saria-label="([^"]*)"/gi, (x, b, a, l) => (!/stars?\b/i.test(l) && l.trim().split(/\s+/).length > 4 || /\bhome$/i.test(l) ? `<${b}${a}` : x));
}
