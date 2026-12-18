// Génère les miniatures du catalogue :
//   sections/<id>/thumbnail.png   pour chaque section
//   designs/<nom>.png             pour chaque fichier design.md
//   medias/_vignettes/<page>.png  pour chaque page (le haut de la vraie page,
//                                 refait après chaque enregistrement)
// Usage : npm run thumbs              (tout)
//         npm run thumbs -- <id>      (une section ou un design)
//         npm run thumbs -- page:<nom> (la vignette d'une page)
//         npm run thumbs -- mobile:<nom> (seulement sa capture téléphone)
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { chromium } from "playwright-core";
import { renderSectionHtml, setPhotoResolver } from "../src/engine/render.js";
import { parseDesign } from "../src/engine/design.js";
import { listSectionIds, loadSection, photoDataUrl, root, sectionsDir } from "./lib/load.mjs";
import { renderPage } from "./render-page.mjs";

// Les miniatures montrent les photos d'origine : elles restent sur le PC.
setPhotoResolver(photoDataUrl);

const WIDTH = 1440;
// Section entière (on la fait défiler dans la carte du catalogue) ; au-delà
// de 6000 px, on garde le haut.
const MAX_HEIGHT = 6000;
const SCALE = 0.35; // miniature d'environ 500 px de large
const designsDir = join(root, "designs");

// Hors du serveur de l'atelier, les adresses de srcset (/imports/…) ne
// répondent pas et le navigateur les préfère à src (image intégrée) : retirées.
const noSrcset = (html) => html.replace(/\s(srcset|sizes)="[^"]*"/g, "");
// Images de la médiathèque (/medias/…) : sans serveur, elles n'ont pas d'adresse et
// sortaient cassées (2026-12-16). Adresse fictive, servie depuis le dossier medias/.
const MEDIAS = "http://medias.atelier.invalid";
const avecMedias = (html) => html.replace(/(["'(,\s;])\/(medias|imports)\//g, `$1${MEDIAS}/$2/`); // imports : images des vidéos, polices (2026-12-18)
const TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".avif": "image/avif", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf" };
const servirMedias = (page) =>
  page.route(`${MEDIAS}/**`, (route) => {
    let chemin = "";
    try {
      chemin = decodeURIComponent(new URL(route.request().url()).pathname);
    } catch {}
    const type = TYPES[extname(chemin).toLowerCase()];
    const fichier = join(root, chemin);
    if (!type || chemin.includes("..") || !existsSync(fichier)) return route.abort();
    return route.fulfill({ path: fichier, contentType: type, headers: { "Access-Control-Allow-Origin": "*" } });
  });
// Avant une capture de page entière (2026-12-17) : les images « lazy » plus bas
// dans la page sont chargées et attendues (sinon cadres vides), et les barres
// fixées en bas d'écran sont cachées (sinon elles flottent au milieu de la page).
async function pretPourCapture(page) {
  await page.evaluate(async () => {
    const images = [...document.images];
    for (const i of images) i.loading = "eager";
    const attente = (ms) => new Promise((r) => setTimeout(r, ms));
    const chargees = images.map((i) => (i.complete ? null : new Promise((r) => ["load", "error"].forEach((e) => i.addEventListener(e, r, { once: true })))));
    await Promise.race([Promise.all(chargees), attente(15000)]);
    await Promise.race([Promise.all(images.filter((i) => i.naturalWidth).map((i) => i.decode().catch(() => {}))), attente(5000)]);
    for (const e of document.body.querySelectorAll("*")) {
      if (getComputedStyle(e).position === "fixed" && e.getBoundingClientRect().top > innerHeight / 2) e.style.setProperty("visibility", "hidden", "important");
    }
  });
  await page.waitForTimeout(300);
}
const IMPORT = /@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/g;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function sectionDocument(section) {
  const imports = [...new Set(section.css.match(IMPORT) ?? [])].join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${imports}
html, body { margin: 0; background: #fff; }
${section.css.replace(IMPORT, "")}
</style></head><body>${noSrcset(renderSectionHtml(section, {}, "miniature"))}</body></html>`;
}

// Carte de design : police des titres, texte, palette, bouton, bloc sombre.
function designDocument(design) {
  const c = design.tokens.couleurs ?? {};
  const f = design.tokens.polices ?? {};
  const families = [...new Set([f.titres, f.texte].filter(Boolean))]
    .map((n) => `family=${encodeURIComponent(n).replace(/%20/g, "+")}:wght@400;500;700`)
    .join("&");
  const chips = ["fond", "surface", "texte", "accent", "bouton", "fond-sombre", "fond-sombre-2", "etoiles"]
    .filter((r) => c[r])
    .map((r) => `<span style="background:${c[r]}"></span>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8">
${families ? `<link href="https://fonts.googleapis.com/css2?${families}&display=swap" rel="stylesheet">` : ""}
<style>
html, body { margin: 0; }
.card { width: 640px; height: 400px; display: grid; grid-template-columns: 1fr 230px; overflow: hidden;
  font-family: "${f.texte ?? "sans-serif"}", sans-serif; background: ${c.fond ?? "#fff"}; color: ${c.texte ?? "#111"}; }
.left { padding: 34px 32px; display: flex; flex-direction: column; }
.aa { font-family: "${f.titres ?? "sans-serif"}", sans-serif; font-size: 96px; line-height: 1; font-weight: 500; letter-spacing: -0.03em; }
h1 { font-family: "${f.titres ?? "sans-serif"}", sans-serif; font-size: 30px; line-height: 1.1; margin: 14px 0 6px; font-weight: 600; letter-spacing: -0.02em; }
p { margin: 0 0 18px; font-size: 15px; opacity: .8; }
.fonts { font-size: 13px; opacity: .65; margin-top: auto; }
.chips { display: flex; gap: 6px; margin-bottom: 16px; }
.chips span { width: 30px; height: 30px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
.btn { align-self: flex-start; padding: 10px 22px; border-radius: 999px; background: ${c.bouton ?? "#111"}; color: ${c["bouton-texte"] ?? "#fff"}; font-weight: 700; font-size: 14px; }
.right { background: linear-gradient(180deg, ${c["fond-sombre"] ?? "#222"}, ${c["fond-sombre-2"] ?? c["fond-sombre"] ?? "#444"}); color: ${c["texte-sur-sombre"] ?? "#fff"};
  padding: 30px 22px; display: flex; flex-direction: column; gap: 12px; }
.right .stars { color: ${c.etoiles ?? "#fc0"}; letter-spacing: 2px; }
.right .box { background: ${c.surface ?? "#fff"}; color: ${c.texte ?? "#111"}; border-radius: 8px; padding: 14px; font-size: 13px; }
.right b { font-family: "${f.titres ?? "sans-serif"}", sans-serif; font-size: 20px; font-weight: 500; }
</style></head><body><div class="card">
<div class="left">
  <div class="aa">Aa</div>
  <h1>${esc(design.title)}</h1>
  <p>Le texte courant ressemble à ceci.</p>
  <div class="chips">${chips}</div>
  <span class="btn">Ajouter au panier</span>
  <div class="fonts">${esc(f.titres ?? "?")} · ${esc(f.texte ?? "?")}</div>
</div>
<div class="right">
  <span class="stars">★★★★★</span>
  <b>Section sombre</b>
  <div class="box">Carte sur fond sombre, avec du texte.</div>
</div>
</div></body></html>`;
}

// Plusieurs noms possibles : npm run thumbs -- <id> <id>… (sections, designs, templates).
const onlyList = process.argv.slice(2);
const only = onlyList.length ? new Set(onlyList) : null;
const onlyMobile = onlyList.length === 1 && onlyList[0].startsWith("mobile:") ? onlyList[0].slice(7) : null;
const onlyPage = onlyList.length === 1 && onlyList[0].startsWith("page:") ? onlyList[0].slice(5) : onlyMobile;
const sectionIds = onlyPage ? [] : (await listSectionIds()).filter((id) => (only ? only.has(id) : !/-p\d+$/.test(id)));
const designIds = existsSync(designsDir)
  ? (await readdir(designsDir)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).filter((id) => !onlyPage && (!only || only.has(id)))
  : [];

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  if (sectionIds.length) {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: SCALE });
    const page = await context.newPage();
    for (const id of sectionIds) {
      const section = await loadSection(id);
      await page.setContent(sectionDocument(section), { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const height = Math.min(MAX_HEIGHT, await page.evaluate(() => document.body.scrollHeight));
      // Partie sans hauteur (bloc caché sur le site) : pas de miniature, et la
      // suite continue au lieu de s'arrêter.
      if (height < 2) {
        console.log(`– section ${id} : vide à l'affichage, pas de miniature`);
        continue;
      }
      await page.screenshot({ path: join(sectionsDir, id, "thumbnail.png"), fullPage: true, clip: { x: 0, y: 0, width: WIDTH, height } });
      console.log(`✓ section ${id}  (${height}px)`);
    }
    await context.close();
  }
  if (designIds.length) {
    const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    for (const id of designIds) {
      const design = parseDesign(id, await readFile(join(designsDir, `${id}.md`), "utf8"));
      if (design.error) {
        console.error(`✗ design ${id} : ${design.error}`);
        continue;
      }
      await page.setContent(designDocument(design), { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(designsDir, `${id}.png`), clip: { x: 0, y: 0, width: 640, height: 400 } });
      console.log(`✓ design ${id}`);
    }
  }
  // Pages : vignette = le haut de la page telle que l'atelier la rend (photos
  // d'origine comprises : la vignette reste sur le PC).
  const pagesDir = join(root, "pages");
  const pageNames = onlyPage
    ? [onlyPage]
    : only
      ? []
      : (await readdir(pagesDir)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  if (pageNames.length) {
    const out = join(root, "medias", "_vignettes");
    await mkdir(out, { recursive: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: SCALE });
    const page = await context.newPage();
    await servirMedias(page);
    for (const name of pageNames) {
      try {
        const html = avecMedias(await renderPage(name, { withPhotos: true }));
        // Capture téléphone (2026-12-08) : la page en largeur mobile (390 px,
        // comme un iPhone), entière, pour les cadres de téléphone de l'onglet Pages.
        const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
        await servirMedias(mob);
        await mob.setContent(html, { waitUntil: "networkidle", timeout: 60000 });
        await mob.evaluate(() => document.fonts.ready);
        await pretPourCapture(mob);
        const hMob = Math.min(20000, await mob.evaluate(() => document.documentElement.scrollHeight));
        await mob.screenshot({ path: join(out, `${name}-mobile.jpg`), type: "jpeg", quality: 80, fullPage: true, clip: { x: 0, y: 0, width: 390, height: hMob } });
        await mob.close();
        if (onlyMobile) {
          console.log(`✓ page ${name} (téléphone, ${hMob}px)`);
          continue;
        }
        await page.setContent(html, { waitUntil: "networkidle", timeout: 60000 });
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(out, `${name}.png`), clip: { x: 0, y: 0, width: 1440, height: 1600 } });
        // Page entière, nette, pour le grand aperçu au survol (on y fait défiler).
        const full = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 0.75 });
        await servirMedias(full);
        await full.setContent(await page.content(), { waitUntil: "networkidle", timeout: 60000 });
        await full.evaluate(() => document.fonts.ready);
        await pretPourCapture(full);
        const height = Math.min(15000, await full.evaluate(() => document.documentElement.scrollHeight));
        await full.screenshot({ path: join(out, `${name}-full.jpg`), type: "jpeg", quality: 82, fullPage: true, clip: { x: 0, y: 0, width: 1440, height } });
        await full.close();
        console.log(`✓ page ${name} (${height}px)`);
      } catch (e) {
        console.error(`✗ page ${name} : ${e.message.split("\n")[0]}`);
      }
    }
    await context.close();
  }
  // Templates : vignette = le haut de la capture du site importé.
  const importsDir = join(root, "imports");
  const templateIds = existsSync(importsDir)
    ? (await readdir(importsDir, { withFileTypes: true }))
        .filter((d) => d.isDirectory() && existsSync(join(importsDir, d.name, "desktop.png")))
        .map((d) => d.name)
        .filter((id) => !onlyPage && (!only || only.has(id)))
    : [];
  if (templateIds.length) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: SCALE });
    const page = await context.newPage();
    for (const id of templateIds) {
      const sheet = join(importsDir, id, "_vignette.html");
      await writeFile(sheet, `<!doctype html><body style="margin:0"><img src="desktop.png" style="display:block;width:1440px">`, "utf8");
      await page.goto(pathToFileURL(sheet).href, { waitUntil: "load" });
      await page.screenshot({ path: join(importsDir, id, "vignette.png"), clip: { x: 0, y: 0, width: 1440, height: 1600 } });
      await rm(sheet, { force: true });
      console.log(`✓ template ${id}`);
    }
  }
} finally {
  await browser.close();
}
