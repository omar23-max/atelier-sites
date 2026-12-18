// Dossier produit et transfert pré-rempli (refonte des projets, lot 1, 2026-12-03).
// Sans réseau, sans donnée réelle, sans appel IA.
//   node scripts/tests/dossier-produit.mjs
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { lireTeemdrop, lirePrix, paysDuMarche, dossierDepuisFiche, preRemplissage, appliquerTransfert, ceQuilManque, dossierPourContexte } = await import(pathToFileURL(join(root, "src/engine/dossier-produit.js")).href);
const { contexteProjet } = await import(pathToFileURL(join(root, "src/engine/contexte-projet.js")).href);

let ok = 0, ko = 0;
const check = (n, attendu, obtenu) => {
  const bon = JSON.stringify(attendu) === JSON.stringify(obtenu);
  bon ? ok++ : ko++;
  console.log(`${bon ? "✓" : "✗"} ${n}${bon ? "" : ` — attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(obtenu)}`}`);
};

check("Teemdrop lu", { article: "Oreiller zz", coutUnite: 3.84, coutLivre: 14.91, marge: 57 }, lireTeemdrop("Oreiller zz : 3.84 $ l'unité, 14.91 $ livré aux États-Unis, marge 57 %"));
check("Prix lu ($ seul : devise inconnue)", { montant: 34.95, devise: null, texte: "$34.95" }, lirePrix("$34.95"));
check("Prix à milliers (US)", [1299.95, "USD"], [lirePrix("1,299.95 USD").montant, lirePrix("1,299.95 USD").devise]);
check("Prix à milliers (FR)", 1299.95, lirePrix("1 299,95 €").montant);
check("Prix lu (€ virgule)", 39.9, lirePrix("39,90 €").montant);
check("Marché → pays", ["Canada", "États-Unis"], paysDuMarche("CA+US"));

const x = {
  id: "s-zz1", nom: "Oreiller zz", lien: "https://concurrent.example/p", boutique: "concurrent.example", prix: "$34.95", verdict: "à valider", score: 4.7,
  teemdrop: "https://fournisseur.example/item", teemdropInfo: "Oreiller zz : 3.84 $ l'unité, 14.91 $ livré aux États-Unis, marge 57 %",
  mesures: [["Prix", "$34.95"], ["Teemdrop", "Oreiller zz : 3.84 $ l'unité, 14.91 $ livré, marge 57 %"], ["Ventes estimées (30 j)", "$360K"], ["Pubs actives", "118"]],
  notes: "", sources: [{ titre: "Page", url: "https://concurrent.example/p" }], source: { type: "grille", agent: "Mes produits", candidat: "m-zz1" }, le: "2026-12-02T10:00:00Z",
};
const c = { id: "m-zz1", analyses: [{ agent: "Product Validator", verdict: "écarté", score: 4.2, resume: "Preuves faibles.", le: "2026-12-03T18:00:00Z", marche: "CA+US" }], ajouts: [{ rubrique: "Marché", texte: "Tendance +64 % sur 24 mois.", source: "WH", agent: "Niche Analyser", le: "2026-11-25T10:00:00Z" }] };
const d = dossierDepuisFiche({ sauvegarde: x, candidat: c, validation: { marche: "CA+US" } });

check("Tout arrive à l'état « relevé », jamais « validé »", true, d.infos.every((i) => i.etat === "relevé"));
check("Coût fournisseur rangé", 3.84, d.infos.find((i) => i.cle === "coutFournisseur").valeur);
check("Prix vu = observation (pas une décision)", "observation", d.infos.find((i) => i.cle === "prixVu").nature);
check("Prix et Teemdrop des mesures pas en double", 2, d.infos.filter((i) => i.cle === "chiffre").length);
check("Avis d'agent repris (perdu avant)", ["Product Validator", "écarté", 4.2], [d.verdicts[0].agent, d.verdicts[0].verdict, d.verdicts[0].score]);

const pr = preRemplissage(d, {});
check("Cases vides pré-remplies sans IA", ["lien", "sites", "pays", "collecteAutres"], pr.rempli);
check("Lien = fournisseur, pas le concurrent", "https://fournisseur.example/item", pr.patch.lien);
check("Concurrent dans « Concurrents »", "https://concurrent.example/p", pr.patch.sites);
check("Avis d'agent dans la recherche, marqué suggestion", true, /Product Validator : écarté \(4\.2\/10\).*\[suggestion\]/.test(pr.patch.collecteAutres));

// Transfert appliqué deux fois : aucun doublon.
const pj = { id: "zz-p", fondations: { reponses: { role: "Ma phrase à moi" } } };
const b1 = appliquerTransfert(pj, d, { sauvegarde: x, le: "2026-12-03T00:00:00Z" });
const autres1 = pj.fondations.reponses.collecteAutres;
const b2 = appliquerTransfert(pj, d, { sauvegarde: x, le: "2026-12-03T00:01:00Z" });
check("Réponse existante jamais touchée", "Ma phrase à moi", pj.fondations.reponses.role);
check("Relancer : rien de nouveau", [[], []], [b2.rempli, b2.complete]);
check("Relancer : recherche pas recopiée", autres1, pj.fondations.reponses.collecteAutres);
check("Bilan gardé (2 transferts)", 2, pj.dossier.transferts.length);
check("Aucun prix de vente créé", undefined, pj.offreFiche);

// Ce que l'utilisateur a effacé ou corrigé n'est jamais remis.
pj.fondations.reponses.sites = "";
pj.fondations.reponses.lien = "https://mon-fournisseur.example";
const b3 = appliquerTransfert(pj, d, { sauvegarde: x });
check("Lien effacé/corrigé pas remis", ["", "https://mon-fournisseur.example", []], [pj.fondations.reponses.sites, pj.fondations.reponses.lien, b3.rempli]);

// Champ vidé par toi : une autre fiche (autre lien) ne le remplit pas non plus.
const dB = dossierDepuisFiche({ sauvegarde: { ...x, id: "s-zz2", teemdrop: "https://autre-fournisseur.example" }, candidat: c });
pj.fondations.reponses.lien = "";
appliquerTransfert(pj, dB, { sauvegarde: x });
check("Champ vidé jamais rempli par une autre fiche", "", pj.fondations.reponses.lien);
check("Pack sans prix : le prix manque toujours", true, ceQuilManque({ offreFiche: { packs: [{ nom: "Solo" }] } }).trous.some((t) => t.cle === "prix"));

// Lien déjà rempli AVANT tout transfert, différent du fournisseur : conflit signalé, rien changé.
const pj2 = { fondations: { reponses: { lien: "https://autre.example" } } };
const b4 = appliquerTransfert(pj2, d, { sauvegarde: x });
check("Conflit de lien signalé, pas tranché", ["https://autre.example", "lien"], [pj2.fondations.reponses.lien, b4.conflits[0]?.cle]);

// Deux coûts fournisseur différents dans la fiche : conflit.
const x2 = { ...x, mesures: [["Teemdrop", "Oreiller : 4.10 $ l'unité, 15 $ livré, marge 50 %"]] };
const b5 = appliquerTransfert({ fondations: { reponses: {} } }, dossierDepuisFiche({ sauvegarde: x2, candidat: c }), { sauvegarde: x2 });
check("Deux coûts fournisseur → conflit", "coutFournisseur", b5.conflits.find((k) => k.cle === "coutFournisseur")?.cle);

// Ancien projet : proposition en attente déjà rangée par le transfert → « ajoutée », annulable.
const pj3 = { fondations: { reponses: { brouillonsAgents: [
  { id: "b1", champ: "collecteAutres", texte: "Marché : Tendance +64 % sur 24 mois.", statut: "proposé", origine: { type: "cellule", candidat: "m-zz1" } },
  { id: "b2", champ: "role", texte: "Proposition IA", statut: "proposé", origine: { type: "preparer" } },
] } } };
const b6 = appliquerTransfert(pj3, d, { sauvegarde: x });
const [p1, p2] = pj3.fondations.reponses.brouillonsAgents;
check("Doublon en attente signalé, jamais accepté à ta place", ["proposé", true, "proposé", undefined], [p1.statut, p1.dejaDansRecherche, p2.statut, p2.dejaDansRecherche]);
check("Bilan : 1 proposition rangée", 1, b6.rangees);

// Ce qu'il manque : vrais trous, repères de prix sans décider à ta place.
const m = ceQuilManque(pj);
check("Trous obligatoires du client (Clients & preuves)", ["douleur", "qui"], m.trous.filter((t) => t.etape === 1 && t.niveau === "obligatoire").map((t) => t.cle));
const prix = m.trous.find((t) => t.cle === "prix");
check("Prix à décider, avec repères", [true, true], [/prix vu chez le concurrent : \$34\.95/.test(prix.repere), /coût livré : 14\.91/.test(prix.repere)]);
check("[MANQUE] compte comme un trou", true, ceQuilManque({ fondations: { reponses: { role: "[MANQUE]" } } }).trous.some((t) => t.cle === "role"));

// Contexte des agents : le dossier entier, avec sa règle.
const ctx = contexteProjet(pj);
check("Contexte : dossier produit présent", true, Boolean(ctx.data.dossierProduit));
check("Contexte : coût fournisseur visible", true, ctx.data.dossierProduit.infos.some((t) => t.startsWith("Coût fournisseur") && t.includes("3.84")));
check("Contexte : règle « pas ton prix »", true, /PAS le prix de vente/.test(ctx.data.dossierProduit.regle));
check("Contexte sans dossier : rien", undefined, dossierPourContexte(null));

// Correctif 2026-12-03 : la cible client reste dans le contexte quand c'est trop long.
const long = (n) => "mot ".repeat(n);
const gros = { nom: "Essai", fondations: { reponses: { qui: "Mères de 30 à 45 ans " + long(300), usage: long(300), douleur: long(300), videosConcurrents: Array.from({ length: 12 }, (_, i) => ({ nom: `v${i}`, analyse: long(400) })) } } };
const c1 = contexteProjet(gros, { limite: 1500 });
check("Contexte trop long : recherche retirée d'abord", true, c1.retirees.includes("recherche"));
check("Contexte trop long : cible client gardée, raccourcie", [true, true], [Boolean(c1.data.client?.qui?.startsWith("Mères de 30 à 45 ans")), c1.data.client.qui.length <= 250]);
check("Contexte trop long : signalé comme raccourci", true, /raccourcies faute de place : client/.test(c1.texte));
const c2 = contexteProjet(gros);
check("Contexte qui tient : client entier", [false, 0], [c2.data.client.qui.length <= 250, c2.reduites.length]);

// ---- Lot 1 du 2026-12-12 : envoi complet et lecture par outil ----
const { autreProduit, infoTransferee, passagesPourOutil, choisirSections } = await import(pathToFileURL(join(root, "src/engine/passages-fiche.js")).href);
const { nonValides } = await import(pathToFileURL(join(root, "src/engine/remplissage-auto.js")).href);
const dv = dossierDepuisFiche({ sauvegarde: { ...x, nom: "Bandeau zz", prix: "39 à 49 $ visés", resume: { produit: "Un bandeau", caracteristiques: ["15 heures"], concurrents: [{ nom: "Autre", site: "autre.example" }] } }, candidat: { ...c, variantes: [{ nom: "Pack couple", type: "offre" }] } });
check("Prix visé ≠ prix vu", [undefined, 39, 49, "suggestion"], [dv.infos.find((i) => i.cle === "prixVu"), dv.infos.find((i) => i.cle === "prixVise").valeur.montant, dv.infos.find((i) => i.cle === "prixVise").valeur.montantMax, dv.infos.find((i) => i.cle === "prixVise").nature]);
check("Catégorie et résumé gardés", ["offre", ["15 heures"]], [dv.variantes[0].type, dv.resume.caracteristiques]);
check("Site du concurrent ajouté", "https://concurrent.example/p\nhttps://autre.example", preRemplissage(dv, {}).patch.sites);
check("Rapport sur un autre produit reconnu", ["pillow speaker", "", ""], [autreProduit("2026-claude-validation-pillow-speaker.md", { nom: "Bandeau zz" }), autreProduit("2026-claude-validation-bandeau-enfants.md", { nom: "Bandeau zz" }), autreProduit("2026-niche-analyser.md", { nom: "Bandeau zz" })]);
const info = (texte, sous, doc) => infoTransferee({ rubrique: "R", sous, texte, nature: "observation", entite: "produit étudié", sources: [{ doc }] }, { nom: "Bandeau zz" });
dv.infosFiche = [info("Bon prix", "Prix observés", "rapport:m/2026-niche-analyser.md"), info("Mauvais produit", "Prix observés", "rapport:s/2026-claude-validation-pillow-speaker.md"), info("Mal aux oreilles", "Frustrations", "rapport:m/2026-niche-analyser.md")];
const po = JSON.stringify(passagesPourOutil(dv, "offre"));
check("Offre : prix oui, autre produit non, frustrations non", [true, false, false], [po.includes("Bon prix"), po.includes("Mauvais produit"), po.includes("Mal aux oreilles")]);
check("Ancien dossier : rien ne change", undefined, passagesPourOutil({ ...dv, version: 1 }, "offre"));
check("Place respectée", true, JSON.stringify(passagesPourOutil({ ...dv, infosFiche: Array.from({ length: 200 }, (_, i) => info(`Prix ${i} ${long(20)}`, "Prix observés", "rapport:m/a.md")) }, "offre", 3000), null, 1).length <= 3000);
const sec = choisirSections([{ agent: "A", le: "", texte: `# T\n\n## Sources\nzz\n\n## Clients\n${long(50)}` }, { agent: "B", le: "", texte: `# T2\n\n## Divers\n${long(400)}\n\n## Objections\nOK` }], "recherche", 1000);
check("Sections utiles des deux rapports, sources et divers omis", [true, true, false, false], [sec.includes("## Clients"), sec.includes("## Objections"), sec.includes("## Sources"), sec.includes("## Divers")]);
const pjv = { offre: { prix: "49 $" }, fondations: { reponses: { qui: "Dormeurs", douleur: "corrigé par moi", brouillonsAgents: [{ champ: "qui", statut: "prérempli", ajoute: "Dormeurs" }, { champ: "douleur", statut: "prérempli", ajoute: "Texte IA" }, { champ: "offre.prix", statut: "accepté", ajoute: "49 $" }] } } };
check("Non validé : retouché = toujours à valider (2026-12-17)", ["qui", "douleur"], nonValides(pjv));
check("Contexte : signalé à l'IA", true, contexteProjet(pjv).data.aVerifier[0].includes("qui"));

// ---- Lot 2 du 2026-12-12 : le projet suit sa fiche ----
const { comparerFiche, casesDeLaFiche, regrouper, pourEcran, rafraichirBloc, phraseAjouts } = await import(pathToFileURL(join(root, "src/engine/suivi-fiche.js")).href);
const { appliquerTransfert: appl, changerPrincipale, blocRecherche: blocR } = await import(pathToFileURL(join(root, "src/engine/dossier-produit.js")).href);
const copie = (o) => JSON.parse(JSON.stringify(o));
const f1 = { ...copie(dv), infosFiche: [info("A", "Prix observés", "rapport:m/a.md"), info("B", "Frustrations", "rapport:m/a.md")], anglesPubs: [{ cle: "1", angle: "x" }], pubsReleves: [{ mode: "boutique", domaine: "a", motCle: "", pubs: [{ cle: "1", titre: "P1" }] }] };
const pj1 = { fondations: { reponses: {} } };
appl(pj1, copie(f1), { le: "2026-12-12T00:00:00Z" });
const cmp0 = comparerFiche(pj1.dossier, copie(f1));
check("Fiche inchangée : rien à ajouter, rien à demander", ["", 0], [phraseAjouts(cmp0.ajouts), cmp0.elements.length]);
check("Fiche inchangée : aucune case à remplir", 0, casesDeLaFiche(copie(f1), pj1.fondations.reponses, pj1.dossier.deposes).length);
const f2 = copie(f1);
f2.infosFiche = [{ ...f2.infosFiche[0], rubrique: "Reclassée" }, info("C", "Objections", "rapport:m/a.md")];
f2.infos.find((i) => i.cle === "prixVise").valeur = { montant: 59, texte: "59 $ visés" };
f2.verdicts.push({ agent: "Nouvel agent", verdict: "GO", score: 8, resume: "", le: "2026-12-13", marche: null });
f2.resume.concurrents.push({ nom: "Neuf", site: "neuf.example" });
const cmp2 = comparerFiche(pj1.dossier, f2, { retirees: new Set(["1"]) });
check("Ajouts pris tout seuls", [1, 1], [cmp2.ajouts.infosFiche, cmp2.ajouts.verdicts]);
check("Reclassement suivi sans demander", "Reclassée", cmp2.fusion.infosFiche[0].rubrique);
check("Rien de retiré ni changé sans accord", [3, "39 à 49 $ visés", 1], [cmp2.fusion.infosFiche.length, cmp2.fusion.infos.find((i) => i.cle === "prixVise").valeur.texte, cmp2.fusion.pubsReleves[0].pubs.length]);
const g2 = regrouper(cmp2.elements);
check("Points à décider", ["infos", "infosFiche", "pubs", "resume"], g2.map((g) => g.cat).sort());
check("Écran : avant et après", ["39 à 49 $ visés", "59 $ visés"], [pourEcran(g2.find((g) => g.cat === "infos")).avant, pourEcran(g2.find((g) => g.cat === "infos")).apres]);
Object.assign(pj1.dossier, cmp2.fusion);
for (const g of g2) if (g.cat !== "infosFiche") for (const e of g.elements) e.appliquer(pj1.dossier, pj1.fondations.reponses, pj1);
pj1.dossier.ignores = g2.find((g) => g.cat === "infosFiche").elements.map((e) => e.sig);
check("Accepté : pris dans le projet", ["59 $ visés", 0], [pj1.dossier.infos.find((i) => i.cle === "prixVise").valeur.texte, pj1.dossier.pubsReleves[0].pubs.length]);
check("Gardé comme avant : on n'en reparle plus", 0, comparerFiche(pj1.dossier, copie(f2), { retirees: new Set(["1"]) }).elements.length);
const f3 = copie(f2);
f3.infos.find((i) => i.cle === "prixVise").valeur = { montant: 69, texte: "69 $ visés" };
check("Nouveau changement : on redemande", 1, comparerFiche(pj1.dossier, f3).elements.filter((e) => e.cat === "infos").length);
check("Lecture incomplète : aucun retrait signalé", 0, comparerFiche(pj1.dossier, { ...copie(f2), infosFiche: [], verdicts: [] }, { complet: false }).elements.length);
const cases2 = casesDeLaFiche(f2, pj1.fondations.reponses, pj1.dossier.deposes);
check("Nouveau concurrent : case proposée", ["https://neuf.example"], cases2.map((e) => e.apres));
cases2[0].appliquer(pj1.dossier, pj1.fondations.reponses, pj1);
check("Case acceptée une seule fois", [true, 0], [pj1.fondations.reponses.sites.endsWith("neuf.example"), casesDeLaFiche(f2, pj1.fondations.reponses, pj1.dossier.deposes).length]);
check("Bloc « Autres » remis à jour", [true, true], [rafraichirBloc(pj1.dossier, pj1.fondations.reponses), pj1.fondations.reponses.collecteAutres.includes("59 $ visés")]);
pj1.fondations.reponses.collecteAutres += " ma retouche";
pj1.fondations.reponses.collecteAutres = pj1.fondations.reponses.collecteAutres.replace("59 $", "60 $");
pj1.dossier.infos.find((i) => i.cle === "prixVise").valeur = { montant: 69, texte: "69 $ visés" };
check("Bloc retouché : laissé tel quel", [false, true], [rafraichirBloc(pj1.dossier, pj1.fondations.reponses), pj1.fondations.reponses.collecteAutres.includes("60 $")]);
const autreF = dossierDepuisFiche({ sauvegarde: { ...x, id: "s-autre", nom: "Coffret" }, candidat: null });
appl(pj1, { ...autreF, infosFiche: [info("Du coffret", "Frustrations", "rapport:m/a.md")] });
check("Deuxième fiche : n'écrase pas la première", ["Bandeau zz", ["Coffret"]], [pj1.dossier.produit.nom, pj1.dossier.autres.map((y) => y.produit.nom)]);
check("Deuxième fiche : lue par les outils avec son nom", true, JSON.stringify(passagesPourOutil(pj1.dossier, "message")).includes("Du coffret (sur : Coffret)"));
appl(pj1, { ...autreF, infosFiche: [] });
check("Renvoyée : pas de doublon", 1, pj1.dossier.autres.length);
const ech = changerPrincipale(pj1.dossier, "s-autre");
check("Fiche principale échangée, bilans gardés", ["Coffret", ["Bandeau zz"], pj1.dossier.transferts.length], [ech.produit.nom, ech.autres.map((y) => y.produit.nom), ech.transferts.length]);
check("Contexte : aucune copie en double des deux fiches", false, JSON.stringify(contexteProjet({ ...pj1, fondations: { reponses: { collecteAutres: `${blocR(pj1.dossier)}\n\n${blocR(pj1.dossier.autres[0])}` } } }).data.recherche ?? {}).includes("relevés du"));

console.log(`\n${ok} / ${ok + ko} vérifications réussies`);
process.exit(ko ? 1 : 0);
