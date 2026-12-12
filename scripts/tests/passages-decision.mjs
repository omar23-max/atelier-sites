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
