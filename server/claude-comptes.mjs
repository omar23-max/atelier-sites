// Le compte Claude de chacun (2026-12-23). Omar : ~/.claude, comme avant.
// Une autre personne : ~/claude-comptes/<personne>, avec SA connexion, faite par
// elle-même (scripts/connecter-claude.sh). L'atelier ne lit, ne copie et ne
// montre jamais cette connexion : il dit seulement à Claude Code quel dossier
// utiliser. Jamais de repli sur le compte d'Omar.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ADMIN, ServiceBloque, etatService, nomPersonne } from "./comptes.mjs";

const H = homedir();
const CLAUDE = join(H, ".local", "bin", "claude");
const SKILLS = join(H, ".claude", "skills");
export const COMPTES_CLAUDE = join(H, "claude-comptes");
const autre = (qui) => Boolean(qui) && qui !== ADMIN && qui !== "systeme";
const dossierDe = (qui) => {
  if (!/^[a-z]{2,20}$/.test(qui)) throw new ServiceBloque("Compte Claude inconnu.");
  return join(COMPTES_CLAUDE, qui);
};

// Aucune variable de connexion du serveur ne doit remplacer celle de la personne.
function envDe(qui) {
  if (!autre(qui)) return { ...process.env, HOME: H };
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE)/i.test(k)));
  return { ...env, HOME: H, CLAUDE_CONFIG_DIR: dossierDe(qui) };
}

// Les skills restent à un seul endroit : des liens, pas des copies.
// « synced » = skills du compte claude.ai d'Omar : propres à son compte.
function lierSkills(qui) {
  const d = join(dossierDe(qui), "skills");
  mkdirSync(d, { recursive: true, mode: 0o700 });
  for (const s of readdirSync(SKILLS)) {
    if (s === "synced" || s.startsWith(".")) continue;
    try {
      symlinkSync(join(SKILLS, s), join(d, s));
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
}

const statut = (qui) =>
  new Promise((ok) => {
    execFile(CLAUDE, ["auth", "status"], { env: envDe(qui), timeout: 15_000 }, (_e, out) => {
      try {
        ok(JSON.parse(out));
      } catch {
        ok(null);
      }
    });
  });

// { etat: "connecte" | "absent" | "meme" | "illisible", forfait }. Gardé une minute.
const vus = new Map();
export async function etatClaude(qui) {
  const v = vus.get(qui);
  if (v && Date.now() - v.le < 60_000) return v.r;
  let r;
  if (autre(qui) && !existsSync(dossierDe(qui))) r = { etat: "absent" };
  else {
    const [s, o] = await Promise.all([statut(qui), autre(qui) ? statut(ADMIN) : null]);
    if (!s) r = { etat: "illisible" };
    else if (!s.loggedIn || s.authMethod !== "claude.ai") r = { etat: "absent" };
    else if (o?.loggedIn && ((o.orgId && o.orgId === s.orgId) || (o.email && o.email === s.email))) r = { etat: "meme" };
    else r = { etat: "connecte", forfait: String(s.subscriptionType ?? "").slice(0, 20) };
  }
  if (r.etat === "connecte") vus.set(qui, { le: Date.now(), r });
  return r;
}

// Avant chaque demande à Claude : l'environnement à utiliser, ou un refus clair.
export async function claudePour(qui) {
  if (!autre(qui)) return envDe(qui);
  const nom = nomPersonne(qui);
  if (etatService(qui, "claude") !== "perso") throw new ServiceBloque(`Claude est bloqué pour ${nom} (Catalogue › Comptes).`);
  const { etat } = await etatClaude(qui);
  if (etat === "meme") throw new ServiceBloque(`${nom} doit se connecter avec son propre compte Claude, pas celui d'Omar.`);
  if (etat === "illisible") throw new ServiceBloque(`La connexion Claude de ${nom} ne répond pas : réessaie dans un instant.`);
  if (etat !== "connecte") throw new ServiceBloque(`${nom} n'est pas encore connecté à son compte Claude sur le serveur.`);
  lierSkills(qui);
  return envDe(qui);
}
