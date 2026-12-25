// « Préparer » une étape des Fondations (lot 2 du plan, 2026-11-25).
// L'agent prévu pour l'étape (consigne Whitelabeler, ou méthode intégrée)
// tourne sur ChatGPT en MODE PRÉPARATION : toute sa méthode d'un coup, avec
// le projet en contexte, sans questions. Son travail complet est gardé comme
// rapport ; ses propositions arrivent en brouillon (encadré « Propositions des
// agents ») ; pistes de mécanisme et angles s'ajoutent comme pistes non choisies.
// La consigne de rédaction reste riche (décision de l'utilisateur) : les
// garde-fous sont en aval (registre, contrôle des affirmations, validation).
//   GET  /api/preparer/<projet>                 → état + derniers lancements
//   POST /api/preparer/<projet> { etape, web }  → lance en tâche de fond
//   GET  /api/preparer/<projet>/rapport/<fichier>
import { MOTS_ORIGINE, NOMS_PACKS } from "../src/engine/langue.js";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MODEL = "gpt-5.5";

const METHODE_RECHERCHE = `Tu es un spécialiste de la recherche client en marketing direct (méthode « market research » : micro-niche, douleur exprimée, désir profond, langage exact des clients, objections, déclencheurs d'achat). Ton travail nourrit ensuite des pages de vente et des pubs : il doit être vivant, concret, incarné, avec les mots qui feront réagir.
Tu t'appuies d'abord sur les vrais mots des clients (avis Amazon, Reddit, commentaires collés par l'utilisateur), puis sur les rapports des agents et les observations de concurrents (à présenter comme telles).`;

const METHODE_MECANISME = `Tu es un copywriter direct response formé à la méthode Jeffrey Park et Arsh (mécanisme unique). Un mécanisme unique relie deux parties :
- UMP (mécanisme du problème) : la vraie cause, que le client ignore, de l'échec de ce qu'il a essayé ; ce n'est pas sa faute.
- UMS (mécanisme de la solution) : pourquoi CE produit agit là où le reste a échoué.
Il doit être crédible, explicable en une phrase, mémorable (un nom), et démontrable : chaque piste dit quelles preuves il faudrait pour l'affirmer, et ce qu'on ne peut pas dire tant qu'on ne les a pas. Propose 3 pistes vraiment différentes, ancrées dans la recherche client du projet.`;

const METHODE_BRIEF = `Tu es un stratège direct response (méthode Jeffrey Park + Arsh : système à deux pages, page choisie selon la température du trafic et le niveau de conscience d'Eugene Schwartz). Tu prépares le BRIEF D'UNE CAMPAGNE : la page que verra le visiteur après la pub.
Règles de choix :
- Niveau de conscience → type de page : inconscient ou conscient du problème → advertorial ou listicle (pré-vente), puis la page d'offre ; conscient des solutions → landing ou page produit ; conscient du produit / prêt à acheter → page d'offre.
- Provenance : pub froide Meta/TikTok pour un nouveau produit, sauf indication contraire.
- La promesse de la pub doit être reprise mot pour mot par la page (congruence pub → page) : écris une promesse courte, forte, tirée du message central et des angles du projet.
- L'avatar prioritaire est l'un des avatars du projet (reprends son intitulé).
- Action attendue : un seul geste concret, de préférence le pack le plus populaire de l'offre.
Explique tes choix en quelques lignes (rapport), puis rends le JSON.`;

const METHODE_HORMOZI = `Tu es un expert de la méthode d'Alex Hormozi ($100M Offers). Tu VÉRIFIES l'offre du projet : tu ne la réécris pas de zéro.
Avant de commencer, charge ces skills (outil Skill) : audit-offer, hormozi-offer, value-perception, pricing-strategy, objection-destroyer, bonus-stack. Applique leur méthode à l'offre du projet.
Vérifie, dans cet ordre :
1. L'équation de valeur (résultat rêvé, probabilité perçue, délai, effort) : une note sur 10 pour chacun, ce qui l'affaiblit, et comment la renforcer avec ce que le projet a VRAIMENT.
2. Le prix et les packs face à la valeur et au marché (Canada ET États-Unis). La marge de chaque pack, après le coût livré, 30 $ US de pub par commande et 3 % de frais, doit rester positive : signale tout pack qui perd de l'argent.
3. La garantie et l'inversion du risque : tenable, pas plus longue que la fenêtre de retour.
4. Les bonus : réellement livrables ? Valeur annoncée honnête ? Aucune valeur gonflée.
5. Les objections de l'avatar principal qui ne sont pas encore traitées, chacune avec sa réponse.
6. L'urgence ou la rareté : honnête, ou fausse ?
Règles : l'avatar principal décidé fait foi ; aucune preuve, avis, chiffre ou valeur inventée ; aucune promesse santé ou médicale ; ce que le projet n'a pas encore s'écrit [MANQUE …].`;

const ETAPES = {
  produit: {
    titre: "Dossier produit",
    agent: "shopfunnels-ai-product-research-analyst",
    agentNom: "AI Product Research Analyst",
    schema: `{"propositions":[{"champ":"role|usage|qui|douleur|echec","texte":"…","source":"fiche|rapport|Amazon|Reddit|[WH]|[Web]|déduction"}]}`,
    consigneSortie: "Propose pour chaque champ 1 à 3 formulations fortes et précises (ce que fait le produit en une phrase, comment on l'utilise, qui achète, le problème principal, pourquoi le reste a échoué).",
  },
  recherche: {
    titre: "Recherche client",
    methode: METHODE_RECHERCHE,
    agentNom: "Synthèse client (méthode market research)",
    schema: `{"propositions":[{"champ":"resultats.avatars|resultats.douleurs|resultats.mots|resultats.objections|curiosite|aggravation|echec","texte":"…","source":"Amazon|Reddit|rapport|[WH]|[Web]|déduction"}]}`,
    consigneSortie: "Avatars (3 à 4, incarnés), douleurs (5 à 10, avec les mots qui piquent), mots des clients (SEULEMENT du positif : citations EXACTES, avec leur source, tirées d'avis 5 étoiles (« Note : 5/5 », « #12 5/5 »…) ; si les étoiles ne sont pas visibles, seulement des avis entièrement positifs. Jamais une plainte, jamais un extrait positif découpé dans un avis mitigé. 10 au plus ; s'il y en a peu ou pas, n'en mets pas plus et dis dans ton rapport qu'il faut coller des avis 5 étoiles. Aucune citation inventée, et une accroche de pub n'est pas un mot de client), défauts cités dans les avis négatifs (uniquement dans les douleurs ou les objections, toujours présentés comme des défauts d'AUTRES produits, jamais du nôtre), objections (5 à 8, chacune avec sa réponse), et si les sources le permettent : curiosité (solution inhabituelle ou ancienne) et aggravation (ce qui a aggravé le problème).",
    sourcesLongues: true,
  },
  offre: {
    titre: "Offre",
    agent: "shopfunnels-ai-offer-builder",
    agentNom: "AI Offer Builder",
    schema: `{"propositions":[{"champ":"offre.promesse|offre.cible|offre.prix|offre.packs|offre.garantie|offre.bonus|offre.urgence|offre.angles|offre.objections","texte":"…","source":"…"}],
 "fiche":{"devise":"CAD|USD|EUR|GBP","unite":"…","packs":[{"nom":"…","quantite":1,"offertes":0,"prix":0,"prixBarre":null,"populaire":false}],"garantie":{"duree":30,"unite":"jours|mois","conditions":"…"},"retours":{"duree":30,"unite":"jours|mois","conditions":"…"},"livraison":{"texte":"…","seuilGratuit":null},"bonus":[{"nom":"…","valeur":"…"}],"leviers":{"resultat":{"obstacle":"…","reponse":"…","preuve":"…"},"confiance":{"obstacle":"…","reponse":"…","preuve":"…"},"delai":{"obstacle":"…","reponse":"…","preuve":"…"},"effort":{"obstacle":"…","reponse":"…","preuve":"…"}}}}`,
    consigneSortie: "Déroule tes 7 composantes et propose une offre irrésistible complète : promesse, cible, prix et packs (cohérents avec le coût et les prix du marché si connus), garantie tenable, bonus réellement livrables, urgence honnête, angles de vente (un par ligne), réponses aux objections. Pour chaque champ texte, 1 à 3 options. Remplis aussi la fiche d'offre chiffrée « fiche » avec TA meilleure offre (devise du marché visé, packs avec quantités et prix en nombres, garantie et retours tenables et cohérents : la garantie ne dépasse pas la fenêtre de retour, livraison, bonus, et les 4 leviers de valeur Hormozi). Dans « preuve » des leviers, cite seulement une preuve du projet ; sinon écris [MANQUE].",
  },
  hormozi: {
    titre: "Vérification Hormozi",
    methode: METHODE_HORMOZI,
    moteur: "claude",
    agentNom: "Vérification Hormozi (Claude)",
    schema: `{"note":{"resultat":0,"confiance":0,"delai":0,"effort":0},"propositions":[{"champ":"offre.promesse|offre.prix|offre.packs|offre.garantie|offre.bonus|offre.urgence|offre.objections","texte":"…","source":"Hormozi"}]}`,
    consigneSortie: "Commence par ton rapport de vérification : court, concret, en points, avec la note sur 10 de chaque levier. Puis, seulement là où l'offre actuelle peut vraiment être améliorée, une proposition prête à coller dans la case de l'offre (une option par champ).",
    sourcesLongues: true,
  },
  mecanisme: {
    titre: "Mécanisme",
    methode: METHODE_MECANISME,
    agentNom: "Méthode Jeffrey + Arsh",
    schema: `{"mecanismes":[{"nom":"…","ump":"…","ums":"…","croyance":"…","preuvesNecessaires":"…","limites":"…","interdits":"…"}]}`,
    consigneSortie: "3 pistes de mécanisme, chacune avec un nom accrocheur.",
    sourcesLongues: true,
  },
  message: {
    titre: "Message central",
    agent: "shopfunnels-master-advertising-copywriter",
    agentNom: "Master Advertising Copywriter",
    schema: `{"propositions":[{"champ":"message.promesse|message.mecanisme|message.objection|resultats.promesse","texte":"…"}]}`,
    consigneSortie: "Formule le message central du projet : 2 ou 3 promesses principales puissantes, la façon d'expliquer le mécanisme choisi (ou la meilleure piste) en une ou deux phrases, et les 3 objections principales avec leur réponse (format « objection → réponse »).",
  },
  brief: {
    titre: "Brief de campagne",
    methode: METHODE_BRIEF,
    agentNom: "Stratège de campagne (méthode Jeffrey + Arsh)",
    schema: `{"propositions":[{"champ":"brief.avatar|brief.situation|brief.promessePub|brief.action","texte":"…"},{"champ":"brief.conscience","texte":"inconscient|probleme|solution|produit|pret"},{"champ":"brief.trafic","texte":"pub-froide|recherche|retargeting|email|boutique|influence"},{"champ":"brief.typePage","texte":"advertorial|listicle|comparatif|landing|offre|produit|accueil"},{"champ":"brief.langue","texte":"fr|en"}]}`,
    consigneSortie: "Une seule proposition par champ (la meilleure), sauf « brief.promessePub » : 2 ou 3 promesses au choix. La langue des pages (« brief.langue ») est « en », sauf si l'utilisateur a clairement demandé une page en français. Pour les champs à choix (conscience, trafic, typePage, langue), le texte est EXACTEMENT l'une des valeurs permises.",
  },
  angles: {
    titre: "Angles",
    agent: "shopfunnels-master-advertising-copywriter",
    agentNom: "Master Advertising Copywriter",
    schema: `{"angles":[{"titre":"…","lentille":"douleur|désir|identité|mécanisme|preuve|curiosité|cadeau|autre","avatar":"…","douleur":"…","promesse":"…","pageType":"landing|advertorial|listicle|produit|offre"}]}`,
    consigneSortie: "Propose 5 à 8 angles vraiment différents (avatar, douleur ou désir, promesse, lentille), chacun avec une accroche qui donne envie de lire. Si le projet a une liste « avatars » décidée, le champ « avatar » de chaque angle reprend mot pour mot l'avatar principal ou un avatar secondaire.",
    anglesPubs: true, // lit les angles des pubs WinningHunter analysées dans la fiche produit (2026-12-09)
  },
};

const PREPARATION = (schema, consigneSortie) => `
---
MODE PRÉPARATION AUTOMATIQUE (prime sur ta consigne en cas de conflit)
- Tu tournes dans l'atelier de l'utilisateur, sans conversation : tu ne poses AUCUNE question et n'attends aucune validation. Tu déroules toute ta méthode d'un coup, avec les informations du projet ci-dessous ; quand il en manque, fais une hypothèse prudente et dis-le.
- Rédige en français (Québec), en tutoyant, avec toute la richesse et la force de persuasion de ta méthode.
- ${MOTS_ORIGINE}
- ${NOMS_PACKS}
- ${consigneSortie}
- Avatars : si le contexte contient « avatars » (liste unique décidée par l'utilisateur), elle fait foi. Travaille pour l'avatar principal, ne propose aucun autre avatar et ne reprends jamais un avatar écarté.
- N'invente jamais de preuve, d'avis, de chiffre, de certification ou de résultat pour le produit de l'utilisateur ; une observation sur un concurrent n'est pas une preuve pour lui.
- Aucune promesse de santé, même avec une preuve ou si un concurrent la fait : jamais guérir, soigner, soulager, corriger ou prévenir une douleur ou une maladie. Dire l'usage et le confort est permis (position ergonomique, écran plus haut, se tenir plus droit) ; s'il y a un point ergonomique vrai, mets-le en valeur.
- Commence par ton travail complet, en Markdown (il est gardé comme rapport et relu par l'utilisateur).
- Termine par un bloc \`\`\`json contenant exactement : ${schema}`;

const lireJson = async (f, d) => {
  try {
    return JSON.parse(await readFile(f, "utf8"));
  } catch {
    return d;
  }
};
const enCours = new Map(); // projet → { etape, depuis }

// Angles des pubs WinningHunter analysées dans la fiche du produit lancé (2026-12-09).
async function anglesPubsProjet(root, projet) {
  const { listerCandidats, etatGrille } = await import("./candidats.mjs");
  const ids = (await listerCandidats(root)).filter((x) => x.lance === projet).map((x) => x.id);
  for (const s of (await etatGrille(root)).sauvegardes ?? []) if (s.projet === projet) ids.push(s.id, s.source?.candidat);
  const { anglesPubsTexte } = await import("./pubs-produit.mjs");
  const { pubsHorsSujet } = await import("../src/engine/savoir-page.js");
  const pj = await lireJson(join(root, "projets", `${projet}.json`), {});
  return anglesPubsTexte(root, ids.filter(Boolean), pubsHorsSujet(pj));
}

// Sources longues (recherche client, mécanisme) : rapports complets du produit lancé + avis collés.
async function sourcesChoisies(root, pj, theme, candidats, listerRapports) {
  const { autreProduit, choisirSections } = await import("../src/engine/passages-fiche.js");
  // Toutes les fiches envoyées à ce projet (2026-12-12), la principale d'abord.
  const produits = [pj.dossier, ...(pj.dossier.autres ?? [])].map((d) => d.produit ?? {});
  const { texteCollages } = await import("./candidats.mjs");
  const avis = theme === "pubs" ? "" : `\n${texteCollages(produits.flatMap((prod) => candidats.find((y) => y.id === prod.candidat)?.collages ?? []), 30000)}`;
  const rapports = [];
  for (const [n, prod] of produits.entries()) for (const id of [prod.sauvegarde, prod.candidat].filter((v) => /^[pms]-[a-z0-9-]{1,90}$/.test(v ?? "")))
    for (const r of await listerRapports(root, id)) {
      const texte = await readFile(join(root, "agents", "rapports", id, r.fichier), "utf8").catch(() => "");
      const autre = autreProduit(r.fichier, prod);
      if (texte && !(theme === "pubs" && (autre || !/pubs|scripts|winninghunter/.test(r.fichier) || !/claude/.test(r.fichier)))) rapports.push({ ...r, ...(n ? { agent: `${r.agent} · fiche ${String(prod.nom ?? "").slice(0, 30)}` } : {}), texte, autre });
    }
  const passages = choisirSections(rapports, theme, theme === "pubs" ? 9000 : 60000 - avis.length);
  return `${avis}${passages ? `\n${passages}` : ""}`;
}

export async function sourcesProduit(root, projet, theme = "recherche") {
  const { listerCandidats, listerRapports } = await import("./candidats.mjs");
  // Fiche envoyée depuis le 2026-12-12 : rapports de la fiche ET de la grille, sections utiles d'abord.
  const pj = await lireJson(join(root, "projets", `${projet}.json`), {});
  if (pj.dossier?.version >= 2) return sourcesChoisies(root, pj, theme, await listerCandidats(root), listerRapports);
  if (theme === "pubs") return "";
  const c = (await listerCandidats(root)).find((x) => x.lance === projet);
  if (!c) return "";
  let out = "";
  for (const x of [...(c.collages ?? [])].reverse()) out += `\n— ${x.type === "descriptif" ? `Descriptif ${x.source}` : x.source} (collé par l'utilisateur) :\n${x.texte}\n`;
  for (const r of await listerRapports(root, c.id)) {
    const t = await readFile(join(root, "agents", "rapports", c.id, r.fichier), "utf8").catch(() => "");
    out += `\n===== Rapport ${r.agent} (${String(r.le ?? "").slice(0, 10)}) =====\n${t}\n`;
  }
  return out.slice(0, 60000);
}

async function lancer(root, projet, etape, web) {
  const E = ETAPES[etape];
  const dir = join(root, "projets-rapports", projet);
  const le = new Date().toISOString();
  const journal = join(dir, "_preparations.json");
  try {
    await mkdir(dir, { recursive: true });
    // Trace durable : après un redémarrage, ce lancement apparaîtra « interrompu ».
    const j0 = await lireJson(journal, []);
    j0.unshift({ etape, le, enCours: true });
    await writeFile(journal, JSON.stringify(j0.slice(0, 50), null, 1));
    const { loadEnv } = await import("vite");
    const env = loadEnv("development", root, "");
    if (!E.moteur && !env.OPENAI_API_KEY) throw new Error("Clé OpenAI absente (OPENAI_API_KEY).");
    const p = JSON.parse(await readFile(join(root, "projets", `${projet}.json`), "utf8"));
    const { contexteProjet } = await import("../src/engine/contexte-projet.js");
    let base = E.methode ?? "";
    if (E.agent) {
      const ag = join(root, "agents", "whitelabeler");
      const f = existsSync(join(ag, "consignes-propres", `${E.agent}.txt`)) ? join(ag, "consignes-propres", `${E.agent}.txt`) : join(ag, "consignes", `${E.agent}.txt`);
      base = await readFile(f, "utf8");
    }
    const instructions = base + PREPARATION(E.schema, E.consigneSortie);
    // Angles et message : les pubs décortiquées par Claude (scripts, leviers, accroches) suffisent.
    const sources = E.sourcesLongues ? await sourcesProduit(root, projet, etape === "mecanisme" ? "mecanisme" : "recherche") : ["angles", "message"].includes(etape) ? await sourcesProduit(root, projet, "pubs").catch(() => "") : "";
    // Idées des avis, des sites et des agents (2026-12-20) : données à part, jamais coupées par le contexte.
    const ideesRecherche = ["angles", "message"].includes(etape) ? (await import("../src/engine/angles-recherche.js")).anglesRechercheTexte(p, etape === "angles" ? 16000 : 6000) : "";
    const { passagesTexte } = await import("../src/engine/recherche-lieux.js");
    const offresAgents = ["offre", "message"].includes(etape) ? passagesTexte(p, ["offre"], etape === "offre" ? 9000 : 5000) : "";
    const outil = etape === "hormozi" ? "offre" : etape;
    const listeDecidee = (await import("../src/engine/avatars-projet.js")).avatarsDecides(p);
    const contexte = contexteProjet(p, { limite: E.moteur ? 40000 : 30000, outil, ficheAPart: true, sansCollages: Boolean(E.sourcesLongues && p.dossier?.version >= 2) });
    // Les informations classées de la fiche ont toujours leur place, à part (2026-12-20).
    const fiche = (await import("../src/engine/passages-fiche.js")).passagesPourOutil(p.dossier, outil, 16000, { sansAvatars: listeDecidee });
    const pubsVues = E.anglesPubs ? await anglesPubsProjet(root, projet).catch(() => "") : "";
    const input = `${contexte.texte}${fiche ? `

---
INFORMATIONS CLASSÉES DE LA FICHE PRODUIT
${JSON.stringify(fiche, null, 1)}` : ""}${offresAgents ? `

---
POSITIONNEMENT ET OFFRE PROPOSÉS PAR LES AGENTS (des avis, pas des décisions ; les choix de l'utilisateur passent avant)
${offresAgents}` : ""}${sources ? `\n\n---\nSOURCES DE RECHERCHE (avis collés par l'utilisateur, rapports des agents de la Recherche : observations, pas des preuves)\n${sources}` : ""}${ideesRecherche ? `

---
IDÉES D'ANGLES TROUVÉES DANS LA RECHERCHE DE L'UTILISATEUR (avis de clients sur des produits semblables, sites, agents : des idées à trier, pas des faits ni des preuves sur notre produit). Examine chacune, garde les plus fortes, regroupe celles qui disent la même chose :
${ideesRecherche}` : ""}${pubsVues ? `

---
ANGLES OBSERVÉS DANS LES PUBS CONCURRENTES (pubs actives relevées par WinningHunter, angle et accroche interprétés par Gemini ; une pub qui tourne depuis longtemps est un indice, pas une preuve, et rien ne prouve que ces angles marchent pour notre produit). Inspire-toi des angles qui durent, trouve aussi des angles que les concurrents n'utilisent pas, ne recopie aucune accroche mot pour mot :
${pubsVues}` : ""}`;
    let texte = "";
    let body = {};
    let dollars;
    if (E.moteur === "claude") {
      // Vérification Hormozi (2026-12-17) : Claude sur le serveur, avec les skills Hormozi.
      const cl = await import("./claude-ecriture.mjs");
      const d = await cl.dossierDeTravail({ "projet.md": input });
      const out = await cl.enFile(() => cl.lancer(d, `${instructions}\n\nLe projet complet est dans ./projet.md : lis-le en entier avant de commencer.`, { delai: 15 * 60_000 }));
      texte = String(out.result ?? "");
      dollars = Math.round((out.total_cost_usd ?? 0) * 100) / 100;
    } else {
      const tools = [];
      if (web) tools.push({ type: "web_search" });
      const res = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: MODEL, instructions, input, ...(tools.length ? { tools } : {}) }),
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
      body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`OpenAI (${res.status}) : ${String(body.error?.message ?? "erreur").slice(0, 300)}`);
      texte = (body.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).map((x) => x.text ?? "").join("");
    }
    if (!texte.trim()) throw new Error("Réponse vide de l'IA.");
    // Bloc JSON final ; le reste est le rapport.
    const bloc = [...texte.matchAll(/```json\s*([\s\S]*?)```/g)].pop();
    let data = {};
    let lu = false;
    try {
      data = bloc ? JSON.parse(bloc[1]) : {};
      lu = Boolean(bloc) && data && typeof data === "object";
    } catch {}
    if (!data || typeof data !== "object") data = {};
    const rapport = (bloc ? texte.slice(0, bloc.index) : texte).trim();
    // Réponse brute gardée telle quelle (propositions comprises), pour retraiter sans repayer.
    await writeFile(join(dir, `${le.slice(0, 19).replace(/:/g, "-")}-${etape}.brut.txt`), texte, "utf8");
    const fichier = `${le.slice(0, 19).replace(/:/g, "-")}-${etape}.md`;
    await writeFile(join(dir, fichier), `# ${E.titre} — préparé par ${E.agentNom}\n\nRapport complet, ${le.slice(0, 10)} · ${E.moteur === "claude" ? "Claude" : "ChatGPT"}${web ? " · recherche web" : ""}\nPropositions : à trier dans les Fondations. Observations et hypothèses de l'IA, pas des preuves.\n\n---\n\n${rapport}\n`, "utf8");
    // Rangement : propositions en brouillon ; pistes et angles ajoutés non choisis.
    const { ajouterBrouillons } = await import("./brouillons.mjs");
    const { muterProjet } = await import("./commun.mjs");
    const origine = { type: "preparer", etape, agent: E.agentNom, rapport: fichier, le };
    let n = 0;
    const sourceDe = (s = "") => (/WH/.test(s) ? "WH" : /Web/i.test(s) ? "Web" : /Amazon/i.test(s) ? "Amazon" : /Reddit/i.test(s) ? "Reddit" : "Est");
    if (data.fiche && typeof data.fiche === "object" && etape === "offre") {
      const { resumeFiche, LEVIERS } = await import("../src/engine/offre-fiche.js");
      const f = data.fiche;
      f.bonus = (Array.isArray(f.bonus) ? f.bonus : []).filter((x) => x?.nom).map((x, i) => ({ id: `bo${Date.now().toString(36)}${i}`, nom: String(x.nom), valeur: x.valeur ?? "", livre: false }));
      f.packs = (Array.isArray(f.packs) ? f.packs : []).filter((x) => x && (x.nom || x.quantite)).map((x, i) => ({ id: `pk${Date.now().toString(36)}${i}`, nom: x.nom ?? "", quantite: x.quantite ?? "", offertes: x.offertes ?? "", prix: x.prix ?? "", prixBarre: x.prixBarre ?? "", populaire: Boolean(x.populaire) }));
      const resume = [
        "Fiche d'offre proposée (ajoutée seulement dans les cases encore vides de ta fiche) :",
        resumeFiche(f) || "(pas de packs chiffrés)",
        f.retours?.duree ? `Retours : ${f.retours.duree} ${f.retours.unite ?? "jours"}${f.retours.conditions ? ` (${f.retours.conditions})` : ""}` : "",
        f.bonus.length ? `Bonus proposés (à confirmer : livrables ?) : ${f.bonus.map((b) => b.nom).join(", ")}` : "",
        ...LEVIERS.map(([k, l]) => (f.leviers?.[k]?.reponse ? `${l} : ${f.leviers[k].reponse}` : "")),
      ].filter(Boolean).join("\n");
      n += await ajouterBrouillons(projet, [{ champ: "offreFiche", texte: resume, valeur: f, agent: E.agentNom, source: "Est" }], origine);
    }
    // Avatars déjà décidés (2026-12-17) : plus de nouveaux avatars proposés.
    const { avatarsDecides } = await import("../src/engine/avatars-projet.js");
    const avDecides = Boolean(avatarsDecides(p));
    if (Array.isArray(data.propositions)) n += await ajouterBrouillons(projet, data.propositions.filter((x) => x && typeof x === "object" && x.texte && !(avDecides && x.champ === "resultats.avatars")).map((x) => ({ ...x, agent: E.agentNom, source: sourceDe(String(x.source ?? "")) })), origine);
    await muterProjet(projet, (pj) => {
      pj.fondations = pj.fondations ?? {};
      if (Array.isArray(data.mecanismes)) {
        const l = pj.fondations.mecanismes ?? [];
        for (const [i, m] of data.mecanismes.slice(0, 5).entries()) {
          if (!m?.nom) continue;
          l.push({ id: `m-${Date.now().toString(36)}${i}`, nom: String(m.nom).slice(0, 120), ump: m.ump ?? "", ums: m.ums ?? "", croyance: m.croyance ?? "", preuvesNecessaires: m.preuvesNecessaires ?? "", limites: m.limites ?? "", interdits: m.interdits ?? "", statut: "hypothese", origine: `${E.agentNom} (Préparer, ${le.slice(0, 10)})` });
          n++;
        }
        pj.fondations.mecanismes = l;
      }
      if (Array.isArray(data.angles)) {
        const l = pj.angles ?? [];
        for (const [i, a] of data.angles.slice(0, 10).entries()) {
          if (!a?.titre) continue;
          l.push({ id: `angle-${Date.now().toString(36)}${i}`, titre: String(a.titre).slice(0, 120), lentille: a.lentille ?? "", avatar: a.avatar ?? "", douleur: a.douleur ?? "", promesse: a.promesse ?? "", pageType: a.pageType ?? "landing", choisi: false, origine: { agent: E.agentNom, le } });
          n++;
        }
        pj.angles = l;
      }
      // Le rapport rejoint les « Rapports complets des agents » des Fondations.
      pj.fondations.reponses = pj.fondations.reponses ?? {};
      pj.fondations.reponses.rapportsAgents = [...(pj.fondations.reponses.rapportsAgents ?? []), { id: `r-${projet}-${fichier}`.slice(0, 150), projet, fichier, agent: `${E.agentNom} (${E.titre})`, le }];
    });
    const u = body.usage ?? {};
    const j = (await lireJson(journal, [])).filter((x) => !(x.le === le && x.enCours));
    j.unshift({ etape, le, n, fichier, ...(E.moteur ? { dollars, moteur: E.moteur } : { tokens: { entree: u.input_tokens ?? 0, sortie: u.output_tokens ?? 0 } }), web: Boolean(web), sansJson: !lu });
    await writeFile(journal, JSON.stringify(j.slice(0, 50), null, 1));
  } catch (e) {
    const j = (await lireJson(journal, [])).filter((x) => !(x.le === le && x.enCours));
    j.unshift({ etape, le, erreur: String(e.message).slice(0, 300) });
    await writeFile(journal, JSON.stringify(j.slice(0, 50), null, 1)).catch(() => {});
  } finally {
    enCours.delete(projet);
  }
}

export async function preparerRoute(req, res, parts, { root, readBody, json }) {
  const projet = parts[1];
  if (!/^[a-z0-9][a-z0-9-]{1,90}$/.test(projet ?? "") || !existsSync(join(root, "projets", `${projet}.json`))) return json(res, 404, { error: "Projet introuvable." });
  const dir = join(root, "projets-rapports", projet);
  if (req.method === "GET" && parts[2] === "rapport") {
    if (!/^[0-9T-]+-[a-z0-9-]+\.md$/.test(parts[3] ?? "") || !existsSync(join(dir, parts[3]))) return json(res, 404, { error: "Rapport introuvable." });
    res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", ...(new URL(req.url, "http://x").searchParams.has("telecharger") ? { "Content-Disposition": `attachment; filename="${parts[3]}"` } : {}) });
    return res.end(await readFile(join(dir, parts[3]), "utf8"));
  }
  if (req.method === "GET") {
    const prix = (await lireJson(join(root, "couts", "prix.json"), {}))[MODEL];
    const actif = enCours.get(projet);
    const j = (await lireJson(join(dir, "_preparations.json"), [])).map((x) => (x.enCours && !(actif && actif.etape === x.etape) ? { etape: x.etape, le: x.le, erreur: "Préparation interrompue (serveur redémarré) : relance-la." } : x)).filter((x) => !x.enCours).map((x) => (x.tokens && prix?.entree != null && prix?.sortie != null ? { ...x, dollars: Math.round(((x.tokens.entree * prix.entree + x.tokens.sortie * prix.sortie) / 1e6) * 100) / 100 } : x));
    return json(res, 200, { enCours: enCours.get(projet) ?? null, derniers: j, etapes: Object.fromEntries(Object.entries(ETAPES).map(([k, v]) => [k, { titre: v.titre, agent: v.agentNom }])) });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Méthode refusée." });
  const b = (await readBody(req).catch(() => ({}))) || {};
  if (!ETAPES[b.etape]) return json(res, 400, { error: "Étape inconnue." });
  if (enCours.has(projet)) return json(res, 409, { error: `Une préparation tourne déjà (${ETAPES[enCours.get(projet).etape].titre}).` });
  enCours.set(projet, { etape: b.etape, depuis: new Date().toISOString() });
  lancer(root, projet, b.etape, b.web === true).catch(() => {});
  return json(res, 202, { ok: true });
}

// ---- Pour le chef de projet IA (coordinateur, 2026-11-27) ----
export const preparationEnCours = (projet) => enCours.has(projet);
// Lance une étape, attend la fin, rend { n, fichier } ou { erreur }.
export async function preparerEtape(root, projet, etape) {
  if (!ETAPES[etape]) return { erreur: "Étape inconnue." };
  if (enCours.has(projet)) return { erreur: "Une préparation tourne déjà sur ce projet." };
  const debut = new Date().toISOString();
  enCours.set(projet, { etape, depuis: debut, par: "coordinateur" });
  await lancer(root, projet, etape, false).catch(() => {});
  const j = await lireJson(join(root, "projets-rapports", projet, "_preparations.json"), []);
  const x = j.find((e) => e.etape === etape && String(e.le) >= debut && !e.enCours);
  if (!x) return { erreur: "Préparation sans résultat enregistré." };
  if (x.erreur) return { erreur: x.erreur };
  // Avis ChatGPT (2026-12-17) : une réponse illisible arrête « Tout préparer ».
  if (x.sansJson) return { erreur: `L'agent « ${ETAPES[etape].titre} » n'a pas rendu de résultat lisible : relance cette étape.`, fichier: x.fichier };
  return { n: x.n ?? 0, fichier: x.fichier };
}
