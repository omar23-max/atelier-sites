import test from "node:test";
import assert from "node:assert/strict";
import { passagesDecision, derniersAvis, titreDecision } from "../../src/catalogue/passages-decision.js";

test("recopie mot pour mot, sans le verdict ni les titres d'analyse", () => {
  const p = passagesDecision("# Analyse complète avant lancement\nintro\n## Conditions avant lancement\n### 1. Tester\nCommander 5 unités.\n## Red flags\n- Copie facile\n## Données manquantes\nVentes US.\n## Verdict sous conditions\nGO");
  assert.deepEqual(p, { conditions: ["### 1. Tester\nCommander 5 unités."], alertes: ["- Copie facile"], inconnues: ["Ventes US."] });
});
test("titre vide suivi de titres numérotés de même niveau", () => {
  assert.deepEqual(passagesDecision("# Conditions obligatoires\n# 1. Tester\nA\n# 2. Prix\nB\n# Suite\nC").conditions, ["# 1. Tester\nA\n# 2. Prix\nB"]);
});
test("un texte sans ces rubriques ne donne rien", () => {
  assert.deepEqual(passagesDecision(null), { conditions: [], alertes: [], inconnues: [] });
});
test("dernier avis par agent, attente oubliée après une réponse", () => {
  const l = derniersAvis([
    { agent: "A", le: "2026-12-01", verdict: "écarté", score: 4 },
    { agent: "A", le: "2026-12-05", verdict: "feu vert", score: 7 },
    { agent: "B", le: "2026-12-04" },
    { agent: "C", le: "2026-12-02" },
    { agent: "C", le: "2026-12-03", verdict: "à surveiller", score: 8 },
  ]);
  assert.deepEqual(l.map((g) => [g.agent, g.avis?.verdict ?? null, Boolean(g.attente)]), [["C", "à surveiller", false], ["A", "feu vert", false], ["B", null, true]]);
  assert.equal(titreDecision(l.filter((g) => g.avis)), "Les agents ne sont pas d'accord");
  assert.equal(titreDecision([]), "Pas encore d'avis");
});
test("sous-rubrique d une autre sorte rangée à part, puis retour", () => {
  const p = passagesDecision("## Verdict et conditions\nA\n### Données manquantes\nB\n### Prix\nC\n## Risques majeurs\nD");
  assert.deepEqual(p, { conditions: ["A", "### Prix\nC"], alertes: ["D"], inconnues: ["B"] });
});
test("titres numérotés d un niveau plus haut sous un titre vide", () => {
  assert.deepEqual(passagesDecision("## Conditions\n# 1. Tester\nA\n# 2. Prix\nB\n# Suite\nC").conditions, ["# 1. Tester\nA\n# 2. Prix\nB"]);
});
test("feu vert sous conditions dit dans le titre", () => {
  const g = (agent, resume) => ({ agent, avis: { agent, verdict: "feu vert", le: "2026-12-05", resume } });
  assert.equal(titreDecision([g("A", "Oui, sous conditions"), g("B", "Bon produit")]), "Feu vert des 2 agents, dont 1 sous conditions");
  assert.equal(titreDecision([g("A", "")], "", [{ agent: "A", le: "2026-12-05", texte: "## VERDICT : **GO WITH CONDITIONS**" }]), "Feu vert de A, sous conditions");
  assert.equal(titreDecision([g("A", "")]), "Feu vert de A");
});
