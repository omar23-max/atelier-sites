// Quelle IA fait travailler les agents (2026-12-24) : Claude, compris dans le
// forfait, par défaut ; ChatGPT, payé à l'usage, pour un deuxième avis.
// Un seul choix, partagé par le chat, la fiche et la validation par lot.
import { useEffect, useState } from "react";

const CLE = "atl-agents-ia";
const lire = () => (localStorage.getItem(CLE) === "chatgpt" ? "chatgpt" : "claude");
export const moteurChoisi = lire;
export const nomIA = (m) => (m === "claude" ? "Claude" : "ChatGPT");

export function useMoteur() {
  const [moteur, poser] = useState(lire);
  const [moteurs, setMoteurs] = useState({ chatgpt: true, claude: true });
  useEffect(() => {
    fetch("/api/agents/moteurs")
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => m && setMoteurs(m))
      .catch(() => {});
    const suivre = () => poser(lire());
    window.addEventListener("atl-agents-ia", suivre);
    return () => window.removeEventListener("atl-agents-ia", suivre);
  }, []);
  const setMoteur = (m) => {
    localStorage.setItem(CLE, m);
    window.dispatchEvent(new Event("atl-agents-ia"));
  };
  return { moteur, setMoteur, moteurs, pret: moteurs[moteur] !== false };
}

// classe : habillage de l'écran (Catalogue par défaut, « atl-cv__seg » dans le Canvas).
export function ChoixIA({ moteur, setMoteur, moteurs, classe = "cat-chat__moteur" }) {
  return (
    <>
      <span className={classe} role="group" aria-label="IA qui fait travailler les agents">
        <button type="button" aria-pressed={moteur === "claude"} className={moteur === "claude" ? "is-on" : ""} onClick={() => setMoteur("claude")} title="Compris dans ton forfait Claude">
          Claude
        </button>
        <button type="button" aria-pressed={moteur === "chatgpt"} className={moteur === "chatgpt" ? "is-on" : ""} onClick={() => setMoteur("chatgpt")} title="Payé à l'usage avec la clé OpenAI">
          ChatGPT
        </button>
      </span>
      {moteurs[moteur] === false && <small className="cat-error"> {moteur === "claude" ? "Claude n'est pas connecté pour toi (Catalogue › Comptes)." : "ChatGPT n'est pas ouvert pour toi (Catalogue › Comptes)."}</small>}
    </>
  );
}
