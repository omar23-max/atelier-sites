// Anatomie d'un template (essai 2026-12-01) : l'IA nomme chaque section, lui
// donne un rôle (liste fixe des familles de l'atelier), dit quelle preuve elle
// exige et ce qui n'a de sens que pour le concurrent, puis donne le rôle de
// chaque élément (titre, puce, bouton, photo…). Une seule fois par template ;
// résultat dans anatomie/<template>.json. Le template n'est pas modifié.
// Usage : node scripts/anatomie-template.mjs <nom-du-template> [--modele gpt-5.4-mini]
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { FAMILIES } from "../src/engine/families.js";
import { installerCompteur } from "../server/couts.mjs";

const root = process.cwd();
const nom = process.argv[2];
const modele = process.argv.includes("--modele") ? process.argv[process.argv.indexOf("--modele") + 1] : "gpt-5.4-mini";
if (!/^[a-z0-9-]+$/.test(nom ?? "")) throw new Error("Donne le nom du template (a-z, 0-9, tirets).");

const plain = (h) =>
  String(h ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const page = JSON.parse(await readFile(join(root, "pages", `${nom}.json`), "utf8"));
const sections = [];
for (const [i, item] of (page.content ?? []).entries()) {
  const metaFile = join(root, "sections", item.type, "meta.json");
  const meta = existsSync(metaFile) ? JSON.parse(await readFile(metaFile, "utf8")) : {};
  const leaves = [];
  (function walk(n) {
    if (!n) return;
    if (n.group) return (n.children ?? []).forEach(walk);
    leaves.push(n);
  })(meta.arbre);
  const blocs = Object.fromEntries((item.props?.blocks_element ?? []).map((b) => [b.slot, b]));
  const elements = leaves.map((l) => {
    const b = blocs[l.slot] ?? {};
    const img = b.image || "";
    return {
      cle: l.slot,
      type: l.type,
      texte: plain(b.text).slice(0, 160),
      ...(img ? { image: img.split("/").pop().slice(0, 60) } : {}),
      ...(b.link ? { lien: String(b.link).slice(0, 80) } : {}),
      ...(l.size ? { taille: l.size } : {}),
    };
  });
  sections.push({ n: i + 1, id: item.props?.id, type: item.type, elements });
}

const ROLES_SECTION = FAMILIES.filter((f) => f.id !== "article").map((f) => `${f.id} = ${f.hint ?? f.label}`).join("\n");
const ROLES_ELEMENT = [
  "surtitre", "titre", "sous-titre", "paragraphe", "puce", "bouton", "lien", "badge", "note-avis", "citation-avis", "signature-avis",
  "prix", "prix-barre", "remise", "question", "reponse", "compteur", "etape", "legende", "mention-legale", "menu",
  "slogan", "bonus", "image-produit", "image-situation", "image-avant-apres", "image-ingredient", "image-personne", "icone", "logo", "video", "decor", "autre",
].join(", ");

const instructions = `Tu analyses la structure d'une page de vente e-commerce copiée d'un site concurrent, pour savoir quel contenu mettre dans chaque section quand on la réutilisera pour un AUTRE produit.
Pour chaque section (n), réponds :
- "nom" : nom court et parlant en français (3 à 6 mots), qui dit ce que fait la section, sans nom de marque (ex. « Bandeau promo », « Haut de page avec promesse », « Problème : le chaos hormonal », « Raison n° 2 : la source », « Avis clients en vidéo », « Bloc d'achat avec packs », « FAQ », « Pied de page »).
- "role" : UN identifiant de cette liste (le plus proche) :
${ROLES_SECTION}
- "role2" : un deuxième identifiant de la liste si la section mélange deux rôles, sinon null.
- "preuve" : la preuve que cette section EXIGE pour être honnête : "aucune", "avis", "etude", "expert", "presse", "chiffres", "avant-apres", "certification", "origine" (provenance des ingrédients).
- "concurrent" : liste courte (0 à 3) de choses qui n'ont de sens que pour le concurrent et devront être retirées ou neutralisées (promo datée, nom de marque, pays d'origine, chiffre de clientes, étude citée…). [] si rien.
- "elements" : objet { cle: role } pour CHAQUE élément, rôle choisi dans : ${ROLES_ELEMENT}.
Réponds UNIQUEMENT par un JSON : {"sections":[{"n":1,"nom":"…","role":"…","role2":null,"preuve":"…","concurrent":[],"elements":{"s12":"titre"}}]}`;

installerCompteur(root);
const { loadEnv } = await import("vite");
const env = loadEnv("development", root, "");
if (!env.OPENAI_API_KEY) throw new Error("Clé OpenAI absente.");
const debut = Date.now();
const res = await fetch("https://api.openai.com/v1/responses", {
  method: "POST",
  headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ model: modele, instructions, input: "Structure de la page (json) : " + JSON.stringify({ template: nom, typeDePage: page.root?.props?.pageType ?? "", sections }), text: { format: { type: "json_object" } } }),
  signal: AbortSignal.timeout(10 * 60 * 1000),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) throw new Error(`OpenAI (${res.status}) : ${String(body.error?.message ?? "erreur").slice(0, 300)}`);
const texte = (body.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).map((x) => x.text ?? "").join("");
const data = JSON.parse(texte);

// Contrôle par le code : chaque section et chaque élément doit avoir reçu un rôle.
const valides = new Set(FAMILIES.map((f) => f.id));
const rapport = { sectionsSansRole: [], elementsSansRole: 0, rolesInconnus: [] };
for (const s of sections) {
  const a = data.sections?.find((x) => x.n === s.n);
  if (!a) {
    rapport.sectionsSansRole.push(s.n);
    continue;
  }
  if (!valides.has(a.role)) rapport.rolesInconnus.push(`${s.n}:${a.role}`);
  // Deuxième rôle hors de la liste : retiré (« compteur », « preuve »… ne sont pas des rôles de section).
  if (a.role2 && (!valides.has(a.role2) || a.role2 === a.role)) a.role2 = null;
  for (const e of s.elements) if (!a.elements?.[e.cle]) rapport.elementsSansRole++;
  a.id = s.id;
  a.type = s.type;
}
const out = { template: nom, modele, le: new Date().toISOString(), secondes: Math.round((Date.now() - debut) / 1000), usage: body.usage ?? null, rapport, sections: data.sections ?? [] };
await mkdir(join(root, "anatomie"), { recursive: true });
await writeFile(join(root, "anatomie", `${nom}.json`), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ secondes: out.secondes, usage: out.usage, rapport }, null, 1));
for (const s of out.sections) console.log(`${s.n}. ${s.nom} · ${s.role}${s.role2 ? `+${s.role2}` : ""} · preuve: ${s.preuve}${s.concurrent?.length ? ` · à retirer: ${s.concurrent.join(" ; ")}` : ""}`);
