// Remplissage automatique des Fondations (refonte des projets, 2026-12-03).
// Sans réseau, sans appel IA.   node scripts/tests/remplissage-auto.mjs
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { remplirAuto, aValider, validerSelection, pretPourProjet } = await import(pathToFileURL(join(root, "src/engine/remplissage-auto.js")).href);

let ok = 0, ko = 0;
const check = (n, attendu, obtenu) => {
  const bon = JSON.stringify(attendu) === JSON.stringify(obtenu);
  bon ? ok++ : ko++;
  console.log(`${bon ? "✓" : "✗"} ${n}${bon ? "" : ` — attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(obtenu)}`}`);
};
const P = (id, champ, texte, extra = {}) => ({ id, champ, texte, statut: "proposé", source: "Est", origine: { type: "preparer", etape: "x" }, ...extra });

const pj = {
  offre: {},
  fondations: {
    reponses: {
      usage: "Ma phrase à moi",
      brouillonsAgents: [
        P("r1", "role", "Option A du rôle"),
        P("r2", "role", "Option B du rôle"),
        P("u1", "usage", "Usage proposé"),
        P("q1", "qui", "[MANQUE] client non connu"),
        P("d1", "resultats.douleurs", "Douleur 1"),
        P("d2", "resultats.douleurs", "Douleur 2"),
        P("d3", "resultats.douleurs", "Douleur 1"),
        P("m1", "message.promesse", "Promesse 1"),
        P("m2", "message.promesse", "Promesse 2"),
        P("o1", "message.objection", "C'est cher → Moins qu'un an de crèmes"),
        P("b1", "brief.typePage", "advertorial (pré-vente)"),
        P("b2", "brief.trafic", "inconnu"),
        P("f1", "offreFiche", "Fiche", { valeur: { devise: "CAD", packs: [{ nom: "Solo", quantite: 1, prix: 39 }] } }),
        { id: "g1", champ: "role", texte: "De la grille", statut: "proposé", origine: { type: "cellule" } },
      ],
    },
  },
};
const r = remplirAuto(pj, { le: "2026-12-03T00:00:00Z" });
const rep = pj.fondations.reponses;
const B = (id) => rep.brouillonsAgents.find((b) => b.id === id);
check("Case vide : meilleure option écrite", "Option A du rôle", rep.role);
check("État « prérempli », pas « accepté »", ["prérempli", true], [B("r1").statut, B("r1").auto]);
check("Autre option gardée en alternative", "proposé", B("r2").statut);
check("Case déjà écrite jamais remplacée", ["Ma phrase à moi", "proposé"], [rep.usage, B("u1").statut]);
check("[MANQUE] gardé tel quel (rien d'inventé)", "[MANQUE] client non connu", rep.qui);
check("Liste : options sans doublon", ["Douleur 1", "Douleur 2"], pj.fondations.resultats.douleurs);
check("Promesse + variantes", ["Promesse 1", ["Promesse 2"]], [pj.fondations.message.promesse, pj.fondations.message.variantes]);
check("Objection découpée", { objection: "C'est cher", reponse: "Moins qu'un an de crèmes" }, pj.fondations.message.objections[0]);
check("Brief : valeur permise", "advertorial", pj.fondations.brief.typePage);
check("Brief : valeur inconnue refusée", [undefined, "proposé"], [pj.fondations.brief.trafic, B("b2").statut]);
check("Fiche d'offre posée si vide", 39, pj.offreFiche.packs[0].prix);
check("Infos de la grille pas touchées", "proposé", B("g1").statut);
check("Mécanisme jamais choisi", undefined, pj.fondations.mecanismeChoisi);
check("Bilan : champs remplis", ["role", "qui", "resultats.douleurs", "message.promesse", "message.objection", "brief.typePage", "offreFiche"], r.rempli);

// Deuxième passage : rien ne bouge (idempotent).
const avant = JSON.stringify(pj);
remplirAuto(pj);
check("Relancer : rien de changé", avant, JSON.stringify(pj));

// Validation explicite : seules les cases cochées deviennent « acceptées ».
check("À valider", 9, aValider(rep.brouillonsAgents).length);
const l2 = validerSelection(rep.brouillonsAgents, ["r1"], "2026-12-03T01:00:00Z");
check("Sélection validée seule", ["accepté", "prérempli"], [l2.find((b) => b.id === "r1").statut, l2.find((b) => b.id === "q1").statut]);

// Prêt pour un projet ?
const p1 = pretPourProjet({ teemdropInfo: "x : 3 $ l'unité", prix: "$30", recherche: "x".repeat(500) }, { analyses: [{ verdict: "GO" }], collages: [{}] });
check("Fiche complète : prête", [true, 0], [p1.pret, p1.manque]);
const p2 = pretPourProjet({ nom: "QSHIELD" }, { analyses: [] });
check("Fiche pauvre : manques listés", [false, ["cout", "prix", "agents", "clients", "recherche"]], [p2.pret, p2.points.filter((x) => !x.ok).map((x) => x.cle)]);
check("Avis Amazon/Reddit : à coller soi-même", true, /refusent l'IA/.test(p2.points.find((x) => x.cle === "clients").texte));

console.log(`\n${ok} / ${ok + ko} vérifications réussies`);
process.exit(ko ? 1 : 0);
