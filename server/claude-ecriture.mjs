// Écriture des textes par Claude (2026-12-10).
// Claude Code est installé sur le serveur (~/.local/bin/claude), connecté au
// compte Claude de l'utilisateur. Les skills Impact Conversion sont dans
// ~/.claude/skills (hors du dépôt : la licence interdit de les publier).
// Claude lit le skill et ses références lui-même ; il ne peut que LIRE
// (--allowedTools Read,Grep,Glob) : il n'écrit rien sur le serveur, la page
// reçoit des propositions que l'utilisateur coche avant d'appliquer.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { projectsDir, NAME } from "./commun.mjs";

const CLAUDE = join(homedir(), ".local", "bin", "claude");
const SKILLS = join(homedir(), ".claude", "skills");
const TRAVAIL = join(homedir(), "claude-travail");

// Une écriture à la fois : chaque appel lit plusieurs guides, deux en même
// temps videraient le forfait deux fois plus vite sans aller plus vite.
let file = Promise.resolve();
let enAttente = 0;
function enFile(fn, signal) {
  if (enAttente >= 3) return Promise.reject(new Error("Claude écrit déjà pour d'autres demandes : réessaie dans quelques minutes."));
  enAttente++;
  const go = () => {
    if (signal?.aborted) throw new Error("Demande abandonnée.");
    return fn();
  };
  const p = file.then(go, go).finally(() => enAttente--);
  file = p.catch(() => {});
  return p;
}

// Même règle que « Remplir depuis les Fondations » : une ligne (ou un morceau
// séparé par « · ») marquée [MANQUE …] ou [À VALIDER …] n'est pas envoyée.
// Retirer seulement la marque ferait passer un chiffre non validé pour un fait.
const NOTE_FD = /\[\s*(MANQUE|À VALIDER|A VALIDER)/i;
const CHAMP_A_VALIDER = /(^|\n)\s*\[\s*(À VALIDER|A VALIDER)[^\]]*\]\s*(\n|$)/i;
function sansNotes(v) {
  if (typeof v === "string") {
    if (CHAMP_A_VALIDER.test(v)) return "";
    return v
      .split(/\r?\n/)
      .map((l) => l.split(" · ").filter((p) => !NOTE_FD.test(p)).join(" · ").trim())
      .filter(Boolean)
      .join("\n");
  }
  if (Array.isArray(v)) return v.map(sansNotes).filter((x) => x !== "" && x != null);
  if (v && typeof v === "object") {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      const y = sansNotes(x);
      if (y !== "" && y != null && !(typeof y === "object" && !Object.keys(y).length)) out[k] = y;
    }
    return out;
  }
  return v;
}

// Stade d'après le brief des Fondations (brief.conscience).
export function stadeDuBrief(c) {
  const s = String(c ?? "").toLowerCase();
  if (/incons|unaware|pas consc/.test(s)) return "Unaware";
  if (/prob/.test(s)) return "Problem-aware";
  if (/solu|produit|product|most/.test(s)) return "Solution-aware";
  return "";
}

const SKILL_PAR_FORMAT = {
  advertorial: "advertorial-writer",
  editorial: "editorial-page-writer",
  listicle: "editorial-page-writer",
  vsl: "vsl-script-writer",
  quiz: "quiz-funnel-builder",
};
export const skillPour = (format) => SKILL_PAR_FORMAT[String(format ?? "").toLowerCase()] ?? "landing-page-copywriter";

// Faits du projet donnés à Claude : ce que l'utilisateur a validé dans les
// Fondations et l'offre. Pas les rapports bruts des agents (trop longs, non triés).
async function faitsDuProjet(projet, typeDePage) {
  if (!NAME.test(projet ?? "")) return { faits: {}, stade: "" };
  const f = join(projectsDir, `${projet}.json`);
  if (!existsSync(f)) return { faits: {}, stade: "" };
  const p = JSON.parse(await readFile(f, "utf8"));
  const fd = p.fondations ?? {};
  const r = fd.reponses ?? {};
  const meca = (fd.mecanismes ?? []).find((m) => m?.id && m.id === fd.mecanismeChoisi?.id) ?? null;
  const faits = sansNotes({
    product: p.produit,
    brand: p.marque,
    description: p.description,
    brief: fd.brief,
    core_message: fd.message,
    chosen_mechanism: meca,
    offer: p.offre,
    offer_sheet: p.offreFiche,
    buyer: { who: r.qui, ages: r.ages, usage: r.usage, pain: r.douleur, what_failed_before: r.echec, curiosity: r.curiosite, what_makes_it_worse: r.aggravation },
    proof_available: r.preuves,
    registered_facts: fd.faits,
    prepared_content_for_this_page_type: typeDePage ? fd.contenus?.[typeDePage] : undefined,
  });
  return { faits, stade: stadeDuBrief(fd.brief?.conscience) };
}

const H = homedir();
const abs = (x) => `/${x}`; // règle de chemin absolu de Claude Code : //chemin
function lancer(dossier, consigne, { modele, delai = 9 * 60_000, signal } = {}) {
  const args = [
    "-p", consigne,
    "--output-format", "json",
    "--tools", "Read,Grep,Glob,Skill",
    "--allowedTools", "Skill", `Read(${abs(dossier)}/**)`, `Read(${abs(SKILLS)}/**)`,
    "--disallowedTools", "Bash", "Edit", "Write", "WebFetch", "WebSearch", `Read(${abs(H)}/.ssh/**)`, `Read(${abs(H)}/.claude/.credentials.json)`, `Read(${abs(H)}/atelier-*/**)`, `Read(${abs(H)}/**/.env*)`,
    "--add-dir", SKILLS,
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
  if (modele) args.push("--model", modele);
  return new Promise((ok, ko) => {
    execFile(CLAUDE, args, { cwd: dossier, timeout: delai, signal, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, HOME: homedir() } }, (err, stdout, stderr) => {
      let out = null;
      try {
        out = JSON.parse(stdout);
      } catch {
        // pas de JSON : erreur plus bas
      }
      if (!out && signal?.aborted) return ko(new Error("Demande abandonnée."));
      if (!out) return ko(new Error(err?.killed ? "Claude a mis trop de temps (plus de 9 min)." : `Claude n'a pas répondu (${String(stderr || err?.message || "").slice(0, 300)})`));
      if (out.is_error) return ko(new Error(`Claude : ${String(out.result ?? out.subtype ?? "erreur").slice(0, 300)}`));
      ok(out);
    });
  });
}

// Le JSON final de Claude, même s'il l'entoure d'un bloc ```json.
function jsonDe(texte) {
  const s = String(texte ?? "");
  const bloc = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const brut = bloc ? bloc[1] : s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1);
  return JSON.parse(brut);
}

async function dossierDeTravail(fichiers) {
  const d = join(TRAVAIL, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(d, { recursive: true });
  for (const [nom, v] of Object.entries(fichiers)) await writeFile(join(d, nom), JSON.stringify(v, null, 2), "utf8");
  return d;
}

const liste = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" || typeof x === "number").map(String).slice(0, 60) : typeof v === "string" && v ? [v] : []);
function objet(r) {
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("Réponse de Claude illisible (pas un objet JSON).");
  return r;
}
const cout = (out) => ({ usd: Math.round((out.total_cost_usd ?? 0) * 100) / 100, duree_s: Math.round((out.duration_ms ?? 0) / 1000), modele: Object.keys(out.modelUsage ?? {})[0] ?? "" });

// ---- Toute la page (ou les sections cochées) ----
// sections : [{ id, nom, textes: [{ id, texte, role }] }] dans l'ordre de la page.
export async function ecrirePage({ page, projet, typeDePage, format, stade, langue, consigne, contexte = {}, sections = [], modele }, signal) {
  const textes = sections.flatMap((s) => s.textes ?? []);
  if (!textes.length) throw new Error("Aucun texte à écrire.");
  if (textes.length > 400) throw new Error("Trop de textes d'un coup (400 au plus) : coche moins de sections.");
  return enFile(async () => {
    const { faits, stade: stadeBrief } = await faitsDuProjet(projet, typeDePage);
    const faitsComplets = sansNotes({ ...faits, page_settings: contexte });
    const stadeFinal = stade || stadeBrief || "decide it yourself from the facts (default: Problem-aware)";
    const skill = skillPour(format);
    const dossier = await dossierDeTravail({
      "facts.json": faitsComplets,
      "page.json": { page, page_type: typeDePage || null, format: format || null, sections: sections.map((s) => ({ section: s.nom, section_id: s.id, texts: s.textes.map((t) => ({ id: t.id, current_text: t.texte, role: t.role || undefined })) })) },
    });
    const ordre = `Use the ${skill} skill (Impact Conversion) to write the copy of a landing page built in the owner's page builder.
This is a NON-INTERACTIVE run: nobody can answer, so never ask questions and never stop at a checkpoint; treat every phase as approved and go straight to the finished copy.
- ./facts.json is the owner's complete answer to the intake questions (product, buyer, pain, mechanism, offer, proof). Some of it may be in French: use it, but write the page in ${langue || "English"}.
- ./page.json is the page: its sections in order, each with its texts (id, current_text, role). The current texts come from a template about ANOTHER product: keep only each text's job in the page and its approximate length; never reuse its facts, names, numbers or reviews.
- Awareness stage: ${stadeFinal}. Page format: ${format || "long-form landing page"}.${consigne ? `\n- Owner's extra instruction: ${consigne}` : ""}
Follow the skill's copy rules fully. Never invent a fact: anything not in facts.json (review counts, ratings, customer quotes, studies, press, experts, numbers, guarantee or shipping terms) becomes a bracketed placeholder such as [REVIEW COUNT] or [CUSTOMER QUOTE ABOUT EDGE RETENTION]. A customer review or quote is copied word for word from facts.json or becomes a placeholder. Keep any HTML tags of a text (<b>, <em>, <br>…). Buttons stay short. Prices, counts and guarantee lengths must match everywhere. Return a text for EVERY id in page.json.
Your final answer is ONLY this JSON object, nothing before or after it:
{"items":[{"id":"<id from page.json>","text":"<new text>"}],"stage_used":"Unaware|Problem-aware|Solution-aware","assumptions":["…"],"claims_needing_proof":["…"],"placeholders_to_fill":["…"]}`;
    try {
      const out = await lancer(dossier, ordre, { modele, signal });
      const r = objet(jsonDe(out.result));
      if (!Array.isArray(r.items)) throw new Error("Réponse de Claude sans liste de textes.");
      const connus = new Set(textes.map((t) => t.id));
      const vus = new Set();
      const items = r.items.filter((x) => x && connus.has(x.id) && typeof x.text === "string" && !vus.has(x.id) && vus.add(x.id));
      console.log(`[claude] page ${page} : ${items.length}/${textes.length} textes, ${skill}, ${cout(out).usd} $ (prix catalogue), ${cout(out).duree_s} s`);
      return { items, manquants: textes.length - items.length, skill, stade: (String(r.stage_used ?? "").match(/Unaware|Problem-aware|Solution-aware/) ?? [stade || stadeBrief || ""])[0], hypotheses: liste(r.assumptions), aProuver: liste(r.claims_needing_proof), aRemplir: liste(r.placeholders_to_fill), cout: cout(out) };
    } finally {
      await rm(dossier, { recursive: true, force: true }).catch(() => {});
    }
  }, signal);
}

// ---- Titres : 5 options notées pour un texte (skill headline-writer) ----
export async function proposerTitres({ projet, typeDePage, stade, langue, texte, role, contexte = {}, modele }, signal) {
  return enFile(async () => {
    const { faits, stade: stadeBrief } = await faitsDuProjet(projet, typeDePage);
    const dossier = await dossierDeTravail({ "facts.json": sansNotes({ ...faits, page_settings: contexte }) });
    const ordre = `Use the headline-writer skill (Impact Conversion). NON-INTERACTIVE run: never ask questions.
./facts.json holds everything known about the product, buyer and proof.
Write 5 options for this ${role || "headline"} of a ${typeDePage || "landing"} page. The current text comes from a template about ANOTHER product (keep only its job and length): "${String(texte ?? "").slice(0, 400)}".
Awareness stage: ${stade || stadeBrief || "decide from the facts"}. Write in ${langue || "English"}. Never invent facts: use [PLACEHOLDERS]. Score each option as the skill says.
Final answer ONLY: {"options":[{"text":"…","subhead":"…","score":0,"why":"…"}]}`;
    try {
      const out = await lancer(dossier, ordre, { modele, delai: 5 * 60_000, signal });
      const r = objet(jsonDe(out.result));
      if (!Array.isArray(r.options)) throw new Error("Réponse de Claude sans options de titres.");
      console.log(`[claude] titres : ${cout(out).usd} $ (prix catalogue), ${cout(out).duree_s} s`);
      return { options: r.options.filter((o) => typeof o?.text === "string").map((o) => ({ text: o.text, subhead: typeof o.subhead === "string" ? o.subhead : "", score: Number.isFinite(Number(o.score)) ? Number(o.score) : null, why: typeof o.why === "string" ? o.why : "" })).slice(0, 8), cout: cout(out) };
    } finally {
      await rm(dossier, { recursive: true, force: true }).catch(() => {});
    }
  }, signal);
}

// ---- Banque de titres (gratuite : lecture du fichier du skill) ----
function lireCsv(texte) {
  const lignes = [];
  let cur = [""];
  let q = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (q) {
      if (c === '"' && texte[i + 1] === '"') (cur[cur.length - 1] += '"'), i++;
      else if (c === '"') q = false;
      else cur[cur.length - 1] += c;
    } else if (c === '"') q = true;
    else if (c === ",") cur.push("");
    else if (c === "\n") (lignes.push(cur), (cur = [""]));
    else if (c !== "\r") cur[cur.length - 1] += c;
  }
  if (cur.length > 1 || cur[0]) lignes.push(cur);
  const [tete, ...rest] = lignes;
  return rest.map((l) => Object.fromEntries(tete.map((k, i) => [k, l[i] ?? ""])));
}
export async function banqueTitres() {
  const f = join(SKILLS, "headline-writer", "references", "headline-bank.csv");
  const g = join(SKILLS, "headline-writer", "references", "headline-formulas.csv");
  const lire = async (x) => (existsSync(x) ? lireCsv(await readFile(x, "utf8")) : []);
  return { titres: await lire(f), formules: await lire(g) };
}

export const claudePret = () => existsSync(CLAUDE) && existsSync(join(SKILLS, "landing-page-copywriter"));
