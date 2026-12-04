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
check("Trous obligatoires du produit", ["douleur", "qui"], m.trous.filter((t) => t.etape === 0 && t.niveau === "obligatoire").map((t) => t.cle));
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

console.log(`\n${ok} / ${ok + ko} vérifications réussies`);
process.exit(ko ? 1 : 0);
