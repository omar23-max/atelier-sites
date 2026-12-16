// Toutes les pubs gardées d'une fiche arrivent dans les Médias du projet (2026-12-16) : vidéos et
// images, Meta et TikTok. Avant, seules celles téléchargées une par une y étaient.
// En arrière-plan, sans IA ni crédit (adresses déjà dans les relevés). Les pubs retirées ne
// viennent pas ; un fichier supprimé du projet ne revient pas. Repris à l'ouverture suivante si
// l'atelier redémarre. État : medias/projets/<projet>/_pubs.json { total, ok, copies, echecs }.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";

const enCours = new Map();
const fichierEtat = (root, projet) => join(root, "medias", "projets", projet, "_pubs.json");
export const lireMediasPubs = async (root, projet) => JSON.parse(await readFile(fichierEtat(root, projet), "utf8").catch(() => "null")) ?? { total: 0, ok: 0, copies: [], echecs: {} };

// Pour l'écran. ok : fichiers vraiment dans le projet ; enleves : reçus puis supprimés par toi.
export async function bilanMediasPubs(root, projet) {
  const e = await lireMediasPubs(root, projet);
  return { total: e.total, ok: e.ok, enleves: e.enleves ?? 0, echecs: Object.keys(e.echecs).length, enCours: enCours.has(projet) };
}

// Une seule écriture à la fois par projet, toujours à partir du fichier d'aujourd'hui : le fond et un
// téléchargement à la main ne s'effacent pas l'un l'autre.
const ecritures = new Map();
function changerEtat(root, projet, fn) {
  const p = (ecritures.get(projet) ?? Promise.resolve()).catch(() => {}).then(async () => {
    if (!existsSync(join(root, "projets", `${projet}.json`))) return false; // projet supprimé entre-temps
    const e = await lireMediasPubs(root, projet);
    await fn(e);
    const f = fichierEtat(root, projet);
    await mkdir(join(f, ".."), { recursive: true });
    await writeFile(`${f}.tmp`, JSON.stringify(e, null, 1));
    await rename(`${f}.tmp`, f);
    return true;
  });
  ecritures.set(projet, p);
  return p;
}
export const noterRecus = (root, projet, cles) => (cles.length ? changerEtat(root, projet, (e) => void (e.copies = [...new Set([...e.copies, ...cles])])) : true);
// Fichiers déjà apportés une fois au projet, par le transfert ou en arrière-plan.
export async function recusParProjet(root, projet) {
  const { fichesDuProjet } = await import("../src/engine/dossier-produit.js");
  const pj = JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8"));
  return new Set([...fichesDuProjet(pj.dossier).flatMap((d) => d.copies ?? []), ...(await lireMediasPubs(root, projet)).copies]);
}
export async function placeDisque(root) {
  const s = await statfs(root);
  if (s.bavail * s.bsize < PLACE_MIN) throw new Error("moins de 10 Go libres sur le serveur : copie des médias arrêtée");
}

const JOUR = 86_400_000;
const PLACE_MIN = 10 * 1024 ** 3; // sous 10 Go libres, on s'arrête

export function completerMedias(root, projet) {
  if (!enCours.has(projet)) enCours.set(projet, travail(root, projet).catch((e) => console.log(`[médias] ${projet} : ${e.message}`)).finally(() => enCours.delete(projet)));
  return enCours.get(projet);
}

async function travail(root, projet) {
  const fProjet = join(root, "projets", `${projet}.json`);
  const { fichesDuProjet } = await import("../src/engine/dossier-produit.js");
  const { pubsGardees, telecharger, telecharges, copierPubsVersProjet } = await import("./pubs-produit.mjs");
  const pj = JSON.parse(await readFile(fProjet, "utf8"));
  const fiches = fichesDuProjet(pj.dossier).filter((d) => d.version >= 2);
  if (!fiches.length) return;
  const { sauvegardes = [] } = JSON.parse(await readFile(join(root, "agents", "omar-winninghunter", "_candidats.json"), "utf8"));
  const ids = [...new Set(fiches.flatMap((d) => [d.produit?.sauvegarde, sauvegardes.find((x) => x.id === d.produit?.sauvegarde)?.source?.candidat]))].filter((x) => /^[pms]-[a-z0-9-]{1,90}$/.test(x ?? ""));
  const { echecs } = await lireMediasPubs(root, projet);
  const parId = new Map();
  for (const id of ids) parId.set(id, await pubsGardees(root, id));
  const a = (liste, p) => liste.some((f) => f.startsWith(`wh-${p.cle}.`) && !/\.(jpg|png|webp|gif)$/.test(f) === Boolean(p.video));
  const sauver = async () => {
    const dm = join(root, "medias", "projets", projet, "televersees");
    const ici = existsSync(dm) ? await readdir(dm) : [];
    const recus = existsSync(fProjet) ? await recusParProjet(root, projet) : new Set();
    const pubs = [...new Map([...parId.values()].flat().map((p) => [p.cle, p])).values()];
    const la = pubs.filter((p) => a(ici, p));
    const enleves = pubs.filter((p) => !a(ici, p) && [...recus].some((k) => k.includes(`/wh-${p.cle}.`)));
    return changerEtat(root, projet, (e) => void Object.assign(e, { total: pubs.length, ok: la.length, enleves: enleves.length, echecs, le: new Date().toISOString() }));
  };
  let neufs = 0;
  for (const [id, l] of parId) {
    const la = await telecharges(root, id);
    const manque = l.filter((p) => !a(la, p) && !(Date.now() - Date.parse(echecs[p.cle]?.le ?? 0) < 7 * JOUR));
    for (let i = 0; i < manque.length; i += 6) {
      if (!existsSync(fProjet)) return;
      await placeDisque(root);
      const r = await telecharger(root, id, manque.slice(i, i + 6).map((p) => p.cle), "");
      for (const x of r.items) if (x.ok) delete echecs[x.cle], neufs++;
      else echecs[x.cle] = { le: new Date().toISOString(), raison: String(x.error ?? "").slice(0, 160) };
      await copier();
      if (!(await sauver())) return;
    }
  }
  // Même sans rien de neuf à télécharger : les fichiers déjà sur la fiche, et le compte à jour.
  if (!neufs) await copier(), await sauver();
  if (neufs) console.log(`[médias] ${projet} : ${neufs} pub(s) récupérée(s)`);

  async function copier() {
    if (!existsSync(fProjet)) return;
    await copierPubsVersProjet(root, projet, ids); // respecte et note ce que le projet a déjà reçu
  }
}
