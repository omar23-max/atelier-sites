// Contrôle des restes du site d'origine (audit Gemini 6.2, 2026-11-30). Sans réseau, sans donnée réelle.
//   node scripts/tests/restes-origine.mjs
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { restesOrigine, neutraliserRestes, A_REMPLACER } = await import(pathToFileURL(join(root, "src/engine/restes-origine.js")).href);

let ok = 0, ko = 0;
const check = (n, attendu, obtenu) => {
  const bon = JSON.stringify(attendu) === JSON.stringify(obtenu);
  bon ? ok++ : ko++;
  console.log(`${bon ? "✓" : "✗"} ${n}${bon ? "" : ` — attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(obtenu)}`}`);
};

const origin = {
  root: { props: {} },
  content: [
    { type: "zz-a", props: { id: "a", blocks_element: [
      { slot: "s1", repere: "Titre", text: "Dr. Gartenberg recommends mouth taping for better sleep", link: "" },
      { slot: "s2", text: "Shop", link: "https://hostagetape.com/products/tape" },
      { slot: "s3", text: "51 Million Strips Sold worldwide", image: "/imports/zz-tpl/assets/hero.jpg" },
      { slot: "s4", text: "FAQ", link: "/" },
    ] } },
  ],
};
const page = {
  root: { props: { marque: "Dormo", importSource: "zz-tpl" } },
  content: [
    { type: "zz-a", props: { id: "a", blocks_element: [
      { slot: "s1", repere: "Titre", text: "Dr. Gartenberg recommends mouth taping for better sleep", link: "" },
      { slot: "s2", text: "Acheter", link: "https://hostagetape.com/products/tape" },
      { slot: "s3", text: "Dormo vous aide à mieux dormir dès la première nuit", image: "/imports/zz-tpl/assets/hero.jpg" },
      { slot: "s4", text: "FAQ", link: "/" },
      { slot: "s5", text: "Plus doux que Hostage Tape, garanti", link: "" },
    ] } },
  ],
};
const d = restesOrigine(page, origin, { marque: "Hostage Tape", url: "https://hostagetape.com/" });
check("R01 texte identique au site d'origine trouvé (pas « FAQ », trop court)", ["s1"], d.textes.map((t) => page.content[0].props.blocks_element[t.path[4]].slot));
check("R02 mention de la marque d'origine dans un texte réécrit", ["s5"], d.marques.map((t) => page.content[0].props.blocks_element[t.path[4]].slot));
check("R03 lien vers le site copié", ["https://hostagetape.com/products/tape"], d.liens.map((l) => l.lien));
check("R04 photo d'origine non remplacée", ["/imports/zz-tpl/assets/hero.jpg"], d.photos.map((p) => p.image));
check("R05 total", 4, d.total);
const n = neutraliserRestes(page, d);
const b = n.content[0].props.blocks_element;
check("R06 neutraliser : texte remplacé, lien vidé, le reste intact", [A_REMPLACER, "", "Dormo vous aide à mieux dormir dès la première nuit", "FAQ"], [b[0].text, b[1].link, b[2].text, b[3].text]);
check("R07 la page d'entrée n'est pas modifiée (Ctrl + Z possible)", "Dr. Gartenberg recommends mouth taping for better sleep", page.content[0].props.blocks_element[0].text);
check("R08 après neutralisation : plus de texte ni de lien d'origine", [0, 0], [restesOrigine(n, origin, { marque: "Hostage Tape", url: "https://hostagetape.com/" }).textes.length, restesOrigine(n, origin, { url: "https://hostagetape.com/" }).liens.length]);
check("R09 sans page d'origine : rien", 0, restesOrigine(page, null).total);
check("R10 la marque de l'utilisateur n'est pas un reste", 0, restesOrigine({ root: { props: { marque: "Hostage Tape" } }, content: [{ type: "x", props: { id: "x", heading: "Hostage Tape, le vrai" } }] }, origin, { marque: "Hostage Tape" }).marques.length);
console.log(`\n${ok} conformes, ${ko} écarts`);
process.exit(ko ? 1 : 0);
