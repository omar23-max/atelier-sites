// Écriture des textes par Claude (2026-12-10).
// Claude Code est installé sur le serveur (~/.local/bin/claude), connecté au
// compte Claude de l'utilisateur. Les skills Impact Conversion sont dans
// ~/.claude/skills (hors du dépôt : la licence interdit de les publier).
// Claude lit le skill et ses références lui-même ; il ne peut que LIRE
// (--allowedTools Read,Grep,Glob) : il n'écrit rien sur le serveur, la page
// reçoit des propositions que l'utilisateur coche avant d'appliquer.
import { COMPTES_CLAUDE, claudePour } from "./claude-comptes.mjs";
import { ctxCout } from "./couts.mjs";
import { realText } from "../src/engine/fondations-etat.js";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, open, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { importsDir, mediasDir, pagesDir, projectsDir, sectionsDir, NAME } from "./commun.mjs";
import { declineParAngle } from "../src/engine/page-types.js";
import { etatSavoir, savoirPage } from "../src/engine/savoir-page.js";
import { offreUtile } from "../src/engine/offre-unique.js";
import { nonValides } from "../src/engine/remplissage-auto.js";
import { CHAMP_EN_ATTENTE, DEBUT_MARQUE } from "../src/engine/fondations-etat.js";
import { descriptionDeFiche, fichesDuProjet } from "../src/engine/dossier-produit.js";
import { produitConfirme } from "../src/engine/questions-fournisseur.js";
import { avatarEcarte, avatarResolu, avatarsDecides, avatarsPourAgents } from "../src/engine/avatars-projet.js";

const CLAUDE = join(homedir(), ".local", "bin", "claude");
const SKILLS = join(homedir(), ".claude", "skills");
const TRAVAIL = join(homedir(), "claude-travail");

// Une écriture à la fois : chaque appel lit plusieurs guides, deux en même
// temps videraient le forfait deux fois plus vite sans aller plus vite.
// Une file par personne : chacun a son forfait, Reda n'attend pas Omar.
const files = new Map();
export function enFile(fn, signal) {
  const qui = ctxCout.getStore()?.qui === "reda" ? "reda" : "omar";
  const f = files.get(qui) ?? { suite: Promise.resolve(), enAttente: 0 };
  files.set(qui, f);
  if (f.enAttente >= 3) return Promise.reject(new Error("Claude écrit déjà pour d'autres demandes : réessaie dans quelques minutes."));
  f.enAttente++;
  const go = () => {
    if (signal?.aborted) throw new Error("Demande abandonnée.");
    return fn();
  };
  const p = f.suite.then(go, go).finally(() => f.enAttente--);
  f.suite = p.catch(() => {});
  return p;
}

// Même règle que « Remplir depuis les Fondations » : une ligne (ou un morceau
// séparé par « · ») marquée [MANQUE …] ou [À VALIDER …] n'est pas envoyée.
// Retirer seulement la marque ferait passer un chiffre non validé pour un fait.
const NOTE_FD = DEBUT_MARQUE;
const CHAMP_A_VALIDER = CHAMP_EN_ATTENTE;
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
// Angles du projet (Projet → Angles) : ceux choisis par l'utilisateur d'abord,
// puis ceux prévus pour ce type de page, puis les autres ; 8 au plus.
function anglesDe(p, typeDePage) {
  // 2026-12-18 : un angle non choisi qui vise un avatar écarté ne part plus.
  const tous = (Array.isArray(p.angles) ? p.angles : []).filter((a) => a && typeof a.titre === "string" && (a.choisi || !avatarEcarte(p, a.avatar)));
  const rang = (a) => (a.choisi ? 0 : 2) + (typeDePage && a.pageType === typeDePage ? 0 : 1);
  return [...tous].sort((a, b) => rang(a) - rang(b)).slice(0, 8);
}

// Origine des textes de la page (2026-12-18) : copie d'un template d'une autre
// marque, page vierge (consignes) ou copie d'une page du projet (déjà écrite pour
// notre produit). Lue dans pages/<page>.json, root.props.origine.
async function origineDesTextes(page) {
  if (!NAME.test(page ?? "")) return "autre";
  try {
    const o = JSON.parse(await readFile(join(pagesDir, `${page}.json`), "utf8"))?.root?.props?.origine;
    if (o?.vierge) return "consignes";
    if (o?.type === "page") return "projet";
  } catch {}
  return "autre";
}
const TEXTES_EN = {
  autre: "The current texts come from a template about ANOTHER product: keep only each text's job in the page and its approximate length; never reuse its facts, names, numbers or reviews.",
  consignes: "The page started blank: its current texts are instructions such as [ Paragraphe — 20 mots ] (the element and its length) or a plain section title naming the section's purpose. Use those only for each text's job and length; they hold no facts. A real sentence about the owner's product is an earlier draft: improve on it or replace it.",
  projet: "The current texts were already written for the OWNER's product (this page is a copy of one of the project's own pages): start from them, keep what is right and consistent with facts.json, rewrite the rest. A number, review or claim that is not in facts.json still becomes a bracketed placeholder.",
};
// Le nom d'une section est souvent le titre d'origine du template (2026-12-24).
const NOMS_EN = " A section's name may be the original heading of a template about ANOTHER product: it only hints at the section's job. Never reuse its words, product, audience or topic.";
const NOMS_FR = " Le nom d'une section (« section ») peut être le titre d'origine d'un modèle sur un AUTRE produit : il aide seulement à deviner son rôle. Ne reprends et ne cite jamais ses mots, son produit ni son sujet.";
const TEXTES_FR = {
  autre: "Leurs textes actuels viennent d'un modèle sur un AUTRE produit : ils ne servent qu'à voir le rôle de chaque section.",
  consignes: "La page est partie vierge : ses textes actuels sont des consignes (élément et longueur) ou un titre qui nomme le rôle de la section. Ils ne servent qu'à voir le rôle de chaque section.",
  projet: "Leurs textes actuels ont déjà été écrits pour NOTRE produit (copie d'une page du projet) : pars d'eux, garde ce qui est juste, améliore le reste.",
};
// Angles (2026-12-18) : seule la landing a un angle ; les autres types puisent dans tous.
const SANS_ANGLE_EN = "\n- This page type has NO single angle (only landing pages have one). Draw on the whole project: the main avatar and the secondary avatars, every angle in facts.json, the mechanism, the benefits and the objections. A list page (listicle) needs 5 to 7 distinct reasons: each can come from a different angle, avatar, benefit or answered objection.";

// Empreinte de ce que l'IA sait du projet (2026-12-18) : un plan fait avant un
// changement des Fondations, de l'offre ou des angles est signalé « à refaire ».
const empreinteFaits = (p) => createHash("sha1").update(JSON.stringify([p.produit, p.description, p.marque, p.fondations, p.offreFiche, p.offre, p.angles, p.dossier])).digest("hex").slice(0, 12);
async function empreinteDuProjet(projet) {
  if (!NAME.test(projet ?? "")) return "";
  try {
    return empreinteFaits(JSON.parse(await readFile(join(projectsDir, `${projet}.json`), "utf8")));
  } catch {
    return "";
  }
}

// Liste des angles pour la fenêtre (sans IA).
export async function anglesProjet({ projet }) {
  if (!NAME.test(projet ?? "")) return { angles: [], savoir: [] };
  const f = join(projectsDir, `${projet}.json`);
  if (!existsSync(f)) return { angles: [], savoir: [] };
  const p = JSON.parse(await readFile(f, "utf8"));
  return { empreinte: empreinteFaits(p), savoir: etatSavoir(p), angles: anglesDe(p, null).map((a) => ({ id: a.id ?? a.titre, titre: a.titre, lentille: a.lentille ?? "", pageType: a.pageType ?? "", choisi: !!a.choisi })) };
}

// Noms des champs du projet dans facts.json (pour dire lesquels ne sont pas validés).
const NOMS_FAITS = { qui: "buyer.who", ages: "buyer.ages", usage: "buyer.usage", douleur: "buyer.pain", echec: "buyer.what_failed_before", curiosite: "buyer.curiosity", aggravation: "buyer.what_makes_it_worse", offreFiche: "offer_sheet", "resultats.avatars": "research.avatars", "resultats.douleurs": "research.pains", "resultats.mots": "research.buyer_words", "resultats.objections": "research.objections", "resultats.promesse": "research.promise" };
const nomFait = (c) => NOMS_FAITS[c] ?? c.replace(/^message\./, "core_message.").replace(/^offre\./, "offer.");
// Règles de lecture ajoutées à chaque demande (2026-12-12) : proposé ≠ validé ; recherche ≠ faits.
const RESERVES = `
- facts.json "not_yet_validated" lists fields that hold an AI proposal the owner has NOT approved yet. Use them for direction, but any price, pack, discount, guarantee, delivery term, number or proof found in those fields becomes a bracketed placeholder. "unconfirmed_facts" are not facts: never state them.
- forbidden_claims in facts.json are never written, in any wording.
- No health promise, even with proof: never heal, treat, relieve, correct or prevent pain or a disease. Comfort, use and an ergonomic working position (higher screen, sitting more upright) may be stated.
- ./research.json, when it exists, is market research about COMPETITORS and another seller's product. READ IT IN FULL before you start (in several parts if it is long): it is how you learn the product category, the buyer's own words, the pains, the objections and the angles competitors already use. Use it only to understand the buyer, the objections, the angles and the claims to avoid. Never state anything from it (features, numbers, reviews, prices, brands) as a fact about the owner's product.
- Complaints found in reviews (cheap, flimsy, wrong size, bad smell...) are about OTHER sellers' products. Never write or hint on the page that the owner's product is cheap, flimsy or disappointing, and never quote a negative review. A complaint may only guide which reassurance or objection answer to give, without claiming a quality that is not a registered fact.`;

async function faitsDuProjet(projet, typeDePage) {
  if (!NAME.test(projet ?? "")) return { faits: {}, stade: "" };
  const f = join(projectsDir, `${projet}.json`);
  if (!existsSync(f)) return { faits: {}, stade: "" };
  const p = JSON.parse(await readFile(f, "utf8"));
  const fd = p.fondations ?? {};
  const r = fd.reponses ?? {};
  const meca = (fd.mecanismes ?? []).find((m) => m?.id && m.id === fd.mecanismeChoisi?.id) ?? null;
  const res = fd.resultats ?? {};
  const faits = sansNotes({
    product: p.produit,
    brand: p.marque,
    ...(descriptionDeFiche(p) ? { product_to_confirm: { description: p.description, rule: "Describes the product SPOTTED during research, not yet confirmed with the owner's supplier. Use it to know what the product is and what it is for. Any precise feature, number, price, offer, brand or certification in it becomes a bracketed placeholder unless it is also a registered fact." } } : { description: p.description }),
    brief: fd.brief,
    core_message: fd.message,
    chosen_mechanism: fd.mecanismeChoisi?.aucun ? { none: true, instruction: "The owner decided there is NO mechanism: the product sells through its use, design or offer. Do not invent a scientific explanation or a technical secret.", reason: fd.mecanismeChoisi.raison } : meca,
    offer: offreUtile(p),
    offer_sheet: p.offreFiche && { ...p.offreFiche, bonus: (p.offreFiche.bonus ?? []).filter((b) => b?.livre) },
    buyer: { who: r.qui, ages: r.ages, usage: r.usage, pain: r.douleur, what_failed_before: r.echec, curiosity: r.curiosite, what_makes_it_worse: r.aggravation },
    proof_available: Object.fromEntries(Object.entries(r.preuves ?? {}).filter(([, v]) => v && (typeof v !== "object" ? realText(v) : v.oui && realText(v.detail)))),
    proof_not_detailed: Object.entries(r.preuves ?? {}).filter(([, v]) => v === true || (v?.oui && !realText(v.detail))).map(([k]) => `${k}: checked by the owner without any detail, NOT usable as proof (for the guarantee, use offer_sheet only)`),
    confirmed_product: (() => { const l = produitConfirme(fichesDuProjet(p.dossier), { publiques: true }); return l.length ? { rule: "Typed by the owner: what the supplier confirmed about the REAL product sold, or what the owner saw when testing the sample. These may be stated as facts, exactly as written, never extended or rounded up. They replace anything the competitor research says on the same point. A weakness found in the test is never advertised, but never write the opposite of it.", answers: l } : undefined; })(),
    forbidden_claims: r.interdits,
    registered_facts: (fd.faits ?? []).filter((x) => x?.etat === "valide"),
    unconfirmed_facts: (fd.faits ?? []).filter((x) => x && x.etat !== "valide"),
    not_yet_validated: nonValides(p).map(nomFait),
    angles: anglesDe(p, typeDePage).map((a) => ({ title: a.titre, lens: a.lentille, avatar: avatarEcarte(p, a.avatar) ? "(avatar set aside by the owner: do not target it; use the chosen avatars)" : avatarResolu(p, a.avatar), pain: a.douleur, promise: a.promesse, page_type: a.pageType, chosen_by_owner: a.choisi || undefined })),
    ad_angles: offreUtile(p)?.angles,
    chosen_avatars: avatarsPourAgents(p),
    research: { avatars: avatarsDecides(p) ? undefined : res.avatars, pains: res.douleurs, buyer_words: res.mots, objections: res.objections, promise: res.promesse },
    prepared_content_for_this_page_type: typeDePage ? fd.contenus?.[typeDePage] : undefined,
  });
  return { faits, stade: stadeDuBrief(fd.brief?.conscience), recherche: savoirPage(p) };
}

const H = homedir();
const abs = (x) => `/${x}`; // règle de chemin absolu de Claude Code : //chemin
// web : recherche web permise (« Décortiquer avec Claude », sujet libre) ; jamais WebFetch.
export async function lancer(dossier, consigne, { modele, delai = 9 * 60_000, signal, web = false } = {}) {
  // Chacun son compte Claude : celui de la personne qui a cliqué (2026-12-23).
  const env = await claudePour(ctxCout.getStore()?.qui);
  const args = [
    "-p", consigne,
    "--output-format", "json",
    "--tools", web ? "Read,Grep,Glob,WebSearch" : "Read,Grep,Glob,Skill",
    "--allowedTools", web ? "WebSearch" : "Skill", `Read(${abs(dossier)}/**)`, `Read(${abs(SKILLS)}/**)`,
    "--disallowedTools", "Bash", "Edit", "Write", "WebFetch", ...(web ? [] : ["WebSearch"]), `Read(${abs(H)}/.ssh/**)`, `Read(${abs(H)}/.claude/.credentials.json)`, `Read(${abs(COMPTES_CLAUDE)}/**)`, `Read(${abs(H)}/atelier-*/**)`, `Read(${abs(H)}/**/.env*)`,
    "--add-dir", SKILLS,
    "--strict-mcp-config",
    "--no-session-persistence",
  ];
  if (modele) args.push("--model", modele);
  return new Promise((ok, ko) => {
    execFile(CLAUDE, args, { cwd: dossier, timeout: delai, signal, maxBuffer: 32 * 1024 * 1024, env }, (err, stdout, stderr) => {
      let out = null;
      try {
        out = JSON.parse(stdout);
      } catch {
        // pas de JSON : erreur plus bas
      }
      if (!out && signal?.aborted) return ko(new Error("Demande abandonnée."));
      if (!out) return ko(new Error(err?.killed ? `Claude a mis trop de temps (plus de ${Math.round(delai / 60_000)} min).` : `Claude n'a pas répondu (${String(stderr || err?.message || "").slice(0, 300)})`));
      if (out.is_error) return ko(new Error(`Claude : ${String(out.result ?? out.subtype ?? "erreur").slice(0, 300)}`));
      ok(out);
    });
  });
}

// Le JSON final de Claude, même s'il l'entoure d'un bloc ```json.
export function jsonDe(texte) {
  const s = String(texte ?? "");
  const bloc = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const brut = bloc ? bloc[1] : s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1);
  return JSON.parse(brut);
}

export async function dossierDeTravail(fichiers) {
  const d = join(TRAVAIL, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  await mkdir(d, { recursive: true });
  for (const [nom, v] of Object.entries(fichiers)) await writeFile(join(d, nom), Buffer.isBuffer(v) || (typeof v === "string" && nom.endsWith(".md")) ? v : JSON.stringify(v, null, 2));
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
// Un texte fait de plusieurs morceaux (encadré : nom, étiquette, prix…) part en morceaux et revient
// avec les mêmes balises (2026-12-24). Sans ça, une phrase remplace tout et la mise en page casse.
import { decouper } from "../src/engine/structure-texte.js";
export function enMorceaux(textes) {
  const plans = new Map();
  const out = textes.flatMap((t) => {
    const d = decouper(t.texte, t.role || "Text");
    if (!d) return [t];
    plans.set(t.id, d);
    // Modèle découpé pareil : chaque morceau reçoit le sien ; sinon le premier reçoit tout.
    const dm = t.modele ? decouper(t.modele, t.role || "Text") : null;
    const pareil = dm?.morceaux.length === d.morceaux.length;
    const quoi = d.lignes ? "line" : "piece";
    return d.morceaux.map((m, k) => ({ id: `${t.id}.${k + 1}`, texte: m.texte, modele: pareil ? dm.morceaux[k].texte : k ? "" : t.modele, role: `${m.nom}, ${quoi} ${k + 1} of ${d.morceaux.length} of box ${t.id}` }));
  });
  const remonter = (items) => {
    const par = new Map(items.map((x) => [x.id, x.text]));
    return textes.flatMap((t) => {
      const d = plans.get(t.id);
      if (!d) return par.has(t.id) ? [{ id: t.id, text: par.get(t.id) }] : [];
      const l = d.morceaux.map((_, k) => par.get(`${t.id}.${k + 1}`));
      return l.every((x) => x == null) ? [] : [{ id: t.id, text: d.assembler(l) }];
    });
  };
  return { textes: out, remonter };
}
const MODELES_EN = `
- Many texts come with "model_text": the text that stood in this exact spot on the page this layout was designed for. It is your model. Take from it freely whatever makes the page work: the shape (number of lines, line breaks written <br>, bullets, dashes, check marks, numbered steps, a question then its answer), the length, the rhythm, the angle and the persuasive move, then write it for the owner's product and buyer. When current_text is a single instruction but its model_text has several lines or bullets, give back the same lines and bullets, separated by <br>. It was written about another product: brand, people, features and figures come from facts.json.`;
// Texte d'origine de chaque case (2026-12-25) : dans la page modèle, sinon dans le contenu de départ de la section.
// Donné quand la case porte une consigne, ou quand la page est partie vierge (réécriture comprise).
async function avecModeles(page, sections) {
  const lire = async (f) => { try { return JSON.parse(await readFile(f, "utf8")); } catch { return null; } };
  const p = NAME.test(page ?? "") ? (await lire(join(pagesDir, `${page}.json`)))?.root?.props : null;
  const src = p?.origine?.source || p?.importSource;
  const origine = NAME.test(src ?? "") && src !== page ? ((await lire(join(pagesDir, `${src}.json`)))?.content ?? []) : [];
  const caches = new Map();
  const sectionDe = async (type) => {
    if (!caches.has(type)) caches.set(type, (async () => ({ item: origine.find((c) => c.type === type)?.props, blocs: NAME.test(type ?? "") ? ((await lire(join(sectionsDir, type, "schema.json")))?.presets?.[0]?.blocks ?? []) : [] }))());
    return caches.get(type);
  };
  const trouver = ({ item, blocs }, cle) => {
    const [bloc, i, champ] = String(cle ?? "").split(":");
    if (champ) return item?.[`blocks_${bloc}`]?.[i]?.[champ] ?? blocs.filter((b) => b.type === bloc)[i]?.settings?.[champ];
    if (bloc === "@") return item?.[i];
    return item?.blocks_element?.find((b) => b.slot === cle)?.text ?? blocs.find((b) => b.settings?.slot === cle)?.settings?.text;
  };
  return Promise.all(sections.map(async (s) => {
    if (!s.type) return s;
    const d = await sectionDe(s.type);
    return { ...s, textes: (s.textes ?? []).map((t) => {
      if (!p?.origine?.vierge && !/\[ .+ — \d+ mots? \]/.test(t.texte ?? "")) return t;
      const m = String(trouver(d, t.cle) ?? "").trim();
      return m && m !== t.texte && !/\[ .+ — \d+ mots? \]/.test(m) ? { ...t, modele: m.slice(0, 2500) } : t;
    }) };
  }));
}
const formeDe = (h) => String(h ?? "").replace(/\s*\n\s*/g, "<br>").replace(/<\/(p|li|div|h\d)>\s*(?=<)/gi, "<br>").replace(/<(?!br\b)[^>]+>/gi, "").replace(/(?:<br\s*\/?>\s*)+$/i, "").replace(/[ \t]+/g, " ").trim();
const MORCEAUX_EN = " Some roles say \"line 2 of 4 of box t12\": the lines of one text, shown under each other; its bullet or dash is already there, write only the words. Some roles say \"piece 2 of 5 of box t12\": the pieces of one box are shown in separate places of that box (option name, badge, price, small note…). Write each piece for its own place, about as long as its current_text, and make the pieces of a box belong together; never put a whole sentence in a name, badge or price. If a piece has no truthful use (an old price without a real discount, for example), return an empty text for it.";
export async function ecrirePage({ page, projet, typeDePage, format, stade, langue, consigne, contexte = {}, sections: recues = [], plan, modele, sansModeles = false }, signal) {
  const sections = sansModeles ? recues : await avecModeles(page, recues);
  const textes = sections.flatMap((s) => s.textes ?? []);
  if (!textes.length) throw new Error("Aucun texte à écrire.");
  if (textes.length > 400) throw new Error("Trop de textes d'un coup (400 au plus) : coche moins de sections.");
  // Plan renvoyé par le navigateur : nettoyé, limité aux sections envoyées.
  const planPropre = plan && typeof plan === "object" && !Array.isArray(plan) && JSON.stringify(plan).length < 80_000 ? normaliserPlan(plan, sections.map((x) => x.id), stade) : null;
  if (plan && !planPropre?.sections.length) throw new Error("Plan illisible ou trop gros : refais le plan.");
  return enFile(async () => {
    const { faits, stade: stadeBrief, recherche } = await faitsDuProjet(projet, typeDePage);
    const faitsComplets = sansNotes({ ...faits, page_settings: contexte });
    const stadeFinal = stade || stadeBrief || "decide it yourself from the facts (default: Problem-aware)";
    const skill = skillPour(format);
    const origine = await origineDesTextes(page);
    const sansAngle = !!typeDePage && !declineParAngle(typeDePage);
    const dossier = await dossierDeTravail({
      "facts.json": faitsComplets,
      "page.json": { page, page_type: typeDePage || null, format: format || null, sections: sections.map((s) => ({ section: s.nom, section_id: s.id, texts: enMorceaux(s.textes).textes.map((t) => ({ id: t.id, current_text: t.texte, role: t.role || undefined, model_text: formeDe(t.modele) || undefined })) })) },
      ...(planPropre && { "page_plan.json": planPropre }),
      ...(recherche && { "research.json": recherche }),
    });
    const ordre = `Use the ${skill} skill (Impact Conversion) to write the copy of a landing page built in the owner's page builder.
This is a NON-INTERACTIVE run: nobody can answer, so never ask questions and never stop at a checkpoint; treat every phase as approved and go straight to the finished copy.
- ./facts.json holds the owner's answers to the intake questions (product, buyer, pain, mechanism, offer, proof). Some of it may be in French: use it, but write the page in ${langue || "English"}.
- ./page.json is the page: its sections in order, each with its texts (id, current_text, role). ${TEXTES_EN[origine]}${NOMS_EN}${MORCEAUX_EN}${textes.some((t) => t.modele) ? MODELES_EN : ""}
- Awareness stage: ${stadeFinal}. Page format: ${format || "long-form landing page"}.${sansAngle ? SANS_ANGLE_EN : ""}${planPropre ? `\n- ./page_plan.json is the page strategy the owner reviewed and approved (Jeffrey + Arsh method, written in French): angle, big idea, unique mechanism (UMP + UMS), the beliefs to install, and for each section_id its job, belief and key message. Follow it: each section must do the job the plan gives it, in the order of the plan's beliefs. Where the plan and the skill's rules disagree on wording, the skill's copy rules win; where they disagree on strategy (angle, mechanism, what a section must say), the plan wins. The plan is not proof: a claim the plan marks as needing proof stays a placeholder unless facts.json proves it.` : ""}${consigne ? `\n- Owner's extra instruction: ${consigne}` : ""}${RESERVES}
Follow the skill's copy rules fully. Never invent a fact: anything not in facts.json (review counts, ratings, customer quotes, studies, press, experts, numbers, guarantee or shipping terms) becomes a bracketed placeholder such as [REVIEW COUNT]. Customer reviews and testimonials: copy a real one word for word from facts.json when it fits; otherwise fill the review (its title and its text) with plain lorem ipsum of the same length, and the person's name with [First name]. Never lorem ipsum anywhere else: section headings, benefits, answers and buttons are always real copy. Keep any HTML tags of a text (<b>, <em>, <br>…). Buttons stay short. Prices, counts and guarantee lengths must match everywhere. Return a text for EVERY id in page.json.
Your final answer is ONLY this JSON object, nothing before or after it:
{"items":[{"id":"<id from page.json>","text":"<new text>"}],"stage_used":"Unaware|Problem-aware|Solution-aware","assumptions":["…"],"claims_needing_proof":["…"],"placeholders_to_fill":["…"]}`;
    try {
      const out = await lancer(dossier, ordre, { modele, signal });
      const r = objet(jsonDe(out.result));
      if (!Array.isArray(r.items)) throw new Error("Réponse de Claude sans liste de textes.");
      const mx = enMorceaux(textes);
      const connus = new Set(mx.textes.map((t) => t.id));
      const vus = new Set();
      const items = mx.remonter(r.items.filter((x) => x && connus.has(x.id) && typeof x.text === "string" && !vus.has(x.id) && vus.add(x.id)));
      console.log(`[claude] page ${page} : ${items.length}/${textes.length} textes, ${skill}, ${cout(out).usd} $ (prix catalogue), ${cout(out).duree_s} s`);
      return { items, manquants: textes.length - items.length, skill, stade: (String(r.stage_used ?? "").match(/Unaware|Problem-aware|Solution-aware/) ?? [stade || stadeBrief || ""])[0], hypotheses: liste(r.assumptions), aProuver: liste(r.claims_needing_proof), aRemplir: liste(r.placeholders_to_fill), cout: cout(out) };
    } finally {
      await rm(dossier, { recursive: true, force: true }).catch(() => {});
    }
  }, signal);
}

// ---- Plan de la page (méthode Jeffrey + Arsh), à valider avant l'écriture ----
// Les étapes du skill qui demandent une validation sont déjà faites dans
// l'atelier : Fondations (recherche, mécanisme choisi) puis ce plan, que
// l'utilisateur relit avant de lancer l'écriture Impact Conversion.
const txt = (v, n = 600) => (typeof v === "string" ? v.slice(0, n) : "");
// Plan nettoyé et borné : à sa création (réponse de Claude) et quand le
// navigateur le renvoie pour l'écriture (il ne passe jamais tel quel).
function normaliserPlan(r, idsSections, stadeDefaut = "") {
  const connues = new Set(idsSections);
  const vues = new Set();
  const plan = {
        angle: { title: txt(r.angle?.title, 300), why: txt(r.angle?.why) },
        stage: (String(r.stage ?? "").match(/Unaware|Problem-aware|Solution-aware/) ?? [stadeDefaut])[0],
        big_idea: txt(r.big_idea),
        mechanism: { name: txt(r.mechanism?.name, 200), ump: txt(r.mechanism?.ump), ums: txt(r.mechanism?.ums) },
        avatar: txt(r.avatar),
        beliefs: liste(r.beliefs).slice(0, 8),
        pains: liste(r.pains).slice(0, 8),
        dreams: liste(r.dreams).slice(0, 8),
        promises: liste(r.promises).slice(0, 8),
        objections: (Array.isArray(r.objections) ? r.objections : []).filter((o) => o && typeof o.objection === "string").slice(0, 8).map((o) => ({ objection: txt(o.objection, 300), answer: txt(o.answer) })),
        language_use: liste(r.language_use).slice(0, 15),
        language_avoid: liste(r.language_avoid).slice(0, 15),
        tone: txt(r.tone, 300),
        sections: (Array.isArray(r.sections) ? r.sections : []).filter((x) => x && connues.has(x.section_id) && !vues.has(x.section_id) && vues.add(x.section_id)).map((x) => ({ section_id: x.section_id, name: txt(x.name, 60), job: txt(x.job, 300), belief: txt(x.belief, 300), key_message: txt(x.key_message), proof_needed: txt(x.proof_needed, 300) })),
        missing: liste(r.missing).slice(0, 20),
      };
  return plan;
}

export async function planifierPage({ page, projet, typeDePage, format, stade, langue, angle, consigne, contexte = {}, sections = [], modele }, signal) {
  if (!sections.length) throw new Error("Aucune section à planifier.");
  return enFile(async () => {
    const { faits, stade: stadeBrief, recherche } = await faitsDuProjet(projet, typeDePage);
    const origine = await origineDesTextes(page);
    const sansAngle = !!typeDePage && !declineParAngle(typeDePage);
    const dossier = await dossierDeTravail({
      ...(recherche && { "research.json": recherche }),
      "facts.json": sansNotes({ ...faits, page_settings: contexte }),
      "page.json": { page, page_type: typeDePage || null, format: format || null, sections: sections.map((s) => ({ section_id: s.id, section: s.nom, current_texts: (s.textes ?? []).slice(0, 12).map((t) => ({ text: String(t.texte ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160), role: t.role || undefined })) })) },
    });
    const ordre = `Utilise le skill landing-page-jeffrey-arsh pour préparer la STRATÉGIE d'une page (Étape 2, Blocs 1, 3 et 4, puis le plan section par section de l'Étape 3). Tu n'écris PAS le texte final de la page : un autre outil l'écrira à partir de ton plan.
Exécution NON INTERACTIVE : personne ne peut répondre. Ne pose aucune question et ne t'arrête à aucun checkpoint. Dans cet atelier, les checkpoints sont déjà faits ailleurs : les 4 questions d'entrée et la recherche sont dans ./facts.json (Fondations du projet ; les champs cités dans not_yet_validated sont des propositions de l'IA, pas encore validées), le mécanisme choisi y est (chosen_mechanism), et le propriétaire relira ton plan avant l'écriture.
- ./facts.json : produit, acheteur, douleurs, mots de l'acheteur, objections, mécanisme, offre, preuves, angles du projet (angles, chosen_by_owner = choisi par le propriétaire). Ne fais pas le Bloc 2 (pas d'accès au web) : appuie-toi sur research et angles.
- ./page.json : les sections de la page dans l'ordre. ${TEXTES_FR[origine]}${NOMS_FR}
- Type de page : ${typeDePage || "landing"}. Format : ${format || "long-form"}. Stade de conscience : ${stade || stadeBrief || "à déduire des faits"}.
${sansAngle ? "- Angle : AUCUN. Seules les landing pages ont un angle. Laisse angle.title et angle.why vides. Puise dans TOUT le projet : l'avatar principal et les avatars secondaires, tous les angles de facts.json, le mécanisme, les bénéfices et les objections. Un listicle a 5 à 7 raisons distinctes : chacune peut venir d'un angle, d'un avatar, d'un bénéfice ou d'une objection levée ; dans key_message, dis d'où elle vient (ex. « angle : … », « avatar secondaire : … »)." : `- Angle : ${angle ? `celui choisi par le propriétaire : « ${String(angle).slice(0, 300)} »` : "prends l'angle choisi par le propriétaire s'il y en a un (chosen_by_owner), sinon le meilleur des angles du projet pour ce type de page et ce stade, et dis pourquoi"}.`}${consigne ? `\n- Consigne du propriétaire : ${String(consigne).slice(0, 800)}` : ""}${RESERVES}
N'invente aucun fait : pas d'avis, de chiffre, d'étude, d'expert ni de presse qui ne soit pas dans facts.json. Ce qu'il faudrait prouver va dans proof_needed ou missing. Reprends le mécanisme choisi tel quel s'il existe (tu peux en affiner les mots).
Écris le plan EN FRANÇAIS (le propriétaire le relit), phrases courtes. La page, elle, sera écrite en ${/french/i.test(langue ?? "") ? "français" : "anglais américain"} : mets donc dans cette langue-là les mots de "language_use" et "language_avoid", et garde les noms des packs tels quels. Les mots des clients restent dans leur langue d'origine. Donne un élément de "sections" pour CHAQUE section_id de page.json, dans le même ordre.
Ta réponse finale est UNIQUEMENT cet objet JSON :
{"angle":{"title":"…","why":"…"},"stage":"Unaware|Problem-aware|Solution-aware","big_idea":"…","mechanism":{"name":"…","ump":"…","ums":"…"},"avatar":"…","beliefs":["5 croyances que le lecteur doit avoir avant d'acheter, dans l'ordre"],"pains":["…"],"dreams":["…"],"promises":["…"],"objections":[{"objection":"…","answer":"…"}],"language_use":["…"],"language_avoid":["…"],"tone":"…","sections":[{"section_id":"…","name":"nom court de la section pour NOTRE produit, 2 à 5 mots","job":"rôle de la section","belief":"croyance qu'elle installe","key_message":"ce qu'elle doit dire","proof_needed":"preuve à fournir ou vide"}],"missing":["ce qui manque dans les faits pour une page solide"]}`;
    try {
      const out = await lancer(dossier, ordre, { modele, delai: 7 * 60_000, signal });
      const r = objet(jsonDe(out.result));
      const plan = normaliserPlan(r, sections.map((x) => x.id), stade || stadeBrief || "");
      if (!plan.sections.length) throw new Error("Plan de Claude sans sections reconnues.");
      console.log(`[claude] plan ${page} : ${plan.sections.length}/${sections.length} sections, ${cout(out).usd} $ (prix catalogue), ${cout(out).duree_s} s`);
      return { plan, cout: cout(out), empreinte: await empreinteDuProjet(projet) };
    } finally {
      await rm(dossier, { recursive: true, force: true }).catch(() => {});
    }
  }, signal);
}

// ---- Images : un brief par cadre, d'après le plan (étape 3) ----
// Claude regarde chaque image d'origine (copiée dans le dossier de la demande)
// et dit à quoi elle sert dans la page. Les images qui seraient des preuves
// (avis clients, avant/après, presse, expert, certificat) ne sont pas générées :
// en inventer serait inventer une preuve ; elles restent « à fournir ».
const IMG_OK = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);
function fichierLocal(url) {
  const u = String(url ?? "").split(/[?#]/)[0];
  const m = u.match(/^\/(imports|medias)\/(.+)$/);
  if (!m) return null;
  const base = m[1] === "imports" ? importsDir : mediasDir;
  let rel;
  try {
    rel = decodeURIComponent(m[2]);
  } catch {
    return null;
  }
  const f = resolve(base, rel);
  return f.startsWith(base + sep) && IMG_OK.has(extname(f).toLowerCase()) && existsSync(f) ? { f, base } : null;
}
// Copie bornée : chemin réel (liens suivis) resté dans son dossier, 6 Mo au plus lus.
const MAX_IMG = 6 * 1024 * 1024;
async function copieImage(loc, dest) {
  try {
    const vrai = await realpath(loc.f);
    if (!vrai.startsWith((await realpath(loc.base)) + sep)) return false;
    const h = await open(vrai, "r");
    try {
      const buf = Buffer.alloc(MAX_IMG + 1);
      const { bytesRead } = await h.read(buf, 0, MAX_IMG + 1, 0);
      if (!bytesRead || bytesRead > MAX_IMG) return false;
      await writeFile(dest, buf.subarray(0, bytesRead));
      return true;
    } finally {
      await h.close();
    }
  } catch {
    return false;
  }
}
const GENRES = ["product", "lifestyle", "illustration", "proof"];
export async function briefsImages({ page, projet, typeDePage, plan, images = [], modele }, signal) {
  const liste0 = (Array.isArray(images) ? images : []).filter((x) => x && typeof x.key === "string").slice(0, 40);
  if (!liste0.length) throw new Error("Aucune image d'origine à refaire dans cette page.");
  return enFile(async () => {
    const { faits, recherche } = await faitsDuProjet(projet, typeDePage);
    const dossier = await dossierDeTravail({ "facts.json": faits, ...(recherche && { "research.json": recherche }) });
    try {
      const entrees = [];
      for (const [i, x] of liste0.entries()) {
        const loc = fichierLocal(x.source);
        let fichier = loc ? `image-${i + 1}${extname(loc.f).toLowerCase()}` : null;
        if (fichier && !(await copieImage(loc, join(dossier, fichier)))) fichier = null;
        entrees.push({ key: x.key.slice(0, 200), section_id: String(x.sectionId ?? "").slice(0, 80), section: String(x.section ?? "").slice(0, 120), slot: String(x.slot ?? "").slice(0, 80), nearby_texts: liste(x.textes).slice(0, 4).map((t) => t.replace(/<[^>]+>/g, "").slice(0, 200)), original_image_file: fichier });
      }
      const planPropre = plan && typeof plan === "object" && !Array.isArray(plan) && JSON.stringify(plan).length < 80_000 ? normaliserPlan(plan, [...new Set(entrees.map((e) => e.section_id))], "") : null;
      await writeFile(join(dossier, "images.json"), JSON.stringify({ page, page_type: typeDePage || null, images: entrees }, null, 2), "utf8");
      if (planPropre) await writeFile(join(dossier, "page_plan.json"), JSON.stringify(planPropre, null, 2), "utf8");
      const ordre = `You prepare the images of a sales page for the owner's product. NON-INTERACTIVE run: never ask questions.
- ./facts.json: the owner's product, buyer, offer and proof. ./images.json: every image frame of the page, in order, with its section, the texts around it, and original_image_file: the ORIGINAL image of that frame, taken from a template about ANOTHER product (open each one with Read to see it).${planPropre ? "\n- ./page_plan.json: the page strategy the owner approved (angle, mechanism, beliefs, each section's job). Each image must serve its section's job in this plan." : ""}
An image tool will recreate each original image with the owner's product (same composition and framing), guided by your brief. For EACH key in images.json give:
- kind: "product" (the product itself, packshot, in use, close-up), "lifestyle" (people, setting, mood, the problem or the result shown as a scene), "illustration" (icon, diagram, drawing), or "proof" (customer photo or avatar of a reviewer, before/after, user-generated content, press or media logo, expert or doctor portrait, certificate, badge, award, lab or test result, screenshot of reviews or ratings).
- brief: in English, 1 to 3 sentences for the image tool: what this image must show for THIS product and THIS section (scene, action, who, setting, mood), adapted from the original. No numbers, ratings, prices, claims or brand names other than the owner's product. For "proof": write what real proof the owner should provide here instead (for example "a real customer photo using the sharpener").
- why: one short sentence in French for the owner: the role of this image on the page.
Never invent proof: proof images are never generated, the owner provides real ones.${RESERVES}
Your final answer is ONLY this JSON object: {"items":[{"key":"<key from images.json>","kind":"product|lifestyle|illustration|proof","brief":"…","why":"…"}]}`;
      const out = await lancer(dossier, ordre, { modele, delai: 6 * 60_000, signal });
      const r = objet(jsonDe(out.result));
      if (!Array.isArray(r.items)) throw new Error("Réponse de Claude sans liste d'images.");
      const connues = new Set(entrees.map((e) => e.key));
      const vues = new Set();
      const items = r.items
        .filter((x) => x && connues.has(x.key) && typeof x.brief === "string" && !vues.has(x.key) && vues.add(x.key))
        .map((x) => ({ key: x.key, kind: GENRES.includes(x.kind) ? x.kind : "lifestyle", brief: x.brief.slice(0, 700), why: txt(x.why, 300) }));
      console.log(`[claude] images ${page} : ${items.length}/${entrees.length} briefs, ${cout(out).usd} $ (prix catalogue), ${cout(out).duree_s} s`);
      return { items, cout: cout(out) };
    } finally {
      await rm(dossier, { recursive: true, force: true }).catch(() => {});
    }
  }, signal);
}

// ---- Titres : 5 options notées pour un texte (skill headline-writer) ----
export async function proposerTitres({ projet, typeDePage, stade, langue, texte, role, sousTitre = "", contexte = {}, modele }, signal) {
  return enFile(async () => {
    const { faits, stade: stadeBrief, recherche } = await faitsDuProjet(projet, typeDePage);
    const dossier = await dossierDeTravail({ "facts.json": sansNotes({ ...faits, page_settings: contexte }), ...(recherche && { "research.json": recherche }) });
    const ordre = `Use the headline-writer skill (Impact Conversion). NON-INTERACTIVE run: never ask questions.
./facts.json holds everything known about the product, buyer and proof.
Write 5 options for this ${role || "headline"} of a ${typeDePage || "landing"} page. Current text (it may come from a template about ANOTHER product: keep only its job and length): "${String(texte ?? "").slice(0, 400)}".${sousTitre ? ` The headline has a linked subheadline that will be replaced by your "subhead": "${String(sousTitre).slice(0, 400)}". Every option MUST include a subhead that completes its own headline (same job and about the same length as the current subheadline), never repeating it.` : ""}
Awareness stage: ${stade || stadeBrief || "decide from the facts"}. Write in ${langue || "English"}. Never invent facts: use [PLACEHOLDERS]. Score each option as the skill says.${RESERVES}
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

// ---- Cartes « Contenu par type de page » (2026-12-25) ----
// Un type de page à la fois ; seulement les champs vides ou [MANQUE]. N'écrit pas le projet :
// les textes reviennent dans la page des Fondations, l'utilisateur relit puis enregistre.
export async function remplirCartes({ projet, type, contenus = {}, modele }, signal) {
  const { TYPES_CONTENU, FICHES, blueprintOf } = await import("../src/engine/page-blueprints.js");
  const { MOTS_ORIGINE, NOMS_PACKS } = await import("../src/engine/langue.js");
  if (!TYPES_CONTENU.includes(type)) throw new Error("Type de page inconnu.");
  const deja = contenus && typeof contenus === "object" ? contenus : {};
  const champs = blueprintOf(type).flatMap((s) => s.champs.filter((c) => !realText(deja[s.key]?.[c.k])).map((c) => ({ id: `${s.key}.${c.k}`, section: s.label, pourquoi: s.why, champ: c.label, aide: c.hint, lignes: c.rows })));
  if (!champs.length) return { contenus: {}, ecrits: 0, manques: 0, cout: null };
  return enFile(async () => {
    const { faits, recherche } = await faitsDuProjet(projet, type);
    if (!Object.keys(faits).length) throw new Error("Projet introuvable.");
    const { prepared_content_for_this_page_type: _, ...reste } = faits;
    const f = FICHES[type];
    const dossier = await dossierDeTravail({ "facts.json": sansNotes(reste), "carte.json": { type, mission: f.mission, trafic: f.trafic, regles: f.regles, deja_ecrit: deja, a_remplir: champs }, ...(recherche && { "research.json": recherche }) });
    const ordre = `NON INTERACTIF : ne pose aucune question, n'utilise aucun skill. Tu prépares le contenu d'une page de vente, section par section, pour le propriétaire du produit.
- ./facts.json : tout ce que le projet sait (produit, clients, message central, mécanisme, offre, angles, preuves). ./carte.json : les champs à remplir (a_remplir), avec leur rôle et le nombre de lignes voulu ; ce qui est dans deja_ecrit ne change pas, reste cohérent avec lui.
- Remplis CHAQUE champ de a_remplir en français, court et concret, prêt à servir à celui qui écrira la page.
- N'invente rien : une preuve, un avis, un chiffre, une histoire ou une condition absents des faits s'écrivent « [MANQUE : ce qu'il faut fournir] ».
- ${MOTS_ORIGINE}
- ${NOMS_PACKS}${RESERVES}
Réponse finale, UNIQUEMENT ce JSON : {"champs":[{"id":"section.champ","texte":"…"}]}`;
    try {
      const out = await lancer(dossier, ordre, { modele, delai: 6 * 60_000, signal });
      const r = objet(jsonDe(out.result));
      const permis = new Set(champs.map((c) => c.id));
      const res = {};
      let ecrits = 0;
      let manques = 0;
      for (const x of Array.isArray(r.champs) ? r.champs : []) {
        const texte = String(x?.texte ?? "").trim();
        if (!texte || !permis.delete(x?.id)) continue;
        const i = x.id.lastIndexOf(".");
        (res[x.id.slice(0, i)] ??= {})[x.id.slice(i + 1)] = texte;
        if (/\[(MANQUE|À VALIDER)/i.test(texte)) manques++;
        ecrits++;
      }
      if (!ecrits) throw new Error("Claude n'a rien pu remplir. Réessaie.");
      console.log(`[claude] cartes ${projet} ${type} : ${ecrits}/${champs.length}, ${cout(out).usd} $ (prix catalogue), ${cout(out).duree_s} s`);
      return { contenus: res, ecrits, manques, cout: cout(out) };
    } finally {
      await rm(dossier, { recursive: true, force: true }).catch(() => {});
    }
  }, signal);
}

// ---- Avatars en double (2026-12-17, avis ChatGPT) ----
// La comparaison des mots rate « travaille hors de chez elle » = « travailleur hybride ».
export async function doublonsAvatars({ avatars = [], modele }, signal) {
  const l = (Array.isArray(avatars) ? avatars : []).filter((a) => a?.id && a?.texte).slice(0, 40).map((a) => ({ id: String(a.id), texte: String(a.texte).slice(0, 500), statut: a.statut ?? "" }));
  if (l.length < 2) return { groupes: [], cout: null };
  return enFile(async () => {
    const dossier = await dossierDeTravail({ "avatars.json": l });
    const ordre = `NON-INTERACTIVE run: never ask questions, use no skill.
./avatars.json lists the customer avatars of ONE product project (French). Find the DUPLICATES: two entries describing the same buyer in the same buying situation, even with different words (e.g. "works away from home on a laptop" = "hybrid worker moving between home, café and office"). Different needs, budgets, ages, jobs or situations are NOT duplicates. A broader avatar that only adds one extra case (couple, gift, several laptops) is NOT a duplicate.
For each pair keep the clearer, more complete one ("garder") and name the other ("doublon"). Prefer to keep an entry whose statut is "principal", then "secondaire".
Answer in French. Final answer ONLY: {"groupes":[{"garder":"id","doublon":"id","raison":"une phrase"}]} (empty list if none).`;
    try {
      const out = await lancer(dossier, ordre, { modele, delai: 4 * 60_000, signal });
      const r = objet(jsonDe(out.result));
      const ids = new Set(l.map((a) => a.id));
      const groupes = (Array.isArray(r.groupes) ? r.groupes : []).filter((g) => ids.has(g?.garder) && ids.has(g?.doublon) && g.garder !== g.doublon).map((g) => ({ garder: g.garder, doublon: g.doublon, raison: String(g.raison ?? "").slice(0, 300) }));
      console.log(`[claude] doublons d'avatars : ${cout(out).usd} $ (prix catalogue), ${groupes.length} trouvé(s)`);
      return { groupes, cout: cout(out) };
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
