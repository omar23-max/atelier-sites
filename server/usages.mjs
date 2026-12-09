// Catalogue, lot 7 (2026-12-09) : pages qui utilisent chaque section (lecture seule).
// Une section est utilisée par une page quand un bloc de la page porte son id comme type
// (contenu principal et zones). Calcul gardé 30 s.
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

let cache = null;
export async function usagesSections(pagesDir) {
  if (cache && Date.now() - cache.le < 30000) return cache.data;
  const out = {};
  const fichiers = existsSync(pagesDir) ? (await readdir(pagesDir)).filter((f) => f.endsWith(".json")) : [];
  for (const f of fichiers) {
    let d = null;
    try {
      d = JSON.parse(await readFile(join(pagesDir, f), "utf8"));
    } catch {
      continue;
    }
    if (!d || typeof d !== "object") continue;
    const page = f.slice(0, -5);
    const blocs = [...(Array.isArray(d.content) ? d.content : []), ...Object.values(d.zones && typeof d.zones === "object" ? d.zones : {}).flatMap((z) => (Array.isArray(z) ? z : []))];
    for (const b of blocs) {
      const type = typeof b?.type === "string" ? b.type : null;
      if (!type) continue;
      const l = (out[type] = out[type] ?? []);
      if (!l.includes(page)) l.push(page);
    }
  }
  cache = { le: Date.now(), data: out };
  return out;
}
