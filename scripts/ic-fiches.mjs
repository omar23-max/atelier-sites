// Fiches Catalogue des modèles Impact Conversion importés (ic-NN-<marque>).
//   node scripts/ic-fiches.mjs <ic-modeles.json> [--port 5180] [--sans-capture] [ic-01-rootling …]
// imports/<nom>/template.json : nom anglais du modèle, marque de démo, type de
// page de l'atelier, et la fiche IC (n°, stade, format, niche, quand l'utiliser).
// Puis desktop.png, vignette.png et carte.jpg, rendus par /partage/<nom>.
// Usage personnel seulement (licence Impact Conversion v1.3).
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (k) => (args.includes(k) ? args.splice(args.indexOf(k), 2)[1] : null);
const port = opt("--port") ?? "5180";
const sansCapture = args.includes("--sans-capture") && args.splice(args.indexOf("--sans-capture"), 1);
const [fichier, ...seuls] = args;
const modeles = JSON.parse(await readFile(fichier, "utf8"));

const typeAtelier = (m) => {
  if (/comparison/i.test(m.pageType) && m.format === "Long-form") return "comparatif";
  return { "Long-form": "landing", VSL: "landing", Quiz: "landing", "PDP-style": "produit", Advertorial: "advertorial", Editorial: "advertorial", Listicle: "listicle" }[m.format] ?? "landing";
};

const browser = sansCapture ? null : await chromium.launch({ channel: "msedge", headless: true });
const tab = browser && (await browser.newPage({ viewport: { width: 1440, height: 1600 } }));
for (const m of modeles.sort((a, b) => a.num - b.num)) {
  const nom = `ic-${String(m.num).padStart(2, "0")}-${m.handle}`;
  if (seuls.length && !seuls.includes(nom)) continue;
  if (!existsSync(join(root, "pages", `${nom}.json`))) continue;
  const dir = join(root, "imports", nom);
  await mkdir(dir, { recursive: true });
  const tpl = {
    nom: m.title,
    marque: `Demo: ${m.brand} (${m.product})`,
    pageType: typeAtelier(m),
    niche: m.niche,
    produit: "",
    url: null,
    page: nom,
    source: "impact-conversion",
    origine: "impact-conversion",
    capturedAt: new Date().toISOString().slice(0, 10),
    ic: {
      num: m.num,
      stage: m.stage,
      format: m.format,
      pageType: m.pageType,
      niche: m.niche,
      useWhen: m.useWhen,
      angle: m.angle,
      quiz: !!m.quiz,
      brand: m.brand,
      product: m.product,
      sections: (m.sections ?? []).map((s) => (Array.isArray(s) ? s[0] : s)),
    },
  };
  await writeFile(join(dir, "template.json"), JSON.stringify(tpl, null, 2) + "\n", "utf8");
  if (!tab) {
    console.log(`✓ ${nom} (fiche seule)`);
    continue;
  }
  try {
    await tab.goto(`http://127.0.0.1:${port}/partage/${nom}`, { waitUntil: "load", timeout: 60000 });
    await tab.waitForTimeout(800);
    // Images en chargement différé : toutes chargées avant la capture.
    await tab.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => (i.loading = "eager")));
    // Les blocs du pack apparaissent au défilement : on parcourt la page avant la capture.
    await tab.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 500) {
        scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 90));
      }
      scrollTo(0, 0);
    });
    await tab.waitForTimeout(1200);
    // Capture : animations du pack coupées (blocs déjà visibles, comme après défilement).
    await tab.addStyleTag({ content: "html body .ic-rv, html body.ic-mo .ic-rv{opacity:1!important;translate:none!important;animation:none!important}" });
    await tab.addStyleTag({ content: "html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; }" });
    const height = Math.min(16000, Math.max(1600, Math.ceil(await tab.evaluate(() => document.documentElement.scrollHeight))));
    await tab.screenshot({ path: join(dir, "desktop.png"), clip: { x: 0, y: 0, width: 1440, height }, fullPage: true, timeout: 120000 });
    await tab.screenshot({ path: join(dir, "vignette.png"), clip: { x: 0, y: 0, width: 1440, height: 1600 } });
    execFileSync("sh", [join(root, "scripts", "carte.sh"), join(dir, "desktop.png"), join(dir, "carte.jpg")]);
    console.log(`✓ ${nom}  ${tpl.pageType}  ${height}px`);
  } catch (e) {
    console.log(`⚠ ${nom} : fiche écrite, capture impossible (${e.message.split("\n")[0]})`);
  }
}
await browser?.close();
