// Passages de la fiche produit utiles à chaque outil du projet (2026-12-12).
// La fiche transférée est longue (des centaines d'informations, des dizaines de
// pages de rapports) : chaque outil reçoit seulement ce qui le concerne, dans la
// place qui lui reste. Sans appel IA, sans dépendance du navigateur ni du serveur.
//
// Règles : ce sont des observations sur des concurrents ou des avis d'agents, avec
// leur sujet ; jamais des preuves de ton produit. Ce qui parle d'un AUTRE produit
// étudié (puis écarté) n'est pas donné aux IA. Rien n'est coupé au milieu.

const sansAccent = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const MOTS_VIDES = new Set(["claude", "validation", "recherche", "fiche", "produit", "avec", "type", "modele", "pour", "sans", "plus", "dans"]);
const motsDe = (t) => sansAccent(t).split(/[^a-z0-9]+/).filter((m) => m.length > 3 && !MOTS_VIDES.has(m));

// « claude-validation-pillow-speaker-radoxtech » dans la fiche du bandeau de sommeil :
// rapport sur un autre produit. Retourne ce produit, ou "" si le rapport est sur le bon.
export function autreProduit(nomRapport, produit = {}) {
  const m = /claude[-_ ·]+validation[-_ ]+(.+?)(?:\.md)?$/i.exec(String(nomRapport ?? ""));
  if (!m) return "";
  const mots = motsDe(m[1]);
  if (!mots.length) return "";
  const ici = sansAccent(`${produit.nom ?? ""} ${produit.boutique ?? ""} ${produit.lien ?? ""}`);
  return mots.some((x) => ici.includes(x)) ? "" : m[1].replace(/[-_]+/g, " ").trim();
}

// Une information classée de la fiche, avec son sujet (de quel produit ou boutique elle parle).
export function infoTransferee(i, produit = {}) {
  const c = (v, n) => String(v ?? "").slice(0, n);
  const docs = (i.sources ?? []).map((s) => ({ doc: c(s.doc, 200), titre: c(s.titre, 120), le: s.le || null })).slice(0, 4);
  const autres = docs.map((s) => autreProduit(s.doc.split("/").pop(), produit));
  const entite = c(i.entite, 80);
  const generique = !entite || /^produit [ée]tudi[ée]$/i.test(entite);
  const horsSujet = autres.length > 0 && autres.every(Boolean) && (generique || motsDe(entite).some((m) => sansAccent(autres.join(" ")).includes(m)));
  return {
    rubrique: c(i.rubrique, 60),
    sous: c(i.sous, 60),
    texte: c(i.texte, 700),
    nature: c(i.nature, 20),
    origine: c(i.origine, 40),
    sujet: horsSujet ? autres[0] : generique ? "" : entite,
    ...(horsSujet ? { autreProduit: true } : {}),
    docs,
    // La phrase d'origine et la réserve sur un chiffre partent avec l'information (2026-12-20).
    ...(i.chiffreAVerifier ? { aVerifier: true } : {}),
    ...(i.sources?.[0]?.extraits?.[0] ? { extrait: c(i.sources[0].extraits[0].replace(/^#\d+ /, ""), 300) } : {}),
    ...(i.id ? { iid: c(i.id, 60) } : {}),
  };
}
// Plusieurs fiches dans le projet : leurs informations ensemble, celles des autres fiches
// avec le nom de leur produit (la principale garde le résumé, les chiffres et les notes).
function avecAutresFiches(d) {
  if (!d?.autres?.length) return d;
  const de = (cle, fn) => [...(d[cle] ?? []), ...d.autres.flatMap((y) => (y[cle] ?? []).map((i) => fn(i, y.produit?.nom ?? "autre fiche")))];
  return { ...d, infosFiche: de("infosFiche", (i, nom) => ({ ...i, sujet: i.sujet || nom })), variantes: de("variantes", (v, nom) => ({ ...v, nom: `${v.nom} (fiche ${nom})` })) };
}

const CLIENTS = ["Frustrations", "Verbatims clients", "Avis rapportés", "Objections", "Résultat recherché"];
const PRUDENCE = ["Affirmations à éviter", "Conformité (Meta, Canada/US)"];
// Sous-rubriques lues par chaque outil, les plus utiles d'abord.
export const BESOINS = {
  produit: ["Fonctionnement", "Caractéristiques", "Limites et compatibilité", "Conditions", "Infos manquantes", "Vraies variantes", ...CLIENTS],
  recherche: [...CLIENTS, "Avatars", "Concurrents directs", "Substituts", "Demande et tendance", "Pays", "Angles proposés"],
  offre: ["Offre proposée et bundle", "Offres observées", "Prix conseillé", "Prix observés", "Marge et coûts", "CPA et AOV", "Accessoires et consommables", "Livraison, retours, SAV", "Fournisseur et coût", "Conditions"],
  mecanisme: ["Fonctionnement", "Caractéristiques", "Limites et compatibilité", "Frustrations", "Substituts", ...PRUDENCE, "Risques"],
  message: ["Positionnement", ...CLIENTS, "Angles proposés", "Concurrents directs", ...PRUDENCE, "Angles à éviter"],
  angles: ["Angles proposés", "Angles à éviter", "Angles observés (pubs)", ...CLIENTS, ...PRUDENCE],
  brief: ["Structure de page / funnel", "Première pub", "Plan de lancement", "Angles proposés", "Positionnement", "Conditions", "KPI et règles d'arrêt"],
  pub: ["Première pub", "Angles proposés", "Angles observés (pubs)", "Angles à éviter", "Prompts prêts", "Frustrations", "Objections", ...PRUDENCE],
  marque: ["Positionnement", "Concurrents directs", "Résultat recherché", "Frustrations"],
  page: [...CLIENTS, "Positionnement", "Structure de page / funnel", "Angles proposés", "Angles à éviter", ...PRUDENCE],
  general: ["Conditions", "Infos manquantes", "Risques", "Positionnement", "Frustrations", "Prix observés", "Concurrents directs", ...PRUDENCE],
};
const OFFRES = new Set(["offre", "produit", "general"]);
const REGLE = "Recherche sur des concurrents et avis d'agents, pas des faits sur le produit de l'utilisateur : les caractéristiques sont celles du produit repéré, à confirmer chez le fournisseur. À utiliser pour comprendre le marché et le client ; ne jamais les écrire comme preuves, chiffres ou promesses du produit.";

// Version courte et choisie de la fiche pour un outil. `place` : caractères au plus.
// `sansAvatars` : la liste du projet est décidée, celle de la recherche ne revient pas.
export function passagesPourOutil(dossier, outil = "general", place = 6000, { sansAvatars = false } = {}) {
  if (!dossier || !(dossier.version >= 2)) return undefined;
  const d = avecAutresFiches(dossier);
  const voulu = (BESOINS[outil] ?? BESOINS.general).filter((s) => !(sansAvatars && s === "Avatars"));
  const out = { regle: REGLE };
  const taille = () => JSON.stringify(out, null, 1).length;
  const essaie = (cle, valeur) => {
    if (valeur == null || valeur === "" || (Array.isArray(valeur) && !valeur.length)) return;
    out[cle] = valeur;
    if (taille() > place) delete out[cle];
  };
  const r = d.resume;
  const notes = d.infos?.find((i) => i.cle === "notes")?.valeur;
  essaie("produitRepere", r ? { ...(r.valide === false ? { statut: "proposé par l'IA, pas encore validé par l'utilisateur" } : {}), description: r.produit || undefined, usage: r.usage || undefined, caracteristiques: r.caracteristiques?.length ? r.caracteristiques : undefined, avatars: r.avatars?.length && !sansAvatars ? r.avatars.map((a) => `${a.nom}${a.detail ? ` : ${a.detail}` : ""}`) : undefined } : undefined);
  if (notes) essaie("notesDeLUtilisateur", String(notes).slice(0, 900));
  essaie("concurrents", (r?.concurrents ?? []).map((c) => c.nom).filter(Boolean));
  if (OFFRES.has(outil)) essaie("offresCitees", (d.variantes ?? []).filter((v) => v.type === "offre").slice(0, 8).map((v) => `${v.nom}${v.notes ? ` : ${v.notes}` : ""}`));
  // À tour de rôle dans les sous-rubriques : aucune ne prend toute la place.
  const piles = voulu.map((s) => (d.infosFiche ?? []).filter((i) => i.sous === s && !i.autreProduit)).filter((l) => l.length);
  const pris = new Map();
  let reste = place - taille() - 40;
  let n = 0;
  for (let tour = 0; piles.some((l) => l.length > tour); tour++) {
    for (const l of piles) {
      const i = l[tour];
      if (!i) continue;
      const ligne = `${i.texte}${i.sujet ? ` (sur : ${i.sujet})` : ""} [${i.nature || "relevé"}${i.docs?.[0]?.le ? `, ${String(i.docs[0].le).slice(0, 10)}` : ""}${i.aVerifier ? ", chiffre à vérifier" : ""}]`;
      const cout = JSON.stringify(ligne).length + 6 + (pris.has(i.sous) ? 0 : i.sous.length + 14);
      if (cout > reste) continue;
      reste -= cout;
      n++;
      pris.set(i.sous, [...(pris.get(i.sous) ?? []), ligne]);
    }
  }
  if (n) out.informations = Object.fromEntries(pris);
  return Object.keys(out).length > 1 ? out : undefined;
}

// Rapports complets (recherche client, mécanisme, pubs) : sections utiles d'abord,
// de TOUS les rapports, au lieu de couper la pile au milieu du troisième.
const THEMES = {
  recherche: /client|probl|frustrat|avis|objection|angle|public|avatar|persona|mots|verbatim|levier|script|accroche|douleur|desir|niche|segment/,
  mecanisme: /produit|mecanis|caracter|fonctionn|qualit|confort|probl|condition|levier|limite|risque|promesse|manquant/,
  pubs: /pub|script|levier|accroche|angle|copier|hook|creati/,
};
export function choisirSections(rapports, theme, budget = 60000) {
  const re = THEMES[theme] ?? THEMES.recherche;
  const sections = [];
  rapports.forEach((r, ri) => {
    const blocs = String(r.texte ?? "").split(/\n(?=#{1,3} )/);
    let parentUtile = false;
    blocs.forEach((b, bi) => {
      const titre = sansAccent(b.split("\n")[0]);
      if (/^#{1,3} .*(sources|liens des pubs)/.test(titre)) return;
      const niveau = /^(#{1,3}) /.exec(b)?.[1].length ?? 0;
      if (niveau && niveau < 3) parentUtile = re.test(titre);
      const utile = bi === 0 || re.test(titre) || (niveau === 3 && parentUtile);
      sections.push({ ri, bi, b: b.trim(), rang: (r.autre ? 2 : 0) + (utile ? 0 : 1) });
    });
  });
  // À tour de rôle entre les rapports, par rang d'utilité : chacun est représenté.
  const ordre = [...sections].sort((a, b) => a.rang - b.rang || a.bi - b.bi || a.ri - b.ri);
  const gardees = new Set();
  let total = rapports.length * 160;
  for (const s of ordre) {
    if (!s.b || total + s.b.length + 2 > budget) continue;
    total += s.b.length + 2;
    gardees.add(s);
  }
  return rapports
    .map((r, ri) => {
      const l = sections.filter((s) => s.ri === ri);
      const g = l.filter((s) => gardees.has(s));
      if (!g.length) return "";
      const omis = l.length - g.length;
      return `===== Rapport ${String(r.agent ?? "").slice(0, 60)} (${String(r.le ?? "").slice(0, 10)})${r.autre ? ` — AUTRE PRODUIT : ${r.autre.slice(0, 40)}` : ""}${omis ? ` — ${omis} section(s) moins utile(s) omise(s)` : ""} =====\n${g.map((s) => s.b).join("\n\n")}`;
    })
    .filter(Boolean)
    .join("\n\n");
}
