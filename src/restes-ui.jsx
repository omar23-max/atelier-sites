// Restes du site d'origine dans l'éditeur (audit Gemini 6.2, 2026-11-30) :
// bloc du panneau Score (compteur, liste, « Neutraliser les restes ») et
// avertissement avant un export. Le calcul est dans engine/restes-origine.js.
import { useEffect, useState } from "react";
import { useGetPuck } from "@puckeditor/core";
import { restesOrigine, neutraliserRestes, A_REMPLACER } from "./engine/restes-origine.js";

// Page d'origine (template du catalogue) et sa fiche (marque, adresse), une fois par session.
const cache = new Map();
function chargerOrigine(importSource) {
  if (!cache.has(importSource))
    cache.set(
      importSource,
      (async () => {
        const r = await fetch(`/api/pages/${encodeURIComponent(importSource)}`);
        if (!r.ok) return null;
        const origin = await r.json();
        let tpl = {};
        try {
          const l = await (await fetch("/api/templates")).json();
          tpl = (Array.isArray(l) ? l : []).find((t) => t.id === importSource || t.page === importSource) ?? {};
        } catch {}
        return { origin, tpl };
      })().catch(() => null),
    );
  return cache.get(importSource);
}

// Pages de projet seulement (le template du catalogue n'a pas de restes).
const concernee = (data) => Boolean(data?.root?.props?.projet && data?.root?.props?.importSource);
export async function restesDeLaPage(data) {
  if (!concernee(data)) return null;
  const o = await chargerOrigine(data.root.props.importSource);
  return o ? restesOrigine(data, o.origin, { marque: o.tpl.marque, url: o.tpl.url }) : null;
}

const resume = (d) =>
  [d.textes.length && `${d.textes.length} texte(s) identique(s) au site copié`, d.marques.length && `${d.marques.length} mention(s) de sa marque`, d.liens.length && `${d.liens.length} lien(s) vers son site`].filter(Boolean).join(", ");

// Avant un export : une phrase à ajouter au message de confirmation (vide si rien).
export async function avertissementRestes(data) {
  const d = await restesDeLaPage(data).catch(() => null);
  if (!d || !(d.textes.length + d.marques.length + d.liens.length)) return "";
  return `Restes du site d'origine encore dans la page : ${resume(d)}. Tu peux les voir et les neutraliser dans Score → « Restes du site d'origine ».`;
}

export function RestesCheck({ data, onShow }) {
  const getPuck = useGetPuck();
  const source = concernee(data) ? data.root.props.importSource : null;
  const [origine, setOrigine] = useState(null);
  useEffect(() => {
    setOrigine(null);
    if (!source) return;
    let vivant = true;
    chargerOrigine(source).then((o) => vivant && setOrigine(o));
    return () => {
      vivant = false;
    };
  }, [source]);
  if (!source || !origine) return null;
  const d = restesOrigine(data, origine.origin, { marque: origine.tpl.marque, url: origine.tpl.url });
  const aNeutraliser = d.textes.length + d.liens.length;
  function neutraliser() {
    if (!confirm(`Remplacer ${d.textes.length} texte(s) identique(s) au site copié par « ${A_REMPLACER} » et vider ${d.liens.length} lien(s) vers son site ?\nCtrl + Z pour revenir en arrière.`)) return;
    const { appState, dispatch } = getPuck();
    // Recalculé sur la page actuelle : les chemins doivent correspondre à ce qu'elle est maintenant.
    const now = restesOrigine(appState.data, origine.origin, { marque: origine.tpl.marque, url: origine.tpl.url });
    dispatch({ type: "setData", data: neutraliserRestes(appState.data, now), recordHistory: true });
  }
  const ligne = (key, icone, titre, petit, sectionId) => (
    <li key={key}>
      <button type="button" onClick={() => onShow?.(sectionId)} title="Voir la section">
        <span className="atl-textchecks__icon">{icone}</span>
        <span>
          <b>{titre}</b>
          {petit && <small>{petit}</small>}
        </span>
      </button>
    </li>
  );
  return (
    <div className="atl-score__block">
      <h4>Restes du site d'origine {d.total > 0 && <em>{d.total}</em>}</h4>
      {d.total === 0 ? (
        <p className="atl-score__note">✓ Aucun texte, lien, nom de marque ni photo du site copié n'est resté dans la page.</p>
      ) : (
        <>
          <p className="atl-score__note">
            Comparaison avec le modèle d'origine{origine.tpl.marque ? ` (${origine.tpl.marque})` : ""} : ce qui vient encore du site copié. {resume(d) || ""}
            {d.photos.length > 0 && ` ${d.photos.length} photo(s) d'origine : à remplacer par les tiennes (l'export les laisse de côté).`}
          </p>
          <ul className="atl-textchecks">
            {d.textes.slice(0, 8).map((t, i) => ligne(`t${i}`, "≡", "Texte identique au site copié", t.extrait, t.sectionId))}
            {d.marques.slice(0, 8).map((t, i) => ligne(`m${i}`, "®", `Marque d'origine : ${t.nom}`, t.extrait, t.sectionId))}
            {d.liens.slice(0, 8).map((l, i) => ligne(`l${i}`, "↗", "Lien vers le site copié", l.lien, l.sectionId))}
          </ul>
          {aNeutraliser > 0 && (
            <button type="button" className="atl-score__all" onClick={neutraliser} title="Textes identiques → [À REMPLACER], liens vers le site copié vidés. Ctrl + Z pour annuler.">
              Neutraliser les restes ({aNeutraliser})
            </button>
          )}
        </>
      )}
    </div>
  );
}
