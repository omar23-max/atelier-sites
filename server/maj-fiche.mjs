// « Mettre à jour » une fiche produit (2026-12-12) : dit ce qui ne suit plus le contenu de la
// fiche, sans rien lancer. Le bouton (src/catalogue/MajFiche.jsx) enchaîne ensuite les actions
// qui existent déjà : trier les produits cités, angles des pubs, résumé, informations classées.
//   GET /api/candidats/maj?cid=&sid= → { etapes: [{ cle, titre, pourquoi, cout, coche, … }] }
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const ID = /^[pms]-[a-z0-9-]{1,90}$/;
const TYPES = ["variante", "offre", "concurrent", "substitut"];
const jourHeure = (t) => String(t ?? "").slice(0, 19).replace(/:/g, "-"); // date en tête du nom d'un compte rendu, ou date ISO
const s1 = (n, mot) => `${n} ${mot.split(" ").map((m) => (n > 1 ? `${m}s` : m)).join(" ")}`;

async function comptesRendus(root, ids) {
  const l = [];
  for (const id of new Set(ids.filter((v) => ID.test(v ?? "")))) {
    const d = join(root, "agents", "rapports", id);
    if (existsSync(d)) l.push(...(await readdir(d)).filter((f) => f.endsWith(".md")));
  }
  return l.sort();
}

// Tout ce que le résumé lit : s'il change, le résumé est à refaire.
export async function empreinteResume(root, x, c) {
  const t = JSON.stringify([x.nom, x.lien, x.boutique, x.prix, x.recherche, x.teemdropInfo, (c?.collages ?? []).map((y) => y.texte), await comptesRendus(root, [x.id, c?.id])].map((v) => v ?? ""));
  return createHash("sha1").update(t).digest("hex").slice(0, 16);
}

export async function majRoute(req, res, { root, json }) {
  if (req.method !== "GET") return json(res, 405, { error: "Méthode refusée." });
  const q = new URL(req.url, "http://x").searchParams;
  const [cid, sid] = ["cid", "sid"].map((k) => (ID.test(q.get(k) ?? "") ? q.get(k) : null));
  const { listerCandidats, etatGrille } = await import("./candidats.mjs");
  const c = cid ? (await listerCandidats(root)).find((y) => y.id === cid) ?? null : null;
  const s = sid ? (await etatGrille(root)).sauvegardes.find((y) => y.id === sid) ?? null : null;
  const x = s ?? c;
  if (!x) return json(res, 404, { error: "Produit introuvable." });
  const prix = JSON.parse(await readFile(join(root, "couts", "prix.json"), "utf8").catch(() => "{}"))["gpt-5.5"];
  const cout = (entree, sortie) => (prix ? Math.max(0.01, Math.round(((entree / 3.5) * prix.entree + sortie * prix.sortie) / 1e4) / 100) : null);
  const etapes = [];

  const aTrier = (c?.variantes ?? []).filter((v) => !TYPES.includes(v.type)).length;
  if (aTrier) etapes.push({ cle: "variantes", titre: "Produits cités", pourquoi: `${s1(aTrier, "produit")} à ranger (concurrent, variante, offre…)`, cout: cout(2000 + aTrier * 200, 300 + aTrier * 20), coche: true });

  const { pubsSansAngle } = await import("./pubs-produit.mjs");
  const lots = [];
  for (const id of [sid, cid].filter(Boolean)) {
    const cles = await pubsSansAngle(root, id);
    if (cles.length) lots.push({ id, cles });
  }
  const nb = lots.reduce((n, l) => n + l.cles.length, 0);
  if (nb) etapes.push({ cle: "angles", titre: "Angles des pubs", pourquoi: `${s1(nb, "pub")} sans angle`, cout: nb / 100, coche: true, lots });

  const r = x.resume;
  const textes = await comptesRendus(root, [sid, cid]);
  const coll = c?.collages ?? [];
  const apres = (d) => r?.le && String(d ?? "") > String(r.le);
  // Résumé d'avant ce bouton : pas d'empreinte, on compare les dates.
  const change = r && (r.perime || (r.empreinte ? r.empreinte !== (await empreinteResume(root, x, c)) : [...(c?.analyses ?? []), ...coll].some((y) => apres(y.le)) || textes.some((f) => jourHeure(f) > jourHeure(r.le))));
  const sansAvatars = r && !r.avatars; // résumé d'avant les avatars (2026-12-12)
  if (!r || change || sansAvatars) {
    const taille = 12000 + Math.min(5000, (x.recherche ?? "").length) + Math.min(12000, coll.reduce((n, y) => n + Math.min(6000, (y.texte ?? "").length), 0)) + Math.min(20000, textes.length * 5000) + Math.min(16000, textes.length * 2000);
    etapes.push({ cle: "resume", titre: "Résumé du produit", pourquoi: r && !change ? "les avatars n'y sont pas encore ; tu le reliras et le valideras" : r ? "la fiche a changé depuis ; tu le reliras et le valideras" : "pas encore rédigé ; tu le reliras et le valideras", cout: cout(taille, 1200), coche: true });
  }

  const { infosRoute } = await import("./infos-fiche.mjs");
  const inf = await infosRoute({ method: "GET", url: `/?${new URLSearchParams({ ...(cid ? { cid } : {}), ...(sid ? { sid } : {}) })}` }, null, ["candidats", "infos"], { root, json: (_r, _c, corps) => corps });
  const docs = inf?.documents ?? [];
  const nouveaux = docs.filter((d) => d.etat !== "traité").length;
  // Jamais utilisées sur cette fiche : proposées, mais pas cochées (c'est l'étape la plus chère).
  const deja = docs.some((d) => d.etat !== "nouveau");
  const synthese = Boolean(inf?.synthese?.length) && !inf?.proposition?.changements?.length;
  if (nouveaux) etapes.push({ cle: "infos", titre: "Informations classées", pourquoi: `${s1(nouveaux, "document")} à lire${synthese ? ", puis la synthèse à relire" : ""}${deja ? "" : " ; jamais fait sur cette fiche"}`, cout: inf.estimation == null ? null : Math.round((inf.estimation + (synthese ? inf.estimationSynthese ?? 0 : 0)) * 100) / 100, coche: deja, synthese, lire: true });
  else if (!inf?.proposition?.changements?.length && docs.length) {
    // Tout est lu, mais la synthèse manque, ou s'appuie sur un document retiré depuis.
    const perdues = (inf.synthese ?? []).filter((l) => l.refsManquantes > 0).length;
    if (perdues || !inf.synthese?.length)
      etapes.push({ cle: "infos", titre: "Synthèse des informations", pourquoi: perdues ? `${s1(perdues, "ligne")} ${perdues > 1 ? "s'appuient" : "s'appuie"} sur un document retiré ou changé ; tu la reliras` : "pas encore rédigée ; tu la reliras", cout: inf.estimationSynthese ?? null, coche: Boolean(perdues), synthese: true, lire: false });
  }
  // Déjà fait par l'IA, mais qui attend ton accord (2026-12-20).
  const aRelire = [];
  if (r && r.valide === false && !etapes.some((e) => e.cle === "resume")) aRelire.push({ cle: "resume", titre: "Résumé du produit", pourquoi: "à relire et à valider" });
  if (inf?.proposition?.changements?.length) aRelire.push({ cle: "infos", titre: "Synthèse des informations", pourquoi: "à relire et à valider" });
  return json(res, 200, { etapes, aRelire });
}
