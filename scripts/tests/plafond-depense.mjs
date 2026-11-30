// Audit F01-F02 (2026-11-30). Test isolé du compteur (dossier temporaire, faux fournisseur, aucun appel réel).
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const repo = process.argv[2] ?? join(new URL(".", import.meta.url).pathname, "..", ".."); // node scripts/tests/plafond-depense.mjs [dossier de l atelier]
const root = mkdtempSync(join(tmpdir(), "zz-budget-"));
mkdirSync(join(root, "couts"));
writeFileSync(join(root, "couts", "budgets.json"), JSON.stringify({ "projet-zz-test": 1 }));
writeFileSync(join(root, "couts", "prix.json"), JSON.stringify({ "zz-modele": { entree: 1000000, sortie: 0 } })); // 0,50 $ pour 0,5 jeton... voir plus bas
let ok = 0, ko = 0;
const check = (n, c) => (c ? ok++ : ko++, console.log(c ? "OK " : "ÉCART", n));
// Faux fournisseur : en-têtes tout de suite, corps (avec la consommation) après 300 ms.
globalThis.fetch = async (url, init) => {
  const body = JSON.stringify({ usage: { input_tokens: 0.5, output_tokens: 0 } });
  const stream = new ReadableStream({ start(c) { setTimeout(() => { c.enqueue(new TextEncoder().encode(body)); c.close(); }, 300); } });
  return new Response(stream, { status: 200 });
};
const { installerCompteur, ctxCout, resumeCouts } = await import(join(repo, "server/couts.mjs"));
installerCompteur(root);
const appel = () => ctxCout.run({ projet: "zz-test" }, () => fetch("https://api.openai.com/v1/responses", { method: "POST", body: JSON.stringify({ model: "zz-modele" }) }).then((r) => r.text()).then(() => "ok", (e) => "refus"));
// BUD01-02 : budget 1 $, réserve OpenAI 0,50 $ → 2 appels simultanés, le 3e refusé.
const r = await Promise.all([appel(), appel(), appel()]);
check("3 appels simultanés : 2 acceptés, 1 refusé", r.filter((x) => x === "ok").length === 2 && r.includes("refus"));
await new Promise((s) => setTimeout(s, 600));
const t = (await resumeCouts(root, "projet-zz-test")).total;
check("coût noté 1,00 $", t.dollars === 1);
check("4e appel refusé (plafond atteint)", (await appel()) === "refus");
// BUD03-04 : modèle sans tarif et lancement sans consommation = inconnus, comptés en estimation.
writeFileSync(join(root, "couts", "projet-zz-b.jsonl"), [
  { fournisseur: "openai", modele: "zz-sans-prix", statut: 200, entree: 1000, sortie: 10 },
  { fournisseur: "gemini", modele: "zz-video", statut: 200, entree: 0, sortie: 0 },
  { fournisseur: "gemini", modele: "gemini", statut: 200, entree: 0, sortie: 0 },
].map((x) => JSON.stringify(x)).join("\n") + "\n");
const b = (await resumeCouts(root, "projet-zz-b")).total;
check("2 appels inconnus (le suivi d'avancement ne compte pas)", b.appelsInconnus === 2);
check("estimation 0,65 $", b.estime === 0.65);
// Audit Gemini 1.2 : image envoyée en FormData → modèle lu dans le formulaire, coût inconnu (jamais 0).
{
  const fd = new FormData();
  fd.append("model", "zz-image");
  await ctxCout.run({ projet: "zz-c" }, () => fetch("https://api.openai.com/v1/images/edits", { method: "POST", body: fd }).then((r) => r.text()));
  await new Promise((s) => setTimeout(s, 600));
  const c = await resumeCouts(root, "projet-zz-c");
  check("FormData : modèle zz-image noté", c.derniers[0]?.modele === "zz-image");
}
console.log(`${ok} conformes, ${ko} écarts`);
process.exit(ko ? 1 : 0);
