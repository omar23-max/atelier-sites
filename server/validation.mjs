// Validation d'un produit par plusieurs agents (2026-12-03).
// Les agents passent l'un après l'autre (4 en même temps dépassaient la limite
// de débit d'OpenAI le 2026-11-25), chacun avec son message prêt, dans la
// conversation du produit : leurs réponses sont rangées comme d'habitude
// (rapport en fichier joint, avis dans la fiche). La file tourne sur le serveur :
// on peut fermer la fiche.
//   GET  /api/agents/validation/<candidat> → état (agents : en attente | en cours | fait | erreur)
//   POST /api/agents/validation { candidat, marche, garder, agents: [{ slug, titre, message }] }
//   POST /api/agents/validation { arreter: true } → vide la file, finit les réponses commencées
// État gardé dans agents/validations/<candidat>.json.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const actives = new Set();
export const validationActive = (c) => actives.has(c); // le résumé de Claude attend la fin
// Plusieurs produits (2026-12-14) : deux à la fois au plus, les autres attendent leur tour (limite de
// débit d'OpenAI). Une validation lancée depuis une fiche passe par la même file.
const EN_MEME_TEMPS = 2;
const file = []; // { cand, e, avant, faire }
let auTravail = 0;
const A_TA_DEMANDE = "Arrêté à ta demande.";
const stop = new Map(); // produit en cours → raison : les agents restants ne sont pas lancés
function avancer() {
  while (auTravail < EN_MEME_TEMPS && file.length) {
    const t = file.shift();
    auTravail++;
    t.faire().finally(() => (auTravail--, avancer()));
  }
}
// Arrête tout : les produits qui attendaient retrouvent leur état d'avant ; ceux en cours finissent
// la réponse commencée. Si l'arrêt vient d'un problème (crédits), la raison est écrite.
async function toutArreter(root, raison = null) {
  const attente = file.splice(0);
  for (const c of actives) if (!attente.some((t) => t.cand === c)) stop.set(c, raison ?? A_TA_DEMANDE);
  for (const t of attente) {
    if (!raison && t.avant) await ecrire(root, t.cand, t.avant);
    else if (!raison) await rm(fichier(root, t.cand), { force: true });
    else {
      for (const a of t.e.agents) if (a.statut === "en attente") Object.assign(a, { statut: "erreur", erreur: raison });
      await ecrire(root, t.cand, { ...t.e, enFile: undefined, statut: "terminée", fin: new Date().toISOString() });
    }
    actives.delete(t.cand);
  }
  return attente.length;
}
const SANS_CREDIT = /credits|quota|billing/i;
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
    const avis = {}; // dernier avis de Product Validator, pour le repère « Pré-tri » (2026-12-14)
    try {
      const e = JSON.parse(await readFile(join(root, "agents", "omar-winninghunter", "_candidats.json"), "utf8"));
      for (const m of e.mes ?? []) noms[m.id] = m.nom;
      const pv = (l) => [...(l ?? [])].reverse().find((a) => /product-validator/.test(a.slug ?? ""));
      for (const m of e.mes ?? []) if (pv(m.analyses)) avis[m.id] = pv(m.analyses);
      for (const [k, v] of Object.entries(e.etats ?? {})) if (pv(v?.analyses)) avis[k] = pv(v.analyses);
      for (const [k, v] of Object.entries(e.etats ?? {})) if (v?.copie?.nom) noms[k] = v.copie.nom;
      for (const s of e.sauvegardes ?? []) if (s.source?.candidat) (noms[s.source.candidat] ??= s.nom), (dossiers[s.source.candidat] = s.ecarte ? "__ecartes" : s.dossier === "whitelabeler" ? "__grille" : "__sauves");
    } catch {}
    const out = [];
    for (const f of (await readdir(dossier(root)).catch(() => [])).filter((x) => /^[pm]-[a-z0-9-]{1,90}\.json$/.test(x))) {
      const c = f.replace(/\.json$/, "");
      const e = await lire(root, c);
      if (!e?.agents?.length) continue;
      const enFile = e.statut === "en cours" && actives.has(c) && Boolean(e.enFile);
      const statut = e.statut === "en cours" && !actives.has(c) ? "interrompue" : e.statut;
      const rc = await readFile(join(root, "agents", "rapports", c, "resume-claude.json"), "utf8").then(JSON.parse).catch(() => null);
      const claude = rc?.verdict ?? null;
      const raisons = Array.isArray(rc?.raisons) ? rc.raisons : [];
      out.push({ candidat: c, raisons, pv: avis[c] ? { verdict: avis[c].verdict ?? null, score: avis[c].score ?? null } : null, claude, statut, enFile, arretee: Boolean(e.arretee), agentsFaits: e.agents.filter((a) => a.statut === "fait").map((a) => a.slug), le: e.le, fin: e.fin ?? null, total: e.agents.length, faits: e.agents.filter((a) => a.statut === "fait").length, erreurs: e.agents.filter((a) => a.statut === "erreur" || a.statut === "interrompu").length, nom: noms[c] ?? c, dossier: dossiers[c] ?? "__grille" });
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
  if (b.arreter === true) return json(res, 200, { ok: true, retires: await toutArreter(root) });
  const cand = String(b.candidat ?? "");
  if (!ID.test(cand)) return json(res, 400, { error: "Produit invalide." });
  if (actives.has(cand)) return json(res, 409, { error: "Une validation est déjà en cours pour ce produit." });
  const agents = (Array.isArray(b.agents) ? b.agents : [])
    .filter((a) => /^[a-z0-9][a-z0-9-]{2,90}$/.test(a?.slug ?? ""))
    .slice(0, 6)
    .map((a) => ({ slug: a.slug, titre: String(a.titre ?? a.slug).slice(0, 90), message: String(a.message ?? "").slice(0, 4000), statut: "en attente" }));
  if (!agents.length) return json(res, 400, { error: "Coche au moins un agent." });
  actives.add(cand); // réservé tout de suite : un double clic ne lance pas deux fois
  const avant = await lire(root, cand);
  // Lot : les agents qui avaient déjà répondu restent comptés (« Validé, 4 agents »).
  if (b.garder === true) agents.unshift(...(avant?.agents ?? []).filter((a) => a.statut === "fait" && !agents.some((n) => n.slug === a.slug)));
  const e = { candidat: cand, statut: "en cours", enFile: true, moteur: b.moteur === "chatgpt" ? "chatgpt" : "claude", marche: String(b.marche || "CA+US").slice(0, 20), le: new Date().toISOString(), agents };
  try {
    await ecrire(root, cand, e);
  } catch (err) {
    actives.delete(cand);
    throw err;
  }
  const faire = async () => {
    try {
      delete e.enFile;
      for (const a of e.agents) {
        if (a.statut !== "en attente") continue;
        if (stop.has(cand)) {
          a.erreur = stop.get(cand);
          const voulu = a.erreur === A_TA_DEMANDE;
          a.statut = voulu ? "interrompu" : "erreur";
          if (voulu) e.arretee = true;
          continue;
        }
        a.statut = "en cours";
        a.debut = new Date().toISOString();
        await ecrire(root, cand, e);
        try {
          const base = `http://127.0.0.1:${port}/api/agents/${a.slug}/chat`;
          const envoyer = () => fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ candidat: cand, message: a.message + SANS_QUESTION, marche: e.marche, moteur: e.moteur, web: true, wh: true }) });
          let r = await envoyer();
          if (r.status === 409) {
            await attendre(base, cand); // l'agent répondait déjà sur ce produit : on attend puis on envoie
            r = await envoyer();
          }
          if (!r.ok) {
            const j = await r.json().catch(() => ({}));
            throw new Error(j.error || `Erreur ${r.status}`);
          }
          let fin = await attendre(base, cand);
          if (fin.statut === "erreur" && /\(429\)/.test(fin.erreur ?? "") && !SANS_CREDIT.test(fin.erreur)) {
            // Trop de demandes à la minute : une pause, puis un dernier essai.
            await new Promise((x) => setTimeout(x, 60000));
            if ((await envoyer()).ok) fin = await attendre(base, cand);
          }
          if (fin.statut === "erreur") throw new Error(fin.erreur || "Erreur de l'agent.");
          a.statut = "fait";
        } catch (err) {
          a.statut = "erreur";
          a.erreur = String(err?.message ?? err).slice(0, 240);
          // Limite du forfait Claude : les autres agents de ce produit échoueraient aussi. Jamais de passage à ChatGPT sans accord.
          if (/Limite du forfait Claude/.test(a.erreur)) for (const x of e.agents) if (x.statut === "en attente") Object.assign(x, { statut: "erreur", erreur: "Pas lancé : limite du forfait Claude atteinte." });
          // Plus de crédits : inutile d'essayer les produits suivants.
          if (/OpenAI/.test(a.erreur) && SANS_CREDIT.test(a.erreur)) await toutArreter(root, "Pas lancé : plus de crédits OpenAI.");
        }
        a.fin = new Date().toISOString();
        await ecrire(root, cand, e);
      }
      e.statut = e.arretee ? "interrompue" : "terminée";
    } finally {
      e.fin = new Date().toISOString();
      await ecrire(root, cand, e).catch(() => {});
      actives.delete(cand);
      stop.delete(cand);
    }
  };
  file.push({ cand, e, avant, faire });
  avancer();
  return json(res, 200, e);
}
