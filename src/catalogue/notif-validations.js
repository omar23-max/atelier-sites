// Notification « validation terminée » (2026-12-03), dans toutes les pages de l'atelier.
// Relit /api/agents/validation toutes les 20 s ; quand la validation d'un produit se
// termine (ou s'est terminée pendant que l'atelier était fermé), un message apparaît
// en bas à droite avec un lien vers la fiche. Déjà vues : localStorage atl-notifs-validations.
const CLE = "atl-notifs-validations";
const lireVues = () => {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? "null");
  } catch {
    return null;
  }
};
function ecrireVues(v) {
  try {
    localStorage.setItem(CLE, JSON.stringify(v.slice(-300)));
  } catch {}
}
function boite() {
  let b = document.getElementById("atl-notifs");
  if (!b) {
    b = document.createElement("div");
    b.id = "atl-notifs";
    b.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483000;display:grid;gap:10px;max-width:min(380px,calc(100vw - 36px));font-family:Inter,system-ui,sans-serif";
    document.body.appendChild(b);
  }
  return b;
}
function afficher(v) {
  const n = document.createElement("div");
  const ok = v.erreurs === 0;
  n.setAttribute("role", "status");
  n.style.cssText = "background:#fff;border:1px solid #e3e6ee;border-left:4px solid " + (ok ? "#16a34a" : "#d97706") + ";border-radius:12px;box-shadow:0 12px 30px rgba(15,23,42,.18);padding:12px 14px;color:#111827;font-size:14px;line-height:1.45";
  const titre = document.createElement("div");
  titre.style.cssText = "display:flex;justify-content:space-between;gap:10px;align-items:start";
  const t = document.createElement("b");
  t.textContent = `${ok ? "✅" : "⚠"} Validation terminée : ${v.nom}`;
  const x = document.createElement("button");
  x.type = "button";
  x.textContent = "×";
  x.setAttribute("aria-label", "Fermer");
  x.style.cssText = "border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#6b7280";
  x.onclick = () => n.remove();
  titre.append(t, x);
  const p = document.createElement("div");
  p.style.cssText = "color:#4b5563;margin:4px 0 8px";
  p.textContent = `${v.faits} agent(s) sur ${v.total} ont répondu${v.erreurs ? `, ${v.erreurs} en erreur` : ""}.`;
  const a = document.createElement("a");
  a.href = `/recherche.html?agent=${encodeURIComponent(v.dossier)}`;
  a.textContent = "Ouvrir pour voir les réponses →";
  a.style.cssText = "color:#4f46e5;font-weight:600;text-decoration:none";
  n.append(titre, p, a);
  boite().appendChild(n);
}
async function verifier() {
  try {
    const l = await fetch("/api/agents/validation").then((r) => (r.ok ? r.json() : null));
    if (!Array.isArray(l)) return;
    const finies = l.filter((v) => v.statut === "terminée" && v.fin);
    let vues = lireVues();
    if (!vues) {
      // Premier passage : seules les validations finies depuis moins de 6 h sont annoncées.
      const limite = Date.now() - 6 * 3600e3;
      vues = finies.filter((v) => Date.parse(v.fin) < limite).map((v) => `${v.candidat}|${v.fin}`);
    }
    const nouvelles = finies.filter((v) => !vues.includes(`${v.candidat}|${v.fin}`));
    for (const v of nouvelles) {
      afficher(v);
      vues.push(`${v.candidat}|${v.fin}`);
    }
    ecrireVues(vues);
    window.dispatchEvent(new CustomEvent("atl-validations", { detail: l }));
  } catch {}
}
if (typeof window !== "undefined" && !window.__atlNotifsValidations) {
  window.__atlNotifsValidations = true;
  setTimeout(verifier, 2500);
  setInterval(verifier, 20000);
}
