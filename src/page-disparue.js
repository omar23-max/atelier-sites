// Page supprimée (2026-12-24) : avant, l'éditeur ouvrait un cadre vide marqué « Enregistré ».
// On l'oublie (bouton « Page », « Reprendre ma page ») et on montre la liste des pages avec un message.
export function pageDisparue(nom) {
  try {
    if (localStorage.getItem("atl-last-page") === nom) localStorage.removeItem("atl-last-page");
  } catch {}
  location.replace(`/catalogue.html?disparue=${encodeURIComponent(nom)}#pages`);
}
