import { parseDesign } from "./design.js";
import { onLive } from "../live.js";

// designs/*-design.md et leur miniature designs/<nom>.png, lus par l'API
// (/api/designs-data, server/sections.mjs) depuis le 2026-11-17 : dans la
// version compilée, un design.md créé après coup (palette, import) apparaît
// sans reconstruire l'atelier.
async function load() {
  const all = await fetch("/api/designs-data").then((r) => r.json());
  return Object.entries(all)
    .map(([id, { md, png }]) => ({ ...parseDesign(id, md), thumbnail: png ? `/designs/${id}.png?v=${png}` : null }))
    .sort((a, b) => a.title.localeCompare(b.title, "fr"));
}

export const designs = await load();
export const designById = Object.fromEntries(designs.map((d) => [d.id, d]));

// Un design.md ajouté ou modifié (import, palette) : la liste est mise à jour
// sur place ; les écrans la voient au prochain affichage.
onLive("atl-designs", async () => {
  const fresh = await load().catch(() => null);
  if (!fresh) return;
  designs.splice(0, designs.length, ...fresh);
  for (const k of Object.keys(designById)) delete designById[k];
  Object.assign(designById, Object.fromEntries(fresh.map((d) => [d.id, d])));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("atl-designs-changed"));
});

// Rendu en direct (2026-12-01) : un design.md que l'atelier vient d'écrire
// (palette, logo, variation) entre tout de suite dans la liste, sans attendre
// le message du serveur ni recharger la page. Les écrans qui écoutent
// « atl-designs-changed » se redessinent.
export function addDesignLocal(design) {
  const i = designs.findIndex((d) => d.id === design.id);
  if (i >= 0) designs[i] = { ...designs[i], ...design };
  else designs.push({ thumbnail: null, ...design });
  designs.sort((a, b) => a.title.localeCompare(b.title, "fr"));
  designById[design.id] = designs.find((d) => d.id === design.id);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("atl-designs-changed"));
}
