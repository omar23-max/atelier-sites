// Version de la page ouverte dans l'éditeur (en-tête ETag), partagée par tous
// les écrans qui l'enregistrent (App, réécriture, choix du design). Audit
// Gemini 3.6 (2026-11-30) : chaque enregistrement envoie If-Match, pour qu'une
// version modifiée ailleurs ne soit jamais écrasée sans le dire.
export const revPage = { valeur: null };

// Enregistre la page de l'éditeur ; 409 = modifiée ailleurs (message clair).
export async function enregistrerPage(pageName, data) {
  const res = await fetch(`/api/pages/${pageName}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(revPage.valeur ? { "If-Match": revPage.valeur } : {}) },
    body: JSON.stringify(data),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 409) throw new Error("Cette page a été modifiée ailleurs (autre onglet ou appareil). Recharge la page avant de recommencer : rien n'a été écrasé.");
  if (!res.ok) throw new Error(body.error ?? `Erreur ${res.status}`);
  revPage.valeur = res.headers.get("ETag") ?? body.rev ?? revPage.valeur;
  return body;
}
