// Outils vidéo du Canvas (2026-12-04, façon Whitelabeler) : couper, découper en
// scènes, retirer le texte d'une zone, image d'une vidéo (pour « Utiliser comme
// référence »). Sans IA, sans coût : ffmpeg sur le serveur. L'original n'est
// jamais modifié : chaque résultat est un nouveau fichier dans videos-creees/.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const run = (args, timeout = 10 * 60 * 1000) =>
  new Promise((ok, ko) => execFile("nice", ["ffmpeg", "-hide_banner", "-y", ...args], { maxBuffer: 1 << 26, timeout }, (e, so, se) => (e ? ko(new Error(String(se || e.message).split("\n").filter(Boolean).slice(-3).join(" ").slice(0, 300))) : ok(String(se)))));
const probe = (f) =>
  new Promise((ok) =>
    execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", f], (e, so) => {
      try {
        const j = JSON.parse(so);
        ok({ duree: Number(j.format?.duration) || 0, w: j.streams?.[0]?.width || 0, h: j.streams?.[0]?.height || 0 });
      } catch {
        ok({ duree: 0, w: 0, h: 0 });
      }
    }),
  );
const aSon = (f) => new Promise((ok) => execFile("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", f], (e, so) => ok(Boolean(String(so).trim()))));
const r2 = (n) => Math.round(n * 100) / 100;
const ENC = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];

// Adresse /medias/… → fichier local (jamais en dehors de medias/).
export function fichierVideo(root, url) {
  const u = String(url ?? "").split("?")[0];
  if (!/^\/medias\/[\w./-]+\.(mp4|mov|webm)$/i.test(u) || u.includes("..")) throw new Error("Vidéo inconnue : elle doit être enregistrée dans les médias du projet.");
  const f = join(root, u);
  if (!existsSync(f)) throw new Error("Fichier vidéo introuvable sur le serveur.");
  return f;
}

async function sortie(folder, base, ext) {
  await mkdir(folder.dir, { recursive: true });
  const nom = `${base}-${Date.now().toString(36)}${ext}`;
  return { file: join(folder.dir, nom), url: `${folder.url}/${nom}` };
}
async function affiche(video, folder, base, t = 0.3) {
  const o = await sortie(folder, `${base}-affiche`, ".jpg");
  await run(["-ss", String(t), "-i", video, "-frames:v", "1", "-q:v", "3", o.file], 60000).catch(() => {});
  return existsSync(o.file) ? o.url : null;
}

// Couper : garde de « debut » à « fin » (secondes).
export async function couper(src, folder, { debut = 0, fin = null } = {}) {
  const { duree } = await probe(src);
  const d = Math.max(0, Math.min(Number(debut) || 0, duree));
  const f = Math.min(duree || Infinity, Number(fin) || duree);
  if (!(f - d >= 0.3)) throw new Error("Le passage gardé doit durer au moins 0,3 seconde.");
  const o = await sortie(folder, "coupee", ".mp4");
  await run(["-ss", String(d), "-to", String(f), "-i", src, ...ENC, "-c:a", "aac", "-b:a", "128k", o.file]);
  return { url: o.url, poster: await affiche(o.file, folder, "coupee"), duree: r2(f - d), debut: r2(d), fin: r2(f) };
}

// Découper en scènes : changements de plan détectés (filtre « scene »), puis un
// fichier par plan. Au plus 12 plans ; les plans de moins de 0,6 s sont fusionnés.
export async function scenes(src, folder, { seuil = 0.32 } = {}) {
  const { duree } = await probe(src);
  if (!duree) throw new Error("Durée de la vidéo illisible.");
  const log = await run(["-i", src, "-filter:v", `select='gt(scene,${Number(seuil) || 0.32})',showinfo`, "-an", "-f", "null", "-"]);
  const coupes = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])).filter((t) => t > 0.6 && t < duree - 0.6);
  const bornes = [0];
  for (const t of coupes) if (t - bornes.at(-1) >= 0.6) bornes.push(t);
  bornes.push(duree);
  while (bornes.length > 13) {
    // Trop de plans : on fusionne le plus court avec son voisin.
    let iMin = 1;
    for (let i = 1; i < bornes.length - 1; i++) if (bornes[i + 1] - bornes[i - 1] < bornes[iMin + 1] - bornes[iMin - 1]) iMin = i;
    bornes.splice(iMin, 1);
  }
  if (bornes.length <= 2) return { scenes: [], duree: r2(duree), note: "Aucun changement de plan net détecté : la vidéo est un seul plan." };
  const son = await aSon(src);
  const out = [];
  for (let i = 0; i < bornes.length - 1; i++) {
    const o = await sortie(folder, `scene-${String(i + 1).padStart(2, "0")}`, ".mp4");
    await run(["-ss", String(bornes[i]), "-to", String(bornes[i + 1]), "-i", src, ...ENC, ...(son ? ["-c:a", "aac", "-b:a", "128k"] : ["-an"]), o.file]);
    out.push({ n: i + 1, url: o.url, poster: await affiche(o.file, folder, `scene-${i + 1}`, 0.1), debut: r2(bornes[i]), fin: r2(bornes[i + 1]) });
  }
  return { scenes: out, duree: r2(duree) };
}

// Retirer le texte : la zone (fractions 0-1 de l'image) est effacée par
// interpolation des bords (filtre delogo), ou floutée si la zone touche le bord.
export async function retirerTexte(src, folder, { zones = [] } = {}) {
  const { w, h } = await probe(src);
  if (!w || !h) throw new Error("Taille de la vidéo illisible.");
  const px = (zones ?? [])
    .slice(0, 4)
    .map((z) => {
      const x = Math.round(Math.max(0, Math.min(1, Number(z.x) || 0)) * w);
      const y = Math.round(Math.max(0, Math.min(1, Number(z.y) || 0)) * h);
      const zw = Math.round(Math.max(0, Math.min(1, Number(z.w) || 0)) * w);
      const zh = Math.round(Math.max(0, Math.min(1, Number(z.h) || 0)) * h);
      return { x, y, w: Math.min(zw, w - x), h: Math.min(zh, h - y) };
    })
    .filter((z) => z.w >= 8 && z.h >= 8);
  if (!px.length) throw new Error("Encadre d'abord la zone du texte sur la vidéo.");
  // delogo veut une zone à 1 px au moins des bords.
  const filtres = px.map((z) => {
    const x = Math.max(1, z.x);
    const y = Math.max(1, z.y);
    return `delogo=x=${x}:y=${y}:w=${Math.max(4, Math.min(z.w, w - x - 2))}:h=${Math.max(4, Math.min(z.h, h - y - 2))}`;
  });
  const o = await sortie(folder, "sans-texte", ".mp4");
  const son = await aSon(src);
  try {
    await run(["-i", src, "-vf", filtres.join(","), ...ENC, ...(son ? ["-c:a", "copy"] : ["-an"]), o.file]);
  } catch {
    // Secours : flou de la zone (boxblur) posé par-dessus.
    let g = "[0:v]split=" + (px.length + 1) + "[base]" + px.map((_, i) => `[c${i}]`).join("") + ";";
    px.forEach((z, i) => (g += `[c${i}]crop=${z.w}:${z.h}:${z.x}:${z.y},boxblur=20:2[b${i}];`));
    let cur = "[base]";
    px.forEach((z, i) => {
      const nxt = i === px.length - 1 ? "[v]" : `[o${i}]`;
      g += `${cur}[b${i}]overlay=${z.x}:${z.y}${nxt}${i === px.length - 1 ? "" : ";"}`;
      cur = nxt;
    });
    await run(["-i", src, "-filter_complex", g, "-map", "[v]", ...(son ? ["-map", "0:a", "-c:a", "copy"] : ["-an"]), ...ENC, o.file]);
  }
  return { url: o.url, poster: await affiche(o.file, folder, "sans-texte"), zones: px.length };
}

// Image d'une vidéo (à « t » secondes) : sert de référence pour créer une vidéo.
export async function image(src, folder, { t = 0.5 } = {}) {
  const { duree } = await probe(src);
  const o = await sortie(folder, "image-de-video", ".jpg");
  await run(["-ss", String(Math.max(0, Math.min(Number(t) || 0.5, Math.max(0, duree - 0.1)))), "-i", src, "-frames:v", "1", "-q:v", "2", o.file], 60000);
  if (!existsSync(o.file)) throw new Error("Image de la vidéo impossible à extraire.");
  return { url: o.url };
}

export const infos = (src) => probe(src);
