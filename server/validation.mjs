// Validation d'un produit par plusieurs agents (2026-12-03).
// Les agents passent l'un après l'autre (4 en même temps dépassaient la limite
// de débit d'OpenAI le 2026-11-25), chacun avec son message prêt, dans la
// conversation du produit : leurs réponses sont rangées comme d'habitude
// (rapport en fichier joint, avis dans la fiche). La file tourne sur le serveur :
// on peut fermer la fiche.
//   GET  /api/agents/validation/<candidat> → état (agents : en attente | en cours | fait | erreur)
//   POST /api/agents/validation { candidat, marche, agents: [{ slug, titre, message }] }
// État gardé dans agents/validations/<candidat>.json.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const actives = new Set();
const ID = /^[pm]-[a-z0-9-]{1,90}$/;
const dossier = (root) => join(root, "agents", "validations");
const fichier = (root, c) => join(dossier(root), `${c}.json`);
async function lire(root, c) {
  try {
    return JSON.parse(await readFile(fichier(root, c), "utf8"));
  } catch {
    return null;
  }
}
async function ecrire(root, c, e) {
  await mkdir(dossier(root), { recursive: true });
  await writeFile(fichier(root, c), JSON.stringify(e, null, 1) + "\n", "utf8");
}
// Attend que la conversation du produit avec cet agent ne soit plus « en cours ».
async function attendre(base, cand, max = 25 * 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < max) {
    await new Promise((r) => setTimeout(r, 5000));
    const c = await fetch(`${base}?candidat=${encodeURIComponent(cand)}`).then((r) => r.json()).catch(() => null);
    if (c && c.statut !== "en cours") return c;
  }
  return { statut: "erreur", erreur: "Délai dépassé (25 min)." };
}

// Validation automatique (2026-12-11) : personne n'est là pour répondre. Certains
// agents Whitelabeler (Winning Hunter Assistant) demandent d'abord « ready ? » :
// on leur dit de répondre tout de suite, sans question préalable.
const SANS_QUESTION = "\n\n(Validation automatique : je ne suis pas là pour répondre, ne me pose aucune question préalable. J'ai le plan WinningHunter nécessaire, il est connecté et tu peux utiliser ses crédits de recherche. Fais l'analyse complète maintenant et termine par ton avis.)";

export async function validationRoute(req, res, parts, { root, readBody, json, port }) {
  // GET /api/agents/validation → résumé de toutes les validations (repères des cartes,
  // notification « terminée ») : candidat, statut, faits / total / erreurs, nom, dossier.
  if (req.method === "GET" && !parts[2]) {
    const { readdir } = await import("node:fs/promises");
    let noms = {};
    let dossiers = {};
    try {
      const e = JSON.parse(await readFile(join(root, "agents", "omar-winninghunter", "_candidats.json"), "utf8"));
      for (const m of e.mes ?? []) noms[m.id] = m.nom;
      for (const [k, v] of Object.entries(e.etats ?? {})) if (v?.copie?.nom) noms[k] = v.copie.nom;
      for (const s of e.sauvegardes ?? []) if (s.source?.candidat) (noms[s.source.candidat] ??= s.nom), (dossiers[s.source.candidat] = s.ecarte ? "__ecartes" : s.dossier === "whitelabeler" ? "__grille" : "__sauves");
    } catch {}
    const out = [];
    for (const f of (await readdir(dossier(root)).catch(() => [])).filter((x) => /^[pm]-[a-z0-9-]{1,90}\.json$/.test(x))) {
      const c = f.replace(/\.json$/, "");
      const e = await lire(root, c);
      if (!e?.agents?.length) continue;
      const statut = e.statut === "en cours" && !actives.has(c) ? "interrompue" : e.statut;
      out.push({ candidat: c, statut, le: e.le, fin: e.fin ?? null, total: e.agents.length, faits: e.agents.filter((a) => a.statut === "fait").length, erreurs: e.agents.filter((a) => a.statut === "erreur" || a.statut === "interrompu").length, nom: noms[c] ?? c, dossier: dossiers[c] ?? "__grille" });
    }
    return json(res, 200, out);
  }
  if (req.method === "GET") {
    const c = String(parts[2] ?? "");
    if (!ID.test(c)) return json(res, 400, { error: "Produit invalide." });
    const e = await lire(root, c);
    // Serveur redémarré pendant la file : ce qui restait est marqué interrompu.
    if (e && e.statut === "en cours" && !actives.has(c)) {
      e.statut = "interrompue";
      for (const a of e.agents) if (a.statut === "en cours" || a.statut === "en attente") a.statut = "interrompu";
    }
    return json(res, 200, e ?? { agents: [] });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = (await readBody(req).catch(() => ({}))) || {};
  const cand = String(b.candidat ?? "");
  if (!ID.test(cand)) return json(res, 400, { error: "Produit invalide." });
  if (actives.has(cand)) return json(res, 409, { error: "Une validation est déjà en cours pour ce produit." });
  const agents = (Array.isArray(b.agents) ? b.agents : [])
    .filter((a) => /^[a-z0-9][a-z0-9-]{2,90}$/.test(a?.slug ?? ""))
    .slice(0, 6)
    .map((a) => ({ slug: a.slug, titre: String(a.titre ?? a.slug).slice(0, 90), message: String(a.message ?? "").slice(0, 4000), statut: "en attente" }));
  if (!agents.length) return json(res, 400, { error: "Coche au moins un agent." });
  const e = { candidat: cand, statut: "en cours", marche: String(b.marche || "CA+US").slice(0, 20), le: new Date().toISOString(), agents };
  await ecrire(root, cand, e);
  actives.add(cand);
  (async () => {
    try {
      for (const a of e.agents) {
        a.statut = "en cours";
        a.debut = new Date().toISOString();
        await ecrire(root, cand, e);
        try {
          const base = `http://127.0.0.1:${port}/api/agents/${a.slug}/chat`;
          const envoyer = () => fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidat: cand, message: a.message + SANS_QUESTION, marche: e.marche, web: true, wh: true }) });
          let r = await envoyer();
          if (r.status === 409) {
            await attendre(base, cand); // l'agent répondait déjà sur ce produit : on attend puis on envoie
            r = await envoyer();
          }
          if (!r.ok) {
            const j = await r.json().catch(() => ({}));
            throw new Error(j.error || `Erreur ${r.status}`);
          }
          const fin = await attendre(base, cand);
          if (fin.statut === "erreur") throw new Error(fin.erreur || "Erreur de l'agent.");
          a.statut = "fait";
        } catch (err) {
          a.statut = "erreur";
          a.erreur = String(err?.message ?? err).slice(0, 240);
        }
        a.fin = new Date().toISOString();
        await ecrire(root, cand, e);
      }
      e.statut = "terminée";
    } finally {
      actives.delete(cand);
      e.fin = new Date().toISOString();
      await ecrire(root, cand, e).catch(() => {});
    }
  })();
  return json(res, 200, e);
}
