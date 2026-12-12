// Fenêtre « un agent attend ta réponse » (2026-12-11), dans toutes les pages de l'atelier.
// Relit /api/agents/attente chaque minute : quand la dernière réponse d'un agent demande une
// confirmation (ex. « réponds ready ») avant de lancer son travail, une fenêtre apparaît en bas
// à droite avec un lien vers la conversation. « Plus tard » la cache jusqu'à sa prochaine demande.
const CLE = "atl-notifs-attente";
const lireVues = () => {
  try {
    return JSON.parse(localStorage.getItem(CLE) ?? "[]");
  } catch {
    return [];
  }
};
const ecrireVues = (v) => {
  try {
    localStorage.setItem(CLE, JSON.stringify(v.slice(-300)));
  } catch {}
};
const cle = (a) => `${a.candidat ?? a.projet ?? "-"}|${a.slug}|${a.le}`;
const affichees = new Map();
function boite() {
  let b = document.getElementById("atl-notifs");
  if (!b) {
    b = document.createElement("div");
    b.id = "atl-notifs";
    b.style.cssText = "position:fixed;right:18px;bottom:18px;z-index:2147483000;display:grid;gap:10px;max-width:min(400px,calc(100vw - 36px));font-family:Inter,system-ui,sans-serif";
    document.body.appendChild(b);
  }
  return b;
}
function lien(a) {
  if (a.candidat) return `/recherche.html?agent=${encodeURIComponent(a.slug)}&discuter=${encodeURIComponent(a.candidat)}${a.produit ? `&nom=${encodeURIComponent(a.produit)}` : ""}`;
  return `/agents.html?agent=${encodeURIComponent(a.slug)}${a.projet ? `&page=${encodeURIComponent(a.projet)}` : ""}`;
}
function vu(a) {
  const v = lireVues();
  v.push(cle(a));
  ecrireVues(v);
  affichees.get(cle(a))?.remove();
  affichees.delete(cle(a));
}
function afficher(a) {
  const n = document.createElement("div");
  n.setAttribute("role", "alert");
  n.style.cssText = "background:#fff;border:1px solid #e3e6ee;border-left:4px solid #d97706;border-radius:12px;box-shadow:0 12px 30px rgba(15,23,42,.18);padding:12px 14px;color:#111827;font-size:14px;line-height:1.45";
  const titre = document.createElement("div");
  titre.style.cssText = "display:flex;justify-content:space-between;gap:10px;align-items:start";
  const t = document.createElement("b");
  t.textContent = `⏳ ${a.agent} attend ta réponse${a.produit ? ` : ${a.produit}` : a.projet ? ` (projet ${a.projet})` : ""}`;
  const x = document.createElement("button");
  x.type = "button";
  x.textContent = "×";
  x.setAttribute("aria-label", "Fermer");
  x.style.cssText = "border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#6b7280";
  x.onclick = () => vu(a);
  titre.append(t, x);
  const p = document.createElement("div");
  p.style.cssText = "color:#4b5563;margin:4px 0 8px";
  p.textContent = `Il n'a pas encore fait son analyse : « ${a.extrait}${a.extrait.length >= 220 ? "…" : ""} »`;
  const pied = document.createElement("div");
  pied.style.cssText = "display:flex;gap:14px;align-items:center;flex-wrap:wrap";
  const o = document.createElement("a");
  o.href = lien(a);
  o.textContent = "Ouvrir la conversation →";
  o.style.cssText = "color:#4f46e5;font-weight:600;text-decoration:none";
  o.onclick = () => vu(a);
  const plus = document.createElement("button");
  plus.type = "button";
  plus.textContent = "Plus tard";
  plus.style.cssText = "border:0;background:none;color:#6b7280;cursor:pointer;font:inherit;text-decoration:underline;padding:0";
  plus.onclick = () => vu(a);
  pied.append(o, plus);
  n.append(titre, p, pied);
  boite().appendChild(n);
  affichees.set(cle(a), n);
}
async function verifier() {
  try {
    const d = await fetch("/api/agents/attente").then((r) => (r.ok ? r.json() : null));
    if (!Array.isArray(d?.attente)) return;
    const vues = lireVues();
    const encore = new Set(d.attente.map(cle));
    // Une conversation qui n'attend plus (on lui a répondu) : sa fenêtre disparaît.
    for (const [k, n] of affichees) if (!encore.has(k)) (n.remove(), affichees.delete(k));
    for (const a of d.attente) if (!vues.includes(cle(a)) && !affichees.has(cle(a))) afficher(a);
  } catch {}
}
if (typeof window !== "undefined" && !window.__atlNotifsAttente) {
  window.__atlNotifsAttente = true;
  setTimeout(verifier, 3500);
  setInterval(verifier, 60000);
}
