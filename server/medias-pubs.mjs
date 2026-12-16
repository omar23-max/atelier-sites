// Toutes les pubs gardées d'une fiche arrivent dans les Médias du projet (2026-12-16) : vidéos et
// images, Meta et TikTok. Avant, seules celles téléchargées une par une y étaient.
// En arrière-plan, sans IA ni crédit (adresses déjà dans les relevés). Les pubs retirées ne
// viennent pas ; un fichier supprimé du projet ne revient pas. Repris à l'ouverture suivante si
// l'atelier redémarre. État : medias/projets/<projet>/_pubs.json { total, ok, copies, echecs }.
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";

const enCours = new Map();
const fichierEtat = (root, projet) => join(root, "medias", "projets", projet, "_pubs.json");
export const lireMediasPubs = async (root, projet) => JSON.parse(await readFile(fichierEtat(root, projet), "utf8").catch(() => "null")) ?? { total: 0, ok: 0, copies: [], echecs: {} };

// Pour l'écran : { total, ok, echecs, enCours }.
export async function bilanMediasPubs(root, projet) {
  const e = await lireMediasPubs(root, projet);
  return { total: e.total, ok: e.ok, echecs: Object.keys(e.echecs).length, enCours: enCours.has(projet) };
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
  const etat = await lireMediasPubs(root, projet);
  const parId = new Map();
  for (const id of ids) parId.set(id, await pubsGardees(root, id));
  const a = (liste, p) => liste.some((f) => f.startsWith(`wh-${p.cle}.`) && !/\.(jpg|png|webp|gif)$/.test(f) === Boolean(p.video));
  const sauver = async () => {
    let ok = 0;
    let total = 0;
    for (const [id, l] of parId) {
      const la = await telecharges(root, id);
      total += l.length;
      ok += l.filter((p) => a(la, p)).length;
    }
    Object.assign(etat, { total, ok, le: new Date().toISOString() });
    if (!existsSync(fProjet)) return false; // projet supprimé entre-temps
    const f = fichierEtat(root, projet);
    await mkdir(join(f, ".."), { recursive: true });
    await writeFile(`${f}.tmp`, JSON.stringify(etat, null, 1));
    await rename(`${f}.tmp`, f);
    return true;
  };
  let neufs = 0;
  for (const [id, l] of parId) {
    const la = await telecharges(root, id);
    const manque = l.filter((p) => !a(la, p) && !(Date.now() - Date.parse(etat.echecs[p.cle]?.le ?? 0) < 7 * JOUR));
    for (let i = 0; i < manque.length; i += 6) {
      if (!existsSync(fProjet)) return;
      const s = await statfs(root);
      if (s.bavail * s.bsize < PLACE_MIN) throw new Error("moins de 10 Go libres sur le serveur : téléchargement des pubs arrêté");
      const r = await telecharger(root, id, manque.slice(i, i + 6).map((p) => p.cle), "");
      for (const x of r.items) if (x.ok) delete etat.echecs[x.cle], neufs++;
      else etat.echecs[x.cle] = { le: new Date().toISOString(), raison: String(x.error ?? "").slice(0, 160) };
      await copier();
      if (!(await sauver())) return;
    }
  }
  // Même sans rien de neuf à télécharger : les fichiers déjà sur la fiche, et le compte à jour.
  if (!neufs) await copier(), await sauver();
  if (neufs) console.log(`[médias] ${projet} : ${neufs} pub(s) récupérée(s), ${etat.ok}/${etat.total}`);

  async function copier() {
    if (!existsSync(fProjet)) return;
    const dejaLa = fichesDuProjet(JSON.parse(await readFile(fProjet, "utf8")).dossier).flatMap((d) => d.copies ?? []);
    const copies = [];
    await copierPubsVersProjet(root, projet, ids, { sauf: new Set([...dejaLa, ...etat.copies]), copies });
    etat.copies = [...new Set([...etat.copies, ...copies])];
  }
}
