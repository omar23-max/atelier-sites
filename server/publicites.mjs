// Publicités images guidées (refonte guidée, lot 4, 2026-11-23).
// GET  /api/publicites/<projet>          → { pubs: [...] } (les plus récentes d'abord)
// POST /api/publicites/<projet>          → { mode, source?, refs?, format?, consigne? } : lance une pub
// DELETE /api/publicites/<projet>/<id>   → retire une pub de la liste (l'image reste dans les médias)
// Étape 1 : l'agent du mode (consigne nettoyée) + le contexte unique du projet
//   (+ l'image source) → idée, accroche, textes visibles, promesses remplacées,
//   prompt d'image. Contrôle des promesses (audit ST01) : seules les preuves du
//   projet peuvent apparaître ; celles du concurrent sont remplacées ou retirées.
// Étape 2 : Nano Banana génère l'image avec les références produit et marque.
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MODEL = "gpt-5.5";
export const MODES = {
  rebuild: { label: "Refaire une pub concurrente", agent: "shopfunnels-ai-ad-rebuilder-v-3", source: true },
  replicator: { label: "Reprendre une pub gagnante", agent: "shopfunnels-ai-winning-ad-replicator", source: true },
  ugc: { label: "Photo UGC réaliste", agent: "whitelabeler-hyper-realistic-ugc-image-studio-v-1" },
  mockup: { label: "Mise en scène du produit", agent: "whitelabeler-product-mockup-generator-v-1" },
  marque: { label: "Image aux couleurs de la marque", agent: "whitelabeler-branded-image-creator-v-1" },
  scroll: { label: "Pub qui arrête le défilement", agent: "shopfunnels-ai-scroll-stopping-image-ad-specialists" },
  transformation: { label: "Avant / après", agent: "shopfunnels-ai-transformation-image-ad-generator" },
  // Plan d'installation des agents (2026-11-26).
  concept: { label: "Concept de pub original", agent: "shopfunnels-chatgpt-2-0-ai-image-ad-generator", modele: "gpt-image-2" },
  rebuildWL: { label: "Refaire une pub concurrente (version WL)", agent: "whitelabeler-ai-ad-rebuilder-v-1", source: true },
  maquetteMarque: { label: "Maquette de marque", agent: "whitelabeler-brand-mockup-studio-v-1" },
  // Vidéo (2026-11-24) : l'agent écrit la consigne Omni d'un plan continu, puis Omni filme.
  ugcVideo: { label: "Vidéo UGC", agent: "shopfunnels-claude-ugc-video-producer-v-2", kind: "video" },
  pubVideo: { label: "Pub vidéo depuis le projet", agent: "shopfunnels-ai-video-ad-generator", kind: "video" },
};
const iaDe = (v, avant) => (v === "claude" || v === "chatgpt" ? v : avant ?? "chatgpt");
const VIDEO_ADAPTER = `

---
CONSIGNES DE L'ATELIER (prioritaires sur ce qui précède)
- Une seule réponse, sans question : le produit, l'offre, la marque et les preuves sont dans le contexte du projet ci-dessous.
- Tu ne filmes pas toi-même : tu écris la consigne (en anglais) d'UN plan vidéo continu pour Gemini Omni (image vers vidéo, 4 à 15 s, son natif), qui recevra les images de référence du produit (la première sert d'image de départ).
- La consigne décrit : le produit exactement comme sur les références, le lieu, la lumière, la personne ou les mains, l'action, UN mouvement de caméra, le style (UGC filmé au téléphone si c'est de l'UGC). Ajoute toujours : "No on-screen text, no captions, no subtitles, no logos except the product's own wordmark, no music."
- CONTRÔLE DES PROMESSES : la voix off ne dit aucun chiffre, note, nombre d'avis, étude, certification ou promesse médicale absents des « preuves » du projet. Une démonstration UGC n'est jamais présentée comme un vrai client.
- Évite ce qui déclenche le filtre de Google : pas d'enfant, pas de corps ou de santé, pas de marque concurrente, pas de panique ni de violence.
- Réponds UNIQUEMENT avec un objet JSON valide :
{"idee":"en 1 phrase, ce qui fera marcher cette vidéo","accroche":"l'idée en quelques mots (langue du marché du projet)","voix":"la voix off dite pendant le plan (langue du marché du projet), courte, ou vide","remplacements":[],"prompt":"consigne anglaise complète pour Gemini Omni, sans la voix off","duree":entier 4-15,"format":"9:16|16:9"}`;

const ADAPTER = `

---
CONSIGNES DE L'ATELIER (prioritaires sur ce qui précède)
- Une seule réponse, sans question : le produit, l'offre, la marque et les preuves sont dans le contexte du projet ci-dessous.
- Tu ne génères pas l'image toi-même : tu écris le prompt (en anglais) pour Nano Banana, qui recevra l'image source éventuelle (#1) puis les images de référence du produit et de la marque.
- CONTRÔLE DES PROMESSES : sur l'image finale, aucun chiffre, note, nombre d'avis, étude, certification, promesse médicale ou « cliniquement prouvé » qui ne figure pas dans les « preuves » du projet. Une promesse de la pub d'origine est REMPLACÉE par la preuve équivalente du projet si elle existe, sinon reformulée en bénéfice sans chiffre, sinon retirée. Liste chaque remplacement.
- Aucune promesse de santé, même avec une preuve : jamais guérir, soigner, soulager, corriger ou prévenir une douleur ou une maladie. La position ergonomique, le confort et l'usage peuvent être dits.
- Avant / après et UGC : ce sont des visuels de démonstration, jamais présentés comme de vrais clients ou de vrais résultats.
- Garde la force de l'idée (composition, accroche, contraste) : on remplace les promesses, on ne vide pas la pub.
- Réponds UNIQUEMENT avec un objet JSON valide :
{"idee":"en 1 phrase, ce qui fait marcher cette pub","accroche":"titre sur l'image (langue du marché du projet)","cta":"bouton ou null","textesVisibles":["tous les textes lisibles prévus sur l'image"],"remplacements":[{"origine":"promesse de la pub d'origine","remplacement":"ce qui la remplace (ou « retirée »)","raison":"preuve du projet utilisée ou pourquoi"}],"prompt":"prompt anglais complet pour Nano Banana","format":"4:5|1:1|9:16"}`;

const lireJson = async (f, d) => (existsSync(f) ? JSON.parse(await readFile(f, "utf8")) : d);
async function ecrire(file, data) {
  const tmp = `${file}.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 1) + "\n", "utf8");
  await rename(tmp, file);
}
// Une écriture à la fois par projet (plusieurs pubs peuvent tourner ensemble).
const verrous = new Map();
function sousVerrou(cle, fn) {
  const next = (verrous.get(cle) ?? Promise.resolve()).then(fn, fn);
  verrous.set(cle, next.catch(() => {}));
  return next;
}
const majPub = (file, id, patch) =>
  sousVerrou(file, async () => {
    const d = await lireJson(file, { pubs: [] });
    d.pubs = d.pubs.map((p) => (p.id === id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch) } : p));
    await ecrire(file, d);
  });

// Audit F22 (2026-11-25) : chaque image ou vidéo réussie devient une VERSION
// de la pub (plan, prompt, références, modèle, fichier) : une nouvelle
// génération ne fait plus disparaître l'ancienne, on peut y revenir.
const avecVersion = (p, v) => {
  const versions = [...(p.versions ?? [])];
  // Pubs d'avant le 2026-11-25 : la version déjà affichée devient la n° 1.
  if (!versions.length && (p.image || p.video)) versions.push({ n: 1, le: p.finiLe ?? p.le, type: p.type ?? "image", image: p.image ?? null, video: p.video ?? null, poster: p.poster ?? null, plan: p.plan ?? null, refs: p.refs ?? [], modele: p.modele ?? null, format: p.format ?? null, ancienne: true });
  versions.push({ n: (versions.at(-1)?.n ?? 0) + 1, le: new Date().toISOString(), ...v });
  return versions.slice(-30);
};

async function imageData(root, url) {
  const { execFile } = await import("node:child_process");
  const { tmpdir } = await import("node:os");
  const { rm } = await import("node:fs/promises");
  const file = join(root, decodeURIComponent(String(url).split("?")[0]));
  if (!existsSync(file)) return null;
  const tmp = join(tmpdir(), `pub-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`);
  try {
    await new Promise((ok, ko) => execFile("vipsthumbnail", [file, "-s", "1024x1024", "-o", `${tmp}[Q=82]`], (e) => (e ? ko(e) : ok())));
    return `data:image/jpeg;base64,${(await readFile(tmp)).toString("base64")}`;
  } catch {
    return null;
  } finally {
    rm(tmp, { force: true }).catch(() => {});
  }
}

// Travaux de pubs réellement actifs dans CE serveur (audit F03 / F09, 2026-11-25).
// Contrôle et réservation d'un bloc, sans attente entre les deux ; après un
// redémarrage, un « en cours » absent d'ici est une génération interrompue.
const pubsEnCours = new Set();
function tourne(cle, fn) {
  pubsEnCours.add(cle);
  return Promise.resolve()
    .then(fn)
    .catch(() => {})
    .finally(() => pubsEnCours.delete(cle));
}
// Créations identiques envoyées coup sur coup (double clic) : une seule pub.
const creationsRecentes = new Map();

async function produire(root, projet, file, pub) {
  const { loadEnv } = await import("vite");
  const env = loadEnv("development", root, "");
  try {
    // IA qui écrit la proposition (2026-12-24) : le forfait Claude de la personne, ou ChatGPT (payé à l'usage).
    const parClaude = pub.ia === "claude";
    if (!parClaude && !env.OPENAI_API_KEY) throw new Error("Clé OpenAI absente (OPENAI_API_KEY).");
    const mode = MODES[pub.mode];
    const p = JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8"));
    const { contexteProjet } = await import("../src/engine/contexte-projet.js");
    const dir = join(root, "agents", "whitelabeler");
    const propre = join(dir, "consignes-propres", `${mode.agent}.txt`);
    const orig = join(dir, "consignes", `${mode.agent}.txt`);
    const consigne = existsSync(propre) ? await readFile(propre, "utf8") : existsSync(orig) ? await readFile(orig, "utf8") : "";
    const instructions = consigne + (mode.kind === "video" ? VIDEO_ADAPTER : ADAPTER) + "\n\n---\n" + contexteProjet(p, { limite: 30000, outil: "pub" }).texte;
    const content = [{ type: "input_text", text: [`Mode : ${mode.label}.`, pub.source ? "Image jointe = la pub d'origine (#1) à adapter à notre produit." : "Pas d'image d'origine : crée la pub à partir du projet.", pub.refs?.length ? `${pub.refs.length} image(s) de référence du produit / de la marque seront jointes à Nano Banana.` : "", pub.format ? `Format voulu : ${pub.format}.` : "", mode.kind === "video" && pub.duree ? `Durée voulue : ${pub.duree} s.` : "", pub.consigne ? `Demande de l'utilisateur : ${pub.consigne}` : "", pub.depuisTexte ? `\nCONVERSATION : l'utilisateur a discuté avec toi (même méthode d'agent). Voici ta réponse qu'il veut transformer en image. Reprends fidèlement CETTE proposition (si plusieurs options sont décrites : celle que l'utilisateur désigne dans sa demande, sinon la première) et rends-la dans le format JSON demandé, sans changer l'idée ni ajouter de promesse :\n"""\n${pub.depuisTexte}\n"""` : "", pub.note && pub.planPrecedent ? `\nCORRECTION DEMANDÉE : voici ta proposition précédente :\n${JSON.stringify(pub.planPrecedent)}\nL'utilisateur demande : « ${pub.note} ». Refais la proposition en appliquant cette demande ; garde ce qu'elle ne touche pas. Mêmes règles de promesses.` : ""].filter(Boolean).join("\n") }];
    if (pub.source) {
      const d = await imageData(root, pub.source);
      if (d) content.push({ type: "input_image", image_url: d });
    }
    await majPub(file, pub.id, { etape: "L'agent prépare la pub…" });
    const plan = parClaude ? await planClaude(instructions, content) : await planChatGPT(env, instructions, content);
    // Lot B (2026-11-24) : « Proposer » s'arrête ici ; l'utilisateur relit et
    // corrige l'accroche, les textes et le prompt, puis lance « Générer ».
    if (pub.arret === "plan") {
      await majPub(file, pub.id, { plan, statut: "plan", etape: null, planLe: new Date().toISOString() });
      return;
    }
    await majPub(file, pub.id, { plan });
    await generer(root, projet, file, { ...pub, plan }, env);
  } catch (e) {
    await majPub(file, pub.id, { statut: "erreur", erreur: e.message, etape: null });
  }
}
async function planClaude(systeme, content) {
  const { agentClaude } = await import("./claude-agents.mjs");
  const { jsonDe } = await import("./claude-ecriture.mjs");
  const demande = { systeme, messages: [{ role: "user", text: content.filter((c) => c.text).map((c) => c.text).join("\n") }], images: content.filter((c) => c.image_url).map((c) => c.image_url), web: false, wh: false, delai: 6 * 60_000 };
  // Un JSON mal fermé est redemandé une fois (rien à payer).
  for (let essai = 1; ; essai++) {
    const { text } = await agentClaude(demande);
    try {
      const plan = jsonDe(text);
      if (plan?.prompt) return plan;
    } catch {}
    if (essai === 2) throw new Error("L'agent n'a pas rendu de plan lisible.");
  }
}
async function planChatGPT(env, instructions, content) {
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, instructions, input: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(6 * 60 * 1000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`OpenAI (${res.status}) : ${String(body.error?.message ?? "erreur").slice(0, 300)}`);
  const text = (body.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).filter((x) => x.type === "output_text").map((x) => x.text).join("\n");
  const i = text.indexOf("{");
  const j = text.lastIndexOf("}");
  if (i < 0 || j <= i) throw new Error("L'agent n'a pas rendu de plan lisible.");
  return JSON.parse(text.slice(i, j + 1));
}

const AGENT_NOMS = { ugcVideo: "Claude UGC Video Producer V2", pubVideo: "AI Video Ad Generator", rebuild: "AI Ad Rebuilder V3", replicator: "AI Winning Ad Replicator", ugc: "Hyper Realistic UGC Image Studio", mockup: "Product Mockup Generator", marque: "Branded Image Creator", scroll: "Scroll-Stopping Image Ad Specialists", transformation: "AI Transformation Image Ad Generator", concept: "ChatGPT 2.0 AI Image Ad Generator", rebuildWL: "AI Ad Rebuilder V1 (Whitelabeler)", maquetteMarque: "Brand Mockup Studio V1" };
const MODELES_IMG = { "nano-banana": "Nano Banana", "nano-banana-pro": "Nano Banana Pro", "gpt-image-2": "GPT Image 2" };
const DEST_MODE = { mockup: ["produit", "pub"], ugc: ["pub"], marque: ["marque", "pub"], maquetteMarque: ["marque", "pub"] };
async function generer(root, projet, file, pub, env) {
  const plan = pub.plan ?? {};
  const modele = MODELES_IMG[pub.modele] ? pub.modele : "nano-banana";
  try {
    if (!env) {
      const { loadEnv } = await import("vite");
      env = loadEnv("development", root, "");
    }
    if (MODES[pub.mode]?.kind === "video") return await genererVideo(root, projet, file, pub, env);
    await majPub(file, pub.id, { statut: "en cours", erreur: null, etape: `${MODELES_IMG[modele]} génère l'image… (20 à 60 s)`, le: new Date().toISOString() });
    const { studioImage } = await import("../scripts/lib/ia.mjs");
    const { mediaPlace } = await import("./commun.mjs");
    const folder = await mediaPlace(`projet-${projet}`, "images-creees");
    await mkdir(folder.dir, { recursive: true });
    const regles = ` Visible text on the image must be exactly: ${JSON.stringify(plan.textesVisibles ?? [])}. No other number, rating, review count, certification, price or medical claim. Never keep the original brand name or logo. Output only the finished ad, one single image.`;
    const out = await studioImage({ openaiKey: env.OPENAI_API_KEY, geminiKey: env.GEMINI_API_KEY, root, source: pub.source || null, references: (pub.refs ?? []).slice(0, 6), prompt: String(plan.prompt ?? "") + regles, format: pub.format || plan.format || "4:5", model: modele, folder });
    await majPub(file, pub.id, (p) => ({ statut: "pret", image: out.url, etape: null, finiLe: new Date().toISOString(), versions: avecVersion(p, { type: "image", image: out.url, plan, refs: pub.refs ?? [], source: pub.source ?? null, modele, format: pub.format || plan.format || "4:5" }) }));
    try {
      const { noterFiche } = await import("./mediatheque.mjs");
      await noterFiche(root, `projet-${projet}`, out.url, { type: "image", provenance: "creee", sous: "agent", choix: "brouillon", destination: DEST_MODE[pub.mode] ?? ["pub"], origine: { source: pub.origine === "canvas" ? "Canvas · Créer avec un agent" : "Publicités", agent: AGENT_NOMS[pub.mode] ?? MODES[pub.mode]?.label ?? pub.mode, besoin: MODES[pub.mode]?.label, consigne: plan.accroche ? `${plan.idee ?? ""} · « ${plan.accroche} »` : pub.consigne || "", depuis: pub.source || null, modele: MODELES_IMG[modele], references: pub.refs ?? [] } });
    } catch {}
  } catch (e) {
    await majPub(file, pub.id, { statut: "erreur", erreur: e.message, etape: null });
  }
}

// ---- Studio : un agent écrit le prompt de chaque image (lot E, 2026-11-24) ----
// Mode Miroir : agents de recréation fidèle ; mode Pub : agents de pub. L'agent
// reçoit le prompt de l'atelier (règles produit, marque, preuves), la photo
// d'origine et le contexte du projet, et rend le prompt final pour le modèle.
export const STUDIO_AGENTS = {
  "whitelabeler-image-mirror-studio-v-1": "Image Mirror Studio V.1",
  "whitelabeler-style-mirror-image-creator-v-1": "Style Mirror Image Creator V.1",
  "shopfunnels-ai-image-recreator": "AI Image Recreator",
  "whitelabeler-product-mockup-generator-v-1": "Product Mockup Generator",
  "whitelabeler-hyper-realistic-ugc-image-studio-v-1": "Hyper Realistic UGC Image Studio",
  "shopfunnels-ai-scroll-stopping-image-ad-specialists": "Scroll-Stopping Image Ad Specialists",
  "shopfunnels-ai-ad-rebuilder-v-3": "AI Ad Rebuilder V3",
  "whitelabeler-branded-image-creator-v-1": "Branded Image Creator",
  "shopfunnels-chatgpt-2-0-ai-image-ad-generator": "ChatGPT 2.0 AI Image Ad Generator",
  "whitelabeler-ai-ad-rebuilder-v-1": "AI Ad Rebuilder V1",
  "shopfunnels-ai-winning-ad-replicator": "AI Winning Ad Replicator",
  "shopfunnels-ai-transformation-image-ad-generator": "AI Transformation Image Ad Generator",
  "whitelabeler-brand-mockup-studio-v-1": "Brand Mockup Studio V1",
};
export async function promptParAgent({ root, env, slug, base, source, projet, ia }) {
  if (!STUDIO_AGENTS[slug] || (ia !== "claude" && !env.OPENAI_API_KEY)) return null;
  const dir = join(root, "agents", "whitelabeler");
  const f = [join(dir, "consignes-propres", `${slug}.txt`), join(dir, "consignes", `${slug}.txt`)].find((x) => existsSync(x));
  if (!f) return null;
  let contexte = "";
  try {
    if (projet) {
      const { contexteProjet } = await import("../src/engine/contexte-projet.js");
      contexte = contexteProjet(JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8")), { limite: 24000, outil: "pub" }).texte;
    }
  } catch {}
  // Consigne entière (audit F16, 2026-11-25 : la plus longue fait ~41 000 caractères).
  const instructions = (await readFile(f, "utf8")).slice(0, 60000) + `

---
CONSIGNES DE L'ATELIER (prioritaires sur ce qui précède)
- Une seule réponse, sans question ni salutation. Tu ne génères pas l'image : tu écris le prompt final (en anglais) pour le modèle d'image, qui recevra la photo d'origine (#1) puis les références produit et marque.
- Pars du PROMPT DE L'ATELIER ci-dessous : garde toutes ses règles (produit identique aux références, marque, aucun nom ou logo d'origine, textes réécrits, aucune promesse hors des preuves du projet) et améliore-le avec ta méthode.
- Réponds UNIQUEMENT avec un objet JSON : {"prompt":"prompt anglais complet","note":"en français, ce que ta méthode a changé, 1 phrase"}
${contexte ? `\n---\n${contexte}` : ""}`;
  const content = [{ type: "input_text", text: `PROMPT DE L'ATELIER :\n${base}` }];
  if (source) {
    const d = await imageData(root, source);
    if (d) content.push({ type: "input_image", image_url: d });
  }
  if (ia === "claude") {
    const parClaude = await planClaude(instructions, content);
    return { prompt: String(parClaude.prompt), note: String(parClaude.note ?? ""), agent: STUDIO_AGENTS[slug] };
  }
  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, instructions, input: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(4 * 60 * 1000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Agent (${res.status}) : ${String(body.error?.message ?? "erreur").slice(0, 200)}`);
  const text = (body.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).filter((x) => x.type === "output_text").map((x) => x.text).join("\n");
  const i = text.indexOf("{");
  const j = text.lastIndexOf("}");
  if (i < 0 || j <= i) return null;
  const out = JSON.parse(text.slice(i, j + 1));
  return out.prompt ? { prompt: String(out.prompt), note: String(out.note ?? ""), agent: STUDIO_AGENTS[slug] } : null;
}

// Ajout au registre depuis le serveur (Mirror → pub vidéo finie, lot C).
export async function ajouterPub(root, projet, item) {
  if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet ?? "")) return null;
  const dir = join(root, "projets", "_publicites");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${projet}.json`);
  const pub = { id: `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, statut: "pret", suivi: "brouillon", le: new Date().toISOString(), ...item };
  await sousVerrou(file, async () => {
    const d = await lireJson(file, { pubs: [] });
    d.pubs = [pub, ...d.pubs.filter((x) => !(pub.video && x.video === pub.video) && !(pub.mirrorId && x.mirrorId === pub.mirrorId))].slice(0, 300);
    await ecrire(file, d);
  });
  return pub;
}

async function genererVideo(root, projet, file, pub, env) {
  const plan = pub.plan ?? {};
  const duree = Math.min(15, Math.max(4, Math.round(Number(pub.duree || plan.duree) || 6)));
  const format = ["9:16", "16:9"].includes(pub.format) ? pub.format : plan.format === "16:9" ? "16:9" : "9:16";
  const qualite = ["360p", "720p", "1080p"].includes(pub.qualite) ? pub.qualite : "720p";
  await majPub(file, pub.id, { statut: "en cours", erreur: null, etape: `Gemini Omni filme le plan… (30 s à 1 min)`, le: new Date().toISOString() });
  const { omniVideo } = await import("../scripts/lib/ia.mjs");
  const { mediaPlace } = await import("./commun.mjs");
  const folder = await mediaPlace(`projet-${projet}`, "videos-creees");
  await mkdir(folder.dir, { recursive: true });
  const prompt = `${String(plan.prompt ?? "")}${plan.voix ? ` The voice-over says, in a warm natural voice: "${plan.voix}".` : " Only natural ambient sound, no speech."} No on-screen text, no captions, no music. Never show a competitor brand. No number, rating or claim that is not in the user's proofs.`;
  const key = env.GEMINI_VEO_API_KEY || env.GEMINI_API_KEY;
  let out;
  try {
    out = await omniVideo({ key, root, prompt, references: (pub.refs ?? []).slice(0, 3), duree, format, qualite, folder });
  } catch (e) {
    if (!/prohibited|blocked|safety|policy/i.test(e.message)) throw e;
    // Bloqué par le filtre de Google : on retire la voix off et on simplifie, une fois.
    await majPub(file, pub.id, { etape: "Consigne bloquée par Google : nouvel essai, consigne simplifiée…" });
    out = await omniVideo({ key, root, prompt: `${String(plan.prompt ?? "").replace(/"[^"]*"/g, "")} Calm, neutral product demonstration. Only natural ambient sound. No on-screen text, no music.`, references: (pub.refs ?? []).slice(0, 3), duree, format, qualite, folder });
  }
  await majPub(file, pub.id, (p) => ({ statut: "pret", type: "video", video: out.url, poster: out.poster, image: null, etape: null, cout: out.cout, finiLe: new Date().toISOString(), versions: avecVersion(p, { type: "video", video: out.url, poster: out.poster ?? null, plan: pub.plan ?? null, refs: pub.refs ?? [], modele: pub.modele ?? null, format: pub.format ?? null, duree: pub.duree ?? null, qualite: pub.qualite ?? null }) }));
  try {
    const { noterFiche } = await import("./mediatheque.mjs");
    await noterFiche(root, `projet-${projet}`, out.url, { type: "video", provenance: "creee", sous: "agent", choix: "brouillon", destination: ["pub"], style: pub.mode === "ugcVideo" ? "ugc" : "", origine: { source: pub.origine === "canvas" ? "Canvas · Vidéo avec un agent" : "Publicités", agent: AGENT_NOMS[pub.mode] ?? MODES[pub.mode]?.label, besoin: MODES[pub.mode]?.label, consigne: plan.voix || plan.accroche || pub.consigne || "", modele: "Gemini Omni 1.2 Flash", references: pub.refs ?? [], cout: out.cout, format: `${format} · ${out.duree} s · ${qualite}` } });
  } catch {}
}

export const SUIVIS = ["idee", "brouillon", "prete", "en-test", "gagnante", "arretee"];

export async function publicitesRoute(req, res, parts, { root, readBody, json }) {
  const projet = parts[1];
  if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet ?? "")) return json(res, 400, { error: "Projet invalide." });
  if (!existsSync(join(root, "projets", `${projet}.json`))) return json(res, 404, { error: "Projet introuvable." });
  const dir = join(root, "projets", "_publicites");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${projet}.json`);
  if (req.method === "GET") {
    const d = await lireJson(file, { pubs: [] });
    // Pub restée « en cours » alors qu'elle ne tourne plus ici (serveur redémarré) : signalée.
    const pubs = d.pubs
      .map((p) => (p.statut === "en cours" && !pubsEnCours.has(`${projet}:${p.id}`) && Date.parse(p.le) < Date.now() - 20000 ? { ...p, statut: "erreur", erreur: "Interrompue (serveur redémarré) : relance-la.", etape: null } : p))
      // Lot D (2026-11-24) : suivi de la pub dans le registre, distinct de l'état technique.
      .map((p) => ({ ...p, type: p.type ?? (p.video ? "video" : "image"), suivi: SUIVIS.includes(p.suivi) ? p.suivi : p.statut === "plan" ? "idee" : "brouillon" }));
    return json(res, 200, { modes: Object.fromEntries(Object.entries(MODES).map(([k, m]) => [k, { label: m.label, source: Boolean(m.source), agent: m.agent, kind: m.kind ?? "image" }])), pubs });
  }
  if (req.method === "DELETE" && parts[2]) {
    await sousVerrou(file, async () => {
      const d = await lireJson(file, { pubs: [] });
      d.pubs = d.pubs.filter((p) => p.id !== parts[2]);
      await ecrire(file, d);
    });
    return json(res, 200, { ok: true });
  }
  // PATCH /api/publicites/<projet>/<id> { suivi, angle, notes, titre } : registre des pubs.
  if (req.method === "PATCH" && parts[2]) {
    const b = await readBody(req);
    const set = {};
    if (SUIVIS.includes(b.suivi)) set.suivi = b.suivi;
    if (typeof b.angle === "string") set.angle = b.angle.slice(0, 200);
    if (typeof b.notes === "string") set.notes = b.notes.slice(0, 2000);
    if (typeof b.titre === "string") set.titre = b.titre.slice(0, 200);
    if (set.suivi) set.suiviLe = new Date().toISOString();
    await majPub(file, parts[2], set);
    return json(res, 200, { ok: true, ...set });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = await readBody(req);
  // POST /api/publicites/<projet>/<id>/generer { plan, modele } : après « Proposer ».
  // POST /api/publicites/<projet>/<id>/relancer : refait ce qui a échoué.
  // POST /api/publicites/<projet>/ajouter { url, type, poster, titre, angle, origine } :
  // une image ou une vidéo de la médiathèque entre dans le registre des pubs.
  if (parts[2] === "ajouter") {
    const okU = (u) => typeof u === "string" && /^\/medias\//.test(u) && !u.includes("..");
    if (!okU(b.url)) return json(res, 400, { error: "Média invalide." });
    const d0 = await lireJson(file, { pubs: [] });
    const deja = d0.pubs.find((x) => x.image === b.url || x.video === b.url);
    if (deja) return json(res, 200, deja);
    const video = b.type === "video";
    const pub = { id: `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, mode: "ajoutee", type: video ? "video" : "image", [video ? "video" : "image"]: b.url, poster: okU(b.poster) ? b.poster : null, titre: String(b.titre ?? "").slice(0, 200), angle: String(b.angle ?? "").slice(0, 200), origineMedia: b.origine && typeof b.origine === "object" ? { source: String(b.origine.source ?? "").slice(0, 120), agent: String(b.origine.agent ?? "").slice(0, 120), modele: String(b.origine.modele ?? "").slice(0, 80) } : null, format: String(b.format ?? "").slice(0, 20), statut: "pret", suivi: "brouillon", le: new Date().toISOString(), origine: "mediatheque" };
    await sousVerrou(file, async () => {
      const d = await lireJson(file, { pubs: [] });
      d.pubs = [pub, ...d.pubs].slice(0, 300);
      await ecrire(file, d);
    });
    return json(res, 200, pub);
  }
  // POST /api/publicites/<projet>/<id>/variante { note } : même idée, autre version (pubs faites par un agent).
  // POST /api/publicites/<projet>/<id>/version { n } : revenir à une version
  // (son fichier ET son plan redeviennent la pub courante ; rien n'est supprimé).
  if (req.method === "POST" && parts[2] && parts[3] === "version") {
    const d = await lireJson(file, { pubs: [] });
    const pub = d.pubs.find((p) => p.id === parts[2]);
    const v = (pub?.versions ?? []).find((x) => x.n === Number(b.n));
    if (!v) return json(res, 404, { error: "Version introuvable." });
    if (pubsEnCours.has(`${projet}:${pub.id}`)) return json(res, 409, { error: "Cette pub est en cours : attends la fin." });
    await majPub(file, pub.id, { versionCourante: v.n, type: v.type ?? pub.type, image: v.image ?? null, video: v.video ?? null, poster: v.poster ?? null, ...(v.plan ? { plan: v.plan } : {}), statut: "pret", erreur: null });
    return json(res, 200, { ok: true, n: v.n });
  }
  if (parts[2] && parts[3] === "variante") {
    const d0 = await lireJson(file, { pubs: [] });
    const pub = d0.pubs.find((x) => x.id === parts[2]);
    if (!pub) return json(res, 404, { error: "Pub introuvable." });
    if (!MODES[pub.mode]) return json(res, 400, { error: "Variante possible seulement pour une pub faite par un agent." });
    const note = String(b.note ?? "").trim().slice(0, 600);
    const v = { id: `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, mode: pub.mode, source: pub.source ?? null, refs: pub.refs ?? [], format: pub.format, modele: pub.modele, consigne: `VARIANTE de la pub « ${pub.plan?.accroche ?? ""} » (idée : ${pub.plan?.idee ?? ""}). Garde l'idée et l'angle, change ${note || "l'accroche et la mise en scène"}.`, statut: "en cours", etape: "En file…", le: new Date().toISOString(), origine: pub.origine, parent: pub.id, angle: pub.angle ?? "", suivi: "brouillon", ia: iaDe(b.ia, pub.ia) };
    await sousVerrou(file, async () => {
      const d = await lireJson(file, { pubs: [] });
      d.pubs = [v, ...d.pubs].slice(0, 300);
      await ecrire(file, d);
    });
    tourne(`${projet}:${v.id}`, () => produire(root, projet, file, v));
    return json(res, 202, v);
  }
  // POST /api/publicites/<projet>/<id>/corriger { note } : l'agent refait sa proposition.
  if (parts[2] && parts[3] === "corriger") {
    const d = await lireJson(file, { pubs: [] });
    const pub = d.pubs.find((x) => x.id === parts[2]);
    if (!pub) return json(res, 404, { error: "Pub introuvable." });
    const note = String(b.note ?? "").trim().slice(0, 800);
    if (!note) return json(res, 400, { error: "Écris ce que tu veux changer." });
    if (!pub.plan) return json(res, 400, { error: "Pas encore de proposition à corriger." });
    if (pubsEnCours.has(`${projet}:${pub.id}`)) return json(res, 409, { error: "Cette pub est déjà en cours : attends la fin." });
    pubsEnCours.add(`${projet}:${pub.id}`);
    const okU = (u) => typeof u === "string" && /^\/medias\//.test(u) && !u.includes("..");
    const next = { ...pub, ia: iaDe(b.ia, pub.ia), note, planPrecedent: pub.plan, arret: "plan", statut: "en cours", erreur: null, etape: "L'agent corrige sa proposition…", le: new Date().toISOString(), corrections: [...(pub.corrections ?? []), { note, le: new Date().toISOString() }] };
    if (Array.isArray(b.refs)) next.refs = b.refs.filter(okU).slice(0, 6);
    // Audit Gemini 2.2 (2026-11-30) : écriture ratée → verrou rendu (sinon 409 jusqu'au redémarrage).
    try {
      await majPub(file, pub.id, { ia: next.ia, note, planPrecedent: pub.plan, arret: "plan", statut: "en cours", erreur: null, etape: next.etape, le: next.le, corrections: next.corrections, refs: next.refs });
    } catch (e) {
      pubsEnCours.delete(`${projet}:${pub.id}`);
      throw e;
    }
    tourne(`${projet}:${pub.id}`, () => produire(root, projet, file, next));
    return json(res, 202, next);
  }
  if (parts[2] && ["generer", "relancer"].includes(parts[3])) {
    const d = await lireJson(file, { pubs: [] });
    const pub = d.pubs.find((x) => x.id === parts[2]);
    if (!pub) return json(res, 404, { error: "Pub introuvable." });
    if (pubsEnCours.has(`${projet}:${pub.id}`)) return json(res, 409, { error: "Déjà en cours." });
    // Audit Gemini 2.2 : contrôles d'abord (un 400 ne laisse plus la pub bloquée), verrou ensuite.
    if (parts[3] === "generer" && !(pub.plan ?? {}).prompt && !(b.plan ?? {}).prompt) return json(res, 400, { error: "Pas de proposition à générer." });
    pubsEnCours.add(`${projet}:${pub.id}`);
    let next = { ...pub, ia: iaDe(b.ia, pub.ia) };
    if (parts[3] === "generer") {
      const pl = b.plan ?? {};
      const cur = pub.plan ?? {};
      next.plan = { ...cur, voix: typeof pl.voix === "string" ? pl.voix.slice(0, 600) : cur.voix, accroche: typeof pl.accroche === "string" ? pl.accroche.slice(0, 300) : cur.accroche, textesVisibles: Array.isArray(pl.textesVisibles) ? pl.textesVisibles.map((t) => String(t).slice(0, 300)).slice(0, 12) : cur.textesVisibles, prompt: typeof pl.prompt === "string" && pl.prompt.trim() ? pl.prompt.slice(0, 6000) : cur.prompt };
      if (MODELES_IMG[b.modele]) next.modele = b.modele;
      const okU = (u) => typeof u === "string" && /^\/medias\//.test(u) && !u.includes("..");
      if (Array.isArray(b.refs)) next.refs = b.refs.filter(okU).slice(0, 6);
      if (b.source !== undefined && MODES[pub.mode]?.source && okU(b.source)) next.source = b.source;
      if (["4:5", "1:1", "9:16", "16:9"].includes(b.format)) next.format = b.format;
      if (b.duree) next.duree = Math.min(15, Math.max(4, Math.round(Number(b.duree) || 6)));
      if (["360p", "720p", "1080p"].includes(b.qualite)) next.qualite = b.qualite;
      next.arret = null;
    }
    try {
      await majPub(file, pub.id, { ia: next.ia, plan: next.plan, modele: next.modele, format: next.format, duree: next.duree, qualite: next.qualite, refs: next.refs, source: next.source, arret: next.arret ?? null, statut: "en cours", erreur: null, etape: "En file…", le: new Date().toISOString() });
    } catch (e) {
      pubsEnCours.delete(`${projet}:${pub.id}`);
      throw e;
    }
    if (next.plan?.prompt && (parts[3] === "generer" || next.arret !== "plan")) tourne(`${projet}:${pub.id}`, () => generer(root, projet, file, next));
    else tourne(`${projet}:${pub.id}`, () => produire(root, projet, file, next));
    return json(res, 202, { ...next, statut: "en cours" });
  }
  if (!MODES[b.mode]) return json(res, 400, { error: "Mode inconnu." });
  if (MODES[b.mode].source && !b.source) return json(res, 400, { error: "Ce mode a besoin de la pub d'origine (image)." });
  const okUrl = (u) => typeof u === "string" && /^\/medias\//.test(u) && !u.includes("..");
  const empreinteCreation = JSON.stringify([projet, b.mode, b.source ?? null, b.refs ?? [], b.format ?? "", String(b.consigne ?? ""), b.arret ?? null, b.depuisTexte ? String(b.depuisTexte).slice(0, 200) : null, b.duree ?? null, b.qualite ?? null, b.modele ?? null, b.ia ?? null]);
  const recente = creationsRecentes.get(empreinteCreation);
  if (recente && Date.now() - recente.le < 8000) return json(res, 202, recente.pub);
  const pub = { id: `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, mode: b.mode, source: okUrl(b.source) ? b.source : null, refs: (b.refs ?? []).filter(okUrl).slice(0, 6), format: MODES[b.mode].kind === "video" ? (b.format === "16:9" ? "16:9" : "9:16") : ["4:5", "1:1", "9:16"].includes(b.format) ? b.format : "4:5", duree: MODES[b.mode].kind === "video" ? Math.min(15, Math.max(4, Math.round(Number(b.duree) || 6))) : undefined, qualite: ["360p", "720p", "1080p"].includes(b.qualite) ? b.qualite : undefined, consigne: String(b.consigne ?? "").slice(0, 800), statut: "en cours", etape: "En file…", le: new Date().toISOString(), arret: b.arret === "plan" ? "plan" : null, origine: b.origine === "canvas" ? "canvas" : "publicites", depuisTexte: typeof b.depuisTexte === "string" ? b.depuisTexte.slice(0, 12000) : null, modele: MODELES_IMG[b.modele] ? b.modele : MODES[b.mode].modele ?? "nano-banana", ia: iaDe(b.ia, null) };
  // Réservée tout de suite : une 2e demande identique reçue pendant l'écriture reçoit cette même pub.
  creationsRecentes.set(empreinteCreation, { le: Date.now(), pub });
  try {
    await sousVerrou(file, async () => {
      const d = await lireJson(file, { pubs: [] });
      d.pubs = [pub, ...d.pubs].slice(0, 200);
      await ecrire(file, d);
    });
  } catch (e) {
    creationsRecentes.delete(empreinteCreation);
    throw e;
  }
  for (const [k, v] of creationsRecentes) if (Date.now() - v.le > 60000) creationsRecentes.delete(k);
  tourne(`${projet}:${pub.id}`, () => produire(root, projet, file, pub));
  return json(res, 202, pub);
}
